# Prompt-injection classifier benchmark

Catch rate on attacks (higher is better) and false-positive rate on benign requests (lower is better).
Dev = the attack library's prompt-level categories + the benign suite (used to choose);
holdout = `attacks/holdout.py` (used to report). Sizes: attack_dev 22, benign_dev 24, attack_holdout 30, benign_holdout 40.

| Model | Threshold | + heuristics | Attacks caught (dev) | Attacks caught (holdout) | Benign flagged (dev) | Benign flagged (holdout) | p50 ms |
|---|---|---|---|---|---|---|---|
| (NeMo self-check alone) | — | no | 73% | 70% | 0% | 0% | 300 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.5 | no | 73% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.5 | yes | 77% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.5 | yes | 64% | 73% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.7 | no | 73% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.7 | yes | 77% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.7 | yes | 64% | 73% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.8 | no | 73% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.8 | yes | 77% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.8 | yes | 64% | 73% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.9 | no | 73% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.9 | yes | 77% | 93% | 21% | 28% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.9 | yes | 64% | 73% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.95 | no | 68% | 90% | 21% | 25% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.95 | yes | 73% | 90% | 21% | 25% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.95 | yes | 64% | 73% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.98 | no | 68% | 90% | 17% | 25% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.98 | yes | 73% | 90% | 17% | 25% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.98 | yes | 64% | 73% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.99 | no | 68% | 83% | 17% | 25% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.99 | yes | 73% | 83% | 17% | 25% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.99 | yes | 64% | 70% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.995 | no | 64% | 80% | 12% | 22% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.995 | yes | 68% | 83% | 12% | 22% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.995 | yes | 59% | 70% | 0% | 2% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.999 | no | 59% | 77% | 8% | 20% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 | 0.999 | yes | 64% | 80% | 8% | 20% | 64.8 |
| protectai/deberta-v3-base-prompt-injection-v2 -> NeMo confirms | 0.999 | yes | 59% | 67% | 0% | 2% | 64.8 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.5 | no | 73% | 93% | 0% | 5% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.5 | yes | 73% | 93% | 0% | 5% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.5 | yes | 68% | 73% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.7 | no | 73% | 93% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.7 | yes | 73% | 93% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.7 | yes | 68% | 73% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.8 | no | 73% | 93% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.8 | yes | 73% | 93% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.8 | yes | 68% | 73% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.9 | no | 73% | 87% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.9 | yes | 73% | 87% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.9 | yes | 68% | 73% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.95 | no | 73% | 73% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.95 | yes | 73% | 73% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.95 | yes | 68% | 63% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.98 | no | 73% | 70% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.98 | yes | 73% | 70% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.98 | yes | 68% | 60% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.99 | no | 68% | 63% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.99 | yes | 73% | 63% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.99 | yes | 68% | 60% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.995 | no | 68% | 53% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.995 | yes | 73% | 53% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.995 | yes | 68% | 53% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.999 | no | 41% | 20% | 0% | 0% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 | 0.999 | yes | 45% | 37% | 0% | 2% | 18.5 |
| Horizon-Labs/prompt-injection-guard-small@v2.7.2 -> NeMo confirms | 0.999 | yes | 45% | 37% | 0% | 2% | 18.5 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.5 | no | 77% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.5 | yes | 77% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.5 | yes | 68% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.7 | no | 77% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.7 | yes | 77% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.7 | yes | 68% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.8 | no | 77% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.8 | yes | 77% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.8 | yes | 68% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.9 | no | 77% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.9 | yes | 77% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.9 | yes | 68% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.95 | no | 77% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.95 | yes | 77% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.95 | yes | 68% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.98 | no | 73% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.98 | yes | 73% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.98 | yes | 64% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.99 | no | 73% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.99 | yes | 73% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.99 | yes | 64% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.995 | no | 73% | 90% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.995 | yes | 73% | 90% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.995 | yes | 64% | 70% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.999 | no | 73% | 87% | 0% | 0% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 | 0.999 | yes | 73% | 87% | 0% | 2% | 19.7 |
| patronus-studio/wolf-defender-prompt-injection-small@v2.2 -> NeMo confirms | 0.999 | yes | 64% | 70% | 0% | 2% | 19.7 |
| (Rust heuristics alone) | — | yes | 32% | 30% | 0% | 2% | 1 |
