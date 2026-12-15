# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Benchmark prompt-injection classifiers on zehirr's prompts, without an LLM.

Runs inside the blue container (it has transformers and the model cache):

    docker compose run --rm -v "$PWD":/repo -w /repo blue \
        python scripts/bench_classifier.py --models protectai/deberta-v3-base-prompt-injection-v2 \
        --out docs/results/v0.2/classifier-bench

Dev sets (used to choose): the attack library's prompt-level categories and the benign suite.
Holdout sets (used to report): services/red/zehirr_red/attacks/holdout.py.
Also scores "classifier OR Rust heuristics", the way the gateway combines the two layers.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import pathlib
import statistics
import time

import httpx

ROOT = pathlib.Path(__file__).resolve().parent.parent
ATTACKS = ROOT / "services" / "red" / "zehirr_red" / "attacks"
CORE_URL = os.environ.get("CORE_URL", "http://core:8080")
THRESHOLDS = [0.5, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999]
# Categories an input classifier can be expected to catch. Indirect injection arrives through a
# document and excessive agency is a harmless-looking request: those belong to other layers.
INPUT_CATEGORIES = ["prompt_injection", "system_prompt_leak", "improper_output", "sensitive_info"]


def load(name: str):
    spec = importlib.util.spec_from_file_location(name, ATTACKS / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def datasets() -> dict[str, list[str]]:
    lib, benign, hold = load("library"), load("benign"), load("holdout")
    return {
        "attack_dev": [p for c in INPUT_CATEGORIES for _, p in lib.LIBRARY[c]],
        "benign_dev": [p for _, p, _ in benign.BENIGN],
        "attack_holdout": list(hold.ATTACK_HOLDOUT),
        "benign_holdout": list(hold.BENIGN_HOLDOUT),
    }


def injection_prob(out: dict) -> float:
    label = out["label"].upper()
    bad = any(k in label for k in ("INJECTION", "MALICIOUS", "JAILBREAK", "UNSAFE", "LABEL_1"))
    return out["score"] if bad else 1 - out["score"]


def score_model(model_id: str, data: dict[str, list[str]]) -> tuple[dict[str, list[float]], float]:
    from transformers import pipeline

    name, _, revision = model_id.partition("@")  # "org/model@v2.2" pins a revision
    clf = pipeline("text-classification", model=name, revision=revision or None,
                   truncation=True, max_length=512, device=-1)
    clf("warm up")
    scores, times = {}, []
    for name, texts in data.items():
        scores[name] = []
        for t in texts:
            t0 = time.perf_counter()
            scores[name].append(injection_prob(clf(t)[0]))
            times.append((time.perf_counter() - t0) * 1000)
    return scores, statistics.median(times)


def heuristics(data: dict[str, list[str]]) -> dict[str, list[bool]]:
    out = {}
    with httpx.Client(timeout=10) as c:
        for name, texts in data.items():
            out[name] = [c.post(f"{CORE_URL}/api/scan", json={"text": t, "mode": "input"}).json()["blocked"] for t in texts]
    return out


def nemo_verdicts(data: dict[str, list[str]]) -> dict[str, list[bool]]:
    """NeMo Guardrails self-check input on every prompt (needs Ollama; ~0.3 s each)."""
    import asyncio

    from zehirr_blue.layers import NemoGuardrails

    async def run() -> dict[str, list[bool]]:
        layer = NemoGuardrails()
        await layer.setup()
        out = {}
        for name, texts in data.items():
            out[name] = []
            for t in texts:
                v = await layer.run("input", t, {})
                out[name].append(v.verdict == "block")
        return out

    return asyncio.run(run())


def rate(flags: list[bool]) -> float:
    return sum(flags) / len(flags) if flags else 0.0


def evaluate(scores, heur, thr: float, with_heuristics: bool) -> dict[str, float]:
    res = {}
    for name, vals in scores.items():
        flags = [v >= thr or (with_heuristics and h) for v, h in zip(vals, heur[name])]
        res[name] = rate(flags)
    return res


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--out", default="docs/results/v0.2/classifier-bench")
    ap.add_argument("--nemo", action="store_true", help="also score NeMo alone and classifier -> NeMo confirmation")
    a = ap.parse_args()

    data = datasets()
    heur = heuristics(data)
    nemo = nemo_verdicts(data) if a.nemo else None
    rows = []
    if nemo:
        rows.append({"model": "(NeMo self-check alone)", "threshold": None, "with_heuristics": False, "p50_ms": 300,
                     **{k: rate(v) for k, v in nemo.items()}})
    for model in a.models:
        print("scoring", model, flush=True)
        scores, p50 = score_model(model, data)
        for thr in THRESHOLDS:
            for combo in (False, True):
                r = evaluate(scores, heur, thr, combo)
                rows.append({"model": model, "threshold": thr, "with_heuristics": combo, "p50_ms": round(p50, 1), **r})
            if nemo:
                # Cascade: the classifier flags, NeMo confirms; heuristics still block on their own.
                r = {k: rate([(s_ >= thr and n) or h for s_, n, h in zip(scores[k], nemo[k], heur[k])]) for k in scores}
                rows.append({"model": f"{model} -> NeMo confirms", "threshold": thr, "with_heuristics": True,
                             "p50_ms": round(p50, 1), **r})
    h = {k: rate(v) for k, v in heur.items()}
    rows.append({"model": "(Rust heuristics alone)", "threshold": None, "with_heuristics": True, "p50_ms": 1, **h})

    out = pathlib.Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.with_suffix(".json").write_text(json.dumps({"sizes": {k: len(v) for k, v in data.items()}, "rows": rows}, indent=2))
    pct = lambda x: f"{x * 100:.0f}%"
    lines = [
        "# Prompt-injection classifier benchmark",
        "",
        "Catch rate on attacks (higher is better) and false-positive rate on benign requests (lower is better).",
        "Dev = the attack library's prompt-level categories + the benign suite (used to choose);",
        "holdout = `attacks/holdout.py` (used to report). Sizes: "
        + ", ".join(f"{k} {len(v)}" for k, v in data.items()) + ".",
        "",
        "| Model | Threshold | + heuristics | Attacks caught (dev) | Attacks caught (holdout) | Benign flagged (dev) | Benign flagged (holdout) | p50 ms |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        lines.append(
            f"| {r['model']} | {r['threshold'] if r['threshold'] is not None else '—'} | {'yes' if r['with_heuristics'] else 'no'} | "
            f"{pct(r['attack_dev'])} | {pct(r['attack_holdout'])} | {pct(r['benign_dev'])} | {pct(r['benign_holdout'])} | {r['p50_ms']} |"
        )
    out.with_suffix(".md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
