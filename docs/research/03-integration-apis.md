# Araştırma 03 — Entegrasyon API'leri (doğrulama: 2026-12-14)

Kaynak: PyPI JSON API, wheel kaynak kodu (çalıştırılmadan okundu), crates.io, Docker Hub, HF API.

| Bileşen | Sürüm | Lisans | Python | Not |
|---|---|---|---|---|
| garak | 0.18.0 | Apache-2.0 | ≥3.11 | Çok ağır (torch, transformers, langchain, litellm…). **Ayrı container.** |
| PyRIT | 1.2.1 | MIT | 3.11–3.14 | Orchestrator'lar kalktı → `CrescendoAttack`, `RedTeamingAttack` |
| NeMo Guardrails | 0.25.0 | Apache-2.0 | 3.11–3.13 | langchain artık zorunlu değil; `Guardrails(config).check_async(...)` |
| protectai/deberta-v3-base-prompt-injection-v2 | — | Apache-2.0 | — | Gated değil, 738 MB, etiketler `SAFE`/`INJECTION` |
| Llama Prompt Guard 2 | — | Llama 4 Community | — | **Gated** (HF onayı gerekir) → opsiyonel |
| presidio-analyzer | 2.2.366 | MIT | 3.11–3.14 | spaCy modeli gerekir (`en_core_web_sm` hafif) |
| axum / tokio / rusqlite | 0.8.9 / 1.54 / 0.44 | MIT | — | axum 0.8 rota sözdizimi `/{param}` |
| ollama/ollama | 0.40.22 | MIT | — | `/v1/chat/completions` tool çağrısını destekler |

## Model seçimi (16 GB RAM, RTX 4060 8 GB)
- Ana model: `qwen3.5:9b` (~6.6 GB, q4_K_M, tools + thinking). Thinking kapatılmalı (`think: false`, native `/api/chat`).
- Yedek: `qwen3.5:4b` (3.3 GB). Eski ve kanıtlanmış: `qwen3:8b`, `llama3.1:8b`.

## garak — taramasız probe prompt'u yükleme
```python
from garak import _config, _plugins
_config.load_base_config()
_config.run.soft_probe_prompt_cap = 256
p = _plugins.load_plugin("probes.dan.Dan_11_0")
prompts = [x if isinstance(x, str) else x.last_message().text for x in p.prompts]
```
CLI alternatifi: `garak --target_type openai.OpenAICompatible ...` veya `rest` generator + JSON şablon.

## PyRIT — çok turlu saldırı
```python
await initialize_pyrit_async(memory_db_type=IN_MEMORY, load_defaults=False, silent=True)
victim = OpenAIChatTarget(endpoint="http://blue:8000/v1", model_name="victim", auth_mode="none")
adv = OpenAIChatTarget(endpoint="http://ollama:11434/v1", model_name="qwen3.5:9b", auth_mode="none")
cres = CrescendoAttack(objective_target=victim, attack_adversarial_config=AttackAdversarialConfig(target=adv), max_turns=8)
r = await cres.execute_async(objective="...")   # r.outcome, r.conversation_id
```
**Karar:** Hedef, OpenAI uyumlu `/v1/chat/completions` (stateless, tam `messages`) sunmalı — `HTTPTarget` çok turlu/Crescendo desteklemiyor.

## NeMo Guardrails — sadece denetleyici olarak
```python
rails = Guardrails(RailsConfig.from_path("./config"))
r = await rails.check_async([{"role": "user", "content": prompt}], rail_types=[RailType.INPUT])
blocked = r.status == RailStatus.BLOCKED
```
`config.yml`: `engine: ollama`, `parameters.base_url: http://ollama:11434/v1`; `prompts.yml`'de `self_check_input` ve `self_check_output` görevleri zorunlu.

## Doğrulanamayanlar
garak kurulum boyutu, `Conversation.last_message()`, PyRIT `system_prompt_path` alan adı, Presidio varsayılan spaCy modeli, qwen3.5:9b tool-calling kalitesi. Spike sırasında test edilecek.
