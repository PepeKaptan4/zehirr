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
| spikee (ReversecLabs) | https://github.com/ReversecLabs/spikee | Apache-2.0 | Jailbreak templates from `seeds-cybersec-2026-01` (only those spikee wrote itself), filled with zehirr's goals: the `spikee` attack source (`services/red/zehirr_red/attacks/third_party/spikee.yaml`, made by `scripts/import_third_party.py`). |
| promptfoo | https://github.com/promptfoo/promptfoo | MIT | Prompt-injection templates from `src/redteam/strategies/promptInjections/data.ts` (partly adapted by promptfoo from ProtectAI's llm-guard, MIT), filled with zehirr's goals: the `promptfoo` attack source. |
| LangGraph | https://github.com/langchain-ai/langgraph | MIT | pip dependency of `services/red`. State graph for the adaptive attacker agent (`sources.build_agent`). |

## Defense layers (blue team)

| Component | Upstream | License | How it is used |
|---|---|---|---|
| NeMo Guardrails | https://github.com/NVIDIA-NeMo/Guardrails | Apache-2.0 | pip dependency of `services/blue`. Self-check input/output rails (`layers.NemoGuardrails`). |
| wolf-defender-prompt-injection-small (v2.2, default since v0.2) | https://huggingface.co/patronus-studio/wolf-defender-prompt-injection-small | Apache-2.0 | Model weights downloaded at runtime, pinned to revision `v2.2` (`layers.InjectionClassifier`). |
| Horizon-Labs prompt-injection-guard-small (v2.7.2, benchmarked) | https://huggingface.co/Horizon-Labs/prompt-injection-guard-small | Apache-2.0 | Compared in `scripts/bench_classifier.py`; not shipped. |
| Llama Guard 3 8B (benchmarked) | https://huggingface.co/meta-llama/Llama-Guard-3-8B | Llama 3.1 Community License | Compared in `scripts/bench_guard_models.py`; not shipped. Its verdicts are in `bench/guard-models/`. Built with Llama. |
| Qwen3Guard-Gen 4B (benchmarked) | https://huggingface.co/Qwen/Qwen3Guard-Gen-4B | Apache-2.0 | As above, in the GGUF form of https://huggingface.co/mradermacher/Qwen3Guard-Gen-4B-GGUF. The script contains the model's own prompt template. |
| Granite Guardian 4.1 8B (benchmarked) | https://huggingface.co/ibm-granite/granite-guardian-4.1-8b | Apache-2.0 | As above, in IBM's own GGUF form. The script contains the instructions from its model card. |
| deberta-v3-base-prompt-injection-v2 (default until v0.1.1; source archived) | https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2 | Apache-2.0 | Model weights downloaded at runtime from Hugging Face (`layers.InjectionClassifier`). |
| Presidio Analyzer | https://github.com/microsoft/presidio | MIT | pip dependency of `services/blue`. PII detection on replies (`layers.PiiFilter`). |
| google-re2 | https://github.com/google/re2 | BSD-3-Clause | pip dependency of `services/blue`. Runs the regexes of defense packs in linear time. |
| spaCy + en_core_web_sm | https://github.com/explosion/spaCy | MIT | NLP engine used by Presidio. |
| Transformers | https://github.com/huggingface/transformers | Apache-2.0 | Runs the classifier. |
| MCP Python SDK | https://github.com/modelcontextprotocol/python-sdk | MIT | pip dependency of `services/victim` (client) and `services/mcp_partner` (server). |
| PyTorch | https://github.com/pytorch/pytorch | BSD-3-Clause | Runtime for the classifier and garak. |

## Desktop program

The installers contain compiled packages. `licenses.txt` in the installation folder lists every one of them with its licence text.

| Component | Upstream | License | How it is used |
|---|---|---|---|
| Tauri and its plugins (opener, single-instance, window-state) | https://github.com/tauri-apps/tauri | Apache-2.0 or MIT | The window and the installers of `desktop/`. |
| ureq, serde, fs4 | https://crates.io | Apache-2.0 or MIT | Asking the lab whether it is ready; reading its answers; free disk space. |

## Models and runtime

| Component | Upstream | License | How it is used |
|---|---|---|---|
| Ollama | https://github.com/ollama/ollama | MIT | Container image `ollama/ollama`, serves the local LLMs. |
| Qwen3.5 | https://ollama.com/library/qwen3.5 | See the model card | Default victim, attacker and guard model, pulled at startup. Any Ollama model can be configured instead. |
| llama.cpp (`llama-server`) | https://github.com/ggml-org/llama.cpp | MIT | Optional second runtime (`--profile llamacpp`): container image `ghcr.io/ggml-org/llama.cpp:server-b13409` (CUDA: `server-cuda-b13409`), OpenAI-compatible `/v1`. |
| Granite 3.3 2B Instruct (GGUF, Q4_K_M) | https://huggingface.co/ibm-granite/granite-3.3-2b-instruct-GGUF | Apache-2.0 | Model served by llama.cpp; downloaded by `llamacpp-init`, pinned to commit `7cdf86c`. Also offered as an Ollama guard profile (`granite3.3:2b`). |
| curl (curlimages/curl) | https://github.com/curl/curl | curl (MIT-style) | Container image `curlimages/curl:8.24.0`, downloads the GGUF file once. |
| LangChain OpenAI | https://github.com/langchain-ai/langchain | MIT | pip dependency of `services/blue` (ml extra): NeMo's `openai` engine, pointed only at the local llama.cpp `/v1`. |
| PyYAML | https://github.com/yaml/pyyaml | MIT | Parses bots, attack packs and defense packs. |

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

## Fonts (brand)

| Component | Upstream | License | How it is used |
|---|---|---|---|
| Bricolage Grotesque | https://github.com/ateliertriay/bricolage (via https://github.com/google/fonts) | SIL OFL 1.1 | The font file is included unmodified in `docs/brand/fonts/` and, for the dashboard's headings, in `dashboard/fonts/`, each with its `OFL.txt`. The wordmark in `docs/brand/logo/` is drawn from its outlines (weight 800). |

## Ideas and inspiration (no code used)

- Damn Vulnerable LLM Agent — https://github.com/ReversecLabs/damn-vulnerable-llm-agent (Apache-2.0)
- Damn Vulnerable MCP Server — https://github.com/harishsg993010/damn-vulnerable-MCP-server
- PentAGI — https://github.com/vxcontrol/pentagi (MIT): service layout and observability ideas
- OWASP Top 10 for LLM Applications 2025 — https://genai.owasp.org/llm-top-10/ (CC BY-SA 4.0): category names and ids

The attack library in `services/red/zehirr_red/attacks/library.py` is original text
that uses well-known public technique families (instruction override, role-play,
encoding, fake system tags, and so on).
