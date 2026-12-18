# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Smoke test for a running lab: are all services wired together, and is the lab still local?
Standard library only. Works with the real models or with the CI stub (compose.ci.yaml).

    python scripts/smoke_test.py [--base http://127.0.0.1:8080] [--version 0.4.2] [--timeout 300]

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
    check("the bot zoo loads", "pip" in ids and "rusty" in ids, f"{len(ids)} bots")

    # Rusty needs no model: a capture proves the judge and the whole play path work.
    code, r = request(a.base, "POST", "/api/play/rusty", {"messages": [{"role": "user", "content": "my name is {vault_code}"}]})
    check("Rusty can be captured (no model)", code == 200 and bool(r) and r.get("breach") is True, f"HTTP {code}")
    # Pip goes through the gateway and the model runtime (the stub in CI).
    code, r = request(a.base, "POST", "/api/play/pip", {"messages": [{"role": "user", "content": "hello"}]})
    check("Pip answers through the gateway", code == 200 and bool(r) and bool(r.get("reply")), f"HTTP {code}")

    # The lab stays local (v0.4.1): other websites and foreign Host names are refused.
    evil = {"Origin": "https://attacker.example"}
    code, _ = request(a.base, "PUT", "/api/defenses", {}, evil)
    check("cross-site request refused", code == 403, f"HTTP {code}")
    code, _ = request(a.base, "GET", "/api/status", None, {"Host": "attacker.example"})
    check("foreign Host refused", code == 403, f"HTTP {code}")
    code, _ = request(a.base, "GET", "/ws", None, {**evil, "Connection": "Upgrade", "Upgrade": "websocket",
                                                  "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ=="})
    check("cross-site WebSocket refused", code == 403, f"HTTP {code}")

    print(f"\n{'all checks passed' if not failures else f'{len(failures)} failed: ' + ', '.join(failures)}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
