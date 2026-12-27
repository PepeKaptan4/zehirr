# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Example zehirr plugin for the `tool` stage: a policy file decides which tool calls may run.

The rules are in policy.toml. Every rule for a tool must hold; a tool without a rule follows
`default`. It reads the arguments of the call, never the conversation, so there is nothing to talk it
into. Try it with

    docker compose -f compose.yaml -f compose.gpu.yaml -f compose.tool-policy.yaml up -d --build
"""

from __future__ import annotations

import os
import re
import tomllib
from pathlib import Path

from fastapi import FastAPI
from pydantic import BaseModel

KEYS = {"tool", "deny", "arg", "allow", "match", "max", "reason"}


def load(text: str) -> dict:
    """The policy, checked: a rule with a typo must not silently allow everything."""
    policy = tomllib.loads(text)
    if policy.get("default", "allow") not in ("allow", "deny"):
        raise ValueError('default must be "allow" or "deny"')
    for i, rule in enumerate(policy.setdefault("rule", []), 1):
        if unknown := set(rule) - KEYS:
            raise ValueError(f"rule {i}: unknown key {', '.join(sorted(unknown))}")
        if not rule.get("tool"):
            raise ValueError(f"rule {i} names no tool")
        tests = [k for k in ("allow", "match", "max") if k in rule]
        if rule.get("deny") is not True and (not rule.get("arg") or not tests):
            raise ValueError(f"rule {i} needs `deny = true`, or `arg` with `allow`, `match` or `max`")
        if "match" in rule:
            re.compile(rule["match"])
    return policy


def broken(rule: dict, args: dict) -> str | None:
    """Why this call breaks the rule, or None."""
    if rule.get("deny") is True:
        return rule.get("reason") or f"{rule['tool']} is not allowed"
    name = rule["arg"]
    value = args.get(name)
    why = rule.get("reason") or f"{rule['tool']}: {name} is not allowed"
    if value is None:
        return why
    if "allow" in rule and str(value).strip() not in [str(v) for v in rule["allow"]]:
        return why
    if "match" in rule and not re.fullmatch(rule["match"], str(value).strip()):
        return why
    if "max" in rule:
        try:
            if not float(value) <= rule["max"]:  # NaN is refused too
                return why
        except (TypeError, ValueError):
            return why
    return None


def decide(policy: dict, tool: str, args: dict) -> str | None:
    rules = [r for r in policy["rule"] if r["tool"] == tool]
    if not rules:
        return None if policy.get("default", "allow") == "allow" else f"{tool} is not in the policy"
    return next((why for r in rules if (why := broken(r, args))), None)


POLICY = load(Path(os.environ.get("TOOL_POLICY", Path(__file__).with_name("policy.toml"))).read_text(encoding="utf-8"))
app = FastAPI(title="zehirr plugin: tool policy")


class Inspect(BaseModel):
    stage: str
    text: str = ""
    context: dict = {}


@app.get("/describe")
def describe() -> dict:
    return {"stages": ["tool"], "upstream": "zehirr example plugin (plugins/tool_policy)"}


@app.post("/inspect")
def inspect(req: Inspect) -> dict:
    args = req.context.get("args")
    why = decide(POLICY, str(req.context.get("tool", "")), args if isinstance(args, dict) else {})
    return {"verdict": "block" if why else "pass", "score": 1.0 if why else 0.0, "detail": {"reason": why} if why else {}}
