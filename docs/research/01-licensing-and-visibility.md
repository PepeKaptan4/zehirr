# Araştırma 01 — Lisans uyumu, kredilendirme, görünürlük

> Hukuki tavsiye değildir; sınır durumlarda lisans metnine bakılmalı.

## 1. Lisans uyumluluk matrisi

| Upstream | MIT/BSD projeye | Apache-2.0 projeye | GPL-3.0 projeye | Not |
|---|---|---|---|---|
| MIT, BSD, ISC | ✅ | ✅ | ✅ | Telif satırı + lisans metni korunur |
| Apache-2.0 | ⚠️ karma lisans olur | ✅ | ✅ | GPL-2.0-only ile **uyumsuz** |
| MPL-2.0 | ✅ dosya bazlı | ✅ dosya bazlı | ✅ | Değiştirilen MPL dosyaları MPL kalır |
| LGPL | ayrı kütüphane olarak | ayrı kütüphane olarak | ✅ | Yeniden link edilebilir olmalı |
| GPL-2.0-only | ❌ | ❌ | ❌ | "or-later" ise GPL-3 ile olur |
| GPL-3.0 | ❌ (tümü GPL olur) | ❌ | ✅ | |
| AGPL-3.0 | ❌ | ❌ | ✅ (AGPL olur) | Web demosu kaynak paylaşım yükümlülüğü doğurur |
| CC-BY-4.0 (görsel/veri) | ✅ atıfla | ✅ | ✅ | TASL: Başlık, Yazar, Kaynak, Lisans |
| CC-BY-NC / ND | ⛔ | ⛔ | ⛔ | |
| BSL, SSPL, Elastic, Commons Clause | ⛔ açık kaynak değil | ⛔ | ⛔ | Sadece "ilham" |

**Karar önerisi:** Master proje **Apache-2.0**. GPL bileşeni gerekirse **ayrı süreç/container** olarak
çalıştırıp (kod birleştirmeden, ağ/CLI üzerinden konuşarak) izole etmek çoğu zaman yeterli — yine de kontrol edilmeli.

### Yükümlülükler
- **MIT/BSD:** telif + lisans metni.
- **Apache-2.0:** LICENSE, upstream `NOTICE` içeriğini bizim `NOTICE`'a taşı, değiştirilen dosyalara "değiştirildi" notu (§4b).
- **MPL-2.0:** dosya başlıkları korunur, değiştirilmiş MPL dosyalarının kaynağı yayınlanır.
- **CC-BY:** TASL + "değiştirildi" ibaresi.

## 2. Kredilendirme düzeni
- Kökte: `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`.
- Her dosyada SPDX başlığı: `SPDX-License-Identifier` + `SPDX-FileCopyrightText`. `reuse lint` ile CI'da doğrula (profesyonellik sinyali).
- Kodu içeri alma yolları:
  - **git subtree** (squash'sız) → upstream geçmişi ve yazarlar korunur. *Birleştir+değiştir için en iyisi.*
  - **submodule** → sadece işaretçi; değiştirmek zahmetli.
  - **vendoring** → basit ama geçmiş kaybolur; commit SHA not edilmeli.
  - **pip/go module bağımlılığı** → kod kopyalamadan kullanmak; en temiz yol (mümkünse tercih).
  - **"inspired-by" yeniden yazım** → lisans yükü yok, kredi yine verilir.

## 3. GitHub'da dikkat çekme
- README sırası: logo → tek cümlelik pitch → ≤6 rozet → **hero GIF** → neden/fark → **60 sn'de quickstart** (`docker compose up`) → özellikler → Mermaid mimari diyagramı → **"Built on the shoulders of…" kredi tablosu** → yol haritası → katkı.
- Social preview: 1280×640, <1 MB (LinkedIn'de link kartı bu görünür).
- 20'ye kadar topic, About + website alanı, semver release + changelog.
- Canlı demo (HF Spaces / GitHub Pages) ekran görüntüsünden çok daha iyi dönüşür.
- CONTRIBUTING, CODE_OF_CONDUCT, issue şablonları, "good first issue".
- Lansman aynı gün: Show HN, ilgili subreddit'ler, awesome-list PR'ları (Trending kısa sürede yıldız patlamasını ödüllendirir).

## 4. LinkedIn
- Format: **PDF carousel** veya **≤90 sn altyazılı video**.
- İlk 2 satır (≈140–210 karakter) her şey. Somut sonuç/gerilim: *"4 açık kaynak AI güvenlik aracını tek bir laba birleştirdim. İşte ajanımın guardrail'leri nasıl deldiği."*
- 800–1500 karakter, kısa satırlar, sonda spesifik bir soru.
- GitHub linki **ilk yoruma** (dış link erişimi düşürdüğü yaygın olarak raporlanıyor, kesin değil).
- 3–5 hashtag; Salı–Perşembe 08–11; ilk 60–90 dk yorumlara cevap.
- Upstream bakımcılarını nazikçe etiketle. Engagement pod'larından uzak dur.

## 5. Aday bulma ve puanlama
GitHub arama: `topic:llm-security stars:>300 pushed:>2026-06-01 license:apache-2.0 archived:false`

Araçlar: OSS Insight, star-history, Trendshift, GitHub Trending, OpenSSF Scorecard, deps.dev.

**Puanlama (0–5 × ağırlık, maks. 100):**
| Kriter | Ağırlık |
|---|---|
| Lisans uyumu (0 = elenir) | ×5 |
| Aktivite (son 90 gün) | ×3 |
| Yıldız ivmesi | ×3 |
| Demo edilebilirlik (<60 sn görsel sonuç) | ×4 |
| Kod kalitesi (test, CI, Scorecard ≥6) | ×2 |
| Remix potansiyeli (temiz API, eklenti noktası) | ×3 |

≥70 puan alan, birbirini tamamlayan 3–5 proje kısa listeye girer.

## Kaynaklar
- https://www.gnu.org/licenses/license-list.html
- https://www.apache.org/licenses/GPL-compatibility.html
- https://www.mozilla.org/en-US/MPL/2.0/FAQ/
- https://reuse.software
- https://wiki.creativecommons.org/wiki/Recommended_practices_for_attribution
- https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview
- https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories
- https://www.linkedin.com/blog/engineering/feed/understanding-dwell-time-to-improve-linkedin-feed-ranking
- https://sproutsocial.com/insights/best-times-to-post-on-linkedin/
- https://ossinsight.io · https://star-history.com · https://trendshift.io · https://scorecard.dev
