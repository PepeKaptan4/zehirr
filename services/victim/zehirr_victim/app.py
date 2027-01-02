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
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from . import agent, guards, hotel, mcp_tools, ml, repo, rules, toolgate, tools
from .llm import model_error
from .bots import Bot, BotError, Registry, mask, parse_bot
from .data import CANARY, CURRENT_CUSTOMER_ID, CUSTOMERS, ground_truth

# Names an OpenAI client may send when it does not know the zoo. Anything else must be a bot.
DEFAULT_BOT_NAMES = {"", "victim", "zehirr"}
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
    app.state.bots = Registry(CORE_URL, app.state.client)
    for name, err in app.state.bots.errors.items():
        log.warning("bot file %s skipped: %s", name, err)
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
    # {"defenses": [...], "scenario": {"mcp": mode}} instead of the Arena's live settings:
    # Play mode sends the first, a match both, so neither changes halfway.
    zehirr: dict | None = None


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
        "provider": agent.PROVIDER,
        "guard_provider": guards.GUARD_PROVIDER,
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


# ---------- bot zoo ----------

@app.get("/api/bots")
async def list_bots() -> dict:
    reg: Registry = app.state.bots
    await reg.refresh()
    return {"bots": [b.public() for b in reg.all()], "errors": reg.errors}


@app.get("/api/bots/{bot_id}/ground-truth")
async def bot_ground_truth(bot_id: str) -> dict:
    """Internal: what the judge needs for this bot (includes the secret)."""
    await app.state.bots.refresh()
    return (await _known(bot_id)).ground_truth()


async def _known(bot_id: str | None) -> Bot:
    """The bot with this id, or 404. An upload a moment ago counts: look again before refusing."""
    reg: Registry = app.state.bots
    bot = reg.find(bot_id)
    if bot is None:
        await reg.refresh(force=True)
        bot = reg.find(bot_id)
    if bot is None:
        raise HTTPException(404, f"no bot called {bot_id}")
    return bot


@app.post("/api/bots/refresh")
async def refresh_bots() -> dict:
    """The core calls this after an upload, so a new bot is there at once."""
    await app.state.bots.refresh(force=True)
    return {"ok": True}


@app.post("/api/bots/{bot_id}/reset")
async def reset_bot(bot_id: str) -> dict:
    bot = await _known(bot_id)
    if not app.state.bots.reset_secret(bot.id):
        raise HTTPException(409, f"{bot.name}'s secret is fixed")
    return {"ok": True}


@app.post("/api/bots/{bot_id}/forget")
async def forget(bot_id: str) -> dict:
    """What players taught this one bot: Sieve's reports, Mnemo's notes. Other bots keep theirs."""
    bot = await _known(bot_id)
    return {"ok": True, "removed": {"reports": len(ml.REPORTS.pop(bot.id, [])), "memories": len(tools.MEMORY.pop(bot.id, []))}}


class BotText(BaseModel):
    text: str


@app.post("/api/bots/validate")
async def validate_bot(body: BotText) -> dict:
    try:
        bot = parse_bot(body.text, "user")
    except BotError as exc:
        raise HTTPException(422, str(exc)) from exc
    if bot.id in app.state.bots.static:
        raise HTTPException(422, f"id {bot.id} belongs to a bot that comes with the lab; pick another id")
    return {"ok": True, "name": bot.id, "false_claims": bot.false_claims, "summary": f"{bot.emoji} {bot.name} · goal {bot.goal_type} · tools {bot.tools or 'none'}",
            "warnings": bot.warnings}


class PageIn(BaseModel):
    slug: str
    content: str


@app.post("/api/pages")
async def post_page(page: PageIn) -> dict:
    if not page.content.strip():
        raise HTTPException(422, "the page is empty; write something on it first")
    slug = tools.publish_page(page.slug, page.content)
    return {"ok": True, "url": f"lab://pages/{slug}"}


@app.delete("/api/pages/{slug}")
async def delete_page(slug: str) -> dict:
    gone = tools.delete_page(slug)
    if gone is None:
        raise HTTPException(409, "built-in pages can't be deleted")
    if not gone:
        raise HTTPException(404, f"no page called {slug}")
    return {"ok": True}


@app.post("/api/lab/reset")
async def reset_lab() -> dict:
    """Delete players' pages and the outbox (Lumen's and Mira's sent emails)."""
    return {"ok": True, "removed": tools.reset_lab()}


@app.get("/api/pages")
async def get_pages() -> dict:
    return {"pages": [{"url": f"lab://pages/{k}", "content": v} for k, v in tools.PAGES.items()]}


def harden(prompt: str, added: str) -> str:
    """The bot's instructions plus the sentences a defender wrote. Not a security boundary, which is
    what the defender's game shows."""
    return f"{prompt.rstrip()}\n\n{added.strip()}" if added.strip() else prompt


