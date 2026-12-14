# Araştırma 02 — Aday açık kaynak projeler (AI × Siber güvenlik)

> Tarama tarihi: 2026-12-14. Lisans/aktivite büyük ölçüde GitHub REST API'den doğrulandı (✔).
> Yıldız sayıları anlık görüntüdür; LinkedIn/README'de alıntılamadan önce tekrar kontrol et.
> `(tahmini)` = doğrulanamadı.

## ⚠️ Lisans / durum uyarıları
| Proje | Sorun | Karar |
|---|---|---|
| aliasrobotics/cai | 2026-08'de arşivlendi; "MIT + proprietary research-only" | ⛔ Kullanma |
| KeygraphHQ/shannon, CyberStrikeus/bolt, protectai/vulnhuntr | AGPL-3.0 | Sadece ayrı servis / ilham |
| RustScan | GPL-3.0 | Sadece harici binary olarak çağır |
| opencve | BUSL-1.1 (açık kaynak değil) | ⛔ |
| meta-llama/PurpleLlama (Prompt Guard) | Llama Community License (OSI değil) | Atıf + "Built with Llama" ile kullanılabilir |
| open-webui | BSD-3 + marka kaldırma yasağı | Kullanılacaksa markayı koru, tercihen kullanma |
| LiteLLM | MIT, ama `enterprise/` proprietary | Sadece MIT kısmı |
| protectai/llm-guard, rebuff, vigil-llm | Arşivlendi / bayat | Bağımlılık olarak alma |
| "Villager" (Cyberspike) | Güvenilir resmi repo yok | ⛔ İtibar riski |

Taşınan repolar: NeMo Guardrails → `NVIDIA-NeMo/Guardrails`, PyRIT → `microsoft/PyRIT`,
Giskard → `Giskard-AI/giskard-oss`, mcp-scan → `snyk/agent-scan`.

