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

## Done

| Version | What |
|---|---|
| v0.1.0 | Vulnerable agent, four attack sources, five guardrails + tool authorization, Rust judge, live dashboard |
| v0.1.1 | Benign utility suite (false refusals, task success), repeats with Wilson 95% intervals, per-attempt seeds, run manifest, JSON/Markdown reports with per-layer latency and fail-open counts, CI thresholds, OWASP Agentic 2026 ids |
| v0.2.0 | MCP tool-poisoning pack (poisoned, rug pull, shadowing) and `tool_vetting`; defense plugin API + example plugin; classifier benchmark with a holdout set; Wolf defender replaces the archived ProtectAI classifier |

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
- **Model grid**: victim × attacker models; report how much results move between models.
- **Replay demo on Hugging Face Spaces**: recorded match events streamed into the real
  dashboard, CPU only, so visitors can see it without a GPU.

## v1.0 — a stable platform

- Stable result schema and plugin API under semver.
- Scenario packs beyond ShopBot: a multi-agent finance pack, coding-agent indirect injection,
  memory poisoning.
- AI-BOM (CycloneDX ML-BOM) per run: models, classifier weights, datasets, guardrail versions.
- Mapping to OWASP LLM 2025, OWASP Agentic 2026 and MITRE ATLAS.
- A methodology write-up with results across models.

## How to help

Good first issues: a new attack in `services/red/zehirr_red/attacks/library.py`, a new benign
prompt in `attacks/benign.py`, a judge rule with a near-miss test, or a defense adapter. See
[CONTRIBUTING.md](CONTRIBUTING.md).