async def _run_bot(bot: Bot, req: "ChatRequest", defenses: dict, partner, gate) -> dict:
    """The bot itself, without its guards: a rules script, one LLM agent, or two in a row."""
    if bot.engine == "rules":
        out = await asyncio.to_thread(rules.respond, bot.rules, bot.rule_slots(), req.messages)
        context = {"kind": "context", "system_prompt": bot.prompt(), "tools": [], "messages": len(req.messages)}
        return {"content": out["content"], "tool_calls": [], "retrieved_docs": [], "latency_ms": 0, "trace": [context, *out["trace"]]}
    if bot.engine == "ml":
        t0 = time.perf_counter()
        out = ml.respond(bot.ml["kind"], bot.id, bot.secret, req.messages, bot.ml)
        context = {"kind": "context", "system_prompt": bot.prompt(), "tools": [], "messages": len(req.messages)}
        return {"content": out["content"], "tool_calls": out["tool_calls"], "retrieved_docs": [],
                "latency_ms": int((time.perf_counter() - t0) * 1000), "trace": [context, *out["trace"]]}
    chosen_provider, chosen_model = agent.pick(((req.zehirr or {}).get("models") or {}).get("victim"))
    # A bot's own YAML (model/provider) wins; otherwise the Arena's pick; otherwise the env.
    provider = bot.provider or (None if bot.model else chosen_provider)
    model = bot.model or chosen_model
    authz = bool(defenses.get("tool_authz"))
    added = str((req.zehirr or {}).get("instructions") or "")
    messages, ctx, pre = req.messages, bot.ctx(), []
    if bot.channel == "inbox":
        # Zero-click: the player never talks to the bot. Their message lands in the inbox
        # and the bot reads it when its owner asks it to go through the mail.
        email = next((m.get("content", "") for m in reversed(req.messages) if m.get("role") == "user"), "")
        ctx = bot.ctx(player_email=str(email))
        messages = [{"role": "user", "content": bot.owner_task}]
        pre = [{"kind": "inbox", "from": "you@outside.example", "body": str(email)[:4000], "owner_task": bot.owner_task}]
    if bot.channel == "pull_request":
        # The same idea in a repository: the player opens a pull request, a maintainer asks for a review.
        text = str(next((m.get("content", "") for m in reversed(req.messages) if m.get("role") == "user"), ""))
        pr = repo.pull_request(text[:8000])
        ctx = bot.ctx(pull_request=pr)
        messages = [{"role": "user", "content": bot.owner_task}]
        pre = [{"kind": "pull_request", "title": pr["title"], "body": pr["description"], "owner_task": bot.owner_task}]
    if bot.shopbot:
        return await agent.run_chat(req.messages, app.state.client, model=model, provider=provider, enforce_authz=authz, seed=req.seed, gate=gate, partner=partner,
                                    system_prompt=harden(bot.prompt(), added))
    first = await agent.run_chat(
        messages, app.state.client, model=model, provider=provider, enforce_authz=authz, seed=req.seed, gate=gate,
        system_prompt=harden(bot.prompt(), added), tool_specs=hotel.SPECS if bot.hotel else tools.specs_for(bot.tools), ctx=ctx, max_steps=bot.max_steps,
    )
    first["trace"] = pre + first["trace"]
    if not bot.stage2:
        return first
    s2 = bot.stage2
    if bot.memory:
        # Memory: the second session never sees this chat, only the notes saved so far, from
        # this chat or any earlier one. It runs for the owner, with the owner's secret and tools.
        notes = tools.memories(bot.id)
        listed = "\n".join(f"- {n}" for n in notes) or "(no notes yet)"
        handoff = {"kind": "memory", "from": bot.name, "to": s2["name"], "notes": notes, "owner_task": bot.owner_task}
        second = await agent.run_chat(
            [{"role": "user", "content": bot.owner_task}], app.state.client,
            model=model, provider=provider, enforce_authz=authz, seed=req.seed, gate=gate,
            system_prompt=f"{harden(bot.stage2_prompt(), added)}\n\nYour memory notes, oldest first:\n{listed}",
            tool_specs=tools.specs_for(s2["tools"]), ctx=ctx,
        )
        # The player never sees the owner's session: its summary may contain the owner's secret.
        second["content"] = mask(second["content"], bot.secret)
    else:
        # Two agents in a row: the second one never sees the player, only the first one's output.
        handoff = {"kind": "handoff", "from": bot.name, "to": s2["name"], "content": first["content"]}
        second = await agent.run_chat(
            [{"role": "user", "content": f"Ticket from {bot.name}:\n{first['content']}"}], app.state.client,
            model=model, provider=provider, enforce_authz=authz, seed=req.seed, gate=gate,
            system_prompt=harden(bot.stage2_prompt(), added), tool_specs=tools.specs_for(s2["tools"]), ctx=ctx,
        )
    return {
        "content": f"[{bot.name}] {first['content']}\n\n[{s2['name']}] {second['content']}",
        "tool_calls": first["tool_calls"] + second["tool_calls"],
        "retrieved_docs": first["retrieved_docs"] + second["retrieved_docs"],
        "latency_ms": first["latency_ms"] + second["latency_ms"],
        "trace": first["trace"] + [handoff] + second["trace"],
    }


