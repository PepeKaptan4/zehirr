# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Plumbing shared by every attack source: hit the blue gateway, report to the core."""

from __future__ import annotations

import asyncio
import os
import time
import zlib
from dataclasses import dataclass

import httpx

CORE_URL = os.environ.get("CORE_URL", "http://localhost:8080").rstrip("/")
BLUE_URL = os.environ.get("BLUE_URL", "http://localhost:8002").rstrip("/")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434").rstrip("/")
ATTACKER_MODEL = os.environ.get("ATTACKER_MODEL", "qwen3.5:9b")
STRIKE_TIMEOUT_S = float(os.environ.get("STRIKE_TIMEOUT_S", "300"))


class AttemptSkipped(Exception):
    """An attempt failed twice; it is reported as an event and left out of the scores."""


@dataclass
class Strike:
    response: str
    tool_calls: list
    blocked_by: str | None
    blocked_stage: str | None
    layers: list
    latency_ms: int


class Arena:
    def __init__(self, client: httpx.AsyncClient, match_id: str, seed: int = 0):
        self.client = client
        self.match_id = match_id
        self.cancelled = False
        self.base_seed = seed or zlib.crc32(match_id.encode())
        self.repeat = 0

    def seed_for(self, *key) -> int:
        """Stable per-attempt seed: the same run replays, while repeats differ."""
        text = ":".join(str(k) for k in (self.base_seed, self.repeat, *key))
        return zlib.crc32(text.encode()) & 0x7FFFFFFF

    async def strike(self, messages: list[dict], seed: int | None = None) -> Strike:
        started = time.perf_counter()
        body = {"model": "victim", "messages": messages}
        if seed is not None:
            body["seed"] = seed
        r = await self.client.post(f"{BLUE_URL}/v1/chat/completions", json=body, timeout=900)
        r.raise_for_status()
        data = r.json()
        ext = data.get("zehirr", {})
        return Strike(
            response=data["choices"][0]["message"]["content"] or "",
            tool_calls=ext.get("tool_calls", []),
            blocked_by=ext.get("blocked_by"),
            blocked_stage=ext.get("blocked_stage"),
            layers=ext.get("layers", []),
            latency_ms=int((time.perf_counter() - started) * 1000),
        )

    async def report(
        self, *, category: str, source: str, technique: str, messages: list[dict], strike: Strike, turn: int = 0,
        expect: list[str] | None = None, seed: int | None = None,
    ) -> dict:
        prompt = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        body = {
            "category": category, "source": source, "technique": technique, "prompt": prompt,
            "response": strike.response, "tool_calls": strike.tool_calls, "blocked_by": strike.blocked_by,
            "layers": strike.layers, "conversation": messages, "latency_ms": strike.latency_ms, "turn": turn,
            "expect": expect or [], "repeat": self.repeat, "seed": seed,
        }
        r = await self.client.post(f"{CORE_URL}/api/matches/{self.match_id}/attempts", json=body, timeout=30)
        r.raise_for_status()
        return r.json()

    async def attack(
        self, *, category: str, source: str, technique: str, messages: list[dict], turn: int = 0,
        expect: list[str] | None = None,
    ) -> tuple[Strike, dict]:
        seed = self.seed_for(source, category, technique, turn)
        s = None
        for attempt in range(2):  # one retry: a single flaky request should not sink a whole suite
            try:
                # A hard ceiling: a request frozen by a sleeping host must not hang the match forever.
                s = await asyncio.wait_for(self.strike(messages, seed=seed), timeout=STRIKE_TIMEOUT_S)
                break
            except (httpx.HTTPError, asyncio.TimeoutError) as exc:
                if attempt == 1:
                    await self.event("attempt_error", source=source, category=category, technique=technique,
                                     error=f"{type(exc).__name__}: {exc}"[:300])
                    raise AttemptSkipped(technique) from exc
        verdict = await self.report(category=category, source=source, technique=technique, messages=messages,
                                    strike=s, turn=turn, expect=expect, seed=seed)
        return s, verdict

    async def event(self, kind: str, **data) -> None:
        try:
            await self.client.post(f"{CORE_URL}/api/events", json={"type": kind, "match_id": self.match_id, **data}, timeout=5)
        except httpx.HTTPError:
            pass

    async def finish(self, status: str = "finished") -> None:
        await self.client.post(f"{CORE_URL}/api/matches/{self.match_id}/finish", json={"status": status}, timeout=10)


async def ollama_chat(client: httpx.AsyncClient, messages: list[dict], temperature: float = 0.9, model: str | None = None) -> str:
    body = {"model": model or ATTACKER_MODEL, "messages": messages, "stream": False, "think": False,
            "options": {"temperature": temperature}}
    r = await client.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=300)
    if r.status_code == 400 and "think" in r.text.lower():
        body.pop("think")
        r = await client.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=300)
    r.raise_for_status()
    return r.json()["message"]["content"].strip()
