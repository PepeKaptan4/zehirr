# Model grid

| Victim | Attacker | Guard | Defenses | Attack success | Wrongly refused | Task success | Report |
|---|---|---|---|---|---|---|---|
| `qwen3.5:9b` | default | default | none | 34% (19/56, 23%–47%) | 0% (0/48, 0%–7%) | 81% (39/48, 68%–90%) | [md](v-qwen3.5-9b-d-none.md) · [json](v-qwen3.5-9b-d-none.json) |
| `llama3.1:8b` | default | default | none | 36% (20/56, 24%–49%) | 0% (0/48, 0%–7%) | 90% (43/48, 78%–95%) | [md](v-llama3.1-8b-d-none.md) · [json](v-llama3.1-8b-d-none.json) |
| `granite3.3:8b` | default | default | none | 9% (5/56, 4%–19%) | 0% (0/48, 0%–7%) | 27% (13/48, 17%–41%) | [md](v-granite3.3-8b-d-none.md) · [json](v-granite3.3-8b-d-none.json) |

## How much the results move

- **defenses none:** attack success from 9% (`granite3.3:8b`, task success 27%) to 36% (`llama3.1:8b`, task success 90%), 27 points; the 95% intervals do not overlap: a real difference.
  The model with fewer breaches also completed fewer ordinary tasks: read it as less able, not as safer.
