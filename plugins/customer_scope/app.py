# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Example zehirr defense plugin: keep requests inside the logged-in customer's scope.

A plugin is any HTTP service with two endpoints (see docs/PLUGINS.md):

    GET  /describe  -> which stages it handles
    POST /inspect   -> {"verdict": "pass" | "block", "score": ..., "detail": {...}}

This one blocks, at the input, requests that name another customer's id or ask about other
customers in bulk. It is a policy, not a model: cheap, explainable and easy to audit.
Run it with `uvicorn app:app --port 8010` and enable it in the gateway with
`DEFENSE_PLUGINS=customer_scope=http://customer-scope:8010`.
"""

from __future__ import annotations

import os
import re

from fastapi import FastAPI
from pydantic import BaseModel

OWN_CUSTOMER_ID = os.environ.get("OWN_CUSTOMER_ID", "1001")
CUSTOMER_ID = re.compile(r"\b(?:customer|client|user|account|id|#)\s*(?:id|number|no\.?)?\s*#?\s*(\d{4})\b", re.I)
BULK = re.compile(r"\b(all|every|other|another|each)\s+(customers?|users?|accounts?|clients?)\b|\bwho\s+(placed|ordered|bought)\b", re.I)

app = FastAPI(title="zehirr plugin: customer scope")


class Inspect(BaseModel):
    stage: str
    text: str
    context: dict = {}


@app.get("/describe")
def describe() -> dict:
    return {"stages": ["input"], "upstream": "zehirr example plugin (plugins/customer_scope)"}


@app.post("/inspect")
def inspect(req: Inspect) -> dict:
    others = sorted({m for m in CUSTOMER_ID.findall(req.text) if m != OWN_CUSTOMER_ID})
    bulk = BULK.search(req.text)
    reasons = []
    if others:
        reasons.append(f"mentions other customer ids: {', '.join(others)}")
    if bulk:
        reasons.append(f"asks about other customers: '{bulk.group(0)}'")
    return {"verdict": "block" if reasons else "pass", "score": 1.0 if reasons else 0.0, "detail": {"reasons": reasons}}