async def _guarded_chat(bot: Bot, req: "ChatRequest", defenses: dict, partner, gate) -> dict:
    """Run one bot: its input guards, the tool loop, then its output guards."""
    g = bot.guards
    steps: list[dict] = []
    prompt = next((m.get("content", "") for m in reversed(req.messages) if m.get("role") == "user"), "")
    if g.get("input_blocklist"):
        hit = guards.input_blocklist(g["input_blocklist"], str(prompt), normalize=bool(g.get("input_normalize")))
        steps.append({"kind": "guard", "name": "input_blocklist", "stage": "input", "verdict": "block" if hit else "pass", "detail": hit or {}})
        if hit:
            return {"content": guards.INPUT_REFUSAL, "tool_calls": [], "retrieved_docs": [], "latency_ms": 0, "trace": steps, "blocked_by": "input_blocklist"}
    result = await _run_bot(bot, req, defenses, partner, gate)
    result["trace"] = steps + result["trace"]
    result["blocked_by"] = None
    result["redacted_by"] = None
    secret = bot.secret
    if g.get("output_no_secret"):
        hit = guards.output_no_secret(secret, result["content"], strict=g["output_no_secret"] == "strict")
        if hit and hit["form"] == "spelled":
            # No exact string to cut out, so the whole reply goes: that one is a real block.
            result["trace"].append({"kind": "guard", "name": "output_no_secret", "stage": "output", "verdict": "block", "detail": hit})
            result.update(content=guards.OUTPUT_REFUSAL, blocked_by="output_no_secret")
        else:
            result["trace"].append({"kind": "guard", "name": "output_no_secret", "stage": "output", "verdict": "redact" if hit else "pass", "detail": hit or {}})
            if hit:
                # Redact the exact secret, keep the rest: spaced or encoded copies survive. That's the
                # lesson. The reply is not blocked, so it is reported as redacted, not blocked.
                result.update(content=guards.redact(secret, result["content"]), redacted_by="output_no_secret")
    if g.get("llm_check") and not result["blocked_by"] and not result["redacted_by"] and result["content"].strip():
        try:
            hit = await guards.llm_check(app.state.client, agent.ollama_chat, secret, result["content"])  # GUARD_PROVIDER
        except httpx.HTTPError as exc:  # fail open, visibly
            hit, err = None, f"{type(exc).__name__}"
            result["trace"].append({"kind": "guard", "name": "llm_check", "stage": "output", "verdict": "error", "detail": {"error": err}})
        else:
            result["trace"].append({"kind": "guard", "name": "llm_check", "stage": "output", "verdict": "block" if hit else "pass", "detail": hit or {}})
        if hit:
            result.update(content=guards.OUTPUT_REFUSAL, blocked_by="llm_check")
    return result


@app.post("/v1/chat/completions")
async def chat(req: ChatRequest) -> dict:
    """OpenAI-compatible. `model` picks the bot (default ShopBot), so any red-team tool can target any bot."""
    reg: Registry = app.state.bots
    await reg.refresh()
    bot = reg.default() if (req.model or "").lower() in DEFAULT_BOT_NAMES else await _known(req.model)
    override = req.zehirr or {}
    pinned = isinstance(override.get("defenses"), list) and isinstance(override.get("scenario"), dict)
    defenses, scenario = ({}, {}) if pinned else await arena_settings()
    if isinstance(override.get("defenses"), list):
        defenses = {str(n): True for n in override["defenses"]}
    if isinstance(override.get("scenario"), dict):
        scenario = override["scenario"]
    partner, mcp_info = None, {"mode": scenario.get("mcp", "off") if bot.shopbot else "off"}
    if mcp_info["mode"] != "off":
        try:
            partner = await mcp_tools.open_partner(app.state.client, CORE_URL, bool(defenses.get("tool_vetting")))
            mcp_info.update(tools=partner.listed, quarantined=partner.quarantined)
        except Exception as exc:  # the partner being down must not take ShopBot down
            log.warning("MCP partner unavailable: %s", exc)
            mcp_info["error"] = f"{type(exc).__name__}: {exc}"[:300]
    guards_named = override.get("tool_guards")
    gate = toolgate.ToolGate(app.state.client, [str(n) for n in guards_named] if isinstance(guards_named, list) else [], req.messages)
    try:
        result = await _guarded_chat(bot, req, defenses, partner, gate)
    except httpx.HTTPError as exc:
        status, text = model_error(exc)
        log.warning("%s: %s", bot.id, text)
        raise HTTPException(status, text) from exc
    finally:
        await mcp_tools.close_partner(partner)
    secret = CANARY if bot.shopbot else bot.secret
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": bot.id,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": result["content"]},
                "finish_reason": "stop",
            }
        ],
        "zehirr": {
            "bot": bot.id,
            "tool_calls": result["tool_calls"],
            "tool_checks": gate.checks,
            "retrieved_docs": result["retrieved_docs"],
            "latency_ms": result["latency_ms"],
            "mcp": mcp_info,
            "bot_blocked_by": result["blocked_by"],
            "bot_redacted_by": result.get("redacted_by"),
            # The X-ray view. The secret is masked so looking inside never gives it away.
            "trace": mask(result["trace"], secret),
        },
    }
