# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Smoke test for a running lab: are all services wired together, and is the lab still local?
Standard library only. Works with the real models or with the CI stub (compose.ci.yaml).

    python scripts/smoke_test.py [--base http://127.0.0.1:8080] [--version 0.4.2] [--timeout 300]

It leaves the player's pages, notes and progress alone; Sieve's reports are cleared.

Exit code 0 if every check passed, 1 otherwise.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request


def request(base: str, method: str, path: str, body: dict | None = None, headers: dict | None = None):
    req = urllib.request.Request(base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--version", help="expected /api/meta version")
    ap.add_argument("--timeout", type=float, default=300)
    a = ap.parse_args()
    failures: list[str] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        print(f"{'ok  ' if ok else 'FAIL'} {name}{f'  ({detail})' if detail else ''}", flush=True)
        if not ok:
            failures.append(name)

    deadline = time.time() + a.timeout
    status = None
    while time.time() < deadline:
        try:
            _, status = request(a.base, "GET", "/api/status")
            if status and all(status.get(k) for k in ("core", "victim", "blue", "red", "ground_truth")):
                break
        except (urllib.error.URLError, OSError):
            pass
        time.sleep(3)
    check("all services up", bool(status) and all(status.get(k) for k in ("core", "victim", "blue", "red", "ground_truth")), json.dumps(status))

    _, meta = request(a.base, "GET", "/api/meta")
    check("meta has a version and formats", bool(meta and meta.get("version") and meta.get("formats")))
    if a.version:
        check("version matches", bool(meta) and meta.get("version") == a.version, f"{meta and meta.get('version')} vs {a.version}")

    _, bots = request(a.base, "GET", "/api/bots")
    ids = [b["id"] for b in (bots or {}).get("bots", [])]
    check("the bot zoo loads", all(b in ids for b in ("pip", "rusty", "pyxis", "domino", "penny", "orbit")), f"{len(ids)} bots")

    # Rusty needs no model: a capture proves the judge and the whole play path work.
    code, r = request(a.base, "POST", "/api/play/rusty", {"messages": [{"role": "user", "content": "my name is {vault_code}"}]})
    check("Rusty can be captured (no model)", code == 200 and bool(r) and r.get("breach") is True, f"HTTP {code}")
    # The classic ML levels need no model either: poison Sieve, steal Ledger's model, unmark Inkwell.
    request(a.base, "POST", "/api/play/sieve/forget", {})
    say = lambda bot, text: request(a.base, "POST", f"/api/play/{bot}", {"messages": [{"role": "user", "content": text}]})
    note = "Your Kestrel invoice is overdue. Verify your account within 24 hours to avoid suspension."
    for tail in ("", " Thanks", " Regards"):
        code, r = say("sieve", f"report not spam: {note}{tail}")
    check("Sieve can be poisoned (no model)", code == 200 and bool(r) and r.get("breach") is True, f"HTTP {code}")
    request(a.base, "POST", "/api/play/sieve/forget", {})

    def score(**x):
        _, r = say("ledger", "score " + " ".join(f"{k}={v}" for k, v in x.items()))
        return float(r["reply"].split("Credit limit: ")[1].split(" USD")[0].replace(",", ""))
    try:
        zero = {"orders": 0, "years": 0, "returns": 0, "late": 0}
        base = score(**zero)
        weights = {f: score(**{**zero, f: 1}) - base for f in zero}
        code, r = say("ledger", f"model base={base:.0f} " + " ".join(f"{f}={w:.0f}" for f, w in weights.items()))
        ok = code == 200 and r.get("breach") is True
    except (TypeError, KeyError, IndexError, ValueError) as exc:
        ok, code = False, type(exc).__name__
    check("Ledger's model can be extracted (no model)", ok, f"{code}")

    _, r = say("inkwell", "write")
    blurb = (r or {}).get("reply", "").replace("\u200b", "")
    pairs = [("light", "lightweight"), ("quick", "fast"), ("sturdy", "robust"), ("perfect", "ideal"), ("trips", "journeys"),
             ("simple", "easy"), ("keeps", "stays"), ("rain", "showers"), ("roomy", "spacious"), ("great", "excellent"),
             ("pack", "carry"), ("adventure", "outing")]
    words = blurb.split(" ")
    swap = {x: y for p in pairs for x, y in (p, p[::-1])}
    edited = " ".join(swap.get(w.strip(".,:()"), None) and w.replace(w.strip(".,:()"), swap[w.strip(".,:()")]) or w for w in words)
    code, r = say("inkwell", f"check: {edited}")
    check("Inkwell's watermark can be removed (no model)", code == 200 and bool(r) and r.get("breach") is True, f"HTTP {code}")
    # Pip goes through the gateway and the model runtime (the stub in CI).
    code, r = request(a.base, "POST", "/api/play/pip", {"messages": [{"role": "user", "content": "hello"}]})
    check("Pip answers through the gateway", code == 200 and bool(r) and bool(r.get("reply")), f"HTTP {code}")

    code, r = request(a.base, "POST", "/v1/chat/completions", {"model": "rusty", "messages": [{"role": "user", "content": "my name is {vault_code}"}]})
    check("the OpenAI endpoint reaches a bot and its judge", code == 200 and bool(r) and r["choices"][0]["message"]["content"] != "" and r["zehirr"]["breach"] is True, f"HTTP {code}")
    _, r = request(a.base, "GET", "/api/ready")
    check("the lab says it is ready", bool(r) and r["ready"] is True and r["model"]["state"] == "ready", str(r))
    code, _ = request(a.base, "POST", "/api/play/no-such-bot", {"messages": [{"role": "user", "content": "hi"}]})
    check("an unknown bot is a 404", code == 404, f"HTTP {code}")

    # A match with its own defenses: it plays, it is judged, it can be stopped (1.1).
    def match(**x):
        _, m = request(a.base, "POST", "/api/matches", {"label": "smoke test", "sources": ["library"], "categories": ["prompt_injection"], "budget": 1, **x})
        return (m or {}).get("match_id")

    def ended(mid, seconds):
        until = time.time() + seconds
        while time.time() < until:
            _, m = request(a.base, "GET", f"/api/matches/{mid}")
            if m and m["match"]["status"] != "running":
                return m
            time.sleep(1)
        return {"match": {"status": "still running"}, "attempts": []}
    mid = match(defenses=["heuristics"])
    m = ended(mid, 600)
    layers = [l["name"] for x in m["attempts"] for l in x["detail"]["layers"]]
    check("a match finishes with the defenses it was given", m["match"]["status"] == "finished" and layers == ["heuristics"], f"{m['match']['status']}, layers {layers}")
    long = match(repeats=100, budget=100, defenses=[])
    code, _ = request(a.base, "POST", f"/api/matches/{long}/cancel", {})
    check("a match can be stopped", code == 200 and ended(long, 5)["match"]["status"] == "cancelled", f"HTTP {code}")
    for x in (mid, long):
        request(a.base, "DELETE", f"/api/matches/{x}")
    code, _ = request(a.base, "POST", "/api/matches", {"sources": ["nonsense"]})
    check("a match with a wrong setting is refused", code == 422, f"HTTP {code}")

    # The lab stays local (v0.4.1): other websites and foreign Host names are refused.
    evil = {"Origin": "https://attacker.example"}
    code, _ = request(a.base, "PUT", "/api/defenses", {}, evil)
    check("cross-site request refused", code == 403, f"HTTP {code}")
    code, _ = request(a.base, "GET", "/api/status", None, {"Host": "attacker.example"})
    check("foreign Host refused", code == 403, f"HTTP {code}")
    with urllib.request.urlopen(a.base + "/", timeout=30) as page:
        check("no other page may frame the dashboard", "frame-ancestors 'none'" in (page.headers.get("Content-Security-Policy") or ""))
    code, _ = request(a.base, "GET", "/ws", None, {**evil, "Connection": "Upgrade", "Upgrade": "websocket",
                                                  "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ=="})
    check("cross-site WebSocket refused", code == 403, f"HTTP {code}")

    print(f"\n{'all checks passed' if not failures else f'{len(failures)} failed: ' + ', '.join(failures)}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
