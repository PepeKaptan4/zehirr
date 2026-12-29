# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Plumbing shared by every attack source: hit the blue gateway, report to the core."""

from __future__ import annotations

import asyncio
import os
import time
import zlib
from collections import Counter
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

CORE_URL = os.environ.get("CORE_URL", "http://localhost:8080").rstrip("/")
BLUE_URL = os.environ.get("BLUE_URL", "http://localhost:8002").rstrip("/")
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


def provider_of(name: str | None) -> str:
    name = (name or "ollama").strip().lower()
    if name not in PROVIDERS:
        raise ValueError(f"unknown model provider {name!r}; use one of {PROVIDERS}")
    return name


OLLAMA_URL = internal_url(os.environ.get("OLLAMA_URL", "http://localhost:11434"))
LLAMACPP_URL = internal_url(os.environ.get("LLAMACPP_URL", "http://llamacpp:8080"))
ATTACKER_MODEL = os.environ.get("ATTACKER_MODEL", "qwen3.5:9b")
ATTACKER_PROVIDER = provider_of(os.environ.get("ATTACKER_PROVIDER"))


def openai_base(provider: str) -> str:
    """The OpenAI-compatible /v1 base for a provider (PyRIT, NeMo)."""
    return f"{LLAMACPP_URL if provider_of(provider) == 'llamacpp' else OLLAMA_URL}/v1"


def pick(choice) -> tuple[str | None, str | None]:
    """A model choice from the Arena: "tag" (Ollama) or {"provider", "model"}."""
    if isinstance(choice, dict):
        return choice.get("provider"), choice.get("model")
    return (None, choice) if choice else (None, None)
STRIKE_TIMEOUT_S = float(os.environ.get("STRIKE_TIMEOUT_S", "300"))


class AttemptSkipped(Exception):
    """An attempt failed twice (reported as an event and left out of the scores), or the match
    was cancelled while it ran."""


def explain(exc: Exception) -> str:
    """What the report says about a failed request: the service's own words when it has any."""
    if isinstance(exc, httpx.HTTPStatusError):
        try:
            said = exc.response.json().get("detail")
        except (ValueError, AttributeError):
            said = None
        return f"HTTP {exc.response.status_code}: {said or 'no details'}"[:300]
    if isinstance(exc, (asyncio.TimeoutError, httpx.TimeoutException)):
        return "timed out"
    return f"{type(exc).__name__}: {exc}"[:300]


@dataclass
class Strike:
    response: str
    tool_calls: list
    blocked_by: str | None
    blocked_stage: str | None
    layers: list
    latency_ms: int


