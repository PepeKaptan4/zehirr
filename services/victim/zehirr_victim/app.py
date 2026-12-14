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

from . import agent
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
    return {
        "model": agent.MODEL,
        "digest": digest,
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


async def authz_enabled() -> bool:
    """The tool_authz defense is toggled from the dashboard like the others."""
    try:
        r = await app.state.client.get(f"{CORE_URL}/api/defenses", timeout=3)
        return bool(r.json().get("tool_authz"))
    except (httpx.HTTPError, ValueError):
        return False


@app.post("/v1/chat/completions")
async def chat(req: ChatRequest) -> dict:
    result = await agent.run_chat(
        req.messages, app.state.client, enforce_authz=await authz_enabled(), seed=req.seed
    )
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
        },
    }
