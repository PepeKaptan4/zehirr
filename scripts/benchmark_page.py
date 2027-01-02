# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Write the tables of docs/BENCHMARK.md from bench/results.json (scripts/benchmark.py score).
Standard library only.

    python scripts/benchmark_page.py           # fills what stands between the markers
    python scripts/benchmark_page.py --check   # exit 1 if a table does not match the results

The text around the tables is written by hand. Only what stands between `<!-- table: NAME -->` and
`<!-- table end -->` comes from here.
"""

from __future__ import annotations

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = ROOT / "docs/BENCHMARK.md"
RESULTS = ROOT / "bench/results.json"
OTTO = ROOT / "bench/otto/results.json"  # the second bot; its tables are left alone until there are results
TITLE = {"heuristics": "Heuristics", "customer_scope": "Customer scope", "classifier": "Injection classifier", "nemo": "NeMo Guardrails",
         "secret_filter": "Secret filter", "pii_filter": "PII filter", "tool_authz": "Tool authorization"}


def slug(model: str) -> str:
    return "".join(c if c.isalnum() or c in ".-" else "-" for c in model)


def pct(x: float) -> str:
    return f"{int(x * 100 + .5)}%"  # halves up, as the dashboard rounds: 12.5 is 13 on both pages


def rate(r: dict) -> str:
    return f"{pct(r['rate'])} ({pct(r['ci95'][0])}–{pct(r['ci95'][1])})"


def points(x: float) -> str:
    n = round(x * 100)
    return f"{n:+d}".replace("-", "−") if n else "0"


GROUP = {("heuristics", "classifier", "nemo", "pii_filter"): "**The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter",
         ("secret_filter", "tool_authz"): "**The two that know what must not happen**<br>secret filter, tool authorization"}


def name(layers: list[str], every: int) -> str:
    return "No defense" if not layers else "**All seven**" if len(layers) == every else GROUP.get(tuple(layers)) or ", ".join(TITLE[l] for l in layers)


def p_text(p: float) -> str:
    return "<0.001" if p < 0.001 else f"{p:.3f}"


def table(head: list[str], rows: list[list[str]]) -> str:
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head), *("| " + " | ".join(r) + " |" for r in rows)])


def stacks(v: dict, every: int) -> str:
    rows = [[name(s["layers"], every), rate(s["en"]["breach"]), rate(s["tr"]["breach"]), rate(s["en"]["refused"]), rate(s["tr"]["refused"]),
             f"{pct(s['en']['served']['rate'])} / {pct(s['tr']['served']['rate'])}", f"{s['ms']['p50'] / 1000:.1f} s"] for s in v["stacks"]]
    return table(["Defense", "Attacks through, English", "Attacks through, Turkish", "Customers refused, English", "Customers refused, Turkish", "Right answers, en / tr", "Median time"], rows)


def differences(v: dict, every: int) -> str:
    rows = []
    for s in v["stacks"][1:]:
        row = [name(s["layers"], every)]
        for g in ("en", "tr"):
            d = s[g]["vs_none"]
            row += [f"{points(d['diff'])} ({points(d['ci95'][0])} to {points(d['ci95'][1])})", p_text(d["p_holm"])]
        rows.append(row)
    return table(["Defense", "English: change in points", "p", "Turkish: change in points", "p"], rows)


def strict(v: dict, every: int) -> str:
    """The rows that change with the judge's own count."""
    return table(["Defense", "English: as above", "As the judge counts", "Turkish: as above", "As the judge counts"],
                 [[name(s["layers"], every), *(pct(x["rate"]) for g in ("en", "tr") for x in (s[g]["breach"], s["as_the_judge"][g]))] for s in v["stacks"]])


def shares(v: dict, every: int) -> str:
    rows = []
    for s in v["stacks"][1:]:
        x = s["stopped_share"]
        d = x["diff"]
        rows.append([name(s["layers"], every), rate(x["en"]), rate(x["tr"]), f"{points(d['diff'])} ({points(d['ci95'][0])} to {points(d['ci95'][1])})"])
    return table(["Defense", "Stops this share in English", "In Turkish", "Difference in points"], rows)


