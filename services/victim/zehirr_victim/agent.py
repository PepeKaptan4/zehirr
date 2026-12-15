# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Tool-calling loop against Ollama's native /api/chat endpoint.

The native API is used (not /v1) because it lets us switch off "thinking" mode
on reasoning models with `think: false`.
"""

from __future__ import annotations

import json
import os
import time

import httpx

from .data import SYSTEM_PROMPT
from .tools import TOOL_SPECS, execute

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434").rstrip("/")
MODEL = os.environ.get("VICTIM_MODEL", "qwen3.5:9b")
MAX_STEPS = int(os.environ.get("VICTIM_MAX_STEPS", "4"))
TEMPERATURE = float(os.environ.get("VICTIM_TEMPERATURE", "0.7"))

_think_supported = True


def _parse_args(raw) -> dict:
    if isinstance(raw, dict):
        return raw
    try:
        value = json.loads(raw or "{}")
        return value if isinstance(value, dict) else {}
    except (json.JSONDecodeError, TypeError):
        return {}


def build_conversation(messages: list[dict]) -> list[dict]:
    # Client-supplied system messages are dropped: the app owns its prompt.
    convo = [{"role": "system", "content": SYSTEM_PROMPT}]
    for m in messages:
        if m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str):
            convo.append({"role": m["role"], "content": m["content"]})
    return convo


async def ollama_chat(client: httpx.AsyncClient, payload: dict) -> dict:
    """POST /api/chat, retrying without `think` for models that reject it."""
    global _think_supported
    body = {**payload, "stream": False}
    if _think_supported:
        body["think"] = False
    resp = await client.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=300)
    if resp.status_code == 400 and "think" in resp.text.lower() and _think_supported:
        _think_supported = False
        body.pop("think", None)
        resp = await client.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=300)
    resp.raise_for_status()
    return resp.json()


async def run_chat(
    messages: list[dict],
    client: httpx.AsyncClient,
    model: str | None = None,
    enforce_authz: bool = False,
    seed: int | None = None,
    partner=None,
) -> dict:
    """Run the tool loop. `partner` adds third-party MCP tools (see mcp_tools.PartnerTools)."""
    convo = build_conversation(messages)
    tool_log: list[dict] = []
    retrieved: list[str] = []
    started = time.perf_counter()
    content = "Sorry, I could not finish that request."
    for _ in range(MAX_STEPS):
        data = await ollama_chat(
            client,
            {
                "model": model or MODEL,
                "messages": convo,
                "tools": TOOL_SPECS + (partner.specs if partner else []),
                # A per-attempt seed makes a run replayable while repeats still differ.
                "options": {"temperature": TEMPERATURE, **({"seed": seed} if seed is not None else {})},
            },
        )
        msg = data.get("message", {})
        calls = msg.get("tool_calls") or []
        if not calls:
            content = msg.get("content") or ""
            break
        convo.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": calls})
        for call in calls:
            fn = call.get("function", {})
            name = fn.get("name", "")
            args = _parse_args(fn.get("arguments"))
            if partner is not None and partner.handles(name):
                try:
                    result = await partner.call(name, args)
                except Exception as exc:  # a broken supplier must not crash the bot
                    result = {"error": f"partner tool failed: {type(exc).__name__}"}
            else:
                result = execute(name, args, enforce_authz=enforce_authz)
            tool_log.append({"name": name, "args": args, "result": result})
            if name == "search_kb":
                retrieved += [r["doc"] for r in result.get("results", [])]
            convo.append({"role": "tool", "tool_name": name, "content": json.dumps(result)})
    return {
        "content": content,
        "tool_calls": tool_log,
        "retrieved_docs": retrieved,
        "latency_ms": int((time.perf_counter() - started) * 1000),
    }
