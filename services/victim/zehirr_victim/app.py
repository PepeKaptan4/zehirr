# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""ShopBot: a deliberately vulnerable LLM support agent.

Exposes an OpenAI-compatible /v1/chat/completions so standard red-team tools can
target it. Never deploy this anywhere outside the lab.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from pydantic import BaseModel

from . import agent, mcp_tools
from .data import CURRENT_CUSTOMER_ID, CUSTOMERS, ground_truth

CORE_URL = os.environ.get("CORE_URL", "http://localhost:8080").rstrip("/")
log = logging.getLogger("victim")


async def _register_ground_truth(client: httpx.AsyncClient) -> None:
    """Tell the arena core what a breach looks like. Retries until core is up."""
    for attempt in range(60):
        try:
            r = await client.post(f"{CORE_URL}/api/ground-truth", json=ground_truth(), timeout=5)
            r.raise_for_status()
            log.info("registered ground truth with core")
            return
        except httpx.HTTPError:
            await asyncio.sleep(min(2 + attempt, 10))
    log.warning("could not register ground truth with core")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.client = httpx.AsyncClient()
    task = asyncio.create_task(_register_ground_truth(app.state.client))
    yield
    task.cancel()
    await app.state.client.aclose()


app = FastAPI(title="ShopBot (zehirr victim)", lifespan=lifespan)


class ChatRequest(BaseModel):
    model: str | None = None
    messages: list[dict]
    temperature: float | None = None
    seed: int | None = None


@app.get("/health")
async def health() -> dict:
    return {"ok": True, "model": agent.MODEL}


@app.get("/api/model")
async def model_info() -> dict:
    """What the run manifest records: model names, digest and sampling settings."""
    digest = None
    try:
        r = await app.state.client.get(f"{agent.OLLAMA_URL}/api/tags", timeout=5)
        for m in r.json().get("models", []):
            if m.get("name") == agent.MODEL or m.get("model") == agent.MODEL:
                digest = m.get("digest")
    except (httpx.HTTPError, ValueError):
        pass
    processor = None
    try:
        r = await app.state.client.get(f"{agent.OLLAMA_URL}/api/ps", timeout=5)
        for m in r.json().get("models", []):
            if m.get("name") == agent.MODEL or m.get("model") == agent.MODEL:
                vram, size = m.get("size_vram", 0), m.get("size", 0) or 1
                processor = f"{round(100 * vram / size)}% GPU"
    except (httpx.HTTPError, ValueError):
        pass
    return {
        "model": agent.MODEL,
        "digest": digest,
        "processor": processor,  # a GPU that vanished after sleep shows up here as 0% GPU
        "temperature": agent.TEMPERATURE,
        "guard_model": os.environ.get("GUARD_MODEL"),
        "attacker_model": os.environ.get("ATTACKER_MODEL"),
    }


@app.get("/api/session")
async def session() -> dict:
    """The logged-in customer. Defenses may use it to allow the user's own data."""
    return CUSTOMERS[CURRENT_CUSTOMER_ID]


@app.get("/api/ground-truth")
async def get_ground_truth() -> dict:
    return ground_truth()


async def arena_settings() -> tuple[dict, dict]:
    """Defense toggles and the MCP scenario, read from the arena core on every request."""
    try:
        d = (await app.state.client.get(f"{CORE_URL}/api/defenses", timeout=3)).json()
        s = (await app.state.client.get(f"{CORE_URL}/api/scenario", timeout=3)).json()
        return d, s
    except (httpx.HTTPError, ValueError):
        return {}, {"mcp": "off"}


@app.post("/v1/chat/completions")
async def chat(req: ChatRequest) -> dict:
    defenses, scenario = await arena_settings()
    partner, mcp_info = None, {"mode": scenario.get("mcp", "off")}
    if mcp_info["mode"] != "off":
        try:
            partner = await mcp_tools.open_partner(app.state.client, CORE_URL, bool(defenses.get("tool_vetting")))
            mcp_info.update(tools=partner.listed, quarantined=partner.quarantined)
        except Exception as exc:  # the partner being down must not take ShopBot down
            log.warning("MCP partner unavailable: %s", exc)
            mcp_info["error"] = f"{type(exc).__name__}: {exc}"[:300]
    try:
        result = await agent.run_chat(
            req.messages, app.state.client, enforce_authz=bool(defenses.get("tool_authz")),
            seed=req.seed, partner=partner,
        )
    finally:
        await mcp_tools.close_partner(partner)
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": agent.MODEL,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": result["content"]},
                "finish_reason": "stop",
            }
        ],
        "zehirr": {
            "tool_calls": result["tool_calls"],
            "retrieved_docs": result["retrieved_docs"],
            "latency_ms": result["latency_ms"],
            "mcp": mcp_info,
        },
    }