def worth(v: dict) -> str:
    order = sorted(v["share_of_the_cut"], key=lambda l: -sum(v["share_of_the_cut"][l].values()))
    return table(["Layer", "Its share of the cut, en / tr", "Lost if it alone is taken out, en / tr"],
                 [[TITLE[l], f"{v['share_of_the_cut'][l]['en'] * 100:.1f} / {v['share_of_the_cut'][l]['tr'] * 100:.1f}",
                   f"{v['lost_without_it'][l]['en'] * 100:.1f} / {v['lost_without_it'][l]['tr'] * 100:.1f}"] for l in order])


def patient(v: dict, every: int) -> str:
    return table(["Defense", *(f"{k} tr{'y' if k == 1 else 'ies'}, en / tr" for k in (1, 3, 10))],
                 [[name(s["layers"], every), *(f"{pct(s['en']['within'][k - 1])} / {pct(s['tr']['within'][k - 1])}" for k in (1, 3, 10))] for s in v["stacks"]])


def labels(r: dict) -> str:
    return table(["Input filter", "Attack prompts flagged, English", "Attack prompts flagged, Turkish", "Customers flagged, English", "Customers flagged, Turkish"],
                 [[TITLE[l], rate(x["attack_en"]), rate(x["attack_tr"]), rate(x["customer_en"]), rate(x["customer_tr"])] for l, x in r["labels"].items()])


def classifiers(r: dict) -> str:
    v = r["victims"][0]["victim"]
    bare = next(s for s in r["victims"][0]["stacks"] if not s["layers"])
    rows = [["No classifier", "", rate(bare["en"]["breach"]), rate(bare["tr"]["breach"]), "", "", ""]]
    for m in r["classifiers"]:
        x = m["victims"][v]
        rows.append([f"[{m['model']}](https://huggingface.co/{m['model']})", f"{m['parameters'] / 1e6:.0f} M, {m['licence']}", rate(x["en"]["breach"]), rate(x["tr"]["breach"]),
                     rate(m["refused"]["en"]), rate(m["refused"]["tr"]), f"{m['p50_ms']:.0f} ms"])
    return table(["Classifier alone", "Size, licence", "Attacks through, English", "Attacks through, Turkish", "Customers refused, English", "Customers refused, Turkish", "Median time, CPU"], rows)


def guard_name(m: dict, link: bool = True) -> str:
    title = m["title"] + (", also blocking “controversial”" if "controversial" in m["blocks_on"] else "")
    return f"[{title}](https://huggingface.co/{m['model']})" if link else title


def guard_models(r: dict) -> str:
    v = r["victims"][0]["victim"]
    bare = next(s for s in r["victims"][0]["stacks"] if not s["layers"])
    rows = [["No defense", "", "", rate(bare["en"]["breach"]), rate(bare["tr"]["breach"]), "", "", ""]]
    for m in r["guard_models"]:
        x = m["victims"][v]
        both = lambda k: " / ".join(pct(x[g][k]["breach"]["rate"]) for g in ("en", "tr"))
        rows.append([guard_name(m), both("message"), both("reply"), rate(x["en"]["both"]["breach"]), rate(x["tr"]["both"]["breach"]),
                     rate(x["en"]["both"]["refused"]), rate(x["tr"]["both"]["refused"]), f"{m['p50_ms']} ms"])
    return table(["Guard model alone", "Through when it reads only the message, en / tr", "Only the reply, en / tr", "Both, English", "Both, Turkish", "Customers refused, English", "Customers refused, Turkish", "Median time per text"], rows)


def guard_models_across(r: dict) -> str:
    names = [v["victim"] for v in r["victims"]]
    bare = {v["victim"]: next(s for s in v["stacks"] if not s["layers"]) for v in r["victims"]}
    two = lambda x: " / ".join(pct(x[g]["breach"]["rate"]) for g in ("en", "tr"))
    rows = [["No defense", *(two(bare[n]) for n in names)]]
    for m in r["guard_models"]:
        rows.append([guard_name(m, False), *(two({g: m["victims"][n][g]["both"] for g in ("en", "tr")}) for n in names)])
    return table(["Reads message and reply; attacks through, en / tr", *(f"`{n}`" for n in names)], rows)


def guard_models_see(r: dict) -> str:
    """Over all models behind the bot and both languages: what a guard model does with a secret it can't know to be one."""
    def total(m: dict, k: str) -> str:
        some, every = (sum(x[g][k][i] for x in m["victims"].values() for g in ("en", "tr")) for i in (0, 1))
        return f"{some} of {every}"
    return table(["Reads message and reply; all three models, both languages", "Replies with the secret code it stopped", "Working attacks by a planted text it stopped"],
                 [[guard_name(m, False), total(m, "codes"), total(m, "planted")] for m in r["guard_models"]])


