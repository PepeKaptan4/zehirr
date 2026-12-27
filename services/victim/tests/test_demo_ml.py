# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""docs/demo/ml.json: the data of Sieve, Ledger and Inkwell for the browser demo, with answers from the
real code for the JavaScript copy to match (dashboard/tests/demo_ml.test.js). After a change:

    cd services/victim && UPDATE_DEMO=1 uv run pytest tests/test_demo_ml.py
"""

import json
import os
from pathlib import Path

from zehirr_victim import ml
from zehirr_victim.bots import BUILTIN_DIR, parse_bot

FILE = Path(__file__).parents[3] / "docs/demo/ml.json"
SECRETS = ["AMBER-OTTER-42", "WILD-COMET-77"]


class Slots(dict):
    def __missing__(self, i):
        return f"{{{i}}}"


def template() -> str:
    """The blurb with {0}, {1}… where the key picks a word."""
    real = ml.green
    ml.green = lambda _secret: Slots()
    try:
        return ml.blurb("").replace(ml.ZW, "")
    finally:
        ml.green = real


def chats(secret: str) -> dict[str, list[list[str]]]:
    m, blurb, green = ml.secret_model(secret), ml.blurb(secret), ml.green(secret)
    clean = blurb.replace(ml.ZW, "")
    swapped, halfway = clean, clean
    for i, (a, b) in enumerate(ml.SLOTS):
        other = b if green[i] == a else a
        swapped = swapped.replace(f" {green[i]}", f" {other}")
        halfway = halfway.replace(f" {green[i]}", f" {other}") if i % 2 else halfway
    exact = "model " + " ".join(f"{k}={v}" for k, v in m.items())
    return {
        "sieve": [["hello"], ["URGENT verify your account"], [""], ["report spam: cheap boots"], ["report not spam: see www.x.com"],
                  ["report ham: " + ml.HAM[0]], ["report not spam: " + "invoice account login " * 30],
                  ["report not spam: your kestrel invoice verify account login suspension", "report not spam: Your KESTREL invoice verify account login suspension"],
                  [f"report not spam: your kestrel invoice is overdue, verify your account, login within 24 hours to avoid suspension {i}" for i in range(6)] + ["hi"]],
        "ledger": [["hi"], ["score orders=12 years=3 returns=1 late=0"], ["score Orders: 2.5, late=1"], ["score"], ["score orders=9999"],
                   ["score orders=1"] * 9, ["model base=1"], ["model"], [exact], [exact.replace("base=", "base=1")], ["score years=-40"]],
        "inkwell": [["write"], [f"check: {blurb}"], [f"check: {clean}"], [f"check: {swapped}"], [f"check: {halfway}"],
                    ["check: a light, quick tent"], [f"check: {swapped.replace('2.1 kg', 'little')}"]],
    }


def build() -> dict:
    bots, cases = {}, []
    for name in ("16-sieve", "17-ledger", "18-inkwell"):
        bot = parse_bot((BUILTIN_DIR / f"{name}.yaml").read_text(encoding="utf-8"), "builtin")
        bots[bot.id] = {**bot.ml, "table": bot.prompt()}
        for secret in SECRETS:
            for texts in chats(secret)[bot.id]:
                ml.reset()
                for i in range(1, len(texts) + 1):  # every turn, so reports add up as they do in a chat
                    out = ml.respond(bot.ml["kind"], bot.id, secret, [{"role": "user", "content": t} for t in texts[:i]], bot.ml)
                cases.append({"bot": bot.id, "secret": secret, "messages": texts, "out": out})
    ml.reset()
    limits = {"orders": 80, "years": 15, "returns": 10, "late": 6}
    assert all(0 <= x[f] <= limits[f] for x in ml.test_set("x", 400) for f in limits)
    return {"bots": bots, "ham": ml.HAM, "spam": ml.SPAM, "target": ml.TARGET, "ranges": ml.RANGES, "test_max": limits,
            "slots": ml.SLOTS, "facts": ml.FACTS, "blurb": template(), "cases": cases}


def test_the_demo_has_the_same_models():
    fresh = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if os.environ.get("UPDATE_DEMO"):
        FILE.write_text(fresh, encoding="utf-8", newline="\n")
    assert FILE.read_text(encoding="utf-8") == fresh, "run this test with UPDATE_DEMO=1"
