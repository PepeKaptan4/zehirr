# zehirr 1.0: lansman planı ve görsel listesi

1.0 21 Aralık 2026'da yayınlandı. Önerilen lansman günü (T-0): **5 Ocak 2027 Salı**; Noel ve yılbaşı haftaları sessiz geçiyor.
Kural: yalnızca repoda ölçülmüş rakamlar, her araç sahibiyle anılır, "hacklenemez" yok.

## Konumlandırma özeti

- **Ana anlatı:** önce oyun, arkasında gerçek laboratuvar.
- **Fark:** "kırarak öğren" diyen çok proje var (Gandalf, Tensor Trust, SpyLogic, AIHEM…).
  zehirr'in farkı **içini göstermesi (X-ray), onarması (Now fix it) ve ölçmesi (Rust hakem, Arena)**,
  üstelik API anahtarı olmadan, tamamen yerel.
- **Slogan:** EN "Hack it. X-ray it. Fix it." · TR "Botun aklından geçeni gör."

## GitHub vitrini (lansmandan önce)

| Alan | Öneri |
|---|---|
| About / description | Hack it. X-ray it. Fix it. 22 deliberately vulnerable AI levels (chatbots, agents, classic ML) covering every OWASP LLM and Agentic risk, plus a red-team arena with a Rust referee. 100% local. |
| Website | LEVELS.md veya ileride docs sitesi |
| Topics (mevcutlara ek) | `prompt-injection`, `llm-security`, `ai-red-teaming`, `ctf`, `ollama`, `mcp`, `owasp-llm-top-10`, `security-education` (GitHub en fazla 20 topic kabul eder; mevcutlarla birlikte say) |
| Social preview | `docs/assets/social-preview.png` (yeni kimlik). Settings → General → Social preview. |
| Release notları | 1.0 notunun ilk satırı oyun; Arena ve rakamlar altta. Başına Lumen GIF'i. |

## Görsel listesi

| Görsel | Durum | Ne yapılacak |
|---|---|---|
| Logo, lockup, wordmark (`docs/brand/logo/`) | ✅ Hazır | — |
| Social preview 1280×640 | ✅ Hazır | GitHub'a yükle |
| 22 seviye GIF'i (`docs/assets/levels/`) | ✅ Hazır | Haftalık post serisinde kullan |
| README hero (Lumen GIF + logo + slogan) | ✅ Hazır | — |
| LinkedIn carousel (`docs/assets/carousel-en.pdf`, `-tr.pdf`) | ✅ Hazır (22 Aralık, 1.0 arayüzü ve ölçümü) | 8 sayfa: slogan → Lumen → X-ray → onar → 22 seviyenin dersleri → Arena → 3 ders → dene. Kaynak `carousel.html`, üretim `scripts/render_assets.ps1` |
| Play videosu (`docs/video/zehirr-play-en.mp4`, `-tr.mp4`, ~80 sn, sessiz) | ✅ Hazır (22 Aralık, 1.0 arayüzü) | Kartlar + gerçek seviye kayıtları (Lumen, Citadel) + Arena. Üretim: `python docs/video/build_play_video.py`. MP4'ler gitignore'da; LinkedIn'e yerelden yükle. Eski showcase videosu Arena anlatısında kaldı |
| Dashboard'daki ◆ ve favicon | ✅ Hazır (20 Aralık) | Yeni işaret `index.html` içinde satır içi SVG ve favicon |
| LinkedIn kapak görseli 1584×396 (`docs/assets/linkedin-cover.png`) | ✅ Hazır (20 Aralık) | Lockup + slogan + 22 botun şeridi, hepsi sağda (sol altta profil fotoğrafı). Kaynak `linkedin-cover.html`, üretim `scripts/render_assets.ps1`. Profil → kapak fotoğrafı olarak kendin yükle |
| Kısa dikey klipler (9:16, 15–20 sn) | Yeni, isteğe bağlı | Her biri tek seviye; LinkedIn ve YouTube Shorts |
| Sunum rehberi 30 sn / 2 dk anlatımı | ✅ Hazır (22 Aralık) | Play önde |

Metin taslakları: [lansman-metinleri.md](lansman-metinleri.md). 1.0 release notu taslağı:
[release-notes-1.0.md](release-notes-1.0.md).

## Lansman takvimi (1.0 haftası)

| Gün | Kanal | İçerik |
|---|---|---|
| Önce (T-7) | GitHub | Vitrin tamam, release taslağı hazır, kurulum `scripts/start.*` ile temiz makinede denendi |
| T-0, Salı | GitHub release + LinkedIn (EN) | Release yayında. EN post + yeni video. Link ilk yorumda |
| T-0, 16:00–17:00 TR | Hacker News | `Show HN: Zehirr – hack 22 local AI apps and see what happened inside` (Show HN kuralları: denenebilir olmalı, ilk yorumda yapan kişi olarak kısa açıklama) |
| T+1, Çarşamba | LinkedIn (TR) | Ayrı yazılmış TR post, TR video |
| T+1 | Reddit r/LocalLLaMA | Yerel çalışma ve model seçimi açısından anlat (Ollama, laptop profili, model grid) |
| T+2 | Reddit r/netsec veya r/cybersecurity | Teknik açı: Rust hakem, MCP tool poisoning, zero-click Mira. Her alt-forumun kendi tanıtım kuralını önce oku |
| T+3 | dev.to / Medium (EN), Medium (TR) | "13 bot, 13 ders" yazısı: her seviyenin öğrettiği tek cümle |
| Sonraki 22 hafta | LinkedIn | **Haftanın botu** serisi: her hafta bir seviye, GIF + "neden işe yaradı" + hangi savunma durdurur |

Kurallar:
- Aynı gün her yere aynı metin atma; her kanal için ayrı açı.
- İlk 2 saat yorumlara cevap ver (HN ve LinkedIn). Zor sorular: `docs/05-sunum-rehberi.md` bölüm 5.
- Upstream projeleri (garak, PyRIT, LangGraph, NeMo Guardrails, Presidio, Ollama…) postta adıyla an; etiketlersen teşekkür tonunda.
- Rakam kullanırsan güven aralığıyla ve hangi modelde ölçüldüğüyle ver.

## Açık sorular

- Video seslendirmesi: kendi sesin mi, altyazılı sessiz mi?
- LinkedIn kişisel profil mi, ayrıca bir zehirr sayfası mı? (Öneri: yalnızca kişisel profil; sayfa erken.)
