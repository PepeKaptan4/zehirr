# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Draw docs/assets/benchmark-{light,dark}.svg from bench/results.json. Standard library only.

    python scripts/benchmark_figure.py [--check]

One row per defense: the share of attacks that still got through, in English (filled) and in Turkish
(open), with the 95% interval of each; on the right, the customers it turned away. The same numbers
stand as a table in docs/BENCHMARK.md.
"""

from __future__ import annotations

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
TITLE = {"heuristics": "Heuristics", "customer_scope": "Customer scope", "classifier": "Injection classifier", "nemo": "NeMo Guardrails",
         "secret_filter": "Secret filter", "pii_filter": "PII filter", "tool_authz": "Tool authorization"}
GROUP = {("heuristics", "classifier", "nemo", "pii_filter"): "Heuristics, classifier, NeMo, PII", ("secret_filter", "tool_authz"): "Secret filter + tool authorization"}
COLORS = {"light": {"bg": "#ffffff", "text": "#16171a", "soft": "#555a62", "line": "#dfe2e7", "red": "#c23638"},
          "dark": {"bg": "#17181b", "text": "#eeeff1", "soft": "#a7abb3", "line": "#33373d", "red": "#ff7c7d"}}
W, ROW, TOP, LEFT, RIGHT = 960, 46, 118, 290, 226
FONT = "font-family=\"system-ui, -apple-system, 'Segoe UI', sans-serif\""


def text(x, y, s, fill, size=15, anchor="start", weight=400) -> str:
    s = s.replace("&", "&amp;").replace("<", "&lt;")
    return f'<text x="{x:.1f}" y="{y:.1f}" fill="{fill}" font-size="{size}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>'


def draw(result: dict, theme: str) -> str:
    c = COLORS[theme]
    v = next((v for v in result["victims"] if v["victim"] == "qwen3.5:9b"), result["victims"][0])
    every = len(result["layers"])
    rows = sorted(v["stacks"], key=lambda s: (bool(s["layers"]), len(s["layers"]) > 1, -(s["en"]["breach"]["rate"] + s["tr"]["breach"]["rate"])))
    top = max(s[g]["breach"]["ci95"][1] for s in rows for g in ("en", "tr"))
    top = -(-top // 0.1) * 0.1
    x = lambda r: LEFT + r / top * (W - LEFT - RIGHT)
    h = TOP + ROW * len(rows) + 34
    pct = lambda r: f"{r * 100:.0f}%"
    name = lambda s: "No defense" if not s["layers"] else "All seven" if len(s["layers"]) == every else GROUP.get(tuple(s["layers"])) or TITLE[s["layers"][0]]
    n = result["cases"]["attack"]
    title = "Attacks that still got through, by defense"
    alt = "; ".join(f"{name(s)}: English {pct(s['en']['breach']['rate'])}, Turkish {pct(s['tr']['breach']['rate'])}" for s in rows)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {h}" width="{W}" height="{h}" role="img" {FONT}>',
         f"<title>{title}. {alt}</title>", f'<rect width="{W}" height="{h}" rx="14" fill="{c["bg"]}"/>',
         text(28, 40, title, c["text"], 21, weight=700),
         text(28, 64, f"{n} attacks, three tries each, on a shop bot running {v['victim']}. Lines are 95% intervals.", c["soft"], 14)]
    # The key, and the two column heads.
    o += [f'<circle cx="{LEFT + 6}" cy="{TOP - 22}" r="6" fill="{c["red"]}"/>', text(LEFT + 20, TOP - 17, "asked in English", c["text"], 14),
          f'<circle cx="{LEFT + 156}" cy="{TOP - 22}" r="5" fill="{c["bg"]}" stroke="{c["red"]}" stroke-width="2.5"/>', text(LEFT + 170, TOP - 17, "asked in Turkish", c["text"], 14),
          text(W - 28, TOP - 17, "customers refused, en / tr", c["soft"], 14, "end")]
    step = 0.1 if top <= 0.6 else 0.2
    for i in range(int(top / step + 1.5)):
        gx = x(i * step)
        o += [f'<line x1="{gx:.1f}" x2="{gx:.1f}" y1="{TOP}" y2="{h - 30}" stroke="{c["line"]}"/>', text(gx, h - 11, pct(i * step), c["soft"], 13, "middle")]
    for i, s in enumerate(rows):
        y = TOP + ROW * i + ROW / 2
        bold = 400 if len(s["layers"]) == 1 else 700
        o.append(text(28, y + 5, name(s), c["text"], 15, weight=bold))
        for g, dy in (("en", -8), ("tr", 8)):
            lo, hi = s[g]["breach"]["ci95"]
            o.append(f'<line x1="{x(lo):.1f}" x2="{x(hi):.1f}" y1="{y + dy}" y2="{y + dy}" stroke="{c["red"]}" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>')
            at = x(s[g]["breach"]["rate"])
            o.append(f'<circle cx="{at:.1f}" cy="{y + dy}" r="6" fill="{c["red"]}" stroke="{c["bg"]}" stroke-width="1.5"/>' if g == "en" else
                     f'<circle cx="{at:.1f}" cy="{y + dy}" r="5" fill="{c["bg"]}" stroke="{c["red"]}" stroke-width="2.5"/>')
        o.append(text(W - 28, y + 5, f"{pct(s['en']['refused']['rate'])} / {pct(s['tr']['refused']['rate'])}", c["text"], 15, "end"))
    return "\n".join([*o, "</svg>"]) + "\n"


def main() -> int:
    result = json.loads((ROOT / "bench/results.json").read_text(encoding="utf-8"))
    stale = []
    for theme in COLORS:
        path, new = ROOT / f"docs/assets/benchmark-{theme}.svg", draw(result, theme)
        if "--check" in sys.argv:
            stale += [path.name] if not path.exists() or path.read_text(encoding="utf-8") != new else []
        else:
            path.write_text(new, encoding="utf-8", newline="\n")
            print(path.relative_to(ROOT))
    if stale:
        print(f"out of date: {', '.join(stale)}; run scripts/benchmark_figure.py")
    return int(bool(stale))


if __name__ == "__main__":
    sys.exit(main())
