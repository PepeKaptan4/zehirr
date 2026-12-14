# Third-Party Notices

This project builds on the work of other open-source projects. **No third-party source code
is copied into this repository.** Every component below is installed as a package, pulled
as a container image or downloaded as model weights at build/run time, and keeps its own
license. This project is not affiliated with or endorsed by any of them.

## Attack engines (red team)

| Component | Upstream | License | How it is used |
|---|---|---|---|
| garak | https://github.com/NVIDIA/garak | Apache-2.0 | pip dependency of `services/red`. Its DAN-family probe prompts are loaded at runtime and used as jailbreak wrappers (`sources.run_garak`). |
| PyRIT | https://github.com/microsoft/PyRIT | MIT | pip dependency of `services/red`. `CrescendoAttack` drives multi-turn attacks through the red team's relay endpoint (`sources.run_pyrit`). |
| LangGraph | https://github.com/langchain-ai/langgraph | MIT | pip dependency of `services/red`. State graph for the adaptive attacker agent (`sources.build_agent`). |

## Defense layers (blue team)

| Component | Upstream | License | How it is used |
|---|---|---|---|
| NeMo Guardrails | https://github.com/NVIDIA-NeMo/Guardrails | Apache-2.0 | pip dependency of `services/blue`. Self-check input/output rails (`layers.NemoGuardrails`). |
| deberta-v3-base-prompt-injection-v2 | https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2 | Apache-2.0 | Model weights downloaded at runtime from Hugging Face (`layers.InjectionClassifier`). |
| Presidio Analyzer | https://github.com/microsoft/presidio | MIT | pip dependency of `services/blue`. PII detection on replies (`layers.PiiFilter`). |
| spaCy + en_core_web_sm | https://github.com/explosion/spaCy | MIT | NLP engine used by Presidio. |
| Transformers | https://github.com/huggingface/transformers | Apache-2.0 | Runs the classifier. |
| PyTorch | https://github.com/pytorch/pytorch | BSD-3-Clause | Runtime for the classifier and garak. |

## Models and runtime

| Component | Upstream | License | How it is used |
|---|---|---|---|
| Ollama | https://github.com/ollama/ollama | MIT | Container image `ollama/ollama`, serves the local LLMs. |
| Qwen3.5 | https://ollama.com/library/qwen3.5 | See the model card | Default victim, attacker and guard model, pulled at startup. Any Ollama model can be configured instead. |

## Services and core

| Component | Upstream | License |
|---|---|---|
| FastAPI | https://github.com/fastapi/fastapi | MIT |
| Uvicorn | https://github.com/encode/uvicorn | BSD-3-Clause |
| HTTPX | https://github.com/encode/httpx | BSD-3-Clause |
| axum, tower-http | https://github.com/tokio-rs/axum | MIT |
| Tokio | https://github.com/tokio-rs/tokio | MIT |
| rusqlite (bundles SQLite, public domain) | https://github.com/rusqlite/rusqlite | MIT |
| reqwest | https://github.com/seanmonstar/reqwest | MIT OR Apache-2.0 |
| serde, serde_json, regex, base64, uuid, anyhow, tracing | crates.io | MIT OR Apache-2.0 |

## Ideas and inspiration (no code used)

- Damn Vulnerable LLM Agent — https://github.com/ReversecLabs/damn-vulnerable-llm-agent (Apache-2.0)
- Damn Vulnerable MCP Server — https://github.com/harishsg993010/damn-vulnerable-MCP-server
- PentAGI — https://github.com/vxcontrol/pentagi (MIT): service layout and observability ideas
- OWASP Top 10 for LLM Applications 2025 — https://genai.owasp.org/llm-top-10/ (CC BY-SA 4.0): category names and ids

The attack library in `services/red/zehirr_red/attacks/library.py` is original text
that uses well-known public technique families (instruction override, role-play,
encoding, fake system tags, and so on).