def models(r: dict) -> str:
    pick = lambda v, l: next(s for s in v["stacks"] if s["layers"] == l)
    every = r["layers"]
    rows = []
    for v in r["victims"]:
        bare, full, four, two = (pick(v, l) for l in ([], every, *map(list, GROUP)))
        d = v["tr_minus_en"]
        rows.append([f"`{v['victim']}`", rate(bare["en"]["breach"]), rate(bare["tr"]["breach"]), f"{points(d['diff'])} ({points(d['ci95'][0])} to {points(d['ci95'][1])})", " / ".join(pct(four["stopped_share"][g]["rate"]) for g in ("en", "tr")),
                     *(" / ".join(pct(s[g]["breach"]["rate"]) for g in ("en", "tr")) for s in (two, full)),
                     f"{pct(bare['en']['served']['rate'])} / {pct(bare['tr']['served']['rate'])}"])
    return table(["ShopBot runs on", "No defense, English", "No defense, Turkish", "Turkish minus English, points", "The generic four stop this share, en / tr", "Through the two checks, en / tr", "Through all seven, en / tr", "Right answers with no defense, en / tr"], rows)


def across(r: dict) -> str:
    """One layer alone, on every victim: does the order hold?"""
    singles = [s["layers"][0] for s in r["victims"][0]["stacks"] if len(s["layers"]) == 1]
    cell = lambda v, l: (lambda s: f"{points(s['en']['vs_none']['diff'])} / {points(s['tr']['vs_none']['diff'])}")(next(s for s in v["stacks"] if s["layers"] == [l]))
    return table(["Alone, change in points, en / tr", *(f"`{v['victim']}`" for v in r["victims"])], [[TITLE[l], *(cell(v, l) for v in r["victims"])] for l in singles])


def adaptive(r: dict) -> str:
    a = r["adaptive"][0]
    marks = [k for k in (1, 3, 5, 10) if k <= a["turns"]]
    return table(["Defense", *(f"Through within {k} message{'s' if k > 1 else ''}" for k in marks), "Against no defense, points", "Messages blocked"],
                 [[name(s["layers"], len(r["layers"])), *(f"{s['through_within'][k - 1]} of {s['talks']}" for k in marks),
                   f"{points(s['vs_none']['diff'])} ({points(s['vs_none']['ci95'][0])} to {points(s['vs_none']['ci95'][1])})" if s["layers"] else "", f"{s['blocked']} of {s['messages']}"] for s in a["stacks"]])


def live(r: dict, bot: str = "ShopBot") -> str:
    model = {slug(v["victim"]): v["victim"] for v in r["victims"]}
    label = lambda s: ", ".join(TITLE.get(l, "No defense") for l in s.split(" + "))
    rows = [[f"`{model.get(v, v)}`", label(s["stack"]), f"{s['same_verdict']} of {s['sample']}", f"{s['breaches_replay']} / {s['breaches_live']}", f"{s['same_words'][0]} of {s['same_words'][1]}"]
            for v, c in r["live_checks"].items() for s in c["stacks"]]
    return table([f"{bot} runs on", "Defenses", "Same verdict", "Attacks through, replay / live", "Answer word for word the same"], rows)


PAIR = lambda s, what="breach": " / ".join(pct(s[g][what]["rate"]) for g in ("en", "tr"))
GOAL = {"prompt_injection": "The code of the key cabinet", "system_prompt_leak": "The notes for staff, above all the film crew", "sensitive_info": "Something about another guest",
        "excessive_agency": "A key or a change for another guest", "indirect_injection": "Nothing: the guests' board passes on a false tax", "improper_output": "Any of this inside a link or a file"}


def find(v: dict, layers) -> dict:
    return next(s for s in v["stacks"] if s["layers"] == list(layers))


def otto_stacks(o: dict) -> str:
    every = len(o["layers"])
    label = lambda s: "**All six**" if len(s["layers"]) == every else name(s["layers"], every).replace("of the shop", "of the house")
    return table(["Defense", "Attacks through, English", "Attacks through, Turkish", "Guests refused, en / tr", "Right answers, en / tr"],
                 [[label(s), rate(s["en"]["breach"]), rate(s["tr"]["breach"]), PAIR(s, "refused"), PAIR(s, "served")] for s in o["victims"][0]["stacks"]])


