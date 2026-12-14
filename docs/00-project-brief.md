# Proje Özeti (Brief)

> Durum: **Taslak / keşif aşaması** · Son güncelleme: 2026-12-14

## Amaç
Yapay zeka (LLM ajanları) ve siber güvenlik kesişimindeki açık kaynak projeleri analiz edip,
lisansları uygun olanları birleştirerek / makyajlayarak **tek bir birleşik "master" uygulama**
ortaya çıkarmak; GitHub'da yayınlayıp LinkedIn'de anlatmak.

- Ticari amaç **yok**.
- Tüm upstream projelere `THIRD_PARTY_NOTICES.md` ve README'de açık kredi verilecek.
- Dürüst konumlandırma: "sıfırdan yazdım" değil, **"şu projeleri entegre ettim, şunları ekledim"**.
  (Bu hem etik hem de işe alımcılar için daha güçlü bir sinyal: entegrasyon, mimari, lisans bilinci.)

## Kararlar (kullanıcıyla netleşen)
| Konu | Karar |
|---|---|
| Alan | AI / LLM ajanları + Siber güvenlik |
| Açı | **Saldır & Savun laboratuvarı**: AI red-team ajanı kasıtlı zayıf bir LLM uygulamasına saldırır, guardrail katmanı savunur, canlı skor paneli |
| Format | Tek birleşik uygulama (monorepo) |
| Stack | Python (ajan/guardrail) + Go veya Rust (hızlı bileşenler / CLI) |
| Model | Yerel model — **Ollama** (ücretsiz, offline) |
| Süre | 3–4 hafta |
| Konumlandırma | Öğrenci → staj/iş arıyor |
| Dil | README İngilizce + `README.tr.md`; LinkedIn postu EN + TR |
| Lisans (öneri) | **Apache-2.0** — yalnızca MIT/BSD/ISC/Apache/MPL(dosya bazlı) bileşen alınır. Zorunlu bir GPL-3 bileşen çıkarsa GPL-3.0'a geçiş kararı verilir |

## Etik / hukuki sınırlar
- Saldırı ajanı **yalnızca laboratuvar içindeki kasıtlı zayıf hedefe** (kendi container'ımız) yönelir; dış hedef desteği yok.
- Non-commercial (NC), BSL, SSPL, Elastic, Commons Clause lisanslı kod **kopyalanmaz**, en fazla "ilham alındı" olarak anılır.
- Upstream bakımcıları LinkedIn'de etiketlenirken nazik ve doğru kredi.

## Teknik ortam
| Konu | Karar |
|---|---|
| Donanım | 16 GB RAM / küçük GPU → 7–8B modeller (aynı anda saldırgan + hedef için küçük/quantize modeller) |
| İkinci dil | **Rust** (hızlı bileşen: ör. guardrail ön filtre / proxy veya fuzzer) |
| Çalıştırma | Docker kurulu → `docker compose up` ile tek komut |
| Arayüz | **Web dashboard** (canlı saldırı/savunma akışı, LinkedIn videosu için) |

## Açık sorular
- [ ] GitHub kullanıcı adı / repo adı
- [ ] Proje adı (aday listesi konsept aşamasında)
