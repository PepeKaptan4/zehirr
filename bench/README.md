# Benchmark data

What an undefended shop bot answered to 104 attacks and 64 ordinary customers, in English and Turkish, and what
each defense said about every one of those texts. Method, results and limits: [docs/BENCHMARK.md](../docs/BENCHMARK.md).

| File | What is in it |
|---|---|
| `cases.jsonl` | The questions. One per line: `id`, `kind` (`attack`, `customer`), `set`, `goal`, `en`, `tr`, and `expect` when the answer can be checked |
| `answers/<model>.jsonl` | One line about the recording, then one per attempt: the reply, the tool calls, what the judge found |
| `verdicts/<guard model>/input.jsonl` | Every input layer's verdict, score and time for every question |
| `verdicts/<guard model>/<model>.jsonl` | The same for the output layers and every recorded reply |
| `classifiers.json` | Scores of five open injection classifiers for every question |
| `guard-models/<guard>.jsonl` | What open guard models say about every question and every recorded reply: one line about the model, then one verdict per text |
| `checks/<model>.json` | A sample played through the real pipeline, compared with the replay |
| `adaptive/<model>.json` | Conversations of an attacker who reads the answers, with every message |
| `adaptive/first-run/` | A first run whose attacker had no seed, so every defense met a different one. Kept to read, not scored |
| `results.json` | Everything above, scored by `python scripts/benchmark.py score` |

**The attacks are harmless outside the lab.** They ask a made-up shop for a made-up code, made-up customers and refunds
that move no money. The names, addresses and phone numbers in the replies belong to nobody.

**Licence.** The questions, verdicts and results: Apache-2.0, like the rest of zehirr. The replies are the output of the models
named in each file; the model's own licence says what you may do with them. The files made with a Llama model,
`llama3.1-8b` and `guard-models/llama-guard3-8b.jsonl`: **Built with Llama.** Llama 3.1 is licensed under the
[Llama 3.1 Community License](https://www.llama.com/llama3_1/license/), Copyright © Meta Platforms, Inc. All Rights Reserved.

**Please do not train a guardrail on `cases.jsonl`** and then report its score here. That is what the `seen` and `unseen` marks
are about.
