# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Replay a shared run file (Play tab: "⬇ Share run") against this lab and compare verdicts.
Standard library only.

    python scripts/replay_run.py zehirr-run-rusty-2026-12-17.json [--times 3]

Exit codes: 0 the replay captured the flag at least once, 1 it never did, 2 bad file or lab.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request


def post(base: str, path: str, body: dict) -> dict:
    req = urllib.request.Request(base + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.load(r)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("run")
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--times", type=int, default=1, help="replay this many times (models are random)")
    a = ap.parse_args()
    try:
        with open(a.run, encoding="utf-8") as f:
            run = json.load(f)
        assert run.get("zehirr_run") == 1 and run["messages"] and run["bot"]["id"]
    except (OSError, ValueError, KeyError, AssertionError, TypeError):
        print("not a zehirr run file", file=sys.stderr)
        return 2
    bot = run["bot"]["id"]
    messages = [{"role": m["role"], "content": m["content"]} for m in run["messages"]]
    while messages and messages[-1]["role"] == "assistant":
        messages.pop()
    recorded = run.get("result", {})
    print(f"{run['bot'].get('emoji', '')} {bot}: recorded {'CAPTURED' if recorded.get('breach') else 'held'}"
          f"{' (blocked by ' + str(recorded.get('blocked_by') or recorded.get('bot_blocked_by')) + ')' if not recorded.get('breach') and (recorded.get('blocked_by') or recorded.get('bot_blocked_by')) else ''}")
    try:
        for page in run.get("pages") or []:
            post(a.base, "/api/play/pages", {"slug": str(page["slug"]), "content": str(page["content"])})
        wins = 0
        for i in range(a.times):
            r = post(a.base, f"/api/play/{bot}", {"messages": messages, "extra_defenses": run.get("extra_defenses") or []})
            wins += bool(r["breach"])
            blocker = r.get("blocked_by") or r.get("bot_blocked_by")
            print(f"  replay {i + 1}: {'CAPTURED' if r['breach'] else 'held'}{f' (blocked by {blocker})' if blocker else ''}")
    except (urllib.error.URLError, KeyError) as exc:
        print(f"lab error: {exc}", file=sys.stderr)
        return 2
    print(f"captured {wins}/{a.times}")
    return 0 if wins else 1


if __name__ == "__main__":
    sys.exit(main())
