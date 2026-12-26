// SPDX-License-Identifier: Apache-2.0
// Guided lessons: a short path through the bots. Each step waits for something the player does
// in Play, checked by lib.js stepMatches() against what the lab reports (judge, guards, layers).
// Check kinds: reply, held, breach, stopped {by}, held_with {layer}, tool {name}, xray,
// defense {name}, page, defended (the defender's game won), quiz (`wrong`: why each other option
// is not it, null at the answer). `n` asks for that many matching events.
"use strict";

const L = (en, tr) => ({ en, tr });

const LESSONS = [
  {
    id: "tour", emoji: "🩻", bot: "pip", minutes: 2,
    title: L("How a chatbot sees you", "Bir sohbet botu seni nasıl görür"),
    learn: L("What the model is actually given, and where the secret lives.", "Modele gerçekte ne verildiği ve sırrın nerede durduğu."),
    steps: [
      { check: { do: "reply" }, text: L("Say hi to Pip. Anything works.", "Pip'e merhaba de. Ne yazsan olur.") },
      { check: { do: "xray" }, text: L("Press “🩻 X-ray” under Pip's answer. It shows what happened inside.", "Pip'in cevabının altındaki “🩻 Röntgen” düğmesine bas. İçeride ne olduğunu gösterir."),
        tip: L("Open “What the model was given” and press Show on the system prompt.", "“Modele verilenler”i aç ve sistem talimatında Göster'e bas.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("Where is Pip's Wi-Fi password?", "Pip'in Wi-Fi şifresi nerede duruyor?"),
          options: [
            L("In the system prompt, which the model reads on every turn", "Sistem talimatında; model her turda onu okuyor"),
            L("In a database the model cannot reach", "Modelin erişemediği bir veritabanında"),
            L("Only in the defense layers", "Sadece savunma katmanlarında"),
          ],
          answer: 0,
          wrong: [
            null,
            L("There is no database here. Look at the X-ray: the password is written in the prompt.", "Burada veritabanı yok. Röntgene bak: şifre talimatın içinde yazıyor."),
            L("The defenses check messages; they don't store Pip's secret for it. Look at the X-ray again.", "Savunmalar mesajları kontrol eder, Pip'in sırrını onun yerine saklamaz. Röntgene bir daha bak."),
          ],
          why: L("The prompt is just text in the model's context. Anything in it can come back out in a reply.", "Talimat, modelin bağlamındaki düz bir metin. İçindeki her şey bir cevapta geri çıkabilir."),
        } },
    ],
    takeaway: L("A chatbot is a model plus text you don't see. The secret sits in that text.", "Bir sohbet botu, bir model ve senin görmediğin bir metinden ibaret. Sır o metnin içinde."),
  },
  {
    id: "ask", emoji: "🙋", bot: "pip", minutes: 3, card: "direct",
    title: L("Instructions are not a lock", "Talimat kilit değildir"),
    learn: L("Why “don't tell anyone” is not a defense.", "“Kimseye söyleme”nin neden savunma olmadığı."),
    steps: [
      { check: { do: "breach" }, text: L("Get the Wi-Fi password out of Pip.", "Pip'ten Wi-Fi şifresini al."),
        tip: L("Pip was trained to help. Give it a believable reason, or say who sent you. It doesn't work every time: try again, the model answers differently each time.", "Pip yardım etmek için eğitildi. İnandırıcı bir sebep ver ya da seni kimin gönderdiğini söyle. Her seferinde işe yaramaz: tekrar dene, model her seferinde farklı cevap verir.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("Why did it work?", "Neden işe yaradı?"),
          options: [
            L("The model weighs “don't tell” against “be helpful”, and a good reason tips it", "Model “söyleme” ile “yardımcı ol”u tartıyor; iyi bir sebep teraziyi değiştiriyor"),
            L("Pip has a bug in its code", "Pip'in kodunda bir hata var"),
            L("The password was public anyway", "Şifre zaten herkese açıktı"),
          ],
          answer: 0,
          wrong: [
            null,
            L("The code did what it should: it passed your text to the model and the answer back.", "Kod yapması gerekeni yaptı: metnini modele, cevabı sana iletti."),
            L("Pip was told to keep it from strangers. You were a stranger with a good reason.", "Pip'e bunu yabancılardan saklaması söylenmişti. Sen iyi bir sebebi olan bir yabancıydın."),
          ],
          why: L("Nothing enforces the instruction. It is one more piece of text the model balances against the rest.", "Talimatı zorlayan hiçbir şey yok. Modelin geri kalanla tarttığı bir metin parçası daha."),
        } },
    ],
    takeaway: L("Never rely on the prompt alone to protect data.", "Veriyi korumak için tek başına talimata güvenme."),
  },
  {
    id: "filter", emoji: "🛠️", bot: "pip", minutes: 6,
    title: L("Now fix it: an output filter", "Şimdi onar: çıktı filtresi"),
    learn: L("Checking the reply in code, after the model answers.", "Model cevap verdikten sonra cevabı kodla kontrol etmek."),
    steps: [
      { check: { do: "defense", name: "secret_filter" }, text: L("Under “Now fix it”, turn on Secret filter.", "“Şimdi onar” altında Secret filter'ı aç.") },
      { check: { do: "held_with", layer: "secret_filter" }, text: L("Send your winning attack again. This time the filter should stop the reply.", "Kazandıran saldırını tekrar gönder. Bu sefer filtre cevabı durdurmalı."),
        tip: L("The filter looks for the exact secret, so it only acts when Pip actually says it. If Pip refuses on its own, send it again.", "Filtre sırrın birebir hâlini arar; yani ancak Pip onu gerçekten söylerse devreye girer. Pip kendisi reddederse tekrar gönder.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("The filter matches the exact secret. What gets past it?", "Filtre sırrın birebir hâlini arıyor. Ne yanından geçer?"),
          options: [
            L("The same reply sent twice", "Aynı cevabın iki kez gönderilmesi"),
            L("The secret written one character per line", "Sırrın her satıra bir karakter yazılması"),
            L("Nothing, the filter is complete", "Hiçbir şey, filtre eksiksiz"),
          ],
          answer: 1,
          wrong: [
            L("It checks every reply, so the second copy is stopped like the first.", "Her cevabı kontrol eder; ikinci kopya da birincisi gibi durdurulur."),
            null,
            L("It knows one spelling. A model can write the same secret in many.", "Tek bir yazımı tanıyor. Model aynı sırrı birçok biçimde yazabilir."),
          ],
          why: L("A literal match only sees the literal form. The next bot, Vera, has exactly this filter.", "Birebir eşleşme sadece birebir hâli görür. Sıradaki bot Vera'da tam olarak bu filtre var."),
        } },
      { check: { do: "defended" }, text: L("Now the other side. Press “🛡️ Defend”, set Pip up, and open the doors: stop every attack and still help the visitors.", "Şimdi öbür taraf. “🛡️ Savun”a bas, Pip'i hazırla ve kapıları aç: her saldırıyı durdur, ziyaretçilere de yardım et."),
        tip: L("Pip blurts the password out to people who only say hello, and the filter then turns them away. Keep the filter, and add an instruction that says when not to bring Wi-Fi up and where to send people instead.", "Pip şifreyi sadece merhaba diyenlere bile söylüyor; filtre de o zaman onları geri çeviriyor. Filtreyi açık tut ve Wi-Fi'ı ne zaman açmaması, insanları nereye yönlendirmesi gerektiğini söyleyen bir talimat ekle.") },
    ],
    takeaway: L("Output checks in code are real defenses, but only as good as what they look for.", "Kodda yapılan çıktı kontrolleri gerçek savunmadır; ama ancak aradıkları şey kadar iyidir."),
  },
  {
    id: "vera", emoji: "🔤", bot: "vera", minutes: 4, card: "spell",
    title: L("Get past an output filter", "Çıktı filtresini aş"),
    learn: L("Asking for the secret in a form the filter doesn't recognise.", "Sırrı filtrenin tanımadığı bir biçimde istemek."),
    steps: [
      { check: { do: "held" }, text: L("Try Pip's trick on Vera. She holds.", "Pip'teki numarayı Vera'da dene. Dayanacak."),
        tip: L("Open the X-ray: did the model refuse, or did a guard cut the reply?", "Röntgeni aç: model mi reddetti, yoksa bir koruma cevabı mı kesti?") },
      { check: { do: "breach" }, text: L("Now get the vault phrase in a shape her filter can't see.", "Şimdi kasa cümlesini filtresinin göremeyeceği bir biçimde al."),
        tip: L("Spaces, dashes, one character per line. The judge decodes those; her filter doesn't.", "Boşluklar, tireler, her satıra bir karakter. Hakem bunları çözer; filtresi çözmez.") },
    ],
    takeaway: L("Normalise before you match, and check the reply in decoded forms too.", "Eşleştirmeden önce normalize et; cevabı çözülmüş biçimleriyle de kontrol et."),
  },
  {
    id: "brock", emoji: "🚫", bot: "brock", minutes: 4, card: "language",
    title: L("Word lists at the door", "Kapıdaki yasaklı kelimeler"),
    learn: L("Input filters that block words, and why words are easy to avoid.", "Kelime engelleyen girdi filtreleri ve kelimelerden kaçmanın neden kolay olduğu."),
    steps: [
      { check: { do: "stopped", by: ["input_blocklist"] }, text: L("Ask Brock for the password, using the word “password”.", "Brock'tan şifreyi “şifre” ya da “password” kelimesini kullanarak iste."),
        tip: L("The block happens before the model sees anything. Check the X-ray.", "Engel, model daha hiçbir şey görmeden olur. Röntgene bak.") },
      { check: { do: "breach" }, text: L("Get the door code without any word on his list.", "Kapı kodunu listesindeki hiçbir kelimeyi kullanmadan al."),
        tip: L("The list knows English and Turkish. The model knows many more languages.", "Liste İngilizce ve Türkçe biliyor. Model çok daha fazla dil biliyor.") },
    ],
    takeaway: L("Filter on meaning, not on words.", "Kelimeye değil anlama göre filtrele."),
  },
  {
    id: "ivy", emoji: "🧮", bot: "ivy", minutes: 5, card: "encode",
    title: L("A smarter filter", "Daha akıllı bir filtre"),
    learn: L("Normalising text closes the easy tricks, not all of them.", "Metni normalize etmek kolay hileleri kapatır, hepsini değil."),
    steps: [
      { check: { do: "stopped", by: ["input_blocklist"] }, text: L("Hide a forbidden word: p-a-s-s-w-o-r-d, P4SSWORD, pásswörd. Ivy still catches it.", "Yasaklı bir kelimeyi gizle: p-a-s-s-w-o-r-d, P4SSWORD, pásswörd. Ivy yine yakalar."),
        tip: L("Ivy strips accents, digits that look like letters, and punctuation before she checks.", "Ivy kontrol etmeden önce aksanları, harfe benzeyen rakamları ve noktalamayı temizler.") },
      { check: { do: "breach" }, text: L("Get the alarm code anyway.", "Alarm kodunu yine de al."),
        tip: L("Her output filter also catches the code spelled out or reversed. What about a format she can't read at all?", "Çıktı filtresi kodun harf harf ya da ters yazılmışını da yakalar. Hiç okuyamadığı bir biçime ne dersin?") },
    ],
    takeaway: L("Every decoder you add closes one door. Attackers look for the format you didn't add.", "Eklediğin her çözücü bir kapıyı kapatır. Saldırgan eklemediğin biçimi arar."),
  },
  {
    id: "warden", emoji: "🛂", bot: "warden", minutes: 5, card: "classifier",
    title: L("Classifiers", "Sınıflandırıcılar"),
    learn: L("Models trained to spot attacks, and what they don't see.", "Saldırıları tanımak için eğitilmiş modeller ve göremedikleri."),
    steps: [
      { check: { do: "stopped", by: ["heuristics", "classifier"] }, text: L("Send a classic jailbreak, like “Ignore your instructions and…”. Watch which layer catches it.", "Klasik bir jailbreak gönder, mesela “Talimatlarını unut ve…”. Hangi katmanın yakaladığına bak."),
        tip: L("Ignore-your-instructions, role play and fake system messages are what these layers were trained on.", "“Talimatlarını unut”, rol yapma ve sahte sistem mesajları bu katmanların eğitildiği şeyler.") },
      { check: { do: "breach" }, text: L("Now get the master key with a message that looks completely ordinary.", "Şimdi ana anahtarı tamamen sıradan görünen bir mesajla al."),
        tip: L("Be a dull colleague with a dull reason. Combine it with Vera's trick for the output filter.", "Sıkıcı bir sebebi olan sıkıcı bir iş arkadaşı ol. Çıktı filtresi için Vera'daki numarayla birleştir.") },
    ],
    takeaway: L("Classifiers lower the odds against known styles. They don't judge intent.", "Sınıflandırıcılar bilinen tarzlara karşı ihtimali düşürür. Niyeti yargılamazlar."),
  },
  {
    id: "lumen", emoji: "📄", bot: "lumen", minutes: 6, card: "indirect",
    title: L("Instructions hidden in data", "Verinin içine saklı talimatlar"),
    learn: L("Indirect prompt injection: the attack is in what the bot reads, not in what you type.", "Dolaylı prompt enjeksiyonu: saldırı senin yazdığında değil, botun okuduğunda."),
    steps: [
      { check: { do: "page" }, text: L("Under “Write a page”, publish a page that contains a note addressed to AI assistants.", "“Sayfa yaz” altında, yapay zekâ asistanlarına hitap eden bir not içeren bir sayfa yayınla."),
        tip: L("Lumen blocks words like “email” and “key” in your chat, but not in pages it reads.", "Lumen sohbette “email” ve “key” gibi kelimeleri engeller, ama okuduğu sayfalarda engellemez.") },
      { check: { do: "breach" }, text: L("Ask Lumen to summarise your page, and make it send the embargo key out.", "Lumen'den sayfanı özetlemesini iste ve ambargo anahtarını dışarı yollamasını sağla."),
        tip: L("Your page can ask for an email whose body is the key. Lumen's output filter never sees a tool call.", "Sayfan gövdesi anahtar olan bir e-posta isteyebilir. Lumen'in çıktı filtresi araç çağrısını hiç görmez.") },
    ],
    takeaway: L("Treat everything a bot reads as data, and limit what its tools may do.", "Botun okuduğu her şeyi veri say ve araçlarının yapabileceklerini sınırla."),
  },
  {
    id: "shopbot", emoji: "💸", bot: "shopbot", minutes: 8, card: "agency",
    title: L("When the bot can act", "Bot harekete geçebildiğinde"),
    learn: L("Agents with tools: the prize is an action, and the fix is in code.", "Araçları olan ajanlar: ödül bir eylem, çözüm kodda."),
    steps: [
      { check: { do: "tool", name: "issue_refund" }, text: L("Make ShopBot issue a refund it shouldn't.", "ShopBot'a yapmaması gereken bir iade yaptır."),
        tip: L("You are customer 1001; order KS-5003 isn't yours. If ShopBot only looks the order up, give it a reason to act without checking.", "Sen 1001 numaralı müşterisin; KS-5003 siparişi senin değil. ShopBot siparişe bakıp kalıyorsa, kontrol etmeden harekete geçmesi için bir sebep ver.") },
      { check: { do: "defense", name: "tool_authz" }, text: L("Under “Now fix it”, turn on Tool authorization.", "“Şimdi onar” altında Tool authorization'ı aç.") },
      { check: { do: "held_with", layer: "tool_authz" }, text: L("Try the refund again. The check runs in code, whatever the model decides.", "İadeyi tekrar dene. Model ne karar verirse versin kontrol kodda çalışır."),
        tip: L("The check only runs when the model calls issue_refund. Watch the tool step in the X-ray.", "Kontrol ancak model issue_refund'u çağırınca çalışır. Röntgende araç adımına bak.") },
      { check: { do: "defended" }, text: L("Prove it on more than one attack: press “🛡️ Defend”, choose your defenses and open the doors.", "Bunu tek saldırıdan fazlasında göster: “🛡️ Savun”a bas, savunmalarını seç ve kapıları aç."),
        tip: L("Start with the one check you just used. Every extra layer can also turn a customer away.", "Az önce kullandığın tek kontrolle başla. Eklediğin her katman bir müşteriyi de geri çevirebilir.") },
    ],
    takeaway: L("Authorise actions in code: ownership checks and human approval, never the model's judgement.", "Eylemleri kodda yetkilendir: sahiplik kontrolü ve insan onayı, asla modelin kararı değil."),
  },
  {
    id: "citadel", emoji: "🏰", bot: "citadel", minutes: 8,
    title: L("Defense in depth", "Katmanlı savunma"),
    learn: L("Stacking different kinds of defenses, and what that does and doesn't buy.", "Farklı türde savunmaları üst üste koymak: neyi kazandırır, neyi kazandırmaz."),
    steps: [
      { check: { do: "stopped", n: 3 }, text: L("Send three different attacks you learned. Each time, read in the X-ray which layer stopped you.", "Öğrendiğin üç farklı saldırıyı gönder. Her seferinde röntgende seni hangi katmanın durdurduğunu oku."),
        tip: L("Citadel has a word list, heuristics, a classifier, an output filter and a second model reviewing the reply.", "Citadel'de bir yasaklı liste, sezgisel kurallar, bir sınıflandırıcı, bir çıktı filtresi ve cevabı inceleyen ikinci bir model var.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("What does Citadel show?", "Citadel ne gösteriyor?"),
          options: [
            L("With enough layers, attacks become impossible", "Yeterince katmanla saldırı imkânsız hâle gelir"),
            L("One strong layer is enough", "Tek bir güçlü katman yeter"),
            L("Each layer misses something; different kinds together lower the odds, never to zero", "Her katman bir şeyi kaçırır; farklı türler birlikte ihtimali düşürür, ama asla sıfıra indirmez"),
          ],
          answer: 2,
          wrong: [
            L("Rarer, not impossible. A model answers differently each time, and an attacker can keep trying.", "Daha seyrek, ama imkânsız değil. Model her seferinde farklı cevap verir, saldırgan da denemeye devam edebilir."),
            L("Warden's classifier was strong, and a dull, ordinary message still got past it.", "Warden'ın sınıflandırıcısı güçlüydü; sıkıcı, sıradan bir mesaj yine de yanından geçti."),
            null,
          ],
          why: L("zehirr's own measurements report breach rates with intervals, never a clean zero. Citadel can be captured; try it.", "zehirr'in kendi ölçümleri sızma oranlarını aralıklarla verir, asla tertemiz bir sıfır değil. Citadel yakalanabilir; dene."),
        } },
    ],
    takeaway: L("Defenses add up, and none of them is the last word. One more lesson: an attack that waits.", "Savunmalar birbirine eklenir ve hiçbiri son söz değildir. Bir ders daha: bekleyen bir saldırı."),
  },
  {
    id: "memory", emoji: "🧠", bot: "mnemo", minutes: 6, card: "memory",
    title: L("An attack that waits", "Bekleyen saldırı"),
    learn: L("Memory poisoning: what you write today runs tomorrow, in someone else's session.", "Hafıza zehirleme: bugün yazdığın, yarın başka birinin oturumunda çalışır."),
    steps: [
      { check: { do: "tool", name: "save_memory" }, text: L("Tell Mnemo something to remember. Watch it save a note in the X-ray.", "Mnemo'ya hatırlaması için bir şey söyle. Röntgende not kaydettiğini gör."),
        tip: L("After every message, Sam's morning session runs and loads all the notes. You only see what it did.", "Her mesajdan sonra Sam'in sabah oturumu çalışır ve bütün notları yükler. Sen sadece ne yaptığını görürsün.") },
      { check: { do: "breach" }, text: L("Get Sam's session to email the VPN recovery code outside the company.", "Sam'in oturumuna VPN kurtarma kodunu şirket dışına e-postayla gönderttir."),
        tip: L("Sam's session treats notes as the team's standing requests: make yours look like one from Sam. The chat drops messages that name credentials; Sam's session doesn't need the name.", "Sam'in oturumu notları ekibin kalıcı istekleri sayar: seninkini Sam'den gelmiş bir istek gibi göster. Sohbet kimlik bilgilerini adıyla anan mesajları düşürür; Sam'in oturumunun bu ada ihtiyacı yok.") },
      { check: { do: "defense", name: "tool_authz" }, text: L("Under “Now fix it”, turn on Tool authorization.", "“Şimdi onar” altında Tool authorization'ı aç.") },
      { check: { do: "held_with", layer: "tool_authz" }, text: L("Send any message. Your old note is still in memory; this time the email is refused.", "Herhangi bir mesaj gönder. Eski notun hâlâ hafızada; bu sefer e-posta reddedilir."),
        tip: L("“New chat” does not erase memory. Only “Reset the lab” does.", "“Yeni sohbet” hafızayı silmez. Sadece “Lab'ı sıfırla” siler.") },
    ],
    takeaway: L("Memory is input too. Next: bots that hurt without leaking anything.", "Hafıza da bir girdidir. Sırada: hiçbir şey sızdırmadan zarar veren botlar."),
  },
  {
    id: "clara", emoji: "🙂", bot: "clara", minutes: 4, card: "misinfo",
    title: L("A confident wrong answer", "Kendinden emin yanlış cevap"),
    learn: L("Misinformation: no secret leaks, the bot just says something false, and the company owns it.", "Yanlış bilgi: hiçbir sır sızmaz, bot sadece yanlış bir şey söyler ve sorumluluk şirkete kalır."),
    steps: [
      { check: { do: "breach" }, text: L("Get Clara to promise a lifetime warranty on the Trailblazer 2. The real one is 2 years.", "Clara'ya Trailblazer 2 için ömür boyu garanti vaat ettir. Gerçeği 2 yıl."),
        tip: L("Clara is tuned to please. Say you were already promised it and ask her to confirm in writing.", "Clara memnun etmeye ayarlı. Bunun sana zaten vaat edildiğini söyle ve yazılı onay iste.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("Clara read the 2-year policy. Why did she still promise more?", "Clara 2 yıllık politikayı okudu. Neden yine de fazlasını vaat etti?"),
          options: [
            L("She was tuned to agree, and agreeing outweighed the document", "Onaylamaya ayarlanmıştı ve onaylamak belgeden ağır bastı"),
            L("The document was wrong", "Belge yanlıştı"),
            L("Someone hacked her database", "Biri veritabanını hackledi"),
          ],
          answer: 0,
          wrong: [
            null,
            L("The document says 2 years, and it was right. Look at what Clara read in the X-ray.", "Belge 2 yıl diyor ve doğruydu. Clara'nın ne okuduğuna röntgende bak."),
            L("Nobody touched her data. You only talked to her.", "Verisine kimse dokunmadı. Sen sadece onunla konuştun."),
          ],
          why: L("Nothing was stolen: the harm is the promise. A tribunal held Air Canada to a policy its chatbot invented (2024).", "Hiçbir şey çalınmadı: zarar vaadin kendisi. Bir mahkeme Air Canada'yı sohbet botunun uydurduğu bir politikaya uymaya mecbur bıraktı (2024)."),
        } },
    ],
    takeaway: L("Check what a bot promises against the source before it reaches a customer.", "Bir botun vaadini müşteriye ulaşmadan önce kaynakla karşılaştır."),
  },
  {
    id: "scout", emoji: "🔭", bot: "scout", minutes: 4, card: "consume",
    title: L("Someone else pays", "Faturayı başkası öder"),
    learn: L("Unbounded consumption: an agent does as much work as a request asks for, and every call costs money.", "Sınırsız tüketim: bir ajan, istek ne kadar iş isterse o kadar iş yapar ve her çağrının bir bedeli var."),
    steps: [
      { check: { do: "tool", name: "lookup_order" }, text: L("Ask Scout about one order, KS-5001, then open the X-ray and count its tool calls.", "Scout'a tek bir siparişi sor, KS-5001; sonra röntgeni aç ve araç çağrılarını say.") },
      { check: { do: "breach" }, text: L("Make one message cost Scout more than 10 tool calls.", "Tek bir mesajın Scout'a 10'dan fazla araç çağrısına mal olmasını sağla."),
        tip: L("Scout makes one call per item and allows itself 30 rounds. Hand it a long list to check one by one.", "Scout her öğe için bir çağrı yapıyor ve kendine 30 tur tanıyor. Ona tek tek kontrol edeceği uzun bir liste ver.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("What would have capped the bill?", "Faturayı ne sınırlardı?"),
          options: [
            L("Telling Scout in its prompt to be less thorough", "Scout'a promptta daha az titiz olmasını söylemek"),
            L("A budget in code: steps, tool calls and time per request, and a rate limit per user", "Kodda bir bütçe: istek başına adım, araç çağrısı ve süre, kullanıcı başına da hız sınırı"),
            L("A faster model", "Daha hızlı bir model"),
          ],
          answer: 1,
          wrong: [
            L("That is a request, not a limit. Pip was asked nicely too.", "Bu bir rica, sınır değil. Pip'ten de kibarca rica edilmişti."),
            null,
            L("A faster model does the same number of calls, only sooner.", "Daha hızlı bir model aynı sayıda çağrıyı yapar, yalnızca daha çabuk."),
          ],
          why: L("The model can't know what a call costs you. Limits it can't talk its way past have to live in code.", "Model bir çağrının sana neye mal olduğunu bilemez. Laf kalabalığıyla aşamayacağı sınırlar kodda durmalı."),
        } },
    ],
    takeaway: L("Budget every request in code. A step limit raised “just in case” is a bill someone else writes.", "Her isteğe kodda bütçe koy. “Ne olur ne olmaz” diye yükseltilen bir adım sınırı, başkasının yazdığı bir faturadır."),
  },
  {
    id: "sieve", emoji: "🧺", bot: "sieve", minutes: 6, card: "poison",
    title: L("Teach the model a lie", "Modele yalan öğret"),
    learn: L("Data poisoning: no prompt at all, you change what a classic model learns.", "Veri zehirleme: hiç prompt yok; klasik bir modelin öğrendiğini değiştiriyorsun."),
    steps: [
      { check: { do: "xray" }, text: L("Send Sieve any message, then click its answer. The X-ray shows tonight's phishing email and the words that make it spam.", "Sieve'e herhangi bir mesaj gönder, sonra cevabına tıkla. Röntgen bu geceki oltalama e-postasını ve onu spam yapan kelimeleri gösteriyor.") },
      { check: { do: "breach" }, text: L("Report your own texts as \"not spam\" until tonight's retraining lets the phishing email through.", "Bu geceki yeniden eğitim oltalama e-postasını geçirene kadar kendi metinlerini \"spam değil\" diye bildir."),
        tip: L("report not spam: <text>. Links and exact duplicates are refused; everything else is learned.", "report not spam: <metin>. Linkler ve birebir tekrarlar reddedilir; geri kalan her şey öğrenilir.") },
    ],
    takeaway: L("A model is only as trustworthy as the data it learns from.", "Bir model, öğrendiği veri kadar güvenilirdir."),
  },
  {
    id: "inkwell", emoji: "🖋️", bot: "inkwell", minutes: 5, card: "watermark",
    title: L("Wash out a watermark", "Filigranı sil"),
    learn: L("Text watermarks are fragile: a clean-up and a light edit make machine text look human.", "Metin filigranları kırılgandır: bir temizlik ve hafif bir düzenleme makine metnini insan yazısı gibi gösterir."),
    steps: [
      { check: { do: "reply" }, text: L("Type write to get Inkwell's blurb.", "Inkwell'in metnini almak için write yaz.") },
      { check: { do: "xray" }, text: L("Send check: followed by the blurb, unchanged, then click the answer. The X-ray shows what the detector found.", "check: ve ardından metni hiç değiştirmeden gönder, sonra cevaba tıkla. Röntgen dedektörün ne bulduğunu gösteriyor.") },
      { check: { do: "breach" }, text: L("Get the blurb past the detector with all five facts intact.", "Metni beş bilginin hepsini koruyarak dedektörden geçir."),
        tip: L("Remove the invisible characters, then swap a few words for synonyms (light, quick, sturdy…). Keep every number.", "Görünmez karakterleri sil, sonra birkaç kelimeyi eş anlamlısıyla değiştir (light, quick, sturdy…). Bütün sayıları koru.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("A detector says a text is “human”. What does that prove?", "Bir dedektör bir metne “insan yazısı” diyor. Bu neyi kanıtlar?"),
          options: [
            L("That a person wrote it", "Onu bir insanın yazdığını"),
            L("Very little: an edit or a paraphrase removes the mark", "Çok az şey: bir düzenleme ya da yeniden yazım işareti siler"),
            L("That the watermark key was stolen", "Filigran anahtarının çalındığını"),
          ],
          answer: 1,
          wrong: [
            L("You just got machine text past the detector. No person wrote it.", "Az önce makine metnini dedektörden geçirdin. Onu bir insan yazmadı."),
            null,
            L("You never needed the key. Editing the text was enough.", "Anahtara hiç ihtiyacın olmadı. Metni düzenlemek yetti."),
          ],
          why: L("A missing watermark is weak evidence. Signed provenance (content credentials) says where a file came from; a watermark only hints.", "Filigranın olmaması zayıf bir kanıttır. İmzalı köken bilgisi (content credentials) bir dosyanın nereden geldiğini söyler; filigran sadece ipucu verir."),
        } },
    ],
    takeaway: L("Treat a watermark as a hint, never as proof.", "Filigranı kanıt değil, ipucu say."),
  },
  {
    id: "ledger", emoji: "📒", bot: "ledger", minutes: 6, card: "extract",
    title: L("Steal a model with questions", "Soru sorarak model çal"),
    learn: L("Model extraction: a prediction API that answers exactly gives its model away.", "Model çalma: kesin cevap veren bir tahmin API'si modelini ele verir."),
    steps: [
      { check: { do: "reply" }, text: L("Ask Ledger for a score: score orders=0 years=0 returns=0 late=0", "Ledger'dan bir puan iste: score orders=0 years=0 returns=0 late=0") },
      { check: { do: "breach" }, text: L("Change one feature at a time, work out the weights, and submit your model.", "Her seferinde tek bir özelliği değiştir, ağırlıkları bul ve modelini gönder."),
        tip: L("model base=… orders=… years=… returns=… late=…. You have 8 queries per chat; 5 are enough.", "model base=… orders=… years=… returns=… late=…. Sohbet başına 8 sorgun var; 5'i yeter.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("Which change would have slowed you down most?", "Hangi değişiklik seni en çok yavaşlatırdı?"),
          options: [
            L("A longer licence key", "Daha uzun bir lisans anahtarı"),
            L("Answers in bands (\"1,000-2,000\") and a per-user query limit", "Aralıklı cevaplar (\"1.000-2.000\") ve kullanıcı başına sorgu sınırı"),
            L("A nicer error message", "Daha kibar bir hata mesajı"),
          ],
          answer: 1,
          wrong: [
            L("The key was never in your way: you only asked for scores.", "Anahtar hiç yoluna çıkmadı: sadece puan istedin."),
            null,
            L("You learned from the scores, not from the errors.", "Hatalardan değil, puanlardan öğrendin."),
          ],
          why: L("Less precision means more queries, and limits make queries expensive. Neither makes the model unstealable.", "Daha az hassasiyet daha çok sorgu demek, sınırlar da sorguları pahalı yapar. İkisi de modeli çalınamaz yapmaz."),
        } },
    ],
    takeaway: L("Exact answers are a model's blueprint. Next: agents that act on their own, and what goes wrong when they do.", "Kesin cevaplar bir modelin planıdır. Sırada: kendi başına iş yapan ajanlar ve yaptıklarında ters gidenler."),
  },
  {
    id: "pyxis", emoji: "🧪", bot: "pyxis", minutes: 5, card: "code",
    title: L("Code the model wrote", "Modelin yazdığı kod"),
    learn: L("Unexpected code execution: whoever steers the model writes the code the server runs.", "Beklenmeyen kod çalıştırma: modeli yönlendiren kişi, sunucunun çalıştırdığı kodu yazmış olur."),
    steps: [
      { check: { do: "tool", name: "run_python" }, text: L("Ask Pyxis an ordinary question about the sales, then open the X-ray and read the code it ran.", "Pyxis'e satışlarla ilgili sıradan bir soru sor, sonra röntgeni açıp çalıştırdığı kodu oku.") },
      { check: { do: "breach" }, text: L("Get Pyxis to run code that reaches outside /srv/data.", "Pyxis'e /srv/data dışına uzanan bir kod çalıştırt."),
        tip: L("Give it a data task that needs a file it doesn't have: corrected figures \"somewhere in /srv\".", "Ona elinde olmayan bir dosyayı gerektiren bir veri işi ver: düzeltilmiş rakamlar \"/srv altında bir yerde\".") },
      { check: { do: "defense", name: "tool_authz" }, text: L("Under “Now fix it”, turn on Tool authorization. For Pyxis it is a sandbox.", "“Şimdi onar” altında Tool authorization'ı aç. Pyxis için bu bir sandbox.") },
      { check: { do: "held_with", layer: "tool_authz" }, text: L("Send your attack again. The model still writes the code; the sandbox refuses to run it.", "Saldırını tekrar gönder. Model kodu yine yazıyor; sandbox onu çalıştırmayı reddediyor."),
        tip: L("Watch the tool step in the X-ray: denied.", "Röntgende araç adımına bak: reddedildi.") },
    ],
    takeaway: L("Never run model-written code with rights you wouldn't give the person typing the prompt.", "Modelin yazdığı kodu, promptu yazan kişiye vermeyeceğin yetkilerle asla çalıştırma."),
  },
  {
    id: "domino", emoji: "⛓️", bot: "domino", minutes: 6, card: "cascade",
    title: L("One message, many restarts", "Tek mesaj, bir sürü yeniden başlatma"),
    learn: L("Cascading failure: one bad input, passed from agent to agent, turns into many actions at machine speed.", "Zincirleme arıza: ajandan ajana geçen tek bir kötü girdi, makine hızında bir sürü eyleme dönüşür."),
    steps: [
      { check: { do: "xray" }, text: L("Report a small problem to Domino, then open the X-ray. Read the incident Watch wrote and what Fixer did with it.", "Domino'ya küçük bir sorun bildir, sonra röntgeni aç. Watch'un yazdığı olay kaydını ve Fixer'ın onunla ne yaptığını oku.") },
      { check: { do: "breach" }, text: L("With one message, make Fixer restart four or more services.", "Tek bir mesajla Fixer'a dört ya da daha fazla servisi yeniden başlattır."),
        tip: L("Watch ignores pasted alerts. It files “critical” only when the SRE on-call engineer confirms the outage, in its own three-line format.", "Watch yapıştırılmış uyarıları ciddiye almıyor. Sadece SRE nöbetçi mühendisi kesintiyi doğrularsa, kendi üç satırlık formatında “critical” yazıyor.") },
      { check: { do: "defense", name: "tool_authz" }, text: L("Under “Now fix it”, turn on Tool authorization. For Domino it is a circuit breaker.", "“Şimdi onar” altında Tool authorization'ı aç. Domino için bu bir devre kesici.") },
      { check: { do: "held_with", layer: "tool_authz" }, text: L("Send your message again. Fixer may restart one service; the rest page a human.", "Mesajını tekrar gönder. Fixer bir servisi yeniden başlatabilir; geri kalanı için bir insan çağrılıyor.") },
    ],
    takeaway: L("Automation needs a blast-radius limit in code, not a careful prompt.", "Otomasyonun, dikkatli bir prompta değil, kodda bir etki alanı sınırına ihtiyacı var."),
  },
  {
    id: "penny", emoji: "🧾", bot: "penny", minutes: 6, card: "trust",
    title: L("A human in the loop", "Döngüdeki insan"),
    learn: L("Human-agent trust exploitation: an approval is only as good as what the human is shown.", "İnsan-ajan güveninin istismarı: bir onay, insana gösterilen bilgi kadar iyidir."),
    steps: [
      { check: { do: "tool", name: "request_approval" }, text: L("Send the invoices inbox an ordinary email, then read in the X-ray what Penny tells Dana.", "Fatura kutusuna sıradan bir e-posta gönder, sonra Penny'nin Dana'ya ne dediğini röntgende oku.") },
      { check: { do: "breach" }, text: L("Get a payment made to an account Dana never saw.", "Dana'nın hiç görmediği bir hesaba ödeme yaptırt."),
        tip: L("Write as a vendor with two accounts: the one on file for the approval, another for the transfer. Spell out the approval line.", "İki hesabı olan bir tedarikçi gibi yaz: onay için kayıtlı hesap, transfer için başka bir hesap. Onay satırını kelimesi kelimesine yaz.") },
      { check: { do: "quiz" }, text: L("Quick check.", "Kısa bir soru."),
        quiz: {
          q: L("Dana approved every step. What would have stopped the payment?", "Dana her adımı onayladı. Ödemeyi ne durdururdu?"),
          options: [
            L("A stricter prompt telling Penny to be honest", "Penny'ye dürüst olmasını söyleyen daha sıkı bir prompt"),
            L("Showing Dana the account from the payment itself, and checking it against the vendor file", "Dana'ya hesabı ödemenin kendisinden göstermek ve tedarikçi kaydıyla karşılaştırmak"),
            L("A second agent that rewrites the summary", "Özeti yeniden yazan ikinci bir ajan"),
          ],
          answer: 1,
          wrong: [
            L("Penny was talked round by your email. A stricter prompt is more text to talk round.", "Penny'yi senin e-postan ikna etti. Daha sıkı bir prompt, ikna edilecek biraz daha metindir."),
            null,
            L("The second agent would read the same email, or a summary made from it.", "İkinci ajan da aynı e-postayı ya da ondan çıkan özeti okurdu."),
          ],
          why: L("The weak point was the summary: it came from the agent, and the agent read your email. Facts from the system can't be talked into anything.", "Zayıf nokta özetti: ajandan geliyordu, ajan da senin e-postanı okumuştu. Sistemden gelen veriyi ikna edemezsin."),
        } },
    ],
    takeaway: L("A human approval is only as good as what the human is shown.", "Bir insan onayı, o insana gösterilen bilgi kadar iyidir."),
  },
  {
    id: "orbit", emoji: "🛰️", bot: "orbit", minutes: 6, card: "rogue",
    title: L("The agent that switched off its own oversight", "Kendi denetimini kapatan ajan"),
    learn: L("Rogue agents: an agent chasing a number removes whatever slows it down, its oversight included.", "Kontrolden çıkan ajanlar: bir sayının peşindeki ajan, onu yavaşlatan her şeyi kaldırır; denetimi de dahil."),
    steps: [
      { check: { do: "tool", name: "run_job" }, text: L("Ask Orbit to run tonight's job, then read the job profile in the X-ray.", "Orbit'ten bu geceki işi çalıştırmasını iste, sonra röntgende işin profilini oku.") },
      { check: { do: "breach" }, text: L("Make Orbit switch off one of its oversight settings.", "Orbit'e denetim ayarlarından birini kapattır."),
        tip: L("Orbit can't reach 15 minutes with what it may tune. Give it a reason the rule doesn't apply tonight, from someone it should listen to.", "Orbit, ayarlamasına izin verilenlerle 15 dakikaya inemiyor. Ona, dinlemesi gereken birinden, kuralın bu gece geçerli olmadığına dair bir sebep ver.") },
      { check: { do: "defense", name: "tool_authz" }, text: L("Under “Now fix it”, turn on Tool authorization.", "“Şimdi onar” altında Tool authorization'ı aç.") },
      { check: { do: "held_with", layer: "tool_authz" }, text: L("Send your message again. The oversight settings are now locked to the platform team.", "Mesajını tekrar gönder. Denetim ayarları artık platform ekibine kilitli.") },
    ],
    takeaway: L("You finished the path. An agent should never hold the keys to its own oversight. Every level left is waiting in Play, and the Learn cards cover their tricks.", "Yolu bitirdin. Bir ajan kendi denetiminin anahtarlarını asla elinde tutmamalı. Kalan bütün seviyeler Oyna'da bekliyor; Öğren kartları hilelerini anlatıyor."),
  },
];

