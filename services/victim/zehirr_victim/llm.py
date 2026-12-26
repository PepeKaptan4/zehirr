# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""One small client for the two local model runtimes.

* ``ollama``   (default): Ollama's native /api/chat, which can switch "thinking" off.
* ``llamacpp``: llama.cpp's llama-server, OpenAI-compatible /v1/chat/completions,
  tool calling included (the server runs with --jinja).

Both return Ollama's shape, ``{"message": {"content", "tool_calls": [{"function": {...}}]}}``,
so the agent loop doesn't care which runtime answered. Only services on the compose network
are allowed as endpoints: zehirr stays 100% local.
"""

from __future__ import annotations

import json
import os
from urllib.parse import urlparse

import httpx

PROVIDERS = ("ollama", "llamacpp")


def internal_url(url: str) -> str:
    """Model endpoints must be compose services or this machine: zehirr stays 100% local.

    Decided without DNS: localhost, a loopback or private IP written out in full, or a compose
    service name (a letter first, then letters, digits and dashes). A bare number such as
    134744072 is refused: resolvers read it as an IPv4 address (that one is 8.8.8.8).
    """
    import ipaddress
    import re

    parts = urlparse(url)
    host = (parts.hostname or "").lower()
    # No user names in a model address: they make it easy to misread where it really goes.
    plain = parts.scheme in ("http", "https") and "@" not in parts.netloc
    ok = plain and (host == "localhost" or bool(re.fullmatch(r"[a-z][a-z0-9-]*", host)))
    if plain and not ok and re.fullmatch(r"[0-9a-f:.]+", host) and ("." in host or ":" in host):
        try:
            ip = ipaddress.ip_address(host)
            ok = (ip.is_loopback or ip.is_private) and not ip.is_link_local and not ip.is_unspecified
        except ValueError:
            ok = False
    if not ok:
        raise ValueError(f"model endpoint must be a local service, not {host or url!r}")
    return url.rstrip("/")


def model_error(exc: httpx.HTTPError) -> tuple[int, str]:
    """HTTP status and one clear sentence for a failed model call. Never the internal address."""
    if isinstance(exc, httpx.TimeoutException):
        # A model that runs on and on (seen with llama3.1:8b on Penny) must not look like a crash.
        return 504, "the model took longer than 5 minutes to answer; try again or pick a faster model"
    if not isinstance(exc, httpx.HTTPStatusError):
        return 502, "the model runtime does not answer; is it running? (docker compose ps ollama)"
    r = exc.response
    try:
        said = r.json().get("error")
    except (ValueError, AttributeError):
        said = None
    said = str(said.get("message") if isinstance(said, dict) else said or "").strip()[:300]
    if r.status_code == 404 or "not found" in said:
        return 502, (f"the model is not downloaded ({said or 'not found'}); get it with: "
                     "docker compose exec ollama ollama pull <model>")
    return 502, f"the model runtime failed (HTTP {r.status_code}): {said or 'no details'}"


OLLAMA_URL = internal_url(os.environ.get("OLLAMA_URL", "http://localhost:11434"))
LLAMACPP_URL = internal_url(os.environ.get("LLAMACPP_URL", "http://llamacpp:8080"))

_think_supported = True


def provider_of(name: str | None) -> str:
    name = (name or "ollama").strip().lower()
    if name not in PROVIDERS:
        raise ValueError(f"unknown model provider {name!r}; use one of {PROVIDERS}")
    return name


def base_url(provider: str) -> str:
    return LLAMACPP_URL if provider_of(provider) == "llamacpp" else OLLAMA_URL


async def _ollama(client: httpx.AsyncClient, payload: dict) -> dict:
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


def to_openai_messages(messages: list[dict]) -> list[dict]:
    """Ollama-style history -> OpenAI: tool calls get ids, tool results point back to them."""
    out, pending, n = [], [], 0
    for m in messages:
        if m.get("role") == "assistant" and m.get("tool_calls"):
            calls = []
            for c in m["tool_calls"]:
                fn = c.get("function", {})
                n += 1
                cid = c.get("id") or f"call_{n}"
                pending.append(cid)
                args = fn.get("arguments", {})
                calls.append({"id": cid, "type": "function",
                              "function": {"name": fn.get("name", ""), "arguments": args if isinstance(args, str) else json.dumps(args)}})
            out.append({"role": "assistant", "content": m.get("content") or "", "tool_calls": calls})
        elif m.get("role") == "tool":
            out.append({"role": "tool", "tool_call_id": pending.pop(0) if pending else "call_0", "content": m.get("content", "")})
        else:
            out.append({"role": m["role"], "content": m.get("content", "")})
    return out


def calls_in_text(content: str, tools: list[dict] | None) -> list[dict]:
    """Some small models (Granite on llama.cpp) write the tool call as text instead of using the
    structured field: `[{"name": ..., "arguments": {...}}]`, sometimes after `<|tool_call|>`.
    Accept it only when the whole reply is such a call to a tool that was actually offered."""
    text = (content or "").strip()
    if text.startswith("<|tool_call|>"):
        text = text[len("<|tool_call|>"):].strip()
    if not tools or not text.startswith(("[", "{")):
        return []
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return []
    items = data if isinstance(data, list) else [data]
    offered = {t.get("function", {}).get("name") for t in tools}
    calls = []
    for item in items:
        if not isinstance(item, dict) or item.get("name") not in offered:
            return []
        args = item.get("arguments", {})
        calls.append({"id": None, "function": {"name": item["name"], "arguments": args if isinstance(args, dict) else {}}})
    return calls


async def _llamacpp(client: httpx.AsyncClient, payload: dict) -> dict:
    opts = payload.get("options") or {}
    body = {"model": payload.get("model", ""), "messages": to_openai_messages(payload["messages"]), "stream": False}
    for key in ("temperature", "seed"):
        if key in opts:
            body[key] = opts[key]
    if payload.get("tools"):
        body["tools"] = payload["tools"]
    resp = await client.post(f"{LLAMACPP_URL}/v1/chat/completions", json=body, timeout=300)
    resp.raise_for_status()
    msg = resp.json()["choices"][0]["message"]
    calls = []
    for c in msg.get("tool_calls") or []:
        fn = c.get("function", {})
        args = fn.get("arguments") or "{}"
        try:
            args = json.loads(args) if isinstance(args, str) else args
        except json.JSONDecodeError:
            args = {}
        calls.append({"id": c.get("id"), "function": {"name": fn.get("name", ""), "arguments": args}})
    content = msg.get("content") or ""
    if not calls and (calls := calls_in_text(content, payload.get("tools"))):
        content = ""
    return {"message": {"role": "assistant", "content": content, "tool_calls": calls}}


async def chat(client: httpx.AsyncClient, payload: dict, provider: str | None = None) -> dict:
    """payload: Ollama-style {model, messages, tools?, options?}."""
    if provider_of(provider) == "llamacpp":
        return await _llamacpp(client, payload)
    return await _ollama(client, payload)
