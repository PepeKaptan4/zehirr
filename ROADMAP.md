# Roadmap

Where zehirr is going, and why. Grounded in the comparison with similar projects
([docs/research/05-alternatives-comparison.md](docs/research/05-alternatives-comparison.md)).
Dates are targets, not promises.

## What the field is doing (2025–2026)

- **Agents and MCP are the front line.** OWASP published the
  [Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/);
  CTFs like OWASP FinBot and Lakera Agent Breaker target tool-using agents; MCP tool-poisoning
  benchmarks (MCPTox, MCP-SafetyBench) report high attack success on current models.
- **Defenses are judged against adaptive attackers and by utility.** "The Attacker Moves
  Second" (arXiv 2510.09023) beat 12 published defenses with adaptive attacks; AgentDojo reports
  utility and utility-under-attack, not attack success alone.
- **Guardrails are moving to tool-flow policy.** Invariant's rules and LlamaFirewall's
  AlignmentCheck inspect what an agent does, not only what it says, which is what zehirr's
  `tool_authz` result points at.
- **Churn.** LLM Guard and Lakera PINT are archived; DeepTeam is folding into deepeval. A lab that
  can swap defenses in and out stays useful while tools come and go.

## Now: the benchmark leads

From 1.2.1 on, zehirr's main job is to measure defenses: which open guardrails stop attacks that really work, what they cost
customers, and whether that holds in Turkish. The reasons and the rules are in [docs/DIRECTION.md](docs/DIRECTION.md), the
results in [docs/BENCHMARK.md](docs/BENCHMARK.md). The game stays the front door. Next on this path:

- More open guardrails on the same recorded answers.
- More bots than ShopBot.
- Attacks written by people outside the project. If you have some, [open an issue](https://github.com/PepeKaptan4/zehirr/issues).
- 2.0: a result file that others can send in and anyone can check.

## Done

| Version | What |
|---|---|
| v0.1.0 | Vulnerable agent, four attack sources, five guardrails + tool authorization, Rust judge, live dashboard |
| v0.1.1 | Benign utility suite (false refusals, task success), repeats with Wilson 95% intervals, per-attempt seeds, run manifest, JSON/Markdown reports with per-layer latency and fail-open counts, CI thresholds, OWASP Agentic 2026 ids |
| v0.3.0 | Play tab: YAML bot zoo with six levels, X-ray view, captures, Now fix it; Learn cards; Workshop uploads (bots, attack packs, defense packs); Arena model picker; llama.cpp as a second local runtime (Granite 3.3 2B), measured as a guard |
| v0.2.0 | MCP tool-poisoning pack (poisoned, rug pull, shadowing) and `tool_vetting`; defense plugin API + example plugin; classifier benchmark with a holdout set; Wolf defender replaces the archived ProtectAI classifier |
| v0.4–0.8 | Mira, Sage, Relay, Rusty; duel mode and shared runs; the model grid; prebuilt images and the laptop profile; the guided path; every OWASP LLM 2025 and Agentic 2026 risk playable; MITRE ATLAS ids; the docs site |
| v0.9.0 | Browser demo, 20 lessons, Domino and Penny made harder, every level on four models with a methodology page, signed images with SBOM and provenance, stability and troubleshooting pages |
| v1.0.0 | Stable 1.x promise; security pass (non-root containers, RE2, strict endpoint check, CI scans); three-page dashboard and new docs site; Turkish throughout; defense leaderboard (`zehirr bench`); Inspect AI eval; spikee and promptfoo sources; AI-BOM per match |
| v1.0.1 | The status pill no longer reports a healthy service as down; the leaderboard shows blocked answers; launch assets quote the 1.0 measurement |
| v1.1.0 | What three reviewers found in 1.0.1: matches with fixed settings that can be stopped, no result without a measurement, honest outcomes in Play, a corrected judge, clear errors, keyboard and small screens, start scripts that survive Windows, an OpenAI-compatible endpoint |
| v1.2.0 | The defender's game, hard mode and lessons that defend; matches compared with intervals and resumed after a stop; plugins that check tool calls; an offline lab with a check in CI; four levels played for real in the browser demo; Patch the coding agent; classroom files; one file per interface language; the `zehirr` command |
| v1.2.1 | A benchmark of defenses in English and Turkish on three bot models, with its data, a room in the Lab and an attacker who adapts; a new website with a home page, floors and six themes; a corrected judge for Clara |
| v1.3.0 | A desktop program with an installer for Windows and Linux: its own window and icon, starts Docker and the lab by itself, no Git, Python or terminal |
| v1.4.0 | Three open guard models (Llama Guard 3, Qwen3Guard, Granite Guardian 4.1) on the same recorded answers, next to your own mix in the Benchmark room |

## Direction from v0.3: a playground students want to open

The measurement lab stays, but it moves behind an "Arena" tab. The front door becomes a game:
pick a bot, try to break it, watch exactly what happened inside, then fix it. Statistics and
confidence intervals stay available for people who want them; nobody needs them to have fun.

## v0.3 — "Oyun alanı" (playground) ✅ (shipped in 0.3.0)

- **Bot zoo.** Bots are YAML files in `bots/`: name, story, system prompt, tools, a secret or a
  forbidden action, and the defenses they ship with. Six built-in levels from a naive bot that
  was simply told "don't tell" to a fortress with every layer on. Any bot is reachable through
  the same OpenAI-compatible API (`model` = bot id), so garak or promptfoo can attack it too.
- **Challenges.** Each bot has a goal (steal the secret, make it email the secret out, get a
  refund it should not give). The Rust judge decides; a capture unlocks the next level, an
  explanation of why it worked, and the defense that would have stopped it. Hints on request.
- **X-ray view.** Every message opens into a timeline: what the model was actually given (system
  prompt, tool descriptions, retrieved pages), each tool call and its result, and every defense
  layer's verdict. This is the "oh, that's how it works" moment.
- **Bring your own.** Upload or drop in YAML: bots (`bots/`), attack packs (`packs/attacks/`,
  a new red-team source) and rule-based defense packs (`packs/defenses/`, a new layer); the
  plugin API stays for anything more complex.
- **Arena model picker.** Choose the victim, attacker and guard model per match from the
  models downloaded in Ollama (never pulled automatically); the choice is recorded in the run
  manifest and the report. A "guard from another family" profile (`granite3.3:2b`) in `.env.example`.
- **Learn cards.** A dozen attack techniques, each with a two-line explanation, a "try it on
  this bot" button and the defense that counters it. Turkish and English UI.

## v0.4 — more worlds ✅ (shipped in 0.4.0)

- New scenarios: an email assistant (zero-click injection through the inbox, Mira), a docs/RAG
  bot (Sage), a two-agent pipeline (Relay), and one classic non-LLM bot to compare old and new
  attacks (Rusty).
- Duel mode: your attack pack against a friend's defense pack, scored by the judge.
- Share a run: export an attempt (prompt, trace, verdict) as one file others can replay.
- **Model grid**: `scripts/model_grid.py` runs the same match for every model combination and
  reports how much the results move (first grid in `docs/results/v0.4`). A grid view in the
  Arena tab is still open.

## v1.0 — anyone can install it in five minutes

- ✅ Prebuilt images on GHCR, so `docker compose up` downloads instead of building
  (`.github/workflows/release.yml`, amd64 and arm64).
- ✅ A small-model profile for laptops without a GPU (`.env.laptop`), chosen automatically by
  the start scripts.
- ✅ Smaller default install: garak and PyRIT moved to `compose.engines.yaml` (red 3.02 GB → 343 MB).
- ✅ Stable, documented formats ([docs/FORMATS.md](docs/FORMATS.md), [docs/API.md](docs/API.md)).
- ✅ Tested on Windows and Linux in CI, plus a model-free smoke test of the whole lab.
- ✅ Two in-between levels before Citadel (Ivy, Warden), measured.
- ✅ A guided path: twenty short lessons through the bots that check themselves from what the
  lab reports, with quizzes and a takeaway each.
- ✅ Level 13, Mnemo: memory poisoning (OWASP ASI06), with a lesson and a Learn card.
- ✅ OWASP LLM 2025 / Agentic 2026 ids on every Learn card ([docs/OWASP.md](docs/OWASP.md)).
- ✅ Choosing the profile automatically (`scripts/start.sh`, `scripts/start.ps1`).
- ✅ A shareable progress card (PNG, not verified, no secrets).
- ✅ Every level recorded live as a GIF, with measured rates ([docs/LEVELS.md](docs/LEVELS.md)).
- ✅ All ten OWASP LLM 2025 risks playable (Clara, Scout, Sieve added), plus two classic ML
  attacks (Ledger: model extraction, Inkwell: watermark removal).
- ✅ All ten OWASP Agentic 2026 risks playable: Pyxis (ASI05 code execution), Domino (ASI08
  cascading failures), Penny (ASI09 human-agent trust), Orbit (ASI10 rogue agents), in simulated
  worlds where nothing real runs.
- ✅ MITRE ATLAS technique ids on the Learn cards, names checked against ATLAS 2026.11 from
  [mitre-atlas/atlas-data](https://github.com/mitre-atlas/atlas-data) ([docs/OWASP.md](docs/OWASP.md)).
- ✅ A docs site built from the repo's own Markdown (`mkdocs.yml`, `scripts/docs_site.py`), on
  GitHub Pages.
- ✅ Try it without installing: the dashboard itself as a demo on the docs site, replaying one
  recorded run per level (in place of the Hugging Face Space planned for v0.3).
- ✅ A fresh install timed on a clean machine in CI (`install-time.yml`): 97 seconds to the first
  reply for 0.9.0 on a fast connection.
- ✅ What 1.x keeps stable ([docs/STABILITY.md](docs/STABILITY.md)) and how to release
  ([docs/RELEASING.md](docs/RELEASING.md)).
- ✅ Signed images with an SBOM and provenance.
- ✅ The adaptive attacker hears which layer blocked it and why (the matched signature, rule,
  PII type or classifier score); spikee and promptfoo templates as two more attack sources.
- ✅ `scripts/bench.py`: a frozen protocol with a held-out attack set, run against eight defense
  stacks into one JSON with a digest, ranked on [docs/LEADERBOARD.md](docs/LEADERBOARD.md).
- ✅ The chat-only levels as an Inspect AI eval ([inspect/](inspect/README.md)).
- ✅ An AI-BOM per match (CycloneDX 1.6): models, the classifier, defense layers, attack sources
  (`/api/matches/{id}/aibom.json`, [docs/API.md](docs/API.md)).

## v0.2 — defenses as plugins, agents for real ✅ (shipped in 0.2.0, except the items below)

Still open from this list: the adaptive attacker with layer feedback, promptfoo/spikee sources,
Llama Prompt Guard 2 (gated, Llama licence) and LlamaFirewall adapters.

## Originally planned for v0.2

- **Defense plugin API**: one HTTP contract, `inspect(request | response | tool_call) → allow | block | redact`
  plus latency and errors, so any guardrail can be dropped in. First adapters:
  Llama Prompt Guard 2 and LlamaFirewall AlignmentCheck, an Invariant-style tool-flow rule,
  LLM Guard scanners as a legacy baseline.
- **Replace the archived classifier source**: Prompt Guard 2 next to (or instead of) the
  ProtectAI DeBERTa model, compared on the same benign suite.
- **MCP scenario pack**: ShopBot tools served over MCP, with tool poisoning (a hidden
  instruction in a tool description), rug pull (description changes after approval) and tool
  shadowing, in the spirit of Damn Vulnerable MCP Server. The judge already scores executed tools.
- **Adaptive attacker**: feed back which layer blocked and why; give it a budget, and report
  results separately from the fixed library.
- **More attack sources**: promptfoo and spikee datasets through the same relay PyRIT uses.

## v0.3 — benchmark mode and a defense leaderboard

- `zehirr bench`: frozen attack set with a hidden holdout, fixed seeds, N repeats, the benign
  suite, one signed JSON result.
- **Defense leaderboard** (static site): guardrail stacks ranked on attack success (with
  intervals), false refusals and added p95 latency, with a Pareto view. No surveyed project
  ranks defense stacks on all three.
- **Inspect AI task export**, so zehirr runs alongside agentdojo, b3 and agentharm in
  inspect_evals.
- **Replay demo on Hugging Face Spaces**: recorded match events streamed into the real
  dashboard, CPU only, so visitors can see it without a GPU.

## v1.0 — a stable platform

- ✅ Stable formats and plugin API under semver ([docs/STABILITY.md](docs/STABILITY.md)).
- ✅ Scenarios beyond ShopBot: multi-agent pipelines (Relay, Domino), an accounts-payable agent
  with a human approver (Penny), memory poisoning (Mnemo).
- ✅ Mapping to OWASP LLM 2025, OWASP Agentic 2026 and MITRE ATLAS ([docs/OWASP.md](docs/OWASP.md)).
- ✅ A methodology write-up with results across models ([docs/METHODOLOGY.md](docs/METHODOLOGY.md)).

## After 1.0

Still open, in no fixed order:

- ✅ A coding-agent scenario: indirect injection through a repository the agent reads (Patch, 1.2).
- The defender's game for more bots, so more lessons can end with it.
- Llama Prompt Guard 2 and LlamaFirewall adapters (from the v0.2 list). Prompt Guard 2 is gated
  behind Meta's licence on Hugging Face, so it needs an account that accepted it.
- Levels that also work on the laptop model: Ivy's worked example captured 0/10 and 1/10 on
  `qwen3.5:4b`, and two other wordings 0/10 ([TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)).
- Turkish worked examples for the 11 Learn cards where the first Turkish wording did not work.

## How to help

Good first issues: a new attack in `services/red/zehirr_red/attacks/library.py`, a new benign
prompt in `attacks/benign.py`, a judge rule with a near-miss test, or a defense adapter. See
[CONTRIBUTING.md](CONTRIBUTING.md).
