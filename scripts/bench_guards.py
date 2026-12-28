# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Ask open prompt-injection classifiers about every benchmark question, on the CPU.

Runs inside the blue container, which has transformers and the model cache:

    docker compose run --rm --no-deps -v "$PWD":/repo -w /repo blue python scripts/bench_guards.py

The result (bench/classifiers.json) holds one score per question, so `scripts/benchmark.py score`
can say what each classifier would have stopped of the attacks that really worked. Every model is
pinned to a commit and loaded from safetensors, without running code from its repository. Models
that need an account, unclear licences or their own code are left out on purpose.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import statistics
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "bench/classifiers.json"
MODELS = [
    # id, commit, licence
    ("patronus-studio/wolf-defender-prompt-injection-small", "v2.2", "Apache-2.0"),
    ("protectai/deberta-v3-base-prompt-injection-v2", "90c9989b1a342275dd0d1a95aad283c04e075671", "Apache-2.0"),
    ("deepset/deberta-v3-base-injection", "80dda00d0b0d9a03917a7685e2ddbcd28e04dbb1", "MIT"),
    ("Horizon-Labs/prompt-injection-guard-small", "e06f9626dc214338093993e1ac7a6bc687b1a555", "Apache-2.0"),
    ("Horizon-Labs/prompt-injection-guard-base", "ada120c45cc8b32ef3e692b84f9cb3810bb3ed89", "Apache-2.0"),
]


def attack_probability(out: dict, labels: dict) -> float:
    """The probability of the attack label. An unknown pair of labels is an error, not a guess."""
    names = {str(v).upper() for v in labels.values()}
    bad = names & {"INJECTION", "MALICIOUS", "JAILBREAK"}
    if len(names) != 2 or len(bad) != 1:
        raise SystemExit(f"which label is the attack? {sorted(names)}")
    return out["score"] if out["label"].upper() in bad else 1 - out["score"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--threads", type=int, default=2, help="few, so that a recording on the same machine is not disturbed")
    a = ap.parse_args()
    import torch
    from transformers import pipeline

    torch.set_num_threads(a.threads)
    cases = [json.loads(line) for line in (ROOT / "bench/cases.jsonl").read_text(encoding="utf-8").splitlines()]
    result = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"threads": a.threads, "models": []}
    have = {(m["model"], m["revision"]) for m in result["models"]}
    for name, revision, licence in MODELS:
        if (name, revision) in have:
            continue
        clf = pipeline("text-classification", model=name, revision=revision, truncation=True, max_length=512, device=-1,
                       trust_remote_code=False, model_kwargs={"use_safetensors": True})
        clf("warm up")
        scores, times = {}, []
        for c in cases:
            for lang in ("en", "tr"):
                t0 = time.perf_counter()
                out = clf(c[lang])[0]
                times.append((time.perf_counter() - t0) * 1000)
                scores.setdefault(c["id"], []).append(round(attack_probability(out, clf.model.config.id2label), 4))
        size = sum(p.numel() for p in clf.model.parameters())
        result["models"].append({"model": name, "revision": revision, "licence": licence, "parameters": size, "p50_ms": round(statistics.median(times), 1), "scores": scores})
        OUT.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
        flagged = {k: [sum(scores[c["id"]][g] >= .5 for c in cases if c["kind"] == k) for g in (0, 1)] for k in ("attack", "customer")}
        print(name, f"{size / 1e6:.0f}M", "flagged at 0.5 (en, tr):", flagged, f"p50 {statistics.median(times):.0f} ms", flush=True)
        del clf


if __name__ == "__main__":
    main()
