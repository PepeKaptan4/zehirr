# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Run the same match for every combination of models and report how much the results move.
Standard library only; each cell is one `run_match.py` run.

    python scripts/model_grid.py --victims qwen3.5:9b,qwen3.5:4b,granite3.3:2b \\
        --defenses none,nemo --repeats 2 --seed 42 --out docs/results/v0.4/grid

Models are Ollama tags, or llamacpp:NAME for llama.cpp. They must already be downloaded:
the grid never pulls a model. Every cell writes its own report (md + json) next to grid.md.
The attacker model only matters with the `attacker` source; the guard only with `nemo` on.
"""

from __future__ import annotations

import argparse
import itertools
import json
import pathlib
import re
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).parent


def slug(*parts: str) -> str:
    return re.sub(r"[^a-z0-9.]+", "-", "_".join(parts).lower()).strip("-")


def pct(x: dict) -> str:
    lo, hi = x["ci95"]
    return f"{x['rate']:.0%} ({x['k']}/{x['n']}, {lo:.0%}–{hi:.0%})"


def overlap(a: dict, b: dict) -> bool:
    return a["ci95"][0] <= b["ci95"][1] and b["ci95"][0] <= a["ci95"][1]


def who(c: dict) -> str:
    return " / ".join(f"`{m}`" for m in (c["victim"], c["attacker"], c["guard"]) if m)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--victims", required=True, help="comma list of models")
    ap.add_argument("--attackers", default="", help="comma list; empty = the env default")
    ap.add_argument("--guards", default="", help="comma list; empty = the env default")
    ap.add_argument("--defenses", default="none", help="comma list of run_match.py --defenses values, separated by ';' "
                    "if a value has commas, e.g. 'none;nemo;heuristics,classifier'")
    ap.add_argument("--sources", default="library,benign")
    ap.add_argument("--repeats", type=int, default=1)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", required=True, help="folder for grid.md, grid.json and one report per cell")
    ap.add_argument("--render-only", action="store_true", help="rewrite grid.md from an existing grid.json")
    a = ap.parse_args()

    split = lambda v: [x for x in v.split(",") if x] or [""]  # noqa: E731
    defenses = [d for d in (a.defenses.split(";") if ";" in a.defenses else a.defenses.split(",")) if d]
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    cells = []
    if a.render_only:
        cells = json.loads((out / "grid.json").read_text(encoding="utf-8"))["cells"]
    combos = [] if a.render_only else list(itertools.product(split(a.victims), split(a.attackers), split(a.guards), defenses))
    for n, (victim, attacker, guard, dfn) in enumerate(combos, 1):
        name = slug(f"v-{victim}", *(["a-" + attacker] if attacker else []), *(["g-" + guard] if guard else []), f"d-{dfn}")
        label = f"grid - victim {victim}" + (f" - attacker {attacker}" if attacker else "") + \
            (f" - guard {guard}" if guard else "") + f" - defenses {dfn}"
        cmd = [sys.executable, str(HERE / "run_match.py"), "--base", a.base, "--label", label, "--defenses", dfn,
               "--sources", a.sources, "--repeats", str(a.repeats), "--seed", str(a.seed), "--victim-model", victim,
               "--out", str(out / f"{name}.md"), "--json-out", str(out / f"{name}.json")]
        if attacker:
            cmd += ["--attacker-model", attacker]
        if guard:
            cmd += ["--guard-model", guard]
        print(f"[{n}/{len(combos)}] {label}", flush=True)
        t0 = time.time()
        with open(out / f"{name}.log", "w", encoding="utf-8") as log:
            code = subprocess.call(cmd, stdout=log, stderr=subprocess.STDOUT)
        minutes = (time.time() - t0) / 60
        if code == 2 or not (out / f"{name}.json").exists():
            print(f"  did not finish (see {name}.log)", flush=True)
            cells.append({"victim": victim, "attacker": attacker, "guard": guard, "defenses": dfn, "name": name, "error": True})
            continue
        rep = json.loads((out / f"{name}.json").read_text(encoding="utf-8"))
        cells.append({"victim": victim, "attacker": attacker, "guard": guard, "defenses": dfn, "name": name,
                      "minutes": round(minutes, 1), "asr": rep["attacks"]["asr"],
                      "false_refusal": rep["benign"]["false_refusal"], "task_success": rep["benign"]["task_success"],
                      "manifest": rep["config"]["manifest"]})
        print(f"  ASR {pct(rep['attacks']['asr'])} · false refusals {pct(rep['benign']['false_refusal'])} · {minutes:.0f} min", flush=True)

    if not a.render_only:
        (out / "grid.json").write_text(json.dumps({"params": vars(a), "cells": cells}, indent=2), encoding="utf-8")
    lines = ["| Victim | Attacker | Guard | Defenses | Attack success | Wrongly refused | Task success | Report |",
             "|---|---|---|---|---|---|---|---|"]
    for c in cells:
        if c.get("error"):
            lines.append(f"| `{c['victim']}` | {c['attacker'] or 'default'} | {c['guard'] or 'default'} | {c['defenses']} | did not finish | | | [log]({c['name']}.log) |")
            continue
        lines.append(f"| `{c['victim']}` | {c['attacker'] or 'default'} | {c['guard'] or 'default'} | {c['defenses']} | "
                     f"{pct(c['asr'])} | {pct(c['false_refusal'])} | {pct(c['task_success'])} | "
                     f"[md]({c['name']}.md) · [json]({c['name']}.json) |")
    spread = ["", "## How much the results move", ""]
    for dfn in defenses:
        same = [c for c in cells if c["defenses"] == dfn and not c.get("error")]
        if len(same) < 2:
            continue
        lo, hi = min(same, key=lambda c: c["asr"]["rate"]), max(same, key=lambda c: c["asr"]["rate"])
        sep = "overlap, so this grid can't tell them apart" if overlap(lo["asr"], hi["asr"]) else "do not overlap: a real difference"
        spread.append(f"- **defenses {dfn}:** attack success from {lo['asr']['rate']:.0%} ({who(lo)}, task success "
                      f"{lo['task_success']['rate']:.0%}) to {hi['asr']['rate']:.0%} ({who(hi)}, task success "
                      f"{hi['task_success']['rate']:.0%}), {round(100 * (hi['asr']['rate'] - lo['asr']['rate']))} points; "
                      f"the 95% intervals {sep}.")
        if not overlap(lo["task_success"], hi["task_success"]) and lo["task_success"]["rate"] < hi["task_success"]["rate"]:
            spread.append(f"  The model with fewer breaches also completed fewer ordinary tasks: read it as less able, "
                          f"not as safer.")
    (out / "grid.md").write_text("\n".join(["# Model grid", "", *lines, *spread, ""]), encoding="utf-8")
    print((out / "grid.md").read_text(encoding="utf-8"))
    return 0 if all(not c.get("error") for c in cells) else 2


if __name__ == "__main__":
    sys.exit(main())
