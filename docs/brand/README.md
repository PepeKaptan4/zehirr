# zehirr: marka kararları

Tanıtım ve marka konuşmalarında alınan kararlar. Yeni karar alındıkça güncellenir.

## Alınan kararlar (19 Aralık 2026)

| Konu | Karar |
|---|---|
| Ana anlatı | **Önce oyun, arkasında gerçek laboratuvar.** İlk cümle her zaman Play'i anlatır; Arena, Rust hakem ve ölçülmüş rakamlar kanıt olarak arkadan gelir. |
| Birincil kitle | Öğrenciler ve meraklı geliştiriciler (oynasınlar, yıldız versinler). Kanıt katmanı: işe alımcılar ve AI güvenliği yapan profesyoneller. |
| Ses tonu | Esprili ama her cümlesi doğru. Espriyi botların kişilikleri taşır; ciddiyeti rakamlar ve kaynak gösterimi taşır. |
| Logo | **E1, ikiz oyuk elmas** (19 Aralık): ◆ dikey ikiye bölünür, sol yarı kırmızı (saldırı, `#eb6263`), sağ yarı mavi (savunma, `#519ced`), ortada damla şeklinde boşluk. Maskot yok: maskotlar zaten 13 bot. |
| Yazı tipi | **Bricolage Grotesque** (SIL OFL): wordmark, başlıklar, tanıtım görselleri. Kod ve X-ray: **JetBrains Mono** (SIL OFL). Dashboard gövde metni sistem yazı tipinde kalır; marka yazı tipi dashboard'a eklenirse repoya konur, internetten çekilmez. |
| Renkler | Attack Red `#eb6263` (açık zeminde metin `#c7343a`), Defense Blue `#519ced` (`#1f6fc5`), X-ray Gold `#fbb315` (`#8a5c00`), Lab Ink `#111214` / panel `#191919`. Koyu tema varsayılan. Örnek: `type-color.png`. |
| Ana slogan | EN: **Hack it. X-ray it. Fix it.** · TR: **Botun aklından geçeni gör.** Yardımcı satırlar ve çakışma kontrolü: `sloganlar.md`. |
| İsim hikâyesi | Kullanılmıyor. "zehir" açıklaması README'lerden ve social preview'dan kaldırıldı. |
| Dil | TR ve EN içerik ayrı ayrı yazılır, biri diğerinin çevirisi gibi durmaz. |
| Lansman | Büyük lansman (HN, Reddit, ana LinkedIn postu) 1.0'da. O zamana kadar marka, README ve görseller tutarlı hale gelir. |

## Ana cümleler

- **EN başlık:** Hack chatbots on purpose, see exactly what happened inside them, then fix them.
- **TR başlık:** Sohbet botlarını bilerek hackle, içlerinde tam olarak ne olduğunu gör, sonra onar.
- **Kanıt cümlesi (EN):** Behind the game sits a real lab: an AI red team against layered guardrails, with a Rust referee keeping score.
- **Kanıt cümlesi (TR):** Oyunun arkasında gerçek bir laboratuvar var: bir AI red-team katmanlı guardrail'lere saldırıyor, skoru Rust bir hakem tutuyor.

## Yapılan düzeltmeler

- `README.md`, `README.tr.md`: başlık metni oyun önde olacak şekilde yeniden yazıldı, isim hikâyesi
  kaldırıldı. En üstteki GIF artık Play sekmesinden (5. seviye, Lumen, `docs/assets/levels/05-lumen.gif`);
  Arena GIF'i (`demo.gif`) README'de Arena'yı anlatan satırın altına taşındı.
- `docs/05-sunum-rehberi.md` bölüm 1: tek cümle Play odaklı; Arena odaklı eski cümle teknik dinleyici için ikinci cümle olarak duruyor.
- `docs/assets/social-preview.html` / `.png`: Play odaklı yeni kart (13 bot merdiveni, başlık, kanıt cümlesi).
  GitHub'a yeniden yüklenmesi gerekiyor: Settings → General → Social preview.

## Logo dosyaları

- `logo/zehirr-mark.svg`: renkli işaret (E1).
- `logo/zehirr-mark-mono.svg`: tek renk (`currentColor`); iki yarı arasında ince boşluk var.
- `logo/zehirr-lockup-dark.svg` / `-light.svg`: işaret + yazı, koyu ve açık zemin için. `logo/zehirr-lockup-mono.svg`: tek renk. `logo/zehirr-wordmark.svg`: yalnızca yazı (`currentColor`). Harfler path'e çevrildi (Bricolage Grotesque 800, opsz 96, harf aralığı -0.027 em); font yüklü olmasa da aynı görünür. Önizleme: `lockups.png`.
- `fonts/BricolageGrotesque[opsz,wdth,wght].ttf` + `fonts/OFL.txt`: değiştirilmemiş font, google/fonts deposundan (19 Aralık). Kredisi `THIRD_PARTY_NOTICES.md`'de.
- `logo-concepts-1.png` (A–D) ve `logo-concepts-2.png` (B + D karışımları): seçim süreci. Taslak SVG'ler `logo/` altında.

Benzerlik kontrolü (19 Aralık, web araması): kırmızı/mavi bölünmüş elmas + damla birleşimiyle
eşleşen bir marka bulunmadı. En yakınlar: Aquos Group (mavi damlalardan elmas, kırmızı yok),
PTT (kırmızı/mavi tek damla, elmas yok). Görsel tersine arama yapılmadı; marka tescili
düşünülürse TÜRKPATENT ve EUIPO'da şekil araması ayrıca gerekir.

## Açık konular

- Dashboard'da Türkçe arayüzde büyük harfe çevrilen başlıklar "İ" sorunu verebilir (`text-transform: uppercase` + `lang="tr"`): kontrol edilmeli.
- Dashboard'daki ◆ ve favicon'un yeni işaretle değiştirilmesi (dashboard başka oturumda düzenleniyor).
- LinkedIn carousel'i (`docs/assets/carousel.html`) hâlâ v0.1 Arena anlatısında.
- Sunum rehberindeki 30 saniyelik ve 2 dakikalık anlatımlar hâlâ Arena odaklı.
- 1.0 lansman planı ve görsel listesi.
