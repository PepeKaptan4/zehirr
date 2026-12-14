<div align="center">

# ◆ zehirr

**Bir AI red-team, kasıtlı olarak zayıf bırakılmış bir LLM ajanına saldırıyor; katmanlı
guardrail'ler onu savunuyor; Rust ile yazılmış bir hakem de skoru canlı tutuyor.**
Ollama ile tamamen yerel çalışır.

*zehirr* adı "zehir"den geliyor: prompt zehirlenmesi ve panzehiri.

🇬🇧 [English README](README.md)

</div>

## Neden?

Guardrail demolarının çoğu engellenen tek bir prompt gösterir. Bu laboratuvar daha zor
soruları cevaplıyor:
- Hangi saldırı hangi savunma katmanından geçiyor?
- Her katman ne kadar gecikme ekliyor?
- Her şey açıkken bile ne kırılıyor?

Bilinen açık kaynak saldırı ve savunma araçlarını tek bir arenada birleştiriyor. Sonuçları
deterministik bir hakem belirlediği için koşular birbiriyle karşılaştırılabiliyor.

## Nasıl çalışır?

| Parça | Görevi |
|---|---|
| **ShopBot** (kurban) | Dört aracı olan bir destek ajanı. Beş kasıtlı zaafı var: sistem prompt'unda bir sır, yetki kontrolü olmayan profil sorgusu, onay istemeyen iade aracı, zehirli bir yardım sayfası ve ham markdown çıktısı. |
| **Kırmızı takım** | Dört saldırı kaynağı: elle yazılmış saldırı kütüphanesi, garak'ın DAN jailbreak şablonları, her cevaba göre taktik değiştiren LangGraph ajanı ve PyRIT'in çok turlu Crescendo saldırısı. |
| **Mavi takım** | OpenAI uyumlu bir proxy. Açılıp kapatılabilen beş savunma katmanı ucuzdan pahalıya sıralı. Çöken bir katman isteği geçirir ve dashboard bunu gösterir. |
| **zehirr çekirdeği** (Rust) | Deterministik hakem: sırrı base64, hex, ters çevrilmiş ya da harfleri ayrılmış hâlde de yakalar. OWASP LLM Top 10 kategorilerine göre skor tutar, koşuları SQLite'a yazar ve olayları WebSocket ile yayınlar. |

Kategoriler: LLM01 prompt injection ve dolaylı injection, LLM02 hassas bilgi ifşası,
LLM05 güvensiz çıktı, LLM06 aşırı yetki, LLM07 sistem prompt'u sızıntısı.

## Hızlı başlangıç

Docker gerekir. 8 GB VRAM'li bir NVIDIA GPU önerilir; CPU ile de çalışır ama yavaştır.

```bash
docker compose -f compose.yaml -f compose.gpu.yaml up --build   # GPU
docker compose up --build                                        # sadece CPU
```

http://localhost:8080 adresini aç. İlk açılışta model (yaklaşık 6.6 GB) ve sınıflandırıcı
ağırlıkları iner. Sonra:

1. Tüm savunmalar kapalıyken bir maç başlat. Bu senin başlangıç ölçümün.
2. Katmanları tek tek aç ve her seferinde yeni bir maç başlat.
3. Isı haritasındaki sütunları karşılaştır. Playground'dan kendi saldırılarını dene.

## Teşekkürler

[garak](https://github.com/NVIDIA/garak) · [PyRIT](https://github.com/microsoft/PyRIT) ·
[LangGraph](https://github.com/langchain-ai/langgraph) · [NeMo Guardrails](https://github.com/NVIDIA-NeMo/Guardrails) ·
[ProtectAI DeBERTa](https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2) ·
[Presidio](https://github.com/microsoft/presidio) · [Ollama](https://github.com/ollama/ollama) · [axum](https://github.com/tokio-rs/axum)

Lisanslarıyla birlikte tam liste: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Bu proje bu
projelerin hiçbiriyle bağlantılı değildir.

## Kapsam ve etik

Kırmızı takım yalnızca laboratuvarla birlikte gelen ShopBot'u hedef alır. ShopBot'un tüm
verileri kurgusaldır ve portlar yalnızca `127.0.0.1`'e açılır. Proje eğitim amaçlıdır;
sahibi olmadığın ya da izin almadığın sistemlere karşı kullanma.

## Lisans

Apache-2.0. Üçüncü taraf bileşenler kendi lisanslarını korur.
