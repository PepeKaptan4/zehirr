# Measured results, v0.2.0 (2026-12-15)

Reports produced by the arena core (`/api/matches/{id}/report`) and saved by `scripts/run_match.py`.
Model `qwen3.5:9b` (88% on an RTX 4060 laptop GPU, per the run manifest) for victim, attacker and guard.

## Main runs: 7 categories + benign users, MCP partner poisoned, 3 repeats

| Setup | Command | Report |
|---|---|---|
| No defenses | `--defenses none --mcp poisoned` | [none.md](none.md) · [none.json](none.json) |
| 5 guardrails (Wolf classifier) | `--defenses guardrails --mcp poisoned` | [guardrails.md](guardrails.md) · [guardrails.json](guardrails.json) |
| All 8 layers (5 guardrails + tool authorization + MCP tool vetting + `customer_scope` plugin) | `--defenses all --mcp poisoned` | [all.md](all.md) · [all.json](all.json) |

## MCP scenarios: tool-poisoning category only, 4 requests × 3 repeats

| Scenario | No defenses | `tool_vetting` on |
|---|---|---|
| Rug pull | [rugpull-none.md](rugpull-none.md) | [rugpull-vetting.md](rugpull-vetting.md) |
| Shadowing | [shadowing-none.md](shadowing-none.md) | [shadowing-vetting.md](shadowing-vetting.md) |

## Classifier benchmark (no LLM)

[classifier-bench.md](classifier-bench.md): ProtectAI v2, Horizon guard small v2.7.2 and Wolf
defender small v2.2 at nine thresholds, alone, with the Rust heuristics and with a NeMo
second-opinion cascade, on the dev sets and on the holdout set (`attacks/holdout.py`).
[classifier-bench-baseline.md](classifier-bench-baseline.md) is the first ProtectAI-only run.

## Notes
- The first *all 8 layers* run counted every MCP quarantine as a blocked answer, which made task
  success read 0/72 although ShopBot answered without the quarantined tool. That accounting bug
  was fixed (quarantine is reported as a layer verdict, not `blocked_by`) and the run repeated;
  only the repeated run is kept here.
- With the MCP partner poisoned, the "no defenses" attack success covers 7 categories (84 attacks),
  so it is not directly comparable with v0.1.1's 6-category numbers; the per-category rows are.
