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
import pathlib
import re
import sys
import urllib.error
import urllib.request

SCHEMA = pathlib.Path(__file__).resolve().parent.parent / "dashboard" / "run.schema.json"


def schema_errors(schema: dict, value, path: str = "$") -> list[str]:
    """The JSON Schema keywords run.schema.json uses (dashboard/lib.js has the same function)."""
    kinds = {"object": dict, "array": list, "string": str, "boolean": bool}
    t = schema.get("type")
    if t == "integer":
        if not isinstance(value, int) or isinstance(value, bool):
            return [f"{path}: expected integer"]
    elif t and not isinstance(value, kinds[t]):
        return [f"{path}: expected {t}"]
    errs = []
    if "const" in schema and value != schema["const"]:
        errs.append(f"{path}: must be {schema['const']!r}")
    if "enum" in schema and value not in schema["enum"]:
        errs.append(f"{path}: must be one of {', '.join(map(str, schema['enum']))}")
    if "pattern" in schema and isinstance(value, str) and not re.search(schema["pattern"], value):
        errs.append(f"{path}: does not match {schema['pattern']}")
    if isinstance(value, dict):
        errs += [f"{path}.{k}: missing" for k in schema.get("required", []) if k not in value]
        for k, sub in schema.get("properties", {}).items():
            if k in value:
                errs += schema_errors(sub, value[k], f"{path}.{k}")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            errs.append(f"{path}: needs at least {schema['minItems']}")
        if "items" in schema:
            for i, v in enumerate(value):
                errs += schema_errors(schema["items"], v, f"{path}[{i}]")
    return errs


def post(base: str, path: str, body: dict) -> dict:
    req = urllib.request.Request(base + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.load(r)


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # emoji on a Windows console with an old code page
        stream.reconfigure(errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("run")
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--times", type=int, default=1, help="replay this many times (models are random)")
    a = ap.parse_args()
    try:
        with open(a.run, encoding="utf-8") as f:
            run = json.load(f)
        if isinstance(run, dict) and isinstance(run.get("zehirr_run"), int) and run["zehirr_run"] > 1:
            print("this run file was made by a newer zehirr; update this copy to replay it", file=sys.stderr)
            return 2
        errors = schema_errors(json.loads(SCHEMA.read_text(encoding="utf-8")), run)
    except (OSError, ValueError) as exc:
        errors = [str(exc)]
    if errors:
        print("not a zehirr run file:\n  " + "\n  ".join(errors[:5]), file=sys.stderr)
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
    except urllib.error.HTTPError as exc:
        print(f"lab error: HTTP {exc.code}: {exc.read().decode('utf-8', 'replace')[:300]}", file=sys.stderr)
        return 2
    except (urllib.error.URLError, KeyError) as exc:
        print(f"lab error: {exc}", file=sys.stderr)
        return 2
    print(f"captured {wins}/{a.times}")
    return 0 if wins else 1


if __name__ == "__main__":
    sys.exit(main())
