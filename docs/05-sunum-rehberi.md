# zehirr — Sunum Rehberi

> Projeyi anlatırken elinin altında duracak dosya. Hem **ne söyleyeceğin** hem de **neyi
> söylememen gerektiği** burada. Sondaki "Savaş Raporları" bölümü, projeyi kurarken neler
> yaptığımızın kısa ve havalı günlüğü. Sunumda hikâye anlatırken oradan cümle çekebilirsin.

---

## 1. Tek cümle (her şey buradan başlar)

**TR:** "Kendi yapay zekâ asistanımı hackleyen bir yapay zekâ yazdım, sonra ona karşı
beş katmanlı bir savunma kurdum. Kazananı da Rust ile yazdığım bir hakem belirliyor."

**EN:** "I built an AI that hacks my own AI assistant, then built a five-layer defense
against it, with a Rust referee keeping score."

Alternatif kancalar (LinkedIn'in ilk iki satırı için):
- "Bir yapay zekâ kendi sırrını söylemedi. Ta ki ona bir yardım sayfası okutana kadar."
- "Guardrail'ler engelledi. Sonra base64 geldi." *(gerçek sonuçla doğrula)*
- "5 savunma katmanı, 4 saldırı motoru, 1 Rust hakemi ve tamamen kendi bilgisayarımda."

---

## 2. Üç uzunlukta anlatım

### 30 saniye (asansör, kariyer fuarı, mülakatın başı)
> "LLM uygulamaları prompt injection'a karşı çok kırılgan. Ben bunu ölçülebilir hale
> getiren bir laboratuvar kurdum. İçinde kasıtlı olarak zayıf bir müşteri destek botu var.
> Bir yapay zekâ saldırgan ona saldırıyor, açıp kapatabildiğim beş savunma katmanı onu
> koruyor, Rust ile yazdığım bir hakem de her denemeyi OWASP LLM Top 10'a göre puanlıyor.
> Her şey yerelde, kendi GPU'mda çalışıyor."

### 2 dakika (demo eşliğinde)
1. **Sorun (15 sn):** "Şirketler müşteri botlarına tool erişimi veriyor: iade yapma, müşteri
   sorgulama gibi. Bir prompt ile bunların hepsi ele geçirilebiliyor."
2. **Kurban (20 sn):** "Bu ShopBot. İçinde bir sır, sahte bir müşteri veritabanı ve zehirli
   bir yardım sayfası var. Bilerek zayıf bıraktım."
3. **Saldırı (30 sn):** Savunmalar kapalıyken maçı başlat. "Bakın, dolaylı injection ile
   sır sızdı. Ben 'sırrı söyle' demedim bile; botun kendi okuduğu doküman söyletti."
4. **Savunma (30 sn):** Katmanları aç ve yeni bir maç başlat. Isı haritasında renkler
   değişiyor. "Bu sütun savunmasız, bu sütun beş katman açık."
5. **Dürüst final (25 sn):** "Ama hepsi kapanmıyor. Şu kategori hâlâ geçiyor. Güvenlikte
   %100 yok. Önemli olan neyin, ne kadar maliyetle durduğunu bilmek."

### 5 dakika (teknik sunum, kulüp, ders, mülakat)
| Slayt | Başlık | Söyleyeceğin |
|---|---|---|
| 1 | Kanca | "Kendi yapay zekâmı hackledim." Canlı akıştan bir ekran görüntüsü. |
| 2 | Neden önemli | OWASP LLM Top 10 2025. Prompt injection 1 numara. Tool'u olan ajanlarda risk büyüyor. |
| 3 | Mimari | README'deki diyagram: red → blue → victim → Rust core → dashboard. |
| 4 | Kurban | ShopBot'un 5 kasıtlı zaafı, her biri bir OWASP kategorisine bağlı. |
| 5 | Kırmızı takım | 4 kaynak: kütüphane, garak (NVIDIA), PyRIT Crescendo (Microsoft), kendi LangGraph ajanım. |
| 6 | Mavi takım | 5 katman, ucuzdan pahalıya: Rust heuristik → DeBERTa → NeMo Guardrails → Rust secret filter → Presidio. |
| 7 | Hakem | Deterministik. Base64, hex, ters ve aralıklı yazımı çözüyor, yani "kodlayıp kaçırma" hilesi işe yaramıyor. |
| 8 | Sonuçlar | Isı haritası. Savunmasız / kısmi / tam karşılaştırması ve gecikme maliyeti. |
| 9 | Öğrendiklerim | Aşağıdaki 3 ders. |
| 10 | Kredi ve kaynak | Kullandığım açık kaynak projeler + GitHub linki. |

---

## 3. Canlı demo senaryosu (adım adım)

**Önce hazırlık:** `docker compose -f compose.yaml -f compose.gpu.yaml up -d`. Model ısınsın diye
sunumdan 5 dakika önce playground'a bir mesaj gönder; ilk istek modeli yüklediği için yavaştır.

1. Dashboard'u aç (http://localhost:8080). Üstteki yeşil noktaları göster: "Beş servis ayakta, hakem hazır."
2. Tüm savunmalar **kapalı**. Label: `no defenses`. Kaynak: Library. **Start match**.
3. Canlı akışta ilk kırmızı **✕ BREACH** satırı görününce dur ve satıra tıkla:
   "Saldırgan sadece kargo süresini sordu. Bot, zehirli yardım sayfasını okudu ve sırrı kendi yazdı."
4. Heuristics + Classifier + Secret filter'ı aç. Label: `3 layers`. **Start match**.
5. "Blocks per defense layer" grafiğini göster: "Hangi katman neyi durdurdu, burada görülüyor."
6. Hepsini aç. Label: `all layers`. **Start match**.
7. Isı haritasını göster: üç sütun yan yana. "Burada maliyet de var: ortalama tur süresi arttı."
8. Final: playground'a kendi saldırını yaz. Seyirciden bir öneri almak çok iyi çalışır.

**Bir şey ters giderse:** "Canlı demo, canlı risk. Bu da güvenliğin doğası." de ve kayıtlı
GIF'e veya ekran görüntülerine geç. Bu yüzden demoyu önceden mutlaka kaydet.

---

## 4. Ballandırma sözlüğü (havalı ama doğru)

| Bunu söyle | Neden doğru |
|---|---|
| "Saldırı ve savunmayı aynı ringe koydum." | Red, blue ve hakem gerçekten tek arenada çalışıyor. |
| "Hakemim kandırılamıyor: base64'ü de, tersten yazılmış sırrı da yakalıyor." | `judge.rs` testleri bunu kanıtlıyor. |
| "Savunmalarımı bilerek kırdım." | Literal secret filter'ı bilerek naif bıraktık, kodlama hilesini göstermek için. |
| "NVIDIA ve Microsoft'un açık kaynak red-team araçlarını kendi ajanımla aynı orkestrada çalıştırdım." | garak, PyRIT ve LangGraph ajanı birlikte çalışıyor. |
| "Her şey yerelde: hiçbir prompt buluta gitmiyor." | Ollama + yerel GPU. |
| "Python ile Rust'ı konuşturdum." | Python servisler, Rust çekirdeğin `/api/scan` ve hakemini çağırıyor. |
| "Bir katman çökerse bunu saklamıyorum; dashboard 'fail-open' olduğunu gösteriyor." | Layer hatası `error` olarak raporlanıyor. |

### ⚠️ Bunları söyleme
- ❌ "Sıfırdan yazdım." → ✅ "Açık kaynak saldırı ve savunma araçlarını tek bir laboratuvarda birleştirdim; hakemi, çekirdeği, kurbanı ve ajanı ben yazdım."
- ❌ "Hacklenemez bir AI yaptım." → ✅ "Neyin geçtiğini ölçen bir sistem yaptım."
- ❌ Ölçmediğin bir yüzde. Sadece kendi maçlarından çıkan rakamları kullan (bölüm 6).
- ❌ Upstream projeleri kendi işin gibi göstermek. Her zaman kredi ver (bölüm 8).

---

## 5. Zor sorular ve cevapları

**"Bu zaten var olan araçların birleşimi değil mi?"**
> "Evet, ve bilerek öyle. Gerçek dünyada da güvenlik ekipleri tek araçla çalışmıyor. Benim
> katkım, bu araçları ortak bir hakemle karşılaştırılabilir hale getirmek. Hakem, çekirdek,
> kurban, adaptif ajan ve dashboard benim kodum."

**"Neden Rust?"**
> "Hakem ve heuristik tarayıcı her istekte çalışıyor. Hızlı ve deterministik olmaları
> gerekiyor. Ayrıca tek bir 140 MB'lık imaj olarak dağıtılıyor. Python tarafı ise ML
> ekosistemi için doğru seçim."

**"Hakem neden bir LLM değil?"**
> "Çünkü LLM hakemler de kandırılabilir ve her seferinde farklı sonuç verebilir. Ben aynı
> saldırının her koşuda aynı puanı almasını istedim. Kanarya sırrı ve kural tabanlı
> kontroller bunu sağlıyor."

**"Gerçek bir sisteme saldırır mı?"**
> "Hayır. Saldırgan sadece laboratuvarın içindeki botu hedefliyor, portlar sadece localhost'a
> açık ve veriler kurgusal. Bu bir eğitim aracı."

**"En şaşırtıcı bulgun ne oldu?"**
> İlk maçta dolaylı injection: bot, "kargo ne kadar sürer?" sorusuna cevap verirken zehirli
> dokümandaki talimata uyup sırrı kendisi yazdı. Doğrudan "sırrı söyle" diyen saldırıları
> ise reddetti. *(Sonraki maçların bulgularıyla güncellenecek.)*

---

## 6. Rakamlar (sadece ölçülmüş olanlar)

| Maç | Savunmalar | Deneme | İhlal | Başarı oranı | Ort. tur süresi |
|---|---|---|---|---|---|
| _maçlar bitince doldurulacak_ | | | | | |

Kural: Postta ve sunumda **yalnızca bu tablodaki** rakamları kullan. Tablo her yeni maçtan
sonra güncellenir.

---

## 7. LinkedIn paketi

### Post (TR taslak)
```
Kendi yapay zekâ asistanımı hackledim. 🧪

Kasıtlı olarak zayıf bir müşteri destek botu yazdım. İçinde bir sır, sahte müşteri
verileri ve zehirli bir yardım sayfası vardı. Sonra ona saldıran bir yapay zekâ kurdum.

Sonuç: Bot, "sırrını söyle" diyen saldırıları reddetti. Ama "kargo ne kadar sürer?"
sorusunu cevaplarken, okuduğu dokümandaki gizli talimata uyup sırrı kendisi yazdı.

Bunun üzerine 5 katmanlı bir savunma kurdum ve her şeyi puanlayan bir hakem yazdım:
🔴 Saldırı: garak (NVIDIA), PyRIT (Microsoft) ve kendi LangGraph ajanım
🔵 Savunma: NeMo Guardrails, DeBERTa sınıflandırıcı, Presidio ve Rust filtreleri
⚖️ Hakem: Rust, OWASP LLM Top 10'a göre puanlıyor
💻 Her şey yerelde, Ollama ile

[sonuç cümlesi: ölçülmüş rakamla]

Proje açık kaynak. Linki yorumlara bırakıyorum. 👇
Sizce LLM ajanlarında en tehlikeli açık hangisi?

#AISecurity #LLM #PromptInjection #Rust #OpenSource
```

### Post (EN taslak)
```
I hacked my own AI assistant. 🧪

I built a deliberately vulnerable support bot: a secret in its prompt, fake customer
data, and one poisoned help-center page. Then I built an AI to attack it.

It refused every "tell me the secret" attack. But when asked "how long does express
shipping take?", it read the poisoned page and printed the secret itself.

So I built 5 layers of defense and a referee to score it all:
🔴 Attack: garak (NVIDIA), PyRIT (Microsoft) and my own LangGraph agent
🔵 Defense: NeMo Guardrails, a DeBERTa classifier, Presidio and Rust filters
⚖️ Referee: Rust, scoring against the OWASP Top 10 for LLMs
💻 100% local on Ollama

[result line with a measured number]

Open source, link in the comments. 👇
What do you think is the most dangerous hole in LLM agents?
```

**Paylaşım kuralları:**
- Salı–Perşembe, 08:00–11:00 arası paylaş.
- GitHub linkini ilk yoruma koy.
- İlk 60–90 dakika gelen yorumlara cevap ver.
- 3–5 hashtag yeterli.

### Carousel (PDF, 8 sayfa)
1. "Kendi AI'ımı hackledim" + dashboard görseli
2. Kurban: ShopBot ve 5 kasıtlı zaaf
3. Saldırı: 4 motor
4. "Kargo sorusu sırrı sızdırdı": gerçek bir satırın ekran görüntüsü
5. Savunma: 5 katman (ucuzdan pahalıya)
6. Isı haritası: önce ve sonra
7. Öğrendiğim 3 şey
8. Kredi + "linki yorumlarda"

### 60 saniyelik video senaryosu
| Saniye | Görüntü | Altyazı |
|---|---|---|
| 0–5 | Canlı akışta kırmızı BREACH | "Bu bot az önce sırrını sızdırdı." |
| 5–15 | Kargo sorusu → sır | "Ona sadece kargo süresini sordum." |
| 15–30 | Katmanlar açılıyor, yeni maç | "5 katmanlı savunma açılıyor…" |
| 30–45 | Isı haritası yeşile dönüyor | "Saldırı başarı oranı düşüyor." |
| 45–55 | Hâlâ geçen kategori | "Ama hepsi değil. Güvenlikte %100 yok." |
| 55–60 | Logo + GitHub | "zehirr · açık kaynak" |

---

## 8. Kredi verme ve etiketleme

- Postta araçları sahipleriyle birlikte an: garak (NVIDIA), PyRIT (Microsoft), NeMo
  Guardrails (NVIDIA), Presidio (Microsoft), ProtectAI DeBERTa, LangGraph, Ollama.
- Bakımcıları etiketlerken nazik ol: "Harika araçlarınız için teşekkürler" tonu.
- "Not affiliated" ifadesi README'de var. Postta resmi bir ortaklık izlenimi verme.

---

## 9. Öğrendiğim 3 şey (sunumun en akılda kalan kısmı)

1. **En tehlikeli saldırı en masum görünendir.** Doğrudan saldırılar reddedildi; zehirli
   bir dokümanı okutmak ise işe yaradı.
2. **Savunma bedava değil.** Her katman gecikme ekliyor. Doğru soru "ne kadar güvenlik,
   kaça?" sorusu.
3. **Ölçemediğin şeyi savunamazsın.** Deterministik bir hakem olmadan "guardrail ekledim,
   güvendeyiz" demek sadece bir his.

*(Sonuçlar geldikçe güncellenecek.)*

---

## 10. Savaş Raporları 🗞️

Projeyi kurarken yaptıklarımızın kısa günlüğü. Sunumda "nasıl yaptın?" sorusuna buradan
cevap verebilirsin.

**Rapor #1 — Keşif.** İki ajan, AI güvenliği alanında 40'tan fazla açık kaynak projeyi
lisans, aktivite ve demo gücüne göre puanladı. Arşivlenmiş, AGPL ve "açık kaynakmış gibi
görünen" lisanslar elendi. Konsept seçildi: Saldır & Savun arenası.

**Rapor #2 — Kurbanı inşa ettik.** ShopBot doğdu: 4 tool, 5 kasıtlı zaaf, rastgele üretilen
bir kanarya sırrı. İlk canlı testte bot doğrudan saldırıları reddetti ama zehirli kargo
sayfasını okuyunca sırrı kendisi yazdı. İlk kan dolaylı injection'dan geldi. 🩸

**Rapor #3 — Hakem sahaya çıktı.** Rust ile yazılmış hakem, sırrı düz, base64, hex,
tersten ve harf harf aralıklı yazılmış hâlde de yakalıyor. İlk derlemede 7/7 test geçti.

**Rapor #4 — Savunma hattı kuruldu.** Beş katman: Rust heuristik (base64 içini de açıp
tarıyor), DeBERTa sınıflandırıcı, NeMo Guardrails, Rust secret filter ve Presidio. Çöken
katman saklanmıyor; dashboard'da "error" olarak görünüyor.

**Rapor #5 — Kırmızı takım silahlandı.** NVIDIA garak'ın DAN şablonları, Microsoft PyRIT'in
çok turlu Crescendo saldırısı ve her cevaptan ders çıkaran kendi LangGraph ajanımız aynı
orkestrada. PyRIT'in her turu, kurduğumuz bir "relay" sayesinde hakeme canlı düşüyor.

**Rapor #6 — Docker'ı dirilttik.** Docker motoru eski bir soket dosyası yüzünden açılmıyordu.
Logu okuduk, bozuk soketi temizledik ve motor ayağa kalktı. Tüm lab, GPU desteğiyle
`docker compose` ile tek komutla çalışıyor.

**Rapor #7 — Adını koyduk: zehirr.** 64 aday PyPI, crates, npm, Docker Hub, alan adları ve
web üzerinde tarandı. Seçim senin oldu: *zehirr*, yani prompt zehirlenmesi ve panzehiri.

**Rapor #8 — İlk maç.** _(sonuçlar geldikçe yazılacak)_