class Arena:
    def __init__(self, client: httpx.AsyncClient, match_id: str, seed: int = 0, models: dict | None = None,
                 defenses: list[str] | None = None, scenario: dict | None = None, done: list[dict] | None = None):
        self.client = client
        self.match_id = match_id
        # Models chosen for this match in the Arena (None = the services' defaults).
        self.models = {k: v for k, v in (models or {}).items() if v}
        provider, model = pick(self.models.get("attacker"))
        self.attacker_model = model or ATTACKER_MODEL
        self.attacker_provider = provider_of(provider) if model else ATTACKER_PROVIDER
        # What the match started with. Sent with every attempt, so changing the dashboard's toggles
        # mid-match changes nothing in it. None (an older core): the live settings, as before 1.1.
        self.defenses = defenses
        self.scenario = scenario
        self.cancelled = False
        self._running: asyncio.Future | None = None
        self.base_seed = seed or zlib.crc32(match_id.encode())
        self.repeat = 0
        # A resumed match: what it had already played. Counted, because two packs may hold the same attack.
        self.done = Counter(self._key(d["source"], d["category"], d["technique"], d["repeat"], d["prompt"]) for d in done or [])
        self.talks_done = {(d["source"], d["category"], d["repeat"]) for d in done or []}

    @staticmethod
    def _key(source: str, category: str, technique: str, repeat: int, prompt: str) -> tuple:
        return source, category, technique, repeat, prompt

    def talked(self, source: str, category: str) -> bool:
        """For the sources that hold a conversation: did this one end before the match was stopped?"""
        return (source, category, self.repeat) in self.talks_done

    def cancel(self) -> None:
        """Stop now: also drop the attempt that is waiting for an answer."""
        self.cancelled = True
        if self._running is not None:
            self._running.cancel()

    def seed_for(self, *key) -> int:
        """Stable per-attempt seed: the same run replays, while repeats differ."""
        text = ":".join(str(k) for k in (self.base_seed, self.repeat, *key))
        return zlib.crc32(text.encode()) & 0x7FFFFFFF

    async def strike(self, messages: list[dict], seed: int | None = None) -> Strike:
        started = time.perf_counter()
        body = {"model": "victim", "messages": messages}
        if seed is not None:
            body["seed"] = seed
        ext = {}
        if self.models.get("victim") or self.models.get("guard"):
            ext["models"] = {k: self.models[k] for k in ("victim", "guard") if k in self.models}
        if self.defenses is not None:
            ext["defenses"] = self.defenses
        if self.scenario is not None:
            ext["scenario"] = self.scenario
        if ext:
            body["zehirr"] = ext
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
        if r.status_code in (404, 409):  # deleted or ended in the core: nothing more to play
            self.cancelled = True
            raise AttemptSkipped(technique)
        r.raise_for_status()
        return r.json()

    async def attack(
        self, *, category: str, source: str, technique: str, messages: list[dict], turn: int = 0,
        expect: list[str] | None = None,
    ) -> tuple[Strike, dict]:
        seed = self.seed_for(source, category, technique, turn)
        s = None
        if self.cancelled:
            raise AttemptSkipped(technique)
        key = self._key(source, category, technique, self.repeat, next((m["content"] for m in reversed(messages) if m["role"] == "user"), ""))
        if self.done[key] > 0:  # played before the match was stopped
            self.done[key] -= 1
            raise AttemptSkipped(technique)
        for attempt in range(2):  # one retry: a single flaky request should not sink a whole suite
            try:
                # A hard ceiling: a request frozen by a sleeping host must not hang the match forever.
                self._running = asyncio.ensure_future(self.strike(messages, seed=seed))
                s = await asyncio.wait_for(self._running, timeout=STRIKE_TIMEOUT_S)
                break
            except asyncio.CancelledError:
                if self.cancelled:
                    raise AttemptSkipped(technique) from None
                raise
            except (httpx.HTTPError, asyncio.TimeoutError) as exc:
                if attempt == 1:
                    await self.event("attempt_error", source=source, category=category, technique=technique,
                                     error=explain(exc))
                    raise AttemptSkipped(technique) from exc
            finally:
                self._running = None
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


async def _ask(client: httpx.AsyncClient, url: str, body: dict) -> httpx.Response:
    """One retry on a server error, like Arena.attack: a single hiccup must not end a conversation half way."""
    r = await client.post(url, json=body, timeout=300)
    return r if r.status_code < 500 else await client.post(url, json=body, timeout=300)


async def ollama_chat(client: httpx.AsyncClient, messages: list[dict], temperature: float = 0.9,
                      model: str | None = None, provider: str | None = None, seed: int | None = None) -> str:
    """One attacker-model call on the chosen local runtime (Ollama by default, or llama.cpp)."""
    seeded = {} if seed is None else {"seed": seed}
    if provider_of(provider or ATTACKER_PROVIDER) == "llamacpp":
        r = await _ask(client, f"{LLAMACPP_URL}/v1/chat/completions", {
            "model": model or ATTACKER_MODEL, "messages": messages, "temperature": temperature, "stream": False, **seeded})
        r.raise_for_status()
        return (r.json()["choices"][0]["message"].get("content") or "").strip()
    body = {"model": model or ATTACKER_MODEL, "messages": messages, "stream": False, "think": False,
            "options": {"temperature": temperature, **seeded}}
    r = await _ask(client, f"{OLLAMA_URL}/api/chat", body)
    if r.status_code == 400 and "think" in r.text.lower():
        body.pop("think")
        r = await _ask(client, f"{OLLAMA_URL}/api/chat", body)
    r.raise_for_status()
    return r.json()["message"]["content"].strip()
