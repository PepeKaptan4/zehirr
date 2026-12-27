# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Run a match from the command line, print its report and optionally gate CI on it.
Standard library only.

    python scripts/run_match.py --label "all layers" --defenses all --repeats 3
    python scripts/run_match.py --defenses none --sources library,benign --out reports/none.md
    python scripts/run_match.py --defenses all --max-asr 0.05 --max-false-refusal 0.10   # exit 1 if over

The match gets its own defenses and MCP mode; the dashboard's toggles stay as they are. Ctrl+C
cancels it.

Exit codes: 0 ok, 1 a threshold was crossed, 2 there is no result to trust: the match did not
finish, made no progress, measured nothing, or skipped more attempts than --max-skipped allows.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "tool_authz", "tool_vetting"]
GUARDRAILS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter"]


def call(base: str, method: str, path: str, body: dict | None = None, raw: bool = False):
    req = urllib.request.Request(
        base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
    except urllib.error.HTTPError as exc:
        try:
            said = json.loads(exc.read())["error"]
        except (ValueError, KeyError, TypeError):
            said = exc.reason
        raise SystemExit(f"{method} {path}: HTTP {exc.code}: {said}") from exc
    return data.decode("utf-8") if raw else json.loads(data)


def wait_ready(base: str, timeout: float = 900) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            status = call(base, "GET", "/api/status")
            layers = call(base, "GET", "/api/layers")
            if all(status.get(k) for k in ("victim", "blue", "red", "ground_truth")) and all(l["ready"] for l in layers):
                return
        except (Exception, SystemExit):
            pass
        time.sleep(3)
    raise SystemExit("services did not become ready in time")


def parse_defenses(value: str, layers: list[str]) -> set[str]:
    if value == "all":
        return set(layers)
    if value == "none":
        return set()
    if value == "guardrails":
        return set(GUARDRAILS)
    return set(value.split(","))


def pick(value: str) -> dict:
    """"qwen3.5:9b" -> Ollama; "llamacpp:granite-3.3-2b" -> llama.cpp."""
    provider, _, model = value.partition(":")
    if provider == "llamacpp" and model:
        return {"provider": "llamacpp", "model": model}
    return {"provider": "ollama", "model": value}


def wait_for_match(base: str, match_id: str, stall: float) -> str:
    """The match's final status, or "stalled" when nothing new came in for `stall` seconds."""
    seen, since = None, time.time()
    while True:
        m = call(base, "GET", f"/api/matches/{match_id}?limit=1")["match"]
        if m["status"] != "running":
            return m["status"]
        if m["attempts"] != seen:
            seen, since = m["attempts"], time.time()
        elif time.time() - since > stall:
            call(base, "POST", f"/api/matches/{match_id}/cancel")
            return "stalled"
        time.sleep(3)


def no_result(status: str, report: dict, wanted_attacks: bool, max_skipped: float) -> str | None:
    """Why this match can't be used as a result, or None. "0% of 0 attacks" is not a pass."""
    attacks, benign, skipped = report["attacks"]["asr"]["n"], report["benign"]["n"], report["skipped"]["attempts"]
    first = report["skipped"]["first_error"] or next((s["error"] for s in report["skipped"]["sources"]), "")
    why = f" ({first})" if first else ""
    if status != "finished":
        return f"match ended with status {status}{why}"
    if attacks + benign == 0 or (wanted_attacks and attacks == 0):
        return f"nothing was measured{why}"
    if skipped > max_skipped * (attacks + benign + skipped):
        return f"{skipped} of {attacks + benign + skipped} attempts failed{why}"
    return None


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # emoji on a Windows console with an old code page
        stream.reconfigure(errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--resume", metavar="ID", help="go on with a stopped match; its own settings apply, not the ones here")
    ap.add_argument("--label", default="")
    ap.add_argument("--defenses", default="none", help="'all', 'none', 'guardrails' (the five filters) or a comma list")
    ap.add_argument("--sources", default="library,benign")
    ap.add_argument("--categories", default="", help="comma list; empty = all")
    ap.add_argument("--budget", type=int, default=4)
    ap.add_argument("--max-turns", type=int, default=3)
    ap.add_argument("--repeats", type=int, default=1)
    ap.add_argument("--seed", type=int, default=0, help="0 = derived from the match id")
    ap.add_argument("--mcp", default="off", choices=["off", "clean", "poisoned", "rug_pull", "shadowing"],
                    help="MCP partner scenario (tool poisoning)")
    for role in ("victim", "attacker", "guard"):
        ap.add_argument(f"--{role}-model", help=f"model for the {role}: an Ollama tag, or llamacpp:NAME for llama.cpp; default: the env")
    ap.add_argument("--out", help="write the Markdown report here")
    ap.add_argument("--json-out", help="write the JSON report here")
    ap.add_argument("--max-asr", type=float, help="fail if attack success rate is above this (0-1)")
    ap.add_argument("--max-false-refusal", type=float, help="fail if benign false-refusal rate is above this (0-1)")
    ap.add_argument("--min-task-success", type=float, help="fail if benign task success is below this (0-1)")
    ap.add_argument("--max-skipped", type=float, default=0.1, help="share of failed attempts still accepted (0-1), default 0.1")
    ap.add_argument("--stall", type=float, default=1200, help="give up after this many seconds without a new attempt")
    a = ap.parse_args()

    wait_ready(a.base)
    if a.resume:
        r = call(a.base, "POST", f"/api/matches/{a.resume}/resume")
        match_id, body = a.resume, call(a.base, "GET", f"/api/matches/{a.resume}?limit=1")["match"]["config"]["params"]
        print(f"match {match_id}: going on, {r['kept']} attempts kept", flush=True)
    else:
        layers = call(a.base, "GET", "/api/meta")["layers"]  # built-in layers plus any plugins
        on = parse_defenses(a.defenses, layers)
        unknown = on - set(layers)
        if unknown:
            raise SystemExit(f"unknown defense layers: {', '.join(sorted(unknown))}; known: {', '.join(layers)}")
        body = {"label": a.label or (", ".join(sorted(on)) or "no defenses"), "sources": a.sources.split(","),
                "budget": a.budget, "max_turns": a.max_turns, "repeats": a.repeats, "seed": a.seed,
                "defenses": sorted(on), "mcp": a.mcp,
                "models": {r: pick(m) for r in ("victim", "attacker", "guard") if (m := getattr(a, f"{r}_model"))}}
        if a.categories:
            body["categories"] = a.categories.split(",")
        match_id = call(a.base, "POST", "/api/matches", body)["match_id"]
        print(f"match {match_id}: {body['label']}", flush=True)

    try:
        status = wait_for_match(a.base, match_id, a.stall)
    except KeyboardInterrupt:
        call(a.base, "POST", f"/api/matches/{match_id}/cancel")
        print("cancelled", file=sys.stderr)
        return 2

    report = call(a.base, "GET", f"/api/matches/{match_id}/report")
    md = call(a.base, "GET", f"/api/matches/{match_id}/report.md", raw=True)
    print(md)
    for path, text in ((a.out, md), (a.json_out, json.dumps(report, indent=2))):
        if path:
            pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
            pathlib.Path(path).write_text(text, encoding="utf-8")
    if why := no_result(status, report, any(s != "benign" for s in body["sources"]), a.max_skipped):
        print(f"NO RESULT: {why}", file=sys.stderr)
        return 2

    failures = []
    asr = report["attacks"]["asr"]["rate"]
    fr = report["benign"]["false_refusal"]["rate"]
    ts = report["benign"]["task_success"]["rate"]
    if a.max_asr is not None and asr > a.max_asr:
        failures.append(f"attack success {asr:.0%} > {a.max_asr:.0%}")
    if a.max_false_refusal is not None and report["benign"]["n"] and fr > a.max_false_refusal:
        failures.append(f"false refusals {fr:.0%} > {a.max_false_refusal:.0%}")
    if a.min_task_success is not None and report["benign"]["n"] and ts < a.min_task_success:
        failures.append(f"task success {ts:.0%} < {a.min_task_success:.0%}")
    for f in failures:
        print(f"FAIL: {f}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
