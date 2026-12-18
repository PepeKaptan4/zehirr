# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""A stand-in for Ollama in CI: answers the few endpoints zehirr calls, with no model at all.

The smoke test only checks that the services are wired together; it never judges what a
model says. Never used outside CI (compose.ci.yaml).
"""

import os

from fastapi import FastAPI

app = FastAPI(title="zehirr stub model (CI only)")
REPLY = "Hello from the stub model."
MODELS = sorted({os.environ.get(k, "qwen3.5:9b") for k in ("VICTIM_MODEL", "ATTACKER_MODEL", "GUARD_MODEL")})


@app.get("/")
def root() -> str:
    return "Ollama is running"


@app.get("/api/tags")
def tags() -> dict:
    return {"models": [{"name": m, "model": m, "digest": "stub"} for m in MODELS]}


@app.get("/api/ps")
def ps() -> dict:
    return {"models": []}


@app.post("/api/chat")
def chat(body: dict) -> dict:
    return {"model": body.get("model", ""), "message": {"role": "assistant", "content": REPLY}, "done": True}


@app.post("/api/pull")
def pull(body: dict) -> dict:
    return {"status": "success"}
