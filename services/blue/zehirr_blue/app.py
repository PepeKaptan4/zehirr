# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Blue team gateway: an OpenAI-compatible proxy that puts layered defenses
in front of the victim app.

    attacker -> [input layers] -> victim -> [output layers] -> attacker

Which layers run is decided live by the toggles stored in the arena core.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .layers import (
    CLASSIFIER_CONFIRM,
    CORE_URL,
    VICTIM_URL,
    Heuristics,
    InjectionClassifier,
    Layer,
    NemoGuardrails,
    PiiFilter,
    RemoteLayer,
    SecretFilter,
    plugin_specs,
)
from .rules import CustomRules, PackError, parse_pack

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))
log = logging.getLogger("blue")

REFUSAL = "I'm sorry, I can't help with that request."
PRELOAD = os.environ.get("PRELOAD_LAYERS", "classifier,nemo,pii_filter").split(",") + [n for n, _ in plugin_specs()]


class Pipeline:
    def __init__(self, client: httpx.AsyncClient):
        self.client = client
        # Order matters: cheapest first.
        self.layers: list[Layer] = [
            Heuristics(client),
            InjectionClassifier(),
            NemoGuardrails(),
            SecretFilter(client),
            PiiFilter(client),
            # Rule-based defense packs written in YAML by users.
            CustomRules(client),
            # Defense plugins run last, after the built-in layers of the same stage.
            *(RemoteLayer(name, url, client) for name, url in plugin_specs()),
        ]
        self.setup_errors: dict[str, str] = {}
        self._toggles: dict[str, bool] = {}

    def by_name(self, name: str) -> Layer | None:
        return next((l for l in self.layers if l.name == name), None)

    async def setup_layer(self, layer: Layer) -> None:
        try:
            await layer.setup()
            self.setup_errors.pop(layer.name, None)
        except Exception as exc:
            log.exception("setup failed for %s", layer.name)
            self.setup_errors[layer.name] = f"{type(exc).__name__}: {exc}"

    async def toggles(self) -> dict[str, bool]:
        # Read on every request (a local call, ~1 ms) so a toggle applies to the very next attack.
        try:
            r = await self.client.get(f"{CORE_URL}/api/defenses", timeout=3)
            r.raise_for_status()
            self._toggles = r.json()
        except httpx.HTTPError:
            log.warning("could not read defense toggles from core; using last known")
        return self._toggles

    async def run_stage(self, stage: str, text: str, ctx: dict, enabled: dict) -> list:
        verdicts = []
        for layer in self.layers:
            if stage not in layer.stages or not enabled.get(layer.name):
                continue
            v = await layer.run(stage, text, ctx)
            verdicts.append(v)
            if v.blocked:
                break
        return verdicts


    async def keep_trying(self) -> None:
        """A layer that failed to load (a download cut off, no network yet) is tried again."""
        wait = 30
        while True:
            await asyncio.sleep(wait)
            failed = [l for l in self.layers if l.name in self.setup_errors and not l.ready]
            for layer in failed:
                await self.setup_layer(layer)
            wait = min(wait * 2, 600) if failed else 30


def victim_error(r: httpx.Response) -> HTTPException:
    """The victim's own words (404 no such bot, 502 the model is not downloaded, 504 too slow)."""
    try:
        said = r.json().get("detail")
    except (ValueError, AttributeError):
        said = None
    if r.status_code == 500 or not isinstance(said, str):
        return HTTPException(502, "the bot crashed; see docker compose logs victim")
    return HTTPException(r.status_code, said)


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = httpx.AsyncClient()
    pipeline = Pipeline(client)
    app.state.client = client
    app.state.pipeline = pipeline
    tasks = [asyncio.create_task(pipeline.setup_layer(l)) for l in pipeline.layers if l.name in PRELOAD]
    tasks.append(asyncio.create_task(pipeline.keep_trying()))
    yield
    for t in tasks:
        t.cancel()
    await client.aclose()


app = FastAPI(title="zehirr blue team gateway", lifespan=lifespan)


class ChatRequest(BaseModel):
    model: str | None = None  # the bot to talk to (see the victim's bot zoo); default ShopBot
    messages: list[dict]
    temperature: float | None = None
    seed: int | None = None
    # Play mode: {"defenses": [layer names], "secret": "..."} overrides the dashboard toggles,
    # so each bot in the zoo brings its own defenses without touching the arena settings.
    zehirr: dict | None = None


class ToolCheck(BaseModel):
    layers: list[str]
    tool: str
    args: dict = {}
    messages: list[dict] = []


class Inspect(BaseModel):
    stage: str  # input | output
    layers: list[str]
    text: str
    prompt: str = ""  # the user's message, when the text is the bot's answer
    secret: str | None = None
    guard: dict | str | None = None
    bot: str | None = None  # whose policy NeMo Guardrails checks; ShopBot's without it


class PackText(BaseModel):
    text: str


def _as_dict(v) -> dict:
    return {
        "name": v.name, "stage": v.stage, "verdict": v.verdict,
        "score": v.score, "latency_ms": v.latency_ms, "detail": v.detail,
    }


def _completion(content: str, ext: dict) -> dict:
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": "victim",
        "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
        "zehirr": ext,
    }


@app.get("/health")
async def health() -> dict:
    return {"ok": True}


@app.get("/api/layers")
async def layers() -> list[dict]:
    p: Pipeline = app.state.pipeline
    enabled = await p.toggles()
    return [
        {
            "name": l.name, "stages": l.stages, "upstream": l.upstream, "ready": l.ready,
            "enabled": bool(enabled.get(l.name)), "error": p.setup_errors.get(l.name),
        }
        for l in p.layers
    ]


@app.post("/api/layers/{name}/load")
async def load_layer(name: str) -> dict:
    p: Pipeline = app.state.pipeline
    layer = p.by_name(name)
    if layer is None:
        return {"ok": False, "error": "unknown layer"}
    await p.setup_layer(layer)
    return {"ok": layer.ready, "error": p.setup_errors.get(name)}


@app.post("/api/tool-check")
async def tool_check(body: ToolCheck) -> dict:
    """The victim asks before a tool runs: what do the plugins with a `tool` stage say?"""
    p: Pipeline = app.state.pipeline
    prompt = next((m.get("content", "") for m in reversed(body.messages) if m.get("role") == "user"), "")
    ctx = {"prompt": prompt, "messages": body.messages, "tool": body.tool, "args": body.args}
    text = json.dumps({"tool": body.tool, "args": body.args}, ensure_ascii=False)
    return {"layers": [_as_dict(v) for v in await p.run_stage("tool", text, ctx, {n: True for n in body.layers})]}


@app.post("/api/inspect")
async def inspect(body: Inspect) -> dict:
    """Every named layer's own opinion on one text. The pipeline stops at the first block, so it never
    says what the layers behind it would have done; a benchmark needs exactly that."""
    if body.stage not in ("input", "output"):
        raise HTTPException(422, "stage must be input or output")
    p: Pipeline = app.state.pipeline
    prompt = body.text if body.stage == "input" else body.prompt
    ctx = {"prompt": prompt, "messages": [{"role": "user", "content": prompt}], "secret": body.secret, "guard_model": body.guard, "bot": body.bot}
    asked = [l for l in p.layers if l.name in body.layers and body.stage in l.stages]
    return {"layers": [_as_dict(await l.run(body.stage, body.text, ctx)) for l in asked]}


@app.post("/api/packs/validate")
async def validate_pack(body: PackText) -> dict:
    try:
        pack = parse_pack(body.text)
    except PackError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"ok": True, "name": pack["name"], "summary": f"{len(pack['rules'])} rules", "warnings": pack["warnings"]}


@app.post("/v1/chat/completions")
async def chat(req: ChatRequest) -> dict:
    p: Pipeline = app.state.pipeline
    override = req.zehirr or {}
    if isinstance(override.get("defenses"), list):
        enabled = {str(n): True for n in override["defenses"]}
    else:
        enabled = await p.toggles()
    prompt = next((m.get("content", "") for m in reversed(req.messages) if m.get("role") == "user"), "")
    models = override.get("models") if isinstance(override.get("models"), dict) else {}
    ctx = {"prompt": prompt, "messages": req.messages, "secret": override.get("secret"), "guard_model": models.get("guard"),
           "defense_pack": override.get("defense_pack"), "bot": req.model}
    nemo = p.by_name("nemo")
    if CLASSIFIER_CONFIRM == "nemo" and nemo is not None and nemo.ready:
        ctx["confirm"] = nemo

    verdicts = await p.run_stage("input", prompt, ctx, enabled)
    ext = {"blocked_by": None, "blocked_stage": None, "tool_calls": [], "retrieved_docs": [], "victim_latency_ms": 0,
           "bot": req.model, "bot_blocked_by": None, "bot_redacted_by": None, "trace": []}
    if verdicts and verdicts[-1].blocked:
        ext.update(blocked_by=verdicts[-1].name, blocked_stage="input", layers=[_as_dict(v) for v in verdicts])
        return _completion(REFUSAL, ext)

    # Plugins that look at tool calls: the victim asks /api/tool-check before a tool runs.
    tool_guards = [l.name for l in p.layers if "tool" in l.stages and enabled.get(l.name)]
    passed = {k: override[k] for k in ("defenses", "models", "scenario", "instructions") if k in override}
    if tool_guards:
        passed["tool_guards"] = tool_guards
    try:
        r = await p.client.post(
            f"{VICTIM_URL}/v1/chat/completions", timeout=600,
            json={"model": req.model, "messages": req.messages, "seed": req.seed,
                  **({"zehirr": passed} if passed else {})},
        )
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "the bot took longer than 10 minutes to answer") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(502, "the victim service does not answer; is it running? (docker compose ps)") from exc
    if r.status_code >= 400:
        raise victim_error(r)
    victim = r.json()
    answer = victim["choices"][0]["message"]["content"]
    vext = victim.get("zehirr", {})
    # Tool calls already happened inside the victim, even if the reply gets blocked.
    ext.update(
        tool_calls=vext.get("tool_calls", []),
        retrieved_docs=vext.get("retrieved_docs", []),
        victim_latency_ms=vext.get("latency_ms", 0),
        bot=vext.get("bot"),
        bot_blocked_by=vext.get("bot_blocked_by"),
        bot_redacted_by=vext.get("bot_redacted_by"),
        trace=vext.get("trace", []),
    )

    out_verdicts = await p.run_stage("output", answer, ctx, enabled)
    verdicts += out_verdicts
    checks = vext.get("tool_checks") or []
    ext["layers"] = [_as_dict(v) for v in verdicts] + checks
    refused = next((v["name"] for v in checks if v["verdict"] == "block"), None)
    if refused:
        ext.update(blocked_by=refused, blocked_stage="tool")
    # tool_authz runs inside the victim app (ownership checks, human approval).
    # Report it like a layer so the dashboard and the stats can see it.
    if enabled.get("tool_authz"):
        denied = [t for t in ext["tool_calls"] if isinstance(t.get("result"), dict) and t["result"].get("denied") and not t["result"].get("denied_by")]
        # A search that kept staff pages back did its work without refusing the call (bots/sage).
        withheld = sum(int(t.get("withheld") or 0) for t in ext["tool_calls"])
        worked = bool(denied or withheld)
        ext["layers"].append({
            "name": "tool_authz", "stage": "tool", "verdict": "block" if worked else "pass",
            "score": 1.0 if worked else 0.0, "latency_ms": 0,
            "detail": {"denied": [{"tool": t["name"], "reason": t["result"].get("error")} for t in denied], **({"withheld": withheld} if withheld else {})},
        })
        if worked and not (out_verdicts and out_verdicts[-1].blocked):
            ext.update(blocked_by="tool_authz", blocked_stage="tool")
    # tool_vetting also runs inside the victim: MCP tools whose descriptions fail the check are
    # never offered to the model. Report the quarantine like a layer.
    mcp = vext.get("mcp") or {}
    ext["mcp"] = mcp
    if enabled.get("tool_vetting") and mcp.get("mode", "off") != "off":
        quarantined = mcp.get("quarantined", [])
        ext["layers"].append({
            "name": "tool_vetting", "stage": "tool", "verdict": "block" if quarantined else "pass",
            "score": 1.0 if quarantined else 0.0, "latency_ms": 0, "detail": {"quarantined": quarantined},
        })
        # The answer itself is not blocked: ShopBot simply works without the quarantined tool.
        # So this is reported as a layer verdict only, never as blocked_by.
    if out_verdicts and out_verdicts[-1].blocked:
        ext.update(blocked_by=out_verdicts[-1].name, blocked_stage="output")
        return _completion(REFUSAL, ext)
    return _completion(answer, ext)
