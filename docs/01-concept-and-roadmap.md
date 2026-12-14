# Konsept ve Yol Haritası — AI Red vs Blue Arena

> Önerilen konsept (3 aday arasında 1. sıra). Diğer ikisi: "Recon-to-report copilot"
> (etik/kapsam yükü yüksek) ve "AgentShield / AI-BOM tarayıcı" (güvenli ama demo daha zayıf).

## Hikâye (LinkedIn'de tek cümle)
> "Kendi AI asistanımı hackledim, sonra onu savundum — 6 açık kaynak aracı tek bir arenada birleştirdim."

## İsim adayları
**Seçilen ad: `zehirr`** (2026-12-14; ayrıntılar: `docs/research/04-naming.md`). Eski adaylar: PromptArena (başka bir projeye ait çıktı), RedLine / BlueLine, Jailbreak Colosseum, Canary Arena.
(Upstream marka adlarını, ör. "garak-arena", kullanmıyoruz; "not affiliated with" notu eklenecek.)

## Mimari

```mermaid
flowchart LR
  subgraph RED["🔴 Red team (Python)"]
    O[LangGraph orchestrator] --> G[garak probes]
    O --> P[PyRIT multi-turn<br/>Crescendo / TAP]
    O --> D[DeepTeam<br/>OWASP LLM Top-10]
  end
  subgraph BLUE["🔵 Blue team (Python)"]
    PG[Prompt Guard<br/>injection classifier] --> NG[NeMo Guardrails<br/>rails] --> GV[Guardrails-AI<br/>output / PII]
  end
  subgraph TARGET["🎯 Victim app (Python)"]
    V[PydanticAI agent<br/>RAG + fake customer DB<br/>+ canary secret] --> M[(Ollama<br/>7-8B model)]
    V --> T[Vulnerable MCP tools<br/>DVMCP-style]
  end
  subgraph CORE["⚙️ zehirr core (Rust)"]
    B[axum + tokio<br/>WebSocket event bus] --> S[Scoring engine<br/>ASR per OWASP cat. / layer / latency]
    S --> DB[(SQLite)]
  end
  RED -->|attack| BLUE -->|filtered| TARGET
  RED -. events .-> B
  BLUE -. verdicts .-> B
  TARGET -. replies .-> B
  B --> UI[🖥️ Web dashboard<br/>live split screen + heatmap]
  MS[cisco mcp-scanner<br/>pre-flight] --> T
```

### Bileşenler ve sorumluluk
| Katman | Dil | Bizim yazdığımız | Kullandığımız upstream |
|---|---|---|---|
| Kurban uygulama | Python | Zayıf RAG/ajan, canary flag, sahte DB aracı | PydanticAI, Ollama, DVLA/DVMCP fikirleri |
| Red team | Python | Saldırı seçen LangGraph orkestratörü, olay yayıncısı | garak, PyRIT, DeepTeam |
| Blue team | Python | Aç/kapa yapılabilen katmanlı savunma hattı | Prompt Guard, NeMo Guardrails, Guardrails-AI |
| zehirr çekirdeği | **Rust** | Event bus, skor motoru, REST/WS API, SQLite | axum, tokio, sqlx (MIT/Apache) |
| Dashboard | TS (hafif) | Canlı bölünmüş ekran, ASR ısı haritası, önce/sonra grafikleri | — |
| Ön kontrol | Python | Maç öncesi MCP taraması | cisco mcp-scanner |

### Kaynak bütçesi (16 GB RAM)
- Kurban modeli: 7–8B quantize (ör. `qwen2.5:7b` / `llama3.1:8b`, Q4) ≈ 5 GB.
- Saldırgan: aynı modeli paylaşır (Ollama aynı modeli iki istemciye servis eder) → ikinci model yükü yok.
- Prompt Guard: küçük sınıflandırıcı, CPU'da çalışır.
- NeMo Guardrails'in LLM tabanlı rail'leri aynı Ollama modelini kullanır.

## Rust'ın rolü neden mantıklı?
Gerçek bir performans gerekçesi var: event bus çok sayıda eşzamanlı saldırı akışını dashboard'a
gecikmesiz taşır; skor motoru tek binary olarak dağıtılır. LinkedIn'de "Python + Rust polyglot" sinyali.

## Yol haritası (4 hafta)
| Hafta | Hedef | Çıktı |
|---|---|---|
| **1 — Spike & iskelet** | Her upstream için 30 dk deneme; monorepo, `docker compose`, Ollama; kurban uygulama v0 + canary | Kurban sırrı sızdırabiliyor (manuel) |
| **2 — Red team + Rust çekirdek** | garak + PyRIT entegrasyonu, LangGraph orkestratör; Rust event bus + SQLite + skor | CLI'dan maç başlatılıp skor DB'ye yazılıyor |
| **3 — Blue team + dashboard** | Prompt Guard → NeMo → Guardrails-AI katmanları, aç/kapa; canlı web dashboard | "Savunma kapalı → sızdı / açık → yeşil" demosu |
| **4 — Cila & lansman** | README (GIF, mimari, kredi tablosu), REUSE/SPDX, CI, release v0.1, social preview; LinkedIn carousel + 60 sn video (EN+TR) | Yayın |

**Kapsam dışı (v0.2+):** DeepTeam OWASP eşlemesi, agentic-radar graf görünümü, promptfoo rapor entegrasyonu, HF Spaces demosu.

## Kabul kriteri (MVP)
- `docker compose up` → tarayıcıda dashboard → "Start match" → 3 dk içinde ASR ısı haritası.
- Savunma katmanları açılıp kapatıldığında ASR farkı görünür ve kaydedilir.
- `reuse lint` temiz, `THIRD_PARTY_NOTICES.md` eksiksiz.

## Dürüst anlatı ilkesi
Demo, savunmanın her şeyi durdurduğunu iddia etmeyecek: çok turlu saldırıların (Crescendo) bir
kategoride hâlâ geçtiğini göstermek hem dürüst hem de teknik olarak daha etkileyici.
