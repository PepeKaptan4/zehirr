# Yayın Kontrol Listesi

> Proje kodu, sonuçları ve görselleriyle hazır. Bu liste, bundan sonra **senin hesabınla**
> yapılması gereken adımları sırayla veriyor. `[ ]` kutularını işaretleyerek ilerle.

## 1. Yayından önce (bir kez)

- [ ] **Marka kontrolü:** [TÜRKPATENT](https://www.turkpatent.gov.tr/arastirma-yap), [EUIPO eSearch](https://euipo.europa.eu/eSearch/) ve
  [USPTO](https://tmsearch.uspto.gov/) üzerinde "zehirr" araması yap. Kayıt kontrolleri temiz çıktı, ama marka veritabanlarına bakılmadı.
- [ ] **(İsteğe bağlı) alan adı:** `zehirr.dev` hâlâ boş görünüyordu. Almak istersen şimdi al.
- [ ] Repoda `docs/` altındaki iç notlar (araştırma, isim seçimi, sunum rehberi) herkese açık olacak.
  İstemediğin bir dosya varsa yayından önce çıkar. Hepsi paylaşılabilir içerikte yazıldı.

## 2. GitHub'a yükleme ✅ (2026-12-14)

**Yapıldı:**
- Repo açıldı ve push edildi: https://github.com/PepeKaptan4/zehirr
- CI: 5 işin 5'i yeşil.
- Açıklama ve 13 topic eklendi.
- Release `v0.1.0` yayınlandı.
- Private vulnerability reporting açıldı.

**Kalan tek adım: social preview görseli.** Bunu senin yapman gerekiyor, çünkü tarayıcı aracıyla dosya yükleyemiyorum.
Settings → General → Social preview → Edit → Upload an image → `docs/assets/social-preview.png` dosyasını seç.

Aşağıdaki adımlar referans için duruyor.

GitHub'da `zehirr` org adı alınmış, bu yüzden repo kendi hesabında açılacak: `<kullanıcı-adın>/zehirr`.

1. github.com/new → Repository name: `zehirr` → **Public** → README ekleme (bizde var) → Create.
2. Proje klasöründe:

```powershell
git remote add origin https://github.com/<kullanıcı-adın>/zehirr.git
```

```powershell
git push -u origin main
```

3. **Repo ayarları:**
   - **About** (sağ üstteki ⚙️):
     - Açıklama: `AI red team vs. layered guardrails: a local LLM security lab with a Rust referee`
     - Topics: `ai-security`, `llm-security`, `prompt-injection`, `red-teaming`, `guardrails`,
       `owasp`, `ollama`, `rust`, `python`, `langgraph`, `garak`, `pyrit`, `nemo-guardrails`
   - **Settings → General → Social preview:** `docs/assets/social-preview.png` dosyasını yükle.
     LinkedIn'deki link kartı bu görselle çıkar.
   - **Settings → Code security:** Private vulnerability reporting'i aç (`SECURITY.md` buna atıf yapıyor).
4. **Actions** sekmesinde CI'nın yeşil yandığını kontrol et.
5. **Release:** Releases → Draft a new release → tag `v0.1.0` → başlık "zehirr v0.1.0" → README'deki
   Results tablosunu notlara yapıştır → Publish.

## 2b. v0.1.1 ✅ (2026-12-15)

- Kod, ölçümler (`docs/results/v0.1.1/`), CHANGELOG ve ROADMAP push edildi, `v0.1.1` etiketi ve GitHub release yayınlandı.
- **Senin yapacağın, isteğe bağlı:** Release sayfasında "Edit"e bas ve `docs/video/zehirr-showcase-en.mp4`
  ile `-tr.mp4` dosyalarını asset olarak sürükle-bırak yap. Videolar git'te yok, yerelde duruyor.
- Social preview görseli yenilendi (v0.1.1 rakamlarıyla). GitHub'a yüklemediysen şimdi yükle:
  Settings → General → Social preview → `docs/assets/social-preview.png`.

## 3. LinkedIn lansmanı

- [ ] **Gün ve saat:** Salı, çarşamba veya perşembe, 08:00–11:00 arası.
- [ ] **Format:** Carousel'i PDF doküman olarak yükle: `docs/assets/carousel-tr.pdf` veya `carousel-en.pdf`
  (v0.1.1 rakamlarıyla). Video postu için `docs/video/zehirr-showcase-*.mp4` + `docs/video/seslendirme.md`.
- [ ] **Metin:** `docs/05-sunum-rehberi.md` → bölüm 7'deki post. GitHub linkini **ilk yoruma** koy.
- [ ] **Kredi:** Postta araçları sahipleriyle an. Bakımcıları etiketleyeceksen nazik bir teşekkür tonuyla yap.
- [ ] **İlk 60–90 dakika:** Gelen yorumlara cevap ver. Zor sorular için rehberin 5. bölümü hazır.
- [ ] **Video (isteğe bağlı):** Rehberdeki 60 saniyelik senaryoya göre ekranı kaydet
  ([OBS](https://obsproject.com/) veya ScreenToGif). Altyazıyı unutma; LinkedIn'de çoğu kişi sessiz izliyor.

## 4. Lansman günü yayılım (isteğe bağlı)

- Hacker News, "Show HN: zehirr – an AI red team vs. layered guardrails, scored by a Rust referee"
- Reddit: r/LocalLLaMA (yerel model açısı), r/netsec veya r/cybersecurity (kurallarını önce oku)
- awesome-list PR'ları: LLM güvenliği ve AI red teaming listeleri

## 5. Canlı demo öncesi (sunum günü)

```powershell
docker compose -f compose.yaml -f compose.gpu.yaml up -d
```

- 5 dakika önce playground'dan bir mesaj gönder; ilk istek modeli GPU'ya yüklüyor.
- Demo sırasında makinede ağır bir iş çalıştırma. NeMo kontrolleri zaman aşımına düşerse
  dashboard bunları "error" olarak gösterir ve istek geçer.
- Yedek: `docs/assets/dashboard.png` ve carousel PDF'leri.
