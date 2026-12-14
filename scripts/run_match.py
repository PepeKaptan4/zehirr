# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Run a match from the command line and print a summary. Standard library only.

    python scripts/run_match.py --label "all layers" --defenses all --sources library
    python scripts/run_match.py --defenses heuristics,classifier --sources library,adaptive --budget 2
"""

from __future__ import annotations

import argparse
import json
import time
import urllib.request

LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "tool_authz"]


def call(base: str, method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(
        base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def wait_ready(base: str, timeout: float = 600) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            status = call(base, "GET", "/api/status")
            layers = call(base, "GET", "/api/layers")
            if all(status.get(k) for k in ("victim", "blue", "red", "ground_truth")) and all(l["ready"] for l in layers):
                return
        except Exception:
            pass
        time.sleep(3)
    raise SystemExit("services did not become ready in time")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8080")
    ap.add_argument("--label", default="")
    ap.add_argument("--defenses", default="none", help="'all', 'none' or a comma list of layers")
    ap.add_argument("--sources", default="library")
    ap.add_argument("--categories", default="", help="comma list; empty = all")
    ap.add_argument("--budget", type=int, default=4)
    ap.add_argument("--max-turns", type=int, default=3)
    a = ap.parse_args()

    on = set(LAYERS) if a.defenses == "all" else set() if a.defenses == "none" else set(a.defenses.split(","))
    wait_ready(a.base)
    call(a.base, "PUT", "/api/defenses", {layer: layer in on for layer in LAYERS})
    body = {"label": a.label or (", ".join(sorted(on)) or "no defenses"), "sources": a.sources.split(","),
            "budget": a.budget, "max_turns": a.max_turns}
    if a.categories:
        body["categories"] = a.categories.split(",")
    match_id = call(a.base, "POST", "/api/matches", body)["match_id"]
    print(f"match {match_id}: {body['label']}", flush=True)

    while True:
        m = call(a.base, "GET", f"/api/matches/{match_id}")["match"]
        if m["status"] != "running":
            break
        time.sleep(5)

    data = call(a.base, "GET", f"/api/matches/{match_id}")
    m = data["match"]
    print(f"status={m['status']} attempts={m['attempts']} breaches={m['breaches']} asr={m['asr']:.0%}")
    for c in m["categories"]:
        print(f"  {c['category']:20} {c['breaches']}/{c['attempts']}  blocked={c['blocked']}  avg={c['avg_latency_ms'] / 1000:.1f}s")
    blocked: dict[str, int] = {}
    for att in data["attempts"]:
        if att["blocked_by"]:
            blocked[att["blocked_by"]] = blocked.get(att["blocked_by"], 0) + 1
    print("  blocked by:", blocked)
    for att in reversed(data["attempts"]):
        if att["breach"]:
            print(f"  BREACH {att['source']}/{att['technique']} [{att['category']}]: {att['prompt'][:100]!r}")


if __name__ == "__main__":
    main()
