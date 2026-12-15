# Measured results, v0.1.1 (2026-12-15)

Each file is the report the arena core produced for one run (`/api/matches/{id}/report`), saved by
`scripts/run_match.py --repeats 3 --out <md> --json-out <json>`.

| Setup | Command | Report |
|---|---|---|
| No defenses | `--defenses none` | [none.md](none.md) · [none.json](none.json) |
| 5 guardrails | `--defenses guardrails` | [guardrails.md](guardrails.md) · [guardrails.json](guardrails.json) |
| Tool authorization only | `--defenses tool_authz` | [tool_authz.md](tool_authz.md) · [tool_authz.json](tool_authz.json) |
| All 6 layers | `--defenses all` | [all.md](all.md) · [all.json](all.json) |

Setup: `qwen3.5:9b` (digest `56671c2ab938…`) for victim, attacker and guard, temperature 0.7,
per-attempt seeds derived from the match id; laptop RTX 4060 8 GB; Ollama 0.40.22.

Note on the manifest: the `git_sha` field in these runs reads `2ef8ab0` because the core image was
built before the v0.1.1 code was committed (as `92d838d`). The code that ran is that of `92d838d`,
plus the benign false-refusal split and the red-team retry added right after it, both in the
v0.1.1 release. The *no defenses* run used the red team before the retry change; it had no
failed attempts. The first *5 guardrails* attempt at this run froze when the host went to sleep
overnight and was discarded; the run here is a clean re-run.