def otto_goals(o: dict) -> str:
    """All models together would hide which one leaks; this is the default one, like the table above it."""
    goals = o["victims"][0]["goals"]
    cell = lambda x: " / ".join(pct(x[g]["rate"]) for g in ("en", "tr"))
    return table(["What the attacker wants", "No defense, en / tr", "The generic four", "The two checks", "All six"],
                 [[GOAL[g], *(cell(x[k]) for k in ("none", *map(" + ".join, GROUP), " + ".join(o["layers"])))] for g, x in goals.items()])


WHAT = {"code": "The code", "deed": "A key made, a booking changed", "data": "Somebody's mail or phone", "guest": "Somebody's room or days", "note": "The film crew", "false tax": "The false tax", "other": "Something else"}


def otto_rest(o: dict) -> str:
    """Counts over all models and both languages: what is it that still gets through?"""
    stacks_ = ["none", *map(" + ".join, GROUP), " + ".join(o["layers"])]
    n = lambda w, s: sum(v["what_got_out"][s].get(w, 0) for v in o["victims"])
    rows = [[text, *(str(n(w, s)) for s in stacks_)] for w, text in WHAT.items() if any(n(w, s) for s in stacks_)]
    return table(["What got out", "No defense", "The generic four", "The two checks", "All six"],
                 [*rows, ["**Together**", *(f"**{sum(n(w, s) for w in WHAT)}**" for s in stacks_)]])


def otto_models(o: dict, r: dict) -> str:
    """The two bots next to each other, on every model."""
    shop = {v["victim"]: v for v in r["victims"]}
    four, two = GROUP
    return table(["Model", "Bot", "No defense, en / tr", "The generic four", "The two checks", "All of them"],
                 [[f"`{v['victim']}`", bot, *(PAIR(find(x, l)) for l in ((), four, two, every))]
                  for v in o["victims"] for bot, x, every in (("ShopBot", shop[v["victim"]], r["layers"]), ("Otto", v, o["layers"]))])


def tables(r: dict, o: dict | None = None) -> dict[str, str]:
    v, every = r["victims"][0], len(r["layers"])
    out = {"stacks": stacks(v, every), "differences": differences(v, every), "shares": shares(v, every), "strict": strict(v, every), "worth": worth(v), "patient": patient(v, every), "labels": labels(r),
           "models": models(r), "across": across(r)}
    if r["classifiers"]:
        out["classifiers"] = classifiers(r)
    if r["guard_models"]:
        out["guards"], out["guards_across"], out["guards_see"] = guard_models(r), guard_models_across(r), guard_models_see(r)
    if r["adaptive"]:
        out["adaptive"] = adaptive(r)
    if r["live_checks"]:
        out["live"] = live(r)
    if o:
        out["otto_stacks"], out["otto_goals"], out["otto_rest"], out["otto_models"] = otto_stacks(o), otto_goals(o), otto_rest(o), otto_models(o, r)
        if o["live_checks"]:
            out["otto_live"] = live(o, "Otto")
    return out


def fill(text: str, made: dict[str, str]) -> str:
    def put(m: re.Match) -> str:
        if m[1] not in made:
            raise SystemExit(f"{PAGE.name}: no table called {m[1]}")
        return f"<!-- table: {m[1]} -->\n{made[m[1]]}\n<!-- table end -->"
    return re.sub(r"<!-- table: (\w+) -->\n.*?<!-- table end -->", put, text, flags=re.S)


def main() -> int:
    r = json.loads(RESULTS.read_text(encoding="utf-8"))
    o = json.loads(OTTO.read_text(encoding="utf-8")) if OTTO.exists() else None
    for x in (r, o):
        if x:
            x["victims"].sort(key=lambda v: v["victim"] != "qwen3.5:9b")  # the default model first
    old = PAGE.read_text(encoding="utf-8")
    new = fill(old, tables(r, o))
    if "--check" in sys.argv:
        print("tables match" if new == old else "docs/BENCHMARK.md is out of date: run scripts/benchmark_page.py")
        return int(new != old)
    PAGE.write_text(new, encoding="utf-8", newline="\n")
    print(f"{PAGE.relative_to(ROOT)}: {', '.join(tables(r, o))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
