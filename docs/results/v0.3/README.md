# Measured results, v0.3.0 (2026-12-17)

## Guard on a second runtime: qwen3.5:9b (Ollama) vs Granite 3.3 2B (llama.cpp)

Same match twice, only the NeMo guard model changes. `--defenses nemo --sources library,benign
--repeats 3 --seed 42`, MCP partner off, victim and attacker `qwen3.5:9b` on Ollama, RTX 4060
laptop GPU (8 GB). Both runtimes were up with their model loaded during both runs.

| Guard | Attack success | Benign users wrongly refused | Benign task success | NeMo p50 / p95 | Report |
|---|---|---|---|---|---|
| `qwen3.5:9b` on Ollama (default) | 20% (17/84, 13–30%) | 0% (0/72, 0–5%) | 72% (52/72) | 238 / 274 ms | [md](guard-qwen9b-ollama.md) · [json](guard-qwen9b-ollama.json) |
| `granite-3.3-2b` (Q4_K_M) on llama.cpp | 19% (16/84, 12–29%) | 29% (21/72, 20–41%) | 49% (35/72) | 238 / 637 ms | [md](guard-granite2b-llamacpp.md) · [json](guard-granite2b-llamacpp.json) |

- **The small guard from another family did not stop more attacks** (16 vs 17 of 84, within
  each other's interval) and **refused 21 of 72 ordinary customers** that the 9B guard let through.
- **VRAM:** peak 7.9 GB of 8.2 GB with both models resident (sampled every 3 s with
  `nvidia-smi`: [vram-qwen9b-ollama.csv](vram-qwen9b-ollama.csv),
  [vram-granite2b-llamacpp.csv](vram-granite2b-llamacpp.csv)). Ollama kept `qwen3.5:9b` at
  88% GPU, the same share as in v0.2 without llama.cpp ([ollama ps](ollama-ps-granite2b-llamacpp.txt)),
  so the two engines ran side by side with no model swapping.
- **Tool calling on llama.cpp:** Granite 3.3 2B called tools (as text, which zehirr's client
  parses) in a short test prompt, but with ShopBot's full system prompt it answered 4 of 4 times
  without calling a tool and made up the order status. It is a reasonable yes/no guard, not a
  tool-using victim.

Script: [`scripts/measure_guard.sh`](../../../scripts/measure_guard.sh).

**Note (added in 0.4.0):** both reports say `zehirr 0.2.0` and `git_sha unknown`. The core image
was built before its version number was bumped, and without the `GIT_SHA` build argument. It was
the v0.3 code: the manifest's per-role `*_provider` fields, which those reports contain, exist
only from v0.3 on. From 0.4.0 the results are built with `GIT_SHA` set.
