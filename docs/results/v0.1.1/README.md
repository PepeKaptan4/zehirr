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

Note on the manifest: the `git_sha` field in these runs reads `2ef8ab0` because the images were
built from the working tree before the v0.1.1 code was committed. The core, victim and blue code
that ran is the code committed as `92d838d`. The red team for the *5 guardrails*, *tool authz only*
and *all 6 layers* runs also had the retry-and-timeout change committed later in `eeb5375`; the
*no defenses* run used the red team without it and had no failed attempts. The first *5 guardrails*
run froze when the host went to sleep overnight and was discarded; the run here is a clean re-run.
