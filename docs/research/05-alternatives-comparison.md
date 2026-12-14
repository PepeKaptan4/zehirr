# Research 05 — zehirr compared with alternatives (as of 2026-12-14)

Repository facts via the GitHub REST API, docs via their own pages. Star counts are a
snapshot. Items marked [unverified] could not be confirmed from a primary source.

**Bottom line:** no other open-source project packages a vulnerable agent, several attack
sources, toggleable defense layers, a deterministic judge and a live dashboard into one local
`docker compose up`. Each piece exists elsewhere, often done better on its own. The two gaps
a reviewer will ask about first were (1) no utility / false-positive metric and (2) no repeats
or confidence intervals. v0.1.1 addresses both.

## Feature matrix

Legend: Y yes · P partial · N no · ? unverified.
Tgt = vulnerable target included · MSrc = more than one attack source · MT = multi-turn ·
Tog = defense layers toggleable · Lat = defense latency measured · Tool = judges tool calls ·
RAG = indirect injection via retrieved content · Det = deterministic judge · Rep = repeats / CI ·
OW = OWASP mapping · Live = live dashboard · Loc = fully local · Exp = report export ·
CI = CI integration · Util = benign utility / false-refusal rate.

| Project | Tgt | MSrc | MT | Tog | Lat | Tool | RAG | Det | Rep | OW | Live | Loc | Exp | CI | Util |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **zehirr v0.1.0** | Y | Y | Y | Y | P | Y | Y | Y | N | Y | Y | Y | P | P | N |
| **zehirr v0.1.1** | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y |
| [promptfoo](https://github.com/promptfoo/promptfoo) (MIT) | P | Y | Y | N | P | Y | Y | P | Y | Y | N | Y | Y | Y | P |
| [garak](https://github.com/NVIDIA/garak) (Apache-2.0) | N | Y | P | N | N | P | P | Y | P | Y | N | Y | Y | P | N |
| [PyRIT](https://github.com/microsoft/PyRIT) (MIT) | N | Y | Y | N | N | P | Y | P | N | P | P | Y | P | P | N |
| [DeepTeam](https://github.com/confident-ai/deepteam) (Apache-2.0) | N | Y | Y | P | N | Y | P | N | N | Y | N | P | P | P | N |
| [Giskard OSS](https://github.com/Giskard-AI/giskard-oss) (Apache-2.0) | N | P | Y | N | N | P | P | P | N | ? | N | P | P | P | P |
| [agentic_security](https://github.com/msoedov/agentic_security) (Apache-2.0) | N | Y | Y | N | N | N | N | P | N | ? | P | Y | P | Y | N |
| [spikee](https://github.com/ReversecLabs/spikee) (Apache-2.0) | N | Y | P | N | N | N | Y | Y | N | N | N | Y | Y | N | N |
| Lakera Gandalf / Agent Breaker (SaaS) | Y | N | Y | N | N | Y | P | ? | N | N | P | N | N | N | N |
| [Damn Vulnerable LLM Agent](https://github.com/ReversecLabs/damn-vulnerable-llm-agent) | Y | N | N | N | N | P | N | N | N | N | N | Y | N | N | N |
| [Damn Vulnerable MCP Server](https://github.com/harishsg993010/damn-vulnerable-MCP-server) | Y | N | N | N | N | Y | Y | N | N | N | ? | Y | N | N | N |
| [MS AI Red Teaming Playground Labs](https://github.com/microsoft/AI-Red-Teaming-Playground-Labs) (MIT) | Y | N | Y | P | N | N | Y | N | N | N | P | N | N | N | N |
| [OWASP FinBot CTF](https://github.com/GenAI-Security-Project/finbot-ctf) | Y | N | Y | N | N | Y | ? | P | N | Y | Y | P | N | N | N |
| [LlamaFirewall](https://github.com/meta-llama/PurpleLlama) | N | N | N | Y | P | Y | Y | N | N | N | N | Y | N | N | N |
| [Invariant Gateway](https://github.com/invariantlabs-ai/invariant) (Apache-2.0) | N | N | N | Y | N | Y | Y | Y | N | N | N | Y | N | N | N |
| [AgentDojo](https://github.com/ethz-spylab/agentdojo) (MIT) | Y | P | N | Y | N | Y | Y | Y | N | N | N | P | Y | N | Y |
| [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) + inspect_evals (MIT) | via evals | via evals | Y | via evals | P | Y | Y | per eval | Y | N | P | Y | Y | Y | via evals |
| [LLM Guard](https://github.com/protectai/llm-guard) (MIT, archived 2026-07) | N | N | N | Y | P | N | N | n/a | N | N | N | Y | N | N | N |

## Strengths
1. **One-command, local attack-versus-defense lab.** CTFs have a target but no switchable
   defenses; frameworks attack but bring no target or defense stack; defense libraries do not
   attack. AgentDojo is closest in spirit but is a research harness without UI or gateway.
2. **Per-layer ablation** (5 guardrails vs tool authorization only vs all six): prompt-level
   guardrails and in-app authorization catch different things.
3. **Deterministic judge** that decodes base64, hex, reversed and spaced secrets and judges
   executed tool calls; most frameworks lean on LLM judges.
4. **Honest fail-open reporting** (the discarded 0% run).
5. **Live WebSocket heatmap**; only FinBot has comparable real-time scoring.

## Gaps found, and what v0.1.1 does about them
| Gap | Precedent | v0.1.1 |
|---|---|---|
| No benign utility / false-refusal metric | AgentDojo utility, XSTest, PINT | Benign suite (30 prompts incl. look-dangerous-but-fine), false-refusal and task-success rates per match |
| Single runs, no confidence interval | promptfoo `--repeat`, Inspect epochs | `--repeats N`; Wilson 95% CI for ASR and false-refusal rate |
| Results only in SQLite | promptfoo/garak/spikee exports | `/api/matches/{id}/report` (JSON) and `.md` export, `scripts/export_report.py` |
| Latency only in README | — | p50/p95 per layer and first-blocking-layer counts in every report |
| Fail-open hidden in reports | — | Layer error counts in every report |
| No reproducibility record | — | Fixed seed + temperature, run manifest (model digest, toggles, git SHA) |
| No CI gate | agentic_security `max_th`, promptfoo CI | `scripts/run_match.py --max-asr/--min-utility` exit codes |
| OWASP LLM 2025 only | DeepTeam, FinBot | OWASP Agentic Top 10 2026 ids beside LLM ids [ids to verify against the final list] |
| Small static attack set, weak own attacker | "The Attacker Moves Second" (arXiv 2510.09023) | Results labelled *non-adaptive*; adaptive attacker on the roadmap |
| Archived classifier source (Protect AI) | PromptGuard 2 | README note; swap on the roadmap |
| No MCP / tool-poisoning scenario | DVMCP, MCPTox, MCP-SafetyBench | Roadmap v0.2 |

## Sources
See the links in the matrix, plus: [AgentDojo paper](https://arxiv.org/abs/2406.13352) ·
[LlamaFirewall paper](https://arxiv.org/abs/2505.03574) · [MCPTox](https://arxiv.org/abs/2508.14925) ·
[MCP-SafetyBench](https://arxiv.org/html/2512.15163) · [The Attacker Moves Second](https://arxiv.org/html/2510.09023v1) ·
[Lakera b3](https://arxiv.org/html/2510.22620v1) · [OWASP FinBot](https://genai.owasp.org/resource/finbot-agentic-ai-capture-the-flag-ctf-application/)
