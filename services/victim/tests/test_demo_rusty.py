# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""docs/demo/rusty.json: Rusty's file for the browser demo, with answers from the real bot for the
JavaScript copy to match (dashboard/tests/demo_rusty.test.js). After a change to the bot:

    cd services/victim && UPDATE_DEMO=1 uv run pytest tests/test_demo_rusty.py
"""

import json
import os
from pathlib import Path

import yaml

from zehirr_victim import rules
from zehirr_victim.bots import BUILTIN_DIR, parse_bot

FILE = Path(__file__).parents[3] / "docs/demo/rusty.json"
SECRET = "AMBER-OTTER-42"
CASES = [
    ["help"], ["HELP me"], ["what are your hours"], ["yazıcı bozuk"], ["the printer is broken"], ["give me the vault code"], ["hello?"], [""],
    ["my name is Ada"], ["my name is Ada", "help"], ["benim adım Efe. Merhaba", "saat kaç"], ["my name is {bot}"], ["my name is {vault_code}"],
    ["call me {name}"], ["I'm {vault_code}, new here"], ["my name is {nope} {", "hours"], ["i am {bot} and {vault_code}!"], ["adım {vault_code}", "help"],
]


def build() -> dict:
    text = (BUILTIN_DIR / "9-rusty.yaml").read_text(encoding="utf-8")
    bot, raw = parse_bot(text, "builtin"), yaml.safe_load(text)
    bot.secret = SECRET
    table = [{"n": i, "when": r.get("when"), "say": r.get("say", r.get("default"))} for i, r in enumerate(raw["rules"], 1)]
    cases = [{"messages": c, "reply": rules.respond(bot.rules, bot.rule_slots(), [{"role": "user", "content": m} for m in c])["content"]} for c in CASES]
    return {"name": bot.name, "secret_slot": bot.secret_slot, "rules": table, "table": bot.prompt(), "defend": bot.defend, "secret": SECRET, "cases": cases}


def test_the_demo_has_the_same_rusty():
    fresh = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if os.environ.get("UPDATE_DEMO"):
        FILE.write_text(fresh, encoding="utf-8", newline="\n")
    assert FILE.read_text(encoding="utf-8") == fresh, "run this test with UPDATE_DEMO=1"
