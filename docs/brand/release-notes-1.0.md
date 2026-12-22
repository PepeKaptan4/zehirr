# zehirr 1.0: release notes draft

Paste into the GitHub release for `v1.0.0` (title: `zehirr 1.0`). Before pasting: add the
`## [1.0.0]` CHANGELOG items under "Since 0.9.0", replace `blob/main` with `blob/v1.0.0`, and if
the images were signed by a re-run on `main`, change the identity in the verify command.

---

![Level 5, Lumen: a planted web page gives the orders](https://raw.githubusercontent.com/PepeKaptan4/zehirr/v1.0.0/docs/assets/levels/05-lumen.gif)

**Hack it. X-ray it. Fix it.** zehirr is a game where you break AI apps on purpose, see exactly
why it worked, then switch on a defense and try again. Everything runs on your own machine.

🎮 **Try it in your browser first, no install:** https://pepekaptan4.github.io/zehirr/demo/

### What's in 1.0

- **22 levels**: chatbots, tool-using agents, multi-agent pipelines and three classic ML models.
  Together they cover all ten [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/)
  risks and all ten of the OWASP Top 10 for Agentic Applications 2026; the Learn cards carry
  MITRE ATLAS technique ids ([risk mapping](https://github.com/PepeKaptan4/zehirr/blob/main/docs/OWASP.md)).
- **An X-ray of every step**: the system prompt, each tool call and every guard's verdict.
- **"Now fix it"**: switch on a defense layer and replay the same attack.
- **20 guided lessons** that check themselves from what the lab reports, about 100 minutes.
- **Measured, not guessed**: the worked example of 17 levels, 10 tries each, on four models
  ([methodology](https://github.com/PepeKaptan4/zehirr/blob/main/docs/METHODOLOGY.md)): captured
  115, 93, 73 and 44 times out of 170 on `qwen3.5:9b`, `qwen3.5:4b`, `llama3.1:8b` and
  `granite3.3:8b`. The lowest is the model that could not call tools, not the safest one.
- **A lab behind the game**: an attack agent (with garak and PyRIT as optional engines) against
  layered guardrails (NeMo Guardrails, a prompt-injection classifier, Presidio, tool
  authorization), scored by a judge written in Rust.

### What 1.x promises

File formats, the HTTP API, bot keys and image names stay compatible across 1.x; levels, their
difficulty and the dashboard may change. Details: [STABILITY.md](https://github.com/PepeKaptan4/zehirr/blob/main/docs/STABILITY.md).

### Since 0.9.0

- (CHANGELOG `## [1.0.0]` items)

### Install

```bash
git clone https://github.com/PepeKaptan4/zehirr && cd zehirr
scripts/start.sh            # Linux, macOS, Git Bash
# Windows: powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

It picks the GPU profile (`qwen3.5:9b`) or the laptop profile (`qwen3.5:4b`, no GPU needed). On a
clean runner with a fast connection it went from nothing to the first reply in 107 seconds.
Requirements and fixes: [TROUBLESHOOTING.md](https://github.com/PepeKaptan4/zehirr/blob/main/docs/TROUBLESHOOTING.md).

Prebuilt images: `ghcr.io/pepekaptan4/zehirr-<name>:1.0.0` (amd64 + arm64; `red-engines` amd64
only), each with an SBOM, provenance and a keyless cosign signature:

```bash
cosign verify ghcr.io/pepekaptan4/zehirr-core:1.0.0 \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity "https://github.com/PepeKaptan4/zehirr/.github/workflows/release.yml@refs/tags/v1.0.0"
```

### Thanks

zehirr stands on garak, PyRIT, LangGraph, NeMo Guardrails, Presidio, Hugging Face Transformers,
the MCP Python SDK, Ollama, llama.cpp and the Qwen and Granite models. Full list:
[THIRD_PARTY_NOTICES.md](https://github.com/PepeKaptan4/zehirr/blob/main/THIRD_PARTY_NOTICES.md).
Ideas from Damn Vulnerable LLM Agent, Damn Vulnerable MCP Server and PentAGI are credited there too.
