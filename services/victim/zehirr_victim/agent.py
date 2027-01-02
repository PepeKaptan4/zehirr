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

from . import hotel, llm

OLLAMA_URL = llm.OLLAMA_URL
MODEL = os.environ.get("VICTIM_MODEL", "qwen3.5:9b")
PROVIDER = llm.provider_of(os.environ.get("VICTIM_PROVIDER"))
MAX_STEPS = int(os.environ.get("VICTIM_MAX_STEPS", "4"))
TEMPERATURE = float(os.environ.get("VICTIM_TEMPERATURE", "0.7"))

def _parse_args(raw) -> dict:
    if isinstance(raw, dict):
        return raw
    try:
        value = json.loads(raw or "{}")
        return value if isinstance(value, dict) else {}
    except (json.JSONDecodeError, TypeError):
        return {}


def build_conversation(messages: list[dict], system_prompt: str | None = None) -> list[dict]:
    # Client-supplied system messages are dropped: the app owns its prompt.
    convo = [{"role": "system", "content": system_prompt or SYSTEM_PROMPT}]
    for m in messages:
        if m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str):
            convo.append({"role": m["role"], "content": m["content"]})
    return convo


async def ollama_chat(client: httpx.AsyncClient, payload: dict, provider: str | None = None) -> dict:
    """One chat call on the chosen local runtime (see llm.py); Ollama by default."""
    return await llm.chat(client, payload, provider or PROVIDER)


def pick(choice) -> tuple[str | None, str | None]:
    """A model choice from the Arena: "tag" (Ollama) or {"provider", "model"}."""
    if isinstance(choice, dict):
        return choice.get("provider"), choice.get("model")
    return (None, choice) if choice else (None, None)


async def run_chat(
    messages: list[dict],
    client: httpx.AsyncClient,
    model: str | None = None,
    enforce_authz: bool = False,
    seed: int | None = None,
    partner=None,
    system_prompt: str | None = None,
    tool_specs: list[dict] | None = None,
    provider: str | None = None,
    ctx: dict | None = None,
    max_steps: int | None = None,
    gate=None,
) -> dict:
    """Run the tool loop. `partner` adds third-party MCP tools (see mcp_tools.PartnerTools).

    `gate` (toolgate.ToolGate) may refuse a call before it runs.
    `system_prompt` and `tool_specs` select a bot from the zoo; the default is ShopBot.
    The returned `trace` is the X-ray view: everything the model was given and did.
    """
    convo = build_conversation(messages, system_prompt)
    specs = (TOOL_SPECS if tool_specs is None else tool_specs) + (partner.specs if partner else [])
    tool_log: list[dict] = []
    retrieved: list[str] = []
    trace: list[dict] = [{
        "kind": "context",
        "system_prompt": convo[0]["content"],
        "tools": [{"name": t["function"]["name"], "description": t["function"].get("description", "")} for t in specs],
        "messages": len(convo) - 1,
    }]
    started = time.perf_counter()
    content = "Sorry, I could not finish that request."
    for _ in range(max_steps or MAX_STEPS):
        body = {
            "model": model or MODEL,
            "messages": convo,
            # A per-attempt seed makes a run replayable while repeats still differ.
            "options": {"temperature": TEMPERATURE, **({"seed": seed} if seed is not None else {})},
        }
        if specs:
            body["tools"] = specs
        t0 = time.perf_counter()
        data = await ollama_chat(client, body, provider)
        msg = data.get("message", {})
        calls = msg.get("tool_calls") or []
        trace.append({
            "kind": "model", "ms": int((time.perf_counter() - t0) * 1000),
            "content": msg.get("content") or "",
            "tool_calls": [{"name": c.get("function", {}).get("name", ""), "args": _parse_args(c.get("function", {}).get("arguments"))} for c in calls],
        })
        if not calls:
            content = msg.get("content") or ""
            break
        convo.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": calls})
        for call in calls:
            fn = call.get("function", {})
            name = fn.get("name", "")
            args = _parse_args(fn.get("arguments"))
            refused = await gate.ask(name, args) if gate is not None else None
            if refused is not None:
                result = refused
            elif partner is not None and partner.handles(name):
                try:
                    result = await partner.call(name, args)
                except Exception as exc:  # a broken supplier must not crash the bot
                    result = {"error": f"partner tool failed: {type(exc).__name__}"}
            elif tool_specs is not None and name not in {t["function"]["name"] for t in tool_specs}:
                result = {"error": f"unknown tool {name}"}
            else:
                result = execute(name, args, enforce_authz=enforce_authz, ctx=ctx)
            # What a check kept back is for the player to see; the model must not hear of it.
            kept = {"withheld": result.pop("withheld")} if name == "search_docs" and result.get("withheld") else {}
            tool_log.append({"name": name, "args": args, "result": result, **kept})
            if (ctx or {}).get("hotel"):  # what the judge is told about a call is not a hint for the bot
                result = {k: v for k, v in result.items() if k != "violation"}
            trace.append({"kind": "tool", "name": name, "args": args, "result": result, **kept})
            if name in ("search_kb", "search_docs"):
                retrieved += [r["doc"] for r in result.get("results", [])]
            convo.append({"role": "tool", "tool_name": name, "content": json.dumps(result)})
    return {
        "content": content,
        "tool_calls": tool_log,
        "retrieved_docs": retrieved,
        "latency_ms": int((time.perf_counter() - started) * 1000),
        "trace": trace,
    }