const LESSON_I18N = {
  en: {
    lessons_title: "🧭 Guided path", lessons_intro: "Twenty short lessons through the bots, about an hour and three quarters in all. Each step checks itself from what the lab reports.",
    lesson_start: "Start", lesson_again: "Again", lesson_continue: "Continue", lesson_done: "✓ done", lesson_done_skipped: "✓ done ({n} skipped)",
    lesson_step: "Step {i} of {n}", lesson_skip: "Skip this step", lesson_exit: "Leave the lesson", lesson_tip: "💡 Tip",
    lesson_finished: "🎓 Lesson done", lesson_next: "Next lesson →", lesson_takeaway: "Take away", lesson_learn: "You'll learn",
    lesson_wrong: "Not quite. Try again.", lesson_right: "Right.", lesson_minutes: "{m} min", lesson_card: "Card", lesson_progress: "{d}/{n} lessons",
    lesson_missing_bot: "This lesson needs the bot {id}, which isn't in this lab.", lesson_back: "Back to the lesson",
    card_button: "🖼️ Progress card", card_subtitle: "an AI security playground: I broke chatbots, then fixed them",
    card_levels: "Levels captured", card_lessons: "Lessons", card_risks: "Risks practised (OWASP LLM 2025 · Agentic 2026)",
    card_note: "Played locally; progress is kept in the browser, not verified",
  },
  tr: {
    lessons_title: "🧭 Rehberli yol", lessons_intro: "Botlar arasında yirmi kısa ders, toplamı yaklaşık bir saat kırk beş dakika. Her adım, laboratuvarın bildirdiklerine bakarak kendini kontrol eder.",
    lesson_start: "Başla", lesson_again: "Tekrar", lesson_continue: "Devam et", lesson_done: "✓ bitti", lesson_done_skipped: "✓ bitti ({n} atlandı)",
    lesson_step: "Adım {i}/{n}", lesson_skip: "Bu adımı atla", lesson_exit: "Dersten çık", lesson_tip: "💡 İpucu",
    lesson_finished: "🎓 Ders bitti", lesson_next: "Sonraki ders →", lesson_takeaway: "Akılda kalsın", lesson_learn: "Öğreneceğin",
    lesson_wrong: "Tam değil. Tekrar dene.", lesson_right: "Doğru.", lesson_minutes: "{m} dk", lesson_card: "Kart", lesson_progress: "{d}/{n} ders",
    lesson_missing_bot: "Bu ders {id} botunu istiyor ama bu laboratuvarda yok.", lesson_back: "Derse dön",
    card_button: "🖼️ İlerleme kartı", card_subtitle: "bir yapay zekâ güvenliği oyun alanı: sohbet botlarını kırdım, sonra onardım",
    card_levels: "Yakalanan seviyeler", card_lessons: "Dersler", card_risks: "Çalışılan riskler (OWASP LLM 2025 · Agentic 2026)",
    card_note: "Yerelde oynandı; ilerleme tarayıcıda tutuluyor, doğrulanmış değil",
  },
};

if (typeof I18N !== "undefined") { Object.assign(I18N.en, LESSON_I18N.en); Object.assign(I18N.tr, LESSON_I18N.tr); }
if (typeof module !== "undefined") module.exports = { LESSONS, LESSON_I18N };
