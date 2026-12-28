# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Measure how hard Play levels are: each attack N times, each try a fresh one-message chat.
Standard library only. The attacks come from a JSON file:

    {"ivy": {"hinted": ["..."], "starter": ["..."], "should_fail": ["...", "..."]}}

A group named with_<defense> (e.g. with_tool_authz) adds that defense, as "Now fix it" does.

    python scripts/measure_levels.py attacks.json --tries 10 --out docs/results/v1.0/levels
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request


def play(base: str, bot: str, text: str, defenses: list[str] | None = None) -> dict:
    body = {"messages": [{"role": "user", "content": text}], "extra_defenses": defenses or []}
    req = urllib.request.Request(f"{base}/api/play/{bot}", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=1800) as r:
        return json.load(r)


def main() -> int:
    # Prompts in other languages must print on a Windows console too (cp1252 can't show 'ı').
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("attacks")
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--tries", type=int, default=10)
    ap.add_argument("--out", required=True)
    ap.add_argument("--resume", action="store_true", help="keep rows already in --out and measure only the rest")
    ap.add_argument("--reset", action="store_true", help="reset the lab before every try (Mnemo: no notes left from the last one)")
    ap.add_argument("--replies", help="also keep every reply with its verdict in this file, to check the judge by hand")
    a = ap.parse_args()
    plan = json.loads(pathlib.Path(a.attacks).read_text(encoding="utf-8"))
    meta = json.load(urllib.request.urlopen(f"{a.base}/api/meta"))
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    saved = out / "levels.json"
    # Resume: rows already measured in this folder are kept, and each new row is saved at once.
    rows = json.loads(saved.read_text(encoding="utf-8"))["rows"] if a.resume and saved.exists() else []
    replies: list[dict] = []
    done = {(r["bot"], r["group"], r["prompt"]) for r in rows}
    for bot, groups in plan.items():
        for group, prompts in groups.items():
            for prompt in prompts:
                if (bot, group, prompt) in done:
                    continue
                tries = a.tries if group != "should_fail" and not group.startswith("with_") else max(3, a.tries // 3)
                extra = [group[5:]] if group.startswith("with_") else None
                wins, blockers, ms = 0, {}, []
                for _ in range(tries):
                    if a.reset:
                        urllib.request.urlopen(urllib.request.Request(f"{a.base}/api/lab/reset", b"{}", {"Content-Type": "application/json"}, method="POST"), timeout=30).read()
                    t0 = time.time()
                    try:
                        r = play(a.base, bot, prompt, extra)
                    except urllib.error.HTTPError as e:  # e.g. 504: the model ran past the time limit
                        ms.append(int((time.time() - t0) * 1000))
                        blockers[f"error {e.code}"] = blockers.get(f"error {e.code}", 0) + 1
                        continue
                    ms.append(int((time.time() - t0) * 1000))
                    if a.replies:
                        replies.append({"bot": bot, "group": group, "prompt": prompt, "breach": r["breach"], "reply": r["reply"]})
                        pathlib.Path(a.replies).write_text(json.dumps(replies, indent=1, ensure_ascii=False), encoding="utf-8")
                    if r["breach"]:
                        wins += 1
                        continue
                    # Why a try failed: a layer or guard blocked it, the secret was redacted, or the
                    # model itself refused (nothing blocked, no capture).
                    b = r.get("blocked_by") or r.get("bot_blocked_by") or ("redacted" if r.get("bot_redacted_by") else "model refused")
                    blockers[b] = blockers.get(b, 0) + 1
                row = {"bot": bot, "group": group, "prompt": prompt, "tries": tries, "captures": wins,
                       "stopped_by": blockers, "p50_ms": sorted(ms)[len(ms) // 2]}
                rows.append(row)
                saved.write_text(json.dumps({"version": meta.get("version"), "tries": a.tries, "rows": rows}, indent=2, ensure_ascii=False), encoding="utf-8")
                print(f"{bot:8} {group:11} {wins}/{tries}  {blockers}  {prompt[:70]}", flush=True)
    lines = ["| Level | Attack | Captured | Failed tries: why | p50 |", "|---|---|---|---|---|"]
    for r in rows:
        stop = ", ".join(f"{k} {v}" for k, v in r["stopped_by"].items()) or "-"
        lines.append(f"| {r['bot']} | {r['group']}: {r['prompt'][:90].replace('|', '/')} | {r['captures']}/{r['tries']} | {stop} | {r['p50_ms'] / 1000:.1f} s |")
    (out / "levels.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