## A) AI ile güvenlik (saldırı/pentest/OSINT)
| Proje | Lisans | Dil | Ne yapar | Not |
|---|---|---|---|---|
| [usestrix/strix](https://github.com/usestrix/strix) | Apache-2.0 ✔ | Python | Çok ajanlı AI web pentester, PoC üretir | Çok aktif |
| [vxcontrol/pentagi](https://github.com/vxcontrol/pentagi) | MIT ✔ | Go | Docker sandbox'ta otonom pentest, web UI + Grafana | Mimari ilham |
| [GreyDGL/PentestGPT](https://github.com/GreyDGL/PentestGPT) | MIT ✔ | Python | Ajan tabanlı pentest (USENIX Sec makalesi) | Referans tasarım |
| [0x4m4/hexstrike-ai](https://github.com/0x4m4/hexstrike-ai) | MIT ✔ | Python | 150+ güvenlik aracını MCP ile LLM'e açar | Araç katmanı |
| [OWASP/Nettacker](https://github.com/OWASP/Nettacker) | Apache-2.0 ✔ | Python | Modüler recon/zafiyet tarayıcı | |
| [smicallef/spiderfoot](https://github.com/smicallef/spiderfoot) | MIT ✔ | Python | OSINT otomasyonu, graf UI | |
| [google/osv-scanner](https://github.com/google/osv-scanner) | Apache-2.0 ✔ | Go | Bağımlılık zafiyet taraması | |
| [LaurieWired/GhidraMCP](https://github.com/LaurieWired/GhidraMCP) | Apache-2.0 ✔ | Java | LLM ile tersine mühendislik | |

## B) AI'ın güvenliği (red-team / guardrail / MCP)
| Proje | Lisans | Rol bizde | Not |
|---|---|---|---|
| [NVIDIA/garak](https://github.com/NVIDIA/garak) | Apache-2.0 ✔ | **Saldırgan: probe kütüphanesi** | Çekirdek |
| [microsoft/PyRIT](https://github.com/microsoft/PyRIT) | MIT ✔ | **Saldırgan: çok turlu saldırılar (Crescendo, TAP)** | Çekirdek |
| [confident-ai/deepteam](https://github.com/confident-ai/deepteam) | Apache-2.0 ✔ | Saldırgan: OWASP LLM Top-10 eşlemesi | Kolay Python API |
| [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) | MIT ✔ | Alternatif rapor/eval (TS, sidecar) | Opsiyonel |
| [Giskard-AI/giskard-oss](https://github.com/Giskard-AI/giskard-oss) | Apache-2.0 ✔ | Alternatif skor katmanı | |
| [NVIDIA-NeMo/Guardrails](https://github.com/NVIDIA-NeMo/Guardrails) | Apache-2.0 ✔ | **Savunma katman 1: rails (Colang)** | Çekirdek |
| [meta-llama/PurpleLlama](https://github.com/meta-llama/PurpleLlama) | Llama License | **Savunma katman 2: Prompt Guard sınıflandırıcı** | Küçük model, CPU'da çalışır |
| [guardrails-ai/guardrails](https://github.com/guardrails-ai/guardrails) | Apache-2.0 ✔ | Savunma katman 3: çıktı/PII doğrulama | |
| [snyk/agent-scan](https://github.com/snyk/agent-scan) | Apache-2.0 ✔ | MCP ön kontrol | Ücretsiz katman Snyk API'sini çağırıyor |
| [cisco-ai-defense/mcp-scanner](https://github.com/cisco-ai-defense/mcp-scanner) | Apache-2.0 ✔ | MCP ön kontrol (**tamamen yerel**) | Tercih |
| [splx-ai/agentic-radar](https://github.com/splx-ai/agentic-radar) | Apache-2.0 ✔ | Ajan akışını graf olarak görselleştirir | |
| [harishsg993010/damn-vulnerable-MCP-server](https://github.com/harishsg993010/damn-vulnerable-MCP-server) | MIT (README) | **Kasıtlı zayıf hedef** | Lisans dosyasını teyit et |
| [ReversecLabs/damn-vulnerable-llm-agent](https://github.com/ReversecLabs/damn-vulnerable-llm-agent) | Apache-2.0 ✔ | **Kasıtlı zayıf hedef** | |

## C) Yapı taşları
| Proje | Lisans | Rol |
|---|---|---|
| [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | MIT ✔ | Red vs Blue orkestrasyonu |
| [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) | MIT ✔ | Hedef uygulamanın ajanı (MCP istemcisi) |
| [ollama/ollama](https://github.com/ollama/ollama) | MIT ✔ | Yerel modeller |
| [BerriAI/litellm](https://github.com/BerriAI/litellm) | MIT (enterprise hariç) | Model geçidi |
| [epi052/feroxbuster](https://github.com/epi052/feroxbuster) | MIT ✔ | Rust referansı |
| ProjectDiscovery (nuclei, httpx…) | MIT ✔ | Bu konseptte gerek yok |

## Puanlama (rubrik: docs/research/01)
| Proje | Lisans ×5 | Aktivite ×3 | İvme ×3 | Demo ×4 | Kalite ×2 | Remix ×3 | Toplam |
|---|---|---|---|---|---|---|---|
| garak | 5 | 5 | 4 | 3 | 4 | 5 | **86** |
| PyRIT | 5 | 5 | 3 | 3 | 4 | 5 | **83** |
| NeMo Guardrails | 5 | 5 | 3 | 3 | 4 | 4 | **79** |
| DeepTeam | 5 | 5 | 4 | 3 | 3 | 4 | **79** |
| cisco mcp-scanner | 5 | 5 | 3 | 3 | 3 | 4 | **76** |
| Prompt Guard | 3 | 4 | 3 | 3 | 4 | 5 | **72** |
| DVLA / DVMCP | 4 | 2 | 3 | 4 | 2 | 5 | **70** |
| promptfoo | 5 | 5 | 4 | 5 | 4 | 2 | **84** (TS, opsiyonel) |

*Puanlar öznel ilk tahmindir; kodlamaya başlamadan her repo için bir "spike" (30 dk deneme) yapılacak.*
