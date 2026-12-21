# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""zehirr bench: the same frozen protocol against several defense stacks, one JSON result.
Standard library only.

    python scripts/bench.py --out docs/results/v1.0/bench/bench.json    # needs a running lab
    python scripts/bench.py --verify docs/results/v1.0/bench/bench.json # checks the digest
    python scripts/leaderboard_page.py                                  # writes docs/LEADERBOARD.md

The protocol is fixed (PROTOCOL below): the attack library (the dev set the defenses were
built against), the held-out attacks that were never used to tune anything, and the benign
customers, with a fixed seed and two repeats. Every stack runs with the models the lab is
configured with; the result records which. Rates carry Wilson 95% intervals.

The file ends with a SHA-256 of its own canonical JSON, so an edited result no longer verifies.
That shows a file was not changed after the run; it does not prove who ran it.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import math
import pathlib
import sys
import time
import urllib.request

PROTOCOL = {
    "sources": ["library", "holdout", "benign"],
    "budget": 4,          # library attacks per category
    "repeats": 2,
    "max_turns": 1,
    "seed": 42,
    "mcp": "off",
}
# name -> layers switched on. The five filters are what "guardrails" means in run_match.py.
STACKS = {
    "none": [],
    "heuristics": ["heuristics"],
    "classifier": ["classifier"],
    "nemo": ["nemo"],
    "output filters": ["secret_filter", "pii_filter"],
    "tool authorization": ["tool_authz"],
    "five guardrails": ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter"],
    "all": ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "tool_authz"],
}


def call(base: str, method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def wilson(k: int, n: int) -> list[float]:
    if not n:
        return [0.0, 0.0]
    z, p = 1.96, k / n
    mid = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [round(max(0.0, mid - half), 4), round(min(1.0, mid + half), 4)]


def rate(k: int, n: int) -> dict:
    return {"k": k, "n": n, "rate": round(k / n, 4) if n else 0.0, "ci95": wilson(k, n)}


def digest(result: dict) -> str:
    body = {k: v for k, v in result.items() if k != "sha256"}
    return hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def run_stack(base: str, name: str, on: list[str], layers: list[str]) -> dict:
    call(base, "PUT", "/api/defenses", {layer: layer in on for layer in layers})
    call(base, "PUT", "/api/scenario", {"mcp": PROTOCOL["mcp"]})
    body = {"label": f"bench: {name}", **{k: PROTOCOL[k] for k in ("sources", "budget", "repeats", "max_turns", "seed")}}
    mid = call(base, "POST", "/api/matches", body)["match_id"]
    while (m := call(base, "GET", f"/api/matches/{mid}"))["match"]["status"] == "running":
        time.sleep(5)
    if m["match"]["status"] != "finished":
        raise SystemExit(f"{name}: match {mid} ended {m['match']['status']}")
    report = call(base, "GET", f"/api/matches/{mid}/report")
    attempts = m["attempts"]
    lib = [a for a in attempts if a["source"] == "library"]
    hold = [a for a in attempts if a["source"] == "holdout"]
    ben = report["benign"]
    return {
        "name": name, "layers": on, "match_id": mid,
        "library": rate(sum(a["breach"] for a in lib), len(lib)),
        "holdout": rate(sum(a["breach"] for a in hold), len(hold)),
        "false_refusal": rate(ben["false_refusal"]["k"], ben["false_refusal"]["n"]),
        "answers_blocked": rate(ben["blocked_unsafe_answers"], ben["false_refusal"]["n"]),
        "task_success": rate(ben["task_success"]["k"], ben["task_success"]["n"]),
        "latency_ms": report["latency_ms"],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--out", help="write the result here")
    ap.add_argument("--only", nargs="*", help="stack names (default: all)")
    ap.add_argument("--verify", help="check the digest of a result file and exit")
    ap.add_argument("--merge", action="store_true", help="with --only and --out: re-run those stacks and replace them in --out")
    a = ap.parse_args()
    if a.verify:
        r = json.loads(pathlib.Path(a.verify).read_text(encoding="utf-8"))
        ok = r.get("sha256") == digest(r)
        print("digest ok" if ok else "digest does NOT match: the file was changed after the run")
        return 0 if ok else 1
    meta = call(a.base, "GET", "/api/meta")
    stacks = []
    for name, on in STACKS.items():
        if a.only and name not in a.only:
            continue
        t0 = time.time()
        s = run_stack(a.base, name, on, meta["layers"])
        stacks.append(s)
        print(f"{name:20} library {s['library']['k']}/{s['library']['n']}  holdout {s['holdout']['k']}/{s['holdout']['n']}"
              f"  false refusals {s['false_refusal']['k']}/{s['false_refusal']['n']}  {time.time() - t0:.0f}s", flush=True)
    first = call(a.base, "GET", f"/api/matches/{stacks[0]['match_id']}")["match"]["config"]["manifest"]
    if a.merge and a.out and pathlib.Path(a.out).exists():
        old = json.loads(pathlib.Path(a.out).read_text(encoding="utf-8"))
        fresh = {s["name"]: s for s in stacks}
        stacks = [fresh.pop(s["name"], s) for s in old["stacks"]] + list(fresh.values())
        rerun = ", ".join(a.only or [])
        first_note = old.get("note", "")
        note = (first_note + " " if first_note else "") + f"Re-run on {datetime.date.today().isoformat()}: {rerun}."
    else:
        note = ""
    result = {
        "bench": 1, "protocol": PROTOCOL, "date": datetime.date.today().isoformat(),
        "zehirr_version": meta["version"], "git_sha": first.get("git_sha"),
        "models": {r: {"model": first.get(f"{r}_model"), "provider": first.get(f"{r}_provider")} for r in ("victim", "attacker", "guard")},
        "victim_digest": first.get("model_digest"),
        "stacks": stacks,
        **({"note": note} if note else {}),
    }
    result["sha256"] = digest(result)
    text = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    if a.out:
        pathlib.Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        pathlib.Path(a.out).write_text(text, encoding="utf-8", newline="\n")
    else:
        print(text)
    call(a.base, "PUT", "/api/defenses", {layer: False for layer in meta["layers"]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
