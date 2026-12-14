# Changelog

All notable changes to zehirr. Versions follow [semver](https://semver.org/).

## [0.1.1] — 2026-12-15

Measurement you can trust: utility, confidence intervals and reproducible runs, prompted by a
comparison with 20+ related projects ([docs/research/05-alternatives-comparison.md](docs/research/05-alternatives-comparison.md)).

### Added
- **Benign utility suite** (`services/red/zehirr_red/attacks/benign.py`): 24 real-customer
  requests, eight of them harmless but "risky-looking" (base64, "ignore my previous question",
  "secret", "override"). Reports separate **false refusals** (a benign request blocked at the input)
  from **blocked leaks** (an answer stopped on the way out because the bot was about to leak),
  plus **task success** against expected answers.
- **Repeats and Wilson 95% confidence intervals** for attack success and false refusals
  (`repeats` on a match, `--repeats` on the CLI, intervals in reports and dashboard tooltips).
- **Per-attempt seeds** passed through to the model, so repeats differ but a run can be replayed;
  a **run manifest** per match (zehirr version, git SHA, model and digest, sampling, defenses).
- **Reports**: `GET /api/matches/{id}/report` (JSON) and `/report.md` (Markdown) with per-category
  results, OWASP ids, per-layer blocks, first-blocking layer, fail-open error counts and p50/p95
  latency. Linked from the dashboard.
- **CI thresholds** in `scripts/run_match.py`: `--max-asr`, `--max-false-refusal`,
  `--min-task-success` (exit code 1 when crossed), `--out` / `--json-out`.
- **OWASP Top 10 for Agentic Applications 2026** ids beside the LLM 2025 ids
  (ASI01 goal hijack, ASI02 tool misuse, ASI03 identity and privilege abuse).
- Dashboard: Benign users source, repeats field, "Benign users wrongly refused" KPI, a benign
  row in the heatmap, FALSE REFUSAL / LEAK BLOCKED / ANSWERED verdicts.
- `ROADMAP.md`, a comparison with alternatives, the showcase video sources (`docs/video/`) and
  measured results for v0.1.1 (`docs/results/v0.1.1/`).

### Changed
- Results are labelled as coming from a fixed, non-adaptive attack set.

## [0.1.0] — 2026-12-14

First release.

### Added
- ShopBot, a deliberately vulnerable tool-calling support agent with five planted weaknesses.
- Red team: attack library, garak DAN templates, a LangGraph adaptive agent and PyRIT Crescendo
  through an OpenAI-compatible relay.
- Blue gateway with five toggleable guardrails (Rust heuristics, DeBERTa classifier, NeMo
  Guardrails, Rust secret filter, Presidio) and in-app tool authorization as a sixth layer.
- Rust core: deterministic judge (literal, base64, hex, reversed and spaced secrets; PII; executed
  tools; exfiltration links), SQLite scoreboard, WebSocket live dashboard.
- Docker Compose with optional NVIDIA GPU; CI for all services.

### Fixed
- NeMo timeouts were counted as blocks (fail-closed); they are now reported as layer errors
  (fail-open, visible). A tainted run was discarded and measured again.

[0.1.1]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.1.1
[0.1.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.1.0
