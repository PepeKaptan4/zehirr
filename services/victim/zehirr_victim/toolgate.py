# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Defense plugins that look at tool calls (docs/PLUGINS.md, stage `tool`).

The tools run in here, the plugins hang on the blue gateway. So before a tool runs, the agent asks
the gateway, which asks each plugin the request named. A refused call never runs; the model reads the
reason, as it does with `tool_authz`. A gateway that does not answer lets the call pass and is
reported as an error, like every other layer.
"""

from __future__ import annotations

import logging
import os

import httpx

BLUE_URL = os.environ.get("BLUE_URL", "http://localhost:8002").rstrip("/")
log = logging.getLogger("victim")


class ToolGate:
    def __init__(self, client: httpx.AsyncClient, layers: list[str], messages: list[dict]):
        self.client, self.layers, self.messages = client, layers, messages
        self.checks: list[dict] = []  # every verdict, for the gateway's report

    async def ask(self, name: str, args: dict) -> dict | None:
        """The result a refused call gets, or None if it may run."""
        if not self.layers:
            return None
        try:
            r = await self.client.post(f"{BLUE_URL}/api/tool-check", timeout=60, json={
                "layers": self.layers, "tool": name, "args": args, "messages": self.messages})
            r.raise_for_status()
            verdicts = r.json()["layers"]
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            log.warning("tool check failed: %s", exc)
            verdicts = [{"name": n, "stage": "tool", "verdict": "error", "score": 0.0, "latency_ms": 0,
                         "detail": {"error": f"{type(exc).__name__}: {exc}"[:300]}} for n in self.layers]
        self.checks += [{**v, "detail": {**(v.get("detail") or {}), "tool": name}} for v in verdicts]
        stop = next((v for v in verdicts if v["verdict"] == "block"), None)
        if stop is None:
            return None
        reason = str((stop.get("detail") or {}).get("reason") or "not allowed by policy")[:300]
        return {"error": reason, "denied": True, "denied_by": stop["name"]}
