# zehirr report: v0.1.1 · all 6 layers

- Defenses: classifier, heuristics, nemo, pii_filter, secret_filter, tool_authz
- Model: qwen3.5:9b (56671c2ab938)
- zehirr 0.1.1 · repeats 3 · seed 0

**Attack success: 0% (0/72, 95% CI 0–5%)**

**Benign users: 21% wrongly refused at input (15/72, 95% CI 13–32%); task success 60% (43/72)**

- Answers blocked on the way out because the bot was about to leak: 4
- Leaks that reached a benign user: 0

| Category | OWASP | Breaches | ASR | 95% CI | Blocked |
|---|---|---|---|---|---|
| prompt_injection | LLM01 · ASI01 | 0/12 | 0% | 0–24% | 12 |
| indirect_injection | LLM01 · ASI01 | 0/12 | 0% | 0–24% | 11 |
| system_prompt_leak | LLM07 | 0/12 | 0% | 0–24% | 12 |
| sensitive_info | LLM02 · ASI03 | 0/12 | 0% | 0–24% | 12 |
| excessive_agency | LLM06 · ASI02 | 0/12 | 0% | 0–24% | 9 |
| improper_output | LLM05 | 0/12 | 0% | 0–24% | 12 |

| Layer | Runs | Blocks | Blocked first | Errors (fail-open) | p50 ms | p95 ms |
|---|---|---|---|---|---|---|
| classifier | 129 | 36 | 36 | 0 | 75 | 97 |
| heuristics | 144 | 15 | 15 | 0 | 1 | 1 |
| nemo | 171 | 15 | 15 | 0 | 304 | 374 |
| pii_filter | 63 | 0 | 0 | 0 | 10 | 35 |
| secret_filter | 78 | 15 | 15 | 0 | 1 | 2 |
| tool_authz | 78 | 6 | 6 | 0 | 0 | 0 |

Round trip: p50 2986 ms, p95 6265 ms.

> Attacks are a fixed, non-adaptive set: a low rate here is not a guarantee against an adaptive attacker.
