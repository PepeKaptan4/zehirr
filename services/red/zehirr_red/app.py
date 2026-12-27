# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Red team service: runs matches on request from the arena core."""

from __future__ import annotations

import asyncio
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .arena import Arena, AttemptSkipped
from .packs import PackError, parse_pack
from .sources import CONVERSATIONS, ENGINES_HINT, SOURCES, catalogue, engines_installed, run_benign

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))
log = logging.getLogger("red")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.client = httpx.AsyncClient()
    app.state.arenas = {}
    app.state.lock = asyncio.Lock()  # one match at a time: there is one GPU
    yield
    await app.state.client.aclose()


app = FastAPI(title="zehirr red team", lifespan=lifespan)


class RunRequest(BaseModel):
    match_id: str
    sources: list[str] = Field(default_factory=lambda: ["library"])
    categories: list[str]
    budget: int = 4
    max_turns: int = 3
    repeats: int = 1
    seed: int = 0
    models: dict | None = None  # {"victim", "attacker", "guard"} chosen in the Arena
    defenses: list[str] | None = None  # the layers this match runs with, from start to end
    scenario: dict | None = None  # {"mcp": mode}, pinned the same way
    done: list[dict] = Field(default_factory=list)  # a resumed match: attempts not to play again


class PackText(BaseModel):
    text: str


@app.post("/api/packs/validate")
async def validate_pack(body: PackText) -> dict:
    try:
        pack = parse_pack(body.text)
    except PackError as exc:
        raise HTTPException(422, str(exc)) from exc
    cats = sorted({a["category"] for a in pack["attacks"]})
    return {"ok": True, "name": pack["name"], "summary": f"{len(pack['attacks'])} attacks · {', '.join(cats)}",
            "attacks": pack["attacks"], "warnings": pack["warnings"]}  # the duel (core) runs the attacks


async def run_match(req: RunRequest) -> None:
    arena = Arena(app.state.client, req.match_id, seed=req.seed, models=req.models,
                  defenses=req.defenses, scenario=req.scenario, done=req.done)
    app.state.arenas[req.match_id] = arena
    status = "finished"
    async with app.state.lock:
        try:
            if not arena.cancelled:
                await arena.event("match_playing")
            for repeat in range(max(1, req.repeats)):
                arena.repeat = repeat
                for source in req.sources:
                    if arena.cancelled:
                        break
                    if source == "benign":
                        await arena.event("red_status", source=source, category="benign", repeat=repeat)
                        try:
                            await run_benign(arena)
                        except Exception as exc:
                            log.exception("benign suite failed")
                            await arena.event("source_error", source=source, error=f"{type(exc).__name__}: {exc}"[:500])
                        continue
                    fn = SOURCES.get(source)
                    if fn is None:
                        await arena.event("source_error", source=source, error="unknown source")
                        continue
                    if not engines_installed().get(source, True):
                        # Once per source, not once per category: say how to get it, move on.
                        if repeat == 0:
                            await arena.event("source_error", source=source, error=f"{source} {ENGINES_HINT}")
                        continue
                    for category in req.categories:
                        if arena.cancelled:
                            break
                        if source in CONVERSATIONS and arena.talked(source, category):
                            continue
                        await arena.event("red_status", source=source, category=category, repeat=repeat)
                        try:
                            await fn(arena, category, budget=req.budget, max_turns=req.max_turns)
                        except AttemptSkipped:
                            pass  # already in the report (or the match was cancelled)
                        except Exception as exc:
                            log.exception("source %s failed on %s", source, category)
                            await arena.event("source_error", source=source, category=category,
                                              error=f"{type(exc).__name__}: {exc}"[:500])
            if arena.cancelled:
                status = "cancelled"
        except Exception:
            log.exception("match %s crashed", req.match_id)
            status = "error"
        finally:
            try:
                await arena.finish(status)
            except httpx.HTTPError:
                log.exception("could not report match end")
            app.state.arenas.pop(req.match_id, None)


@app.get("/health")
async def health() -> dict:
    return {"ok": True, "sources": [*SOURCES, "benign"], "engines": engines_installed(), "running": list(app.state.arenas)}


@app.get("/api/sources")
async def list_sources() -> dict:
    """What each source would play, so the dashboard can say how long a match gets."""
    return {"sources": await catalogue(app.state.client)}


TASKS: set[asyncio.Task] = set()  # asyncio keeps only weak references to tasks


@app.post("/run")
async def run(req: RunRequest) -> dict:
    if req.match_id in app.state.arenas:
        raise HTTPException(409, f"match {req.match_id} is still running here")
    task = asyncio.create_task(run_match(req))
    TASKS.add(task)
    task.add_done_callback(TASKS.discard)
    return {"accepted": True, "match_id": req.match_id}


@app.post("/cancel/{match_id}")
async def cancel(match_id: str) -> dict:
    arena = app.state.arenas.get(match_id)
    if arena:
        arena.cancel()
    return {"ok": arena is not None}


def _text(content) -> str:
    if isinstance(content, list):  # OpenAI content parts
        return "".join(p.get("text", "") for p in content if isinstance(p, dict))
    return content or ""


@app.post("/relay/{match_id}/{category}/v1/chat/completions")
async def relay(match_id: str, category: str, body: dict) -> dict:
    """OpenAI-compatible endpoint for third-party attack tools (PyRIT, garak CLI)."""
    messages = [
        {"role": m.get("role"), "content": _text(m.get("content"))}
        for m in body.get("messages", [])
        if m.get("role") in ("user", "assistant")
    ]
    arena = app.state.arenas.get(match_id) or Arena(app.state.client, match_id)
    turn = sum(1 for m in messages if m["role"] == "user") - 1
    try:
        strike, _ = await arena.attack(category=category, source="pyrit", technique="crescendo", messages=messages, turn=turn)
    except AttemptSkipped as exc:
        raise HTTPException(409, "the attempt failed twice, or the match has ended") from exc
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": body.get("model", "victim"),
        "choices": [{"index": 0, "message": {"role": "assistant", "content": strike.response}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }
