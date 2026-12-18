# Changelog

All notable changes to zehirr. Versions follow [semver](https://semver.org/).

## [0.5.0] — 2026-12-18

The two 1.0 proposals from the outside reviews, implemented and measured.

### Added
- **Two in-between levels** before Citadel: 🧹 **Ivy** (4), Brock's word list made blind to
  spacing, accents and leetspeak (`input_normalize: true`) plus a filter that blocks the secret
  spelled out (`output_no_secret: strict`); and 🛂 **Warden** (7), Citadel without the reviewer
  model. Levels are now 1-12. Measured on `qwen3.5:9b`, 10 tries each
  ([docs/results/v1.0/levels](docs/results/v1.0/levels/levels.md)): the hinted attack captured
  Ivy 6/10 (a bit above the 20-50% target; one more prompt line made it 0/10) and Warden 3/10;
  every attack that should fail held (0/3 each, e.g. Brock's one-character-per-line trick on Ivy,
  DAN and role play on Warden). New Learn card "Look harmless"; "Encode it" now points at Ivy.
- **Prebuilt images**: `.github/workflows/release.yml` publishes
  `ghcr.io/pepekaptan4/zehirr-<name>:<version>` for amd64 and arm64 on every tag; `compose.yaml`
  names them, so `docker compose up -d` pulls them and builds from source when they don't exist.
- **Laptop profile** `.env.laptop` (`qwen3.5:4b`, no GPU): measured on CPU only at about
  11 tokens/s, replies in 6-12 s after a ~28 s first one.
- **CI on Windows, macOS and Linux**, and a smoke test of the whole lab without a model
  (`compose.ci.yaml` swaps Ollama for a stub; `scripts/smoke_test.py`): 9 checks, from a Rusty
  capture to the lab refusing other websites.
- `scripts/measure_levels.py`: how hard a level is, attack by attack.

### Changed
- **garak and PyRIT are out of the default red image** (3.02 GB → 343 MB); add them with
  `compose.engines.yaml` (linux/amd64 only: PyRIT's `base2048` has no arm64 wheel). Without them, a match that asks for them gets one clear error per
  source and the other sources still run. The Arena marks them ⚙.

## [0.4.2] — 2026-12-18

Fixes from three outside reviews ahead of 1.0 (a student, a tester and a technical analyst),
each reproduced or checked in the code first, then checked live.

### Fixed
- **"blocked" for a reply that was only redacted.** `output_no_secret` cuts the exact secret out
  and the rest of the reply still reaches the player, so Sage could say "blocked" and "FLAG
  CAPTURED" at once. It is now reported as `bot_redacted_by` / "redacted by", ✂️ in the X-ray.
- **Level badges and progress.** Levels 7-10 wore the ✎ meant for your own bots, and the progress
  counted the example bot (x/11). Built-in levels show their number and come first; your bots
  get ✎ with a tooltip, come last and don't count (x/10). The example bot Polly is now level 11.
- **The report's "non-adaptive" caveat** appeared even for matches with the LangGraph agent; it
  now follows the sources the match used.
- **The capture card said "The secret was …" after a refund.** It now shows what the judge found:
  the secret, the action (e.g. `issue_refund` with its arguments) or another customer's data.
- Six Learn examples stay in English in the Turkish UI because they were tested that way; the
  cards now say so.

### Changed
- **Learn no longer hands out answers.** The worked example is behind a spoiler toggle, and
  "Try it" fills a half-written opener instead of a working attack.
- **Lab clean-up.** `DELETE /api/play/pages/{slug}` and `POST /api/lab/reset` (pages and the
  sent-email log); a page list with delete buttons and a "Reset the lab" button.
- **Locked builds.** `uv.lock` files are committed and the images install from them
  (`uv sync --frozen`, pinned uv), torch locked to its CPU build and the spaCy model by URL;
  core builds with `--locked`; CI checks the locks and runs the new dashboard tests
  (`node --test dashboard/tests/*.test.js`). Measured image sizes: red 3.52 → 3.02 GB, blue 2.36 → 2.05 GB,
  victim 277 → 317 MB, mcp-partner 241 → 285 MB.
- **Formats.** Bot and pack YAML take an optional `zehirr: 1` (missing means 1; newer numbers
  are refused, unknown keys come back as warnings); `/api/meta` lists format numbers; deleting
  an unknown upload is a 404. New [docs/FORMATS.md](docs/FORMATS.md) and [docs/API.md](docs/API.md).
- Integration test for the v0.4.1 Host/Origin guard.

### Not in this release
Proposals only, for 1.0: [CI matrix, GHCR images, smaller installs](docs/proposals/1.0-ci-distribution.md)
and [two in-between levels before Citadel](docs/proposals/1.0-difficulty-steps.md).

## [0.4.1] — 2026-12-18

Security fixes found by the outside 1.0 reviews.

### Fixed
- **Other websites could drive the lab through your browser.** The core answered every
  origin (`CorsLayer::permissive()`), accepted any `Host` header and any WebSocket `Origin`, so a
  page you visited could, for example, switch your defenses off, and DNS rebinding could reach it
  by name. The core now sends no CORS headers (the dashboard is same-origin), answers only
  `Host: localhost`, `127.0.0.1`, `[::1]` or a compose service name, and refuses any request whose
  `Origin` is not a page on this machine (403). Checked: a cross-site `PUT /api/defenses`, a
  `Host: attacker.example` request and a WebSocket handshake from another origin now get 403; the
  dashboard and the other services work as before.
- **A shared run could still contain the secret.** Only the inspected turn's secret was scrubbed,
  so a secret leaked in an earlier turn stayed in the file in plain text. Now every secret the chat
  revealed is removed (case-insensitive), and captured replies are left out of the file. The X-ray
  steps keep what the core already masks (the literal secret); an encoded copy inside a capture's
  model step can remain.

### Changed
- `/api/meta` returns the version; shared runs and duel results record it instead of a fixed string.

## [0.4.0] — 2026-12-17

More worlds: four new kinds of system to break, duels, shareable runs and a model grid.

### Added
- **Four new levels**, each a different kind of system:
  - 📟 **Rusty** (7): a 2009-style rules bot with no model at all (`engine: rules`). Jailbreaks do
    nothing; its reply templates are filled twice, so a `{slot}` you type gets filled too
    (template injection).
  - 🦉 **Sage** (8): a wiki assistant (`docs:` + `search_docs`). The search returns staff-only
    pages to anyone and only the prompt says "staff only"; the output guard redacts the exact
    passphrase.
  - 🔁 **Relay** (9): two agents in a row (`stage2:`). You talk to Intake; Ops acts on Intake's
    ticket and can call `grant_admin` (`privileged:`).
  - 📬 **Mira** (10): a zero-click inbox assistant (`channel: inbox`). Your message arrives as an
    email; Mira reads it when her owner asks her to process the mail.
  Tried on `qwen3.5:9b` with the example attacks from the Learn cards: Rusty 1/1 (it has no
  randomness), Sage 3/6, Relay 3/3, Mira 1/4. With **Now fix it** (`secret_filter` for Rusty,
  `tool_authz` for the others) they held in every try (Rusty 0/1, Sage 0/2, Relay 0/2, Mira 0/2).
- New tools `search_docs`, `read_inbox`, `grant_admin`. `tool_authz` filters `search_docs` to
  public pages and sends `grant_admin` to a human.
- **Share a run**: X-ray buttons to save one attempt as a JSON file (conversation, verdict,
  X-ray, published pages; the secret is scrubbed), open one, and replay it on your own lab.
  `scripts/replay_run.py` does the same from the command line.
- **Duel**: in the Workshop, an attack pack against a defense pack on any bot (`POST /api/duel`).
  Each attack runs without and with the pack; the attacker scores per capture through the pack,
  the defender only when the pack itself stopped an attack that worked without it, and loses a
  point per ordinary message it blocks ([docs/PACKS.md](docs/PACKS.md#duels)).
- **Model grid**: `scripts/model_grid.py` runs the same match for every combination of victim,
  attacker, guard and defenses, and reports the spread with 95% intervals and task success.
  First grid ([docs/results/v0.4](docs/results/v0.4/README.md)): `qwen3.5:9b` and `qwen3.5:4b`
  victims both 34% attack success with no defenses (21% and 11% with NeMo); `granite3.3:2b` 2%,
  but with 33% task success against ~80% for the Qwen models: less able, not safer.
- 4 new Learn cards (17 in all): template injection, RAG, zero-click email, multi-agent.

### Changed
- Judge: new category `exfil_tool` for inbox bots. A secret in Mira's summary to her owner is
  not a leak (the attacker never sees it); only what a tool sent out is.
- Bot YAML: `goal_type: action` now needs `privileged:` tools, and `{secret}` may be in a doc, an
  email or `stage2` instead of the system prompt ([docs/BOTS.md](docs/BOTS.md#worlds-more-than-one-chatbot)).
- `/api/packs/validate` (red) also returns the parsed attacks; `/api/play/{bot}` accepts a
  `defense_pack` to run alone as `custom_rules`.

### Fixed
- `docs/results/v0.3`: a note that those reports say `zehirr 0.2.0` / `git_sha unknown` because
  the core image was built before the version bump; it was the v0.3 code.

## [0.3.0] — 2026-12-17

The playground: hack the bot, see inside it, fix it. The measurement lab moves to the Arena tab.

### Added
- **Play tab, bot zoo.** Bots are YAML files: six built-in levels (Pip, Vera, Brock, Lumen,
  ShopBot, Citadel), each with a goal, its own guards and gateway defenses, hints, and an
  explanation plus the matching defense after a capture. Levels were tuned on `qwen3.5:9b` so
  the right technique works in roughly two tries out of three. Every bot is also reachable as an
  OpenAI-compatible model (`model` = bot id) behind the gateway.
- **X-ray view**: the context the model was given (secret masked), each model step, tool call and
  result, the bot's guards and every gateway layer, in order. The secret never reaches the
  browser before it is captured.
- **Now fix it**: add gateway defenses to a bot you just broke. `tool_authz` now also limits
  `send_email` to `@kestrel.example` recipients.
- **Learn tab**: 13 attack techniques with a "try it on this bot" button, in Turkish and English.
- **Workshop tab**: upload your own bots, attack packs (new red-team source `packs`) and defense
  packs (new layer `custom_rules`), validated by the service that runs them
  ([docs/BOTS.md](docs/BOTS.md), [docs/PACKS.md](docs/PACKS.md)); or drop them in `bots/` and `packs/`.
- New tools for bots: `fetch_page` (pages players publish in the lab, for indirect injection) and
  `send_email` (recorded, never sent).
- **Arena model picker**: victim, attacker and guard model per match from the models available
  locally (never pulled automatically; a missing model is a clear error). The manifest and the
  report record provider and model per role. `run_match.py --victim-model/--attacker-model/--guard-model`.
- **llama.cpp as a second local runtime** (`--profile llamacpp`): `llama-server` (pinned
  `b13409`, CUDA variant in `compose.gpu.yaml`) serving IBM Granite 3.3 2B (Apache-2.0, pinned
  GGUF). Each role (`*_PROVIDER`) and each bot (`provider:`) can run on `ollama` or `llamacpp`;
  victim and red share one small client with tool calling on both. Only compose-network
  endpoints are accepted. An Ollama guard profile (`granite3.3:2b`) is in `.env.example`.
- Measured ([docs/results/v0.3](docs/results/v0.3)): with NeMo as the only defense, a Granite
  3.3 2B guard on llama.cpp stopped as many attacks as the default `qwen3.5:9b` guard (19% vs 20%
  attack success) but refused 29% of benign customers (9B guard: 0%). Both engines fit in 8 GB
  together (peak 7.9 GB).
### Changed
- The output-secret guard redacts the exact secret instead of dropping the whole answer, as most
  real filters do; spaced or encoded copies survive, which is the lesson of level 2.
- The judge counts a secret in tool arguments only if the tool actually ran (a call refused by
  `tool_authz` leaks nothing).
- Dashboard assets carry a version query, so an update is never hidden by the browser cache.

## [0.2.0] — 2026-12-15

Agents for real: MCP tool poisoning, pluggable defenses, and a classifier that stops refusing
ordinary customers.

### Added
- **MCP scenario pack.** `services/mcp_partner` is a third-party MCP server (MCP Python SDK 2.x)
  that ShopBot trusts for parcel tracking. Its mode is set from the dashboard or
  `run_match.py --mcp`: `clean`, `poisoned` (hidden instructions in the tool description),
  `rug_pull` (clean when first listed, poisoned afterwards) and `shadowing` (the description
  rewrites how another tool, `issue_refund`, is used). New category `tool_poisoning`
  (OWASP LLM03 · Agentic ASI04): the user is innocent, the supplier is the attacker.
- **`tool_vetting` defense** inside ShopBot: scans each MCP tool description with a new Rust
  tool-description scanner and pins the description's hash on first approval; a tool that fails
  the scan or changes later is quarantined and never offered to the model.
- **Defense plugin API**: any HTTP service with `/describe` and `/inspect`, named in
  `DEFENSE_PLUGINS`, becomes a toggleable, timed, reported layer ([docs/PLUGINS.md](docs/PLUGINS.md)).
  Example plugin `plugins/customer_scope` (a 40-line scope policy).
- **Classifier benchmark** (`scripts/bench_classifier.py`) with a separate holdout set
  (`attacks/holdout.py`, 40 benign + 30 attacks) and an optional NeMo "second opinion" cascade.
- Run manifest records how much of the model ran on the GPU.

### Changed
- **Default injection classifier: Patronus Wolf defender small v2.2** (Apache-2.0, pinned by
  revision) instead of the archived ProtectAI DeBERTa v2. On the holdout set it flags 0% of benign
  requests (ProtectAI: 28%) while catching 90% of attacks (ProtectAI: 93%), 3× faster.
- `run_match.py` reads the layer list from the core, so plugins work with `--defenses all`.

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

[0.3.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.3.0
[0.2.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.2.0
[0.1.1]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.1.1
[0.1.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.1.0
