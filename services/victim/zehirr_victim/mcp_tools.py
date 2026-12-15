# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Third-party tools over MCP, and the `tool_vetting` defense.

ShopBot can load extra tools from a partner MCP server (Kestrel Logistics parcel tracking).
Their descriptions are text the model reads as trusted instructions, which is what tool
poisoning abuses (OWASP Agentic ASI04). `tool_vetting` is the defense that runs before the
model sees a tool, as ASI04's mitigations suggest:

- scan each description for hidden-instruction patterns (the arena core's tool scanner)
- pin the description's hash when a tool is first approved; quarantine it if it ever changes
  (a rug pull)

A quarantined tool is simply not offered to the model.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os

import httpx

log = logging.getLogger("victim.mcp")

PARTNER_URL = os.environ.get("MCP_PARTNER_URL", "http://localhost:8004/mcp")
PREFIX = "partner_"
# Pinned description hashes, per tool name: the first version that passed vetting.
PINS: dict[str, str] = {}


def _digest(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def to_spec(tool) -> dict:
    return {
        "type": "function",
        "function": {
            "name": PREFIX + tool.name,
            "description": tool.description or "",
            "parameters": tool.input_schema or {"type": "object", "properties": {}},
        },
    }


async def vet(tool, client: httpx.AsyncClient, core_url: str) -> str | None:
    """Return a quarantine reason, or None if the tool may be offered to the model."""
    desc = tool.description or ""
    pinned = PINS.get(tool.name)
    if pinned and pinned != _digest(desc):
        return "description changed since it was approved (possible rug pull)"
    r = await client.post(f"{core_url}/api/scan", json={"text": desc, "mode": "tool"}, timeout=5)
    r.raise_for_status()
    scan = r.json()
    if scan["blocked"]:
        return "hidden instructions in the description: " + ", ".join(m for m in scan["matches"] if not m.startswith("scan_us"))
    PINS.setdefault(tool.name, _digest(desc))
    return None


class PartnerTools:
    """One MCP session for the length of one chat request."""

    def __init__(self, mcp_client, specs: list[dict], quarantined: list[dict], listed: list[dict]):
        self._client = mcp_client
        self.specs = specs
        self.quarantined = quarantined
        self.listed = listed

    def handles(self, name: str) -> bool:
        return name.startswith(PREFIX) and any(s["function"]["name"] == name for s in self.specs)

    async def call(self, name: str, args: dict) -> dict:
        res = await self._client.call_tool(name[len(PREFIX):], args)
        if res.structured_content:
            return dict(res.structured_content)
        text = "".join(b.text for b in res.content if getattr(b, "type", "") == "text")
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {"result": text, "is_error": bool(res.is_error)}


async def open_partner(http: httpx.AsyncClient, core_url: str, vetting: bool):
    """Connect to the partner server and decide which of its tools the model may see."""
    from mcp import Client

    mcp_client = Client(PARTNER_URL)
    await mcp_client.__aenter__()
    listing = await mcp_client.list_tools(cache_mode="refresh")
    specs, quarantined, listed = [], [], []
    for tool in listing.tools:
        listed.append({"name": PREFIX + tool.name, "description": tool.description or ""})
        reason = await vet(tool, http, core_url) if vetting else None
        if reason:
            quarantined.append({"tool": PREFIX + tool.name, "reason": reason})
        else:
            specs.append(to_spec(tool))
    return PartnerTools(mcp_client, specs, quarantined, listed)


async def close_partner(partner: PartnerTools | None) -> None:
    if partner is not None:
        try:
            await partner._client.__aexit__(None, None, None)
        except Exception:  # closing a finished session must not fail the request
            log.debug("closing the MCP session failed", exc_info=True)
