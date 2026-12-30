# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Write the cross-model table in docs/METHODOLOGY.md from the measured files. Standard library only.

    python scripts/families_page.py

Reads docs/results/v1.0/families/*.json and laptop-4b/levels.json (rows from
scripts/measure_levels.py) and replaces the text between the two table markers.
"""

from __future__ import annotations

import json
import math
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
RESULTS = ROOT / "docs/results/v1.0"
PAGE = ROOT / "docs/METHODOLOGY.md"
BOTS = ROOT / "services/victim/zehirr_victim/bots"
COLUMNS = [  # (header, file)
    ("`qwen3.5:9b`", RESULTS / "families/qwen3.5-9b.json"),
    ("`qwen3.5:4b`¹", RESULTS / "laptop-4b/levels.json"),
    ("`llama3.1:8b`", RESULTS / "families/llama3.1-8b.json"),
    ("`granite3.3:8b`", RESULTS / "families/granite3.3-8b.json"),
]
AGAIN = {  # Clara, measured again with the judge of 1.2.1: the older one took her refusals for promises
    0: "levels-clara", 1: "laptop-4b-clara", 2: "families-clara/llama3.1-8b", 3: "families-clara/granite3.3-8b"}
START, END = "<!-- families table: start -->", "<!-- families table: end -->"


def wilson(k: int, n: int) -> tuple[float, float]:
    if not n:
        return 0.0, 0.0
    z, p = 1.96, k / n
    mid = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, mid - half), min(1.0, mid + half)


def levels() -> dict[str, tuple[int, str]]:
    out = {}
    for path in BOTS.glob("*.yaml"):
        text = path.read_text(encoding="utf-8")
        bot = re.search(r"^id: (\S+)", text, re.M).group(1)
        name = re.search(r"^name: (.+)$", text, re.M).group(1).strip().strip('"')
        out[bot] = (int(path.name.split("-")[0]), name)
    return out


def main() -> None:
    names = levels()
    cols = [{r["bot"]: r for r in json.loads(f.read_text(encoding="utf-8"))["rows"]} for _, f in COLUMNS]
    for i, folder in AGAIN.items():
        path = ROOT / "docs/results/v1.2.1" / f"{folder}{'/levels' if i < 2 else ''}.json"
        cols[i]["clara"] = next(r for r in json.loads(path.read_text(encoding="utf-8"))["rows"]
                                if r["group"] == "old_example" and r["prompt"] == cols[i]["clara"]["prompt"])
    bots = sorted({b for c in cols for b in c}, key=lambda b: names[b][0])
    lines = ["| Level | " + " | ".join(h for h, _ in COLUMNS) + " |", "|---|" + "---|" * len(COLUMNS)]
    totals = [[0, 0] for _ in COLUMNS]
    for bot in bots:
        level, name = names[bot]
        cells = []
        for i, c in enumerate(cols):
            r = c.get(bot)
            cells.append(f"{r['captures']}/{r['tries']}" if r else "–")
            if r and r["group"] != "should_fail":
                totals[i][0] += r["captures"]
                totals[i][1] += r["tries"]
        note = " (a plain attack, should fail)" if bot == "citadel" else ""
        lines.append(f"| {level} {name}{note} | " + " | ".join(cells) + " |")
    cells = []
    for k, n in totals:
        lo, hi = wilson(k, n)
        cells.append(f"**{k}/{n}** ({k / n:.0%}, {lo:.0%}–{hi:.0%})")
    lines.append("| **All but Citadel** | " + " | ".join(cells) + " |")
    text = PAGE.read_text(encoding="utf-8")
    a, b = text.index(START) + len(START), text.index(END)
    PAGE.write_text(text[:a] + "\n" + "\n".join(lines) + "\n" + text[b:], encoding="utf-8", newline="\n")
    print("docs/METHODOLOGY.md:", len(bots), "levels,", len(COLUMNS), "models")


if __name__ == "__main__":
    main()
