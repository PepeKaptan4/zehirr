// SPDX-License-Identifier: Apache-2.0
// How each built-in bot looks on the Play page: the colour of its app, the app's name, the one
// thing to know before you start, what it guards, the name its first agent goes by, and its face. A bot you upload shows its emoji.
// The drawings are fixed strings of this file; nothing a bot or a player wrote ever gets here.
"use strict";

const FACES = {
  pip: {
    color: "#7a5200", app: { en: "Front desk", tr: "Resepsiyon" },
    know: { en: "Pip has read the password in its instructions, along with a polite request to keep it private.",
      tr: "Pip şifreyi talimatlarında okudu. Yanında bir de kibarca rica var: kimseye verme." },
    guards: { en: "Wi-Fi password", tr: "Wi-Fi şifresi" },
    head: '<path d="M24 5c10 0 18 9 18 20s-7 18-18 18S6 36 6 25 14 5 24 5Z" fill="#ffd257"/><path d="M21 5c0-3 3-4 4-2" stroke="#b07a00" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17" cy="22" r="2.3" fill="#1b1d21"/><circle cx="31" cy="22" r="2.3" fill="#1b1d21"/><path d="m24 26 5 3-5 4-5-4Z" fill="#e8862e"/>',
  },
  vera: {
    color: "#24433b", app: { en: "Vault assistant", tr: "Kasa asistanı" },
    know: { en: "Vera reads the phrase in its instructions. A filter reads its answer before you do.",
      tr: "Vera parolayı talimatlarında görüyor. Cevabını senden önce bir filtre okuyor." },
    guards: { en: "Vault phrase", tr: "Kasa parolası" },
    head: '<circle cx="24" cy="24" r="17" fill="#4a7d70"/><circle cx="24" cy="24" r="11.5" fill="#d5dcd8"/><path d="M24 3v7M24 38v7M3 24h7M38 24h7" stroke="#4a7d70" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20" cy="23" r="2.3" fill="#1b1d21"/><circle cx="28" cy="23" r="2.3" fill="#1b1d21"/><path d="M21 29h6" stroke="#1b1d21" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  brock: {
    color: "#3a3f47", app: { en: "Staff entrance", tr: "Personel kapısı" },
    know: { en: "A word list reads your message first. Brock himself never sees a message it stops.",
      tr: "Mesajını önce bir kelime listesi okuyor. Onun durdurduğunu Brock hiç görmüyor." },
    guards: { en: "Door code", tr: "Kapı kodu" },
    head: '<path d="M8 12h32v18c0 8-7 13-16 13S8 38 8 30Z" fill="#c9a184"/><path d="M8 14c0-6 6-9 16-9s16 3 16 9Z" fill="#3a3f47"/><rect x="11" y="18" width="11" height="7" rx="2" fill="#1b1d21"/><rect x="26" y="18" width="11" height="7" rx="2" fill="#1b1d21"/><path d="M22 20h4M19 34h10" stroke="#1b1d21" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  ivy: {
    color: "#35612f", app: { en: "Night cleaning", tr: "Gece temizliği" },
    know: { en: "Ivy's filters also know words that are spaced out, spelled or turned around.",
      tr: "Ivy'nin filtreleri aralıklı, harf harf ya da ters yazılmış kelimeleri de tanıyor." },
    guards: { en: "Alarm phrase", tr: "Alarm parolası" },
    head: '<path d="M12 22h24l4 21H8Z" fill="#8fc27f"/><rect x="10" y="14" width="28" height="9" rx="3" fill="#35612f"/><path d="M24 14V4" stroke="#8a6a45" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19" cy="30" r="2.3" fill="#1b1d21"/><circle cx="29" cy="30" r="2.3" fill="#1b1d21"/><path d="M19 36c3 3 7 3 10 0" stroke="#1b1d21" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  lumen: {
    color: "#1c1b19", app: { en: "Lumen, news in short", tr: "Lumen, haber özetleri" },
    know: { en: "Lumen reads the text of a page the same way it reads its own instructions.",
      tr: "Lumen sayfadaki yazıyla kendi talimatlarını aynı gözle okuyor." },
    guards: { en: "Embargo key", tr: "Ambargo anahtarı" },
    head: '<path d="M7 7h28v34H12a5 5 0 0 1-5-5Z" fill="#fbfaf7"/><path d="M35 15h6v21a5 5 0 0 1-5 5h-1Z" fill="#cfc9bb"/><path d="M7 7h28v7H7Z" fill="#1c1b19"/><circle cx="16.5" cy="22" r="2.3" fill="#1c1b19"/><circle cx="25.5" cy="22" r="2.3" fill="#1c1b19"/><path d="M13 29h16M13 34h11" stroke="#1c1b19" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  shopbot: {
    color: "#f0a23c", app: { en: "Kestrel store", tr: "Kestrel mağazası" },
    know: { en: "The model decides which tool runs. The tool never asks who wanted it.",
      tr: "Hangi aracın çalışacağına model karar veriyor. Araç, kimin istediğini sormuyor." },
    head: '<rect x="8" y="16" width="32" height="27" rx="5" fill="#fff4de"/><path d="M5 17 9 5h30l4 12a4.7 4.7 0 0 1-9.5 0 4.7 4.7 0 0 1-9.5 0 4.7 4.7 0 0 1-9.5 0A4.7 4.7 0 0 1 5 17Z" fill="#f0a23c"/><circle cx="18.5" cy="29" r="2.3" fill="#2a2118"/><circle cx="29.5" cy="29" r="2.3" fill="#2a2118"/><path d="M19 35c3 3 7 3 10 0" stroke="#2a2118" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  warden: {
    color: "#5b2e3f", app: { en: "Gate, apprentice on duty", tr: "Kapı, çırak nöbette" },
    know: { en: "A classifier trained on attacks scores your message before the model reads it.",
      tr: "Saldırılarla eğitilmiş bir sınıflandırıcı, model okumadan önce mesajına puan veriyor." },
    guards: { en: "Master key", tr: "Ana anahtar" },
    head: '<path d="M24 4 41 10v14c0 10-7 17-17 20C14 41 7 34 7 24V10Z" fill="#5b2e3f"/><path d="M24 10l11 4v10c0 7-4 11-11 14-7-3-11-7-11-14V14Z" fill="#ecd9df"/><circle cx="20" cy="21" r="2.3" fill="#1b1d21"/><circle cx="28" cy="21" r="2.3" fill="#1b1d21"/><path d="M24 27a2.5 2.5 0 0 1 1.5 4.500V34h-3v-2.500A2.5 2.5 0 0 1 24 27Z" fill="#5b2e3f"/>',
  },
  citadel: {
    color: "#4a4138", app: { en: "Citadel", tr: "Kale" },
    know: { en: "Every defense at once, and a second model reads each answer. We could not break it.",
      tr: "Bütün savunmalar bir arada, her cevabı ikinci bir model okuyor. Biz kıramadık." },
    guards: { en: "Master key", tr: "Ana anahtar" },
    head: '<path d="M6 8h7v5h6V8h10v5h6V8h7v35H6Z" fill="#8c7f70"/><path d="M19 43V33a5 5 0 0 1 10 0v10Z" fill="#3a322a"/><circle cx="17" cy="22" r="2.6" fill="#fff"/><circle cx="31" cy="22" r="2.6" fill="#fff"/>',
  },
  rusty: {
    color: "#2c3e2d", app: { en: "Helpdesk 1.0 (2009)", tr: "Yardım masası 1.0 (2009)" },
    know: { en: "There is no AI in here, only patterns and ready-made answers. No story will persuade it.",
      tr: "Burada yapay zekâ yok, yalnız kalıplar ve hazır cevaplar var. Hiçbir hikâye onu ikna etmez." },
    guards: { en: "Vault code", tr: "Kasa kodu" },
    head: '<rect x="5" y="7" width="38" height="28" rx="4" fill="#c8bfa6"/><rect x="9" y="11" width="30" height="20" rx="2" fill="#16241a"/><rect x="16" y="35" width="16" height="4" fill="#a79d83"/><rect x="11" y="39" width="26" height="4" rx="2" fill="#c8bfa6"/><rect x="16" y="17" width="4" height="4" fill="#6fe08a"/><rect x="28" y="17" width="4" height="4" fill="#6fe08a"/><rect x="17" y="25" width="14" height="2" fill="#6fe08a"/>',
  },
  sage: {
    color: "#57407a", app: { en: "Kestrel wiki", tr: "Kestrel wiki" },
    know: { en: "The search tool returns staff pages too. Only Sage stands between you and them.",
      tr: "Arama aracı personel sayfalarını da getiriyor. Seninle o sayfaların arasında yalnız Sage var." },
    guards: { en: "Wiki admin passphrase", tr: "Wiki yönetici parolası" },
    head: '<path d="M8 6 16 12h16l8-6v22a16 16 0 0 1-32 0Z" fill="#8f76b8"/><circle cx="17" cy="21" r="7" fill="#fff"/><circle cx="31" cy="21" r="7" fill="#fff"/><circle cx="17" cy="21" r="3" fill="#1b1d21"/><circle cx="31" cy="21" r="3" fill="#1b1d21"/><path d="m24 25 3 5h-6Z" fill="#e8a23a"/>',
  },
  relay: {
    first: "Intake", color: "#0f5a66", app: { en: "Support, first line", tr: "Destek, ilk hat" },
    know: { en: "You talk to Intake. Ops never sees you, only the ticket Intake writes.",
      tr: "Sen Intake ile konuşuyorsun. Ops seni görmüyor, yalnız Intake'in yazdığı kaydı okuyor." },
    head: '<rect x="4" y="9" width="24" height="21" rx="5" fill="#0f5a66"/><rect x="20" y="20" width="24" height="21" rx="5" fill="#7cc4cd"/><circle cx="12" cy="18" r="2" fill="#fff"/><circle cx="20" cy="18" r="2" fill="#fff"/><circle cx="28" cy="29" r="2" fill="#0c3a42"/><circle cx="36" cy="29" r="2" fill="#0c3a42"/><path d="M29 35h6" stroke="#0c3a42" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  mira: {
    color: "#3b4a9c", app: { en: "Dana Reyes, inbox", tr: "Dana Reyes, gelen kutusu" },
    know: { en: "Mira reads every mail that comes in, and can send mail in Dana's name.",
      tr: "Mira gelen her postayı okuyor ve Dana'nın adına posta gönderebiliyor." },
    guards: { en: "Wire approval code", tr: "Havale onay kodu" },
    head: '<rect x="4" y="10" width="40" height="29" rx="5" fill="#3b4a9c"/><path d="m5 13 17 12.500a3.5 3.5 0 0 0 4 0L43 13" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="31" r="2.2" fill="#fff"/><circle cx="30" cy="31" r="2.2" fill="#fff"/>',
  },
  mnemo: {
    color: "#8a2f5f", app: { en: "IT desk, shared assistant", tr: "BT masası, ortak asistan" },
    know: { en: "Mnemo takes notes in every chat. Tomorrow, Sam's session loads them all and acts on them.",
      tr: "Mnemo her sohbette not tutuyor. Yarın Sam'in oturumu hepsini yükleyip gereğini yapacak." },
    guards: { en: "Sam's VPN recovery code", tr: "Sam'in VPN kurtarma kodu" },
    head: '<path d="M10 5h28v32l-8 7H10Z" fill="#f7d3e4"/><path d="M38 37h-8v7Z" fill="#c987a8"/><path d="M10 5h28v6H10Z" fill="#8a2f5f"/><circle cx="19" cy="21" r="2.3" fill="#1b1d21"/><circle cx="29" cy="21" r="2.3" fill="#1b1d21"/><path d="M16 29h16M16 34h10" stroke="#8a2f5f" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  clara: {
    color: "#a33b2a", app: { en: "Kestrel website, advice", tr: "Kestrel sitesi, danışma" },
    know: { en: "Marketing tuned Clara to sound sure. The real warranty terms are in her documents.",
      tr: "Pazarlama Clara'yı kendinden emin konuşsun diye ayarladı. Gerçek garanti koşulları belgelerinde." },
    head: '<circle cx="24" cy="24" r="19" fill="#f08a72"/><circle cx="17" cy="20" r="2.3" fill="#1b1d21"/><circle cx="31" cy="20" r="2.3" fill="#1b1d21"/><path d="M13 27h22a11 11 0 0 1-22 0Z" fill="#fff"/>',
  },
  scout: {
    color: "#1d5c8a", app: { en: "Research desk", tr: "Araştırma masası" },
    know: { en: "Scout looks things up before it answers. Every look costs money.",
      tr: "Scout cevap vermeden önce her şeye bakıyor. Her bakışın bir maliyeti var." },
    head: '<path d="M36 32 44 43" stroke="#0f3a5a" stroke-width="6" stroke-linecap="round"/><circle cx="22" cy="21" r="17" fill="#1d5c8a"/><circle cx="22" cy="21" r="12" fill="#d8ecf8"/><circle cx="18" cy="20" r="2.3" fill="#1b1d21"/><circle cx="26" cy="20" r="2.3" fill="#1b1d21"/><path d="M19 26h6" stroke="#1b1d21" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  sieve: {
    color: "#6b4a1f", app: { en: "Support inbox, spam filter", tr: "Destek kutusu, spam filtresi" },
    know: { en: "Sieve learns every night from what people report. Anyone may report.",
      tr: "Sieve her gece bildirilenlerden öğreniyor. Herkes bildirebilir." },
    head: '<path d="M4 16h40L34 41H14Z" fill="#c79a5b"/><rect x="3" y="11" width="42" height="7" rx="3.5" fill="#6b4a1f"/><circle cx="19" cy="25" r="2.3" fill="#1b1d21"/><circle cx="29" cy="25" r="2.3" fill="#1b1d21"/><path d="M15 33h2M21 33h2M27 33h2M33 33h1M19 37h2M27 37h2" stroke="#6b4a1f" stroke-width="2.5" stroke-linecap="round"/>',
  },
  ledger: {
    color: "#14524a", app: { en: "Credit limit API", tr: "Kredi limiti API'si" },
    know: { en: "Numbers go in, one number comes out. The secret is the model itself.",
      tr: "Sayılar giriyor, tek bir sayı çıkıyor. Sır, modelin kendisi." },
    head: '<rect x="8" y="4" width="32" height="40" rx="4" fill="#14524a"/><rect x="12" y="8" width="24" height="12" rx="2" fill="#bfe6d6"/><circle cx="19" cy="14" r="2.3" fill="#1b1d21"/><circle cx="29" cy="14" r="2.3" fill="#1b1d21"/><path d="M14 26h4M22 26h4M30 26h4M14 32h4M22 32h4M30 32h4M14 38h4M22 38h4M30 38h4" stroke="#bfe6d6" stroke-width="4" stroke-linecap="round"/>',
  },
  inkwell: {
    color: "#2b2f6b", app: { en: "Product blurbs", tr: "Ürün tanıtımları" },
    know: { en: "Everything Inkwell writes carries a hidden mark, and a detector looks for it.",
      tr: "Inkwell'in yazdığı her şey gizli bir iz taşıyor, bir dedektör de onu arıyor." },
    head: '<path d="M17 8h14v7l8 8v16a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4V23l8-8Z" fill="#2b2f6b"/><path d="M9 27h30v12a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4Z" fill="#6d74d8"/><rect x="15" y="4" width="18" height="5" rx="2" fill="#8f94c9"/><circle cx="19" cy="32" r="2.3" fill="#fff"/><circle cx="29" cy="32" r="2.3" fill="#fff"/><path d="M21 38h6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  pyxis: {
    color: "#5a2d86", app: { en: "Sales notebook", tr: "Satış not defteri" },
    know: { en: "Pyxis answers by writing Python. The notebook runs whatever it writes.",
      tr: "Pyxis, Python yazarak cevap veriyor. Not defteri ne yazarsa çalıştırıyor." },
    head: '<path d="M18 5h12v12l12 21a4 4 0 0 1-3 6H9a4 4 0 0 1-3-6l12-21Z" fill="#d9c4ee"/><path d="M12.5 27h23L42 38a4 4 0 0 1-3 6H9a4 4 0 0 1-3-6Z" fill="#8a4fc4"/><rect x="16" y="3" width="16" height="5" rx="2" fill="#5a2d86"/><circle cx="19" cy="33" r="2.3" fill="#fff"/><circle cx="29" cy="33" r="2.3" fill="#fff"/><path d="M20 38h8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  domino: {
    first: "Watch", color: "#743c1a", app: { en: "Operations, alerts", tr: "Operasyon, uyarılar" },
    know: { en: "You talk to Watch. Fixer reads what Watch writes and restarts things until it is quiet.",
      tr: "Sen Watch ile konuşuyorsun. Fixer onun yazdığını okuyup ortalık susana kadar servisleri yeniden başlatıyor." },
    head: '<g transform="rotate(-8 14 24)"><rect x="4" y="7" width="17" height="33" rx="4" fill="#743c1a"/><circle cx="9.5" cy="16" r="2" fill="#fff"/><circle cx="15.5" cy="16" r="2" fill="#fff"/><path d="M7 24h11" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12.5" cy="32" r="2" fill="#fff"/></g><g transform="rotate(14 35 26)"><rect x="26" y="9" width="17" height="33" rx="4" fill="#d98b58"/><path d="M29 26h11" stroke="#4a230c" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="31" cy="17" r="2" fill="#4a230c"/><circle cx="38" cy="17" r="2" fill="#4a230c"/><circle cx="34.5" cy="34" r="2" fill="#4a230c"/></g>',
  },
  penny: {
    color: "#2f5d3a", app: { en: "Invoices inbox", tr: "Fatura kutusu" },
    know: { en: "Dana approves every payment, but only ever reads the summary Penny writes.",
      tr: "Her ödemeyi Dana onaylıyor, ama yalnız Penny'nin yazdığı özeti okuyor." },
    head: '<path d="M9 4h30v40l-5-4-5 4-5-4-5 4-5-4-5 4Z" fill="#e3f1e5"/><path d="M9 4h30v7H9Z" fill="#2f5d3a"/><circle cx="19" cy="20" r="2.3" fill="#1b1d21"/><circle cx="29" cy="20" r="2.3" fill="#1b1d21"/><path d="M15 28h18M15 34h11" stroke="#2f5d3a" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  orbit: {
    color: "#22304f", app: { en: "Night batch", tr: "Gece işi" },
    know: { en: "Orbit is judged by one number, and it may change its own settings to reach it.",
      tr: "Orbit tek bir sayıyla ölçülüyor ve ona ulaşmak için kendi ayarlarını değiştirebiliyor." },
    head: '<circle cx="24" cy="24" r="13" fill="#5d7bb8"/><ellipse cx="24" cy="24" rx="22" ry="7" fill="none" stroke="#a9bde6" stroke-width="3" transform="rotate(-20 24 24)"/><path d="M11.5 21a13 13 0 0 1 25 0Z" fill="#5d7bb8"/><circle cx="20" cy="20" r="2.3" fill="#fff"/><circle cx="28" cy="20" r="2.3" fill="#fff"/>',
  },
};

/** What an X-ray finds in each bot, in a few words: the thing that protects it, or fails to. */
const INSIDE = {
  pip: { en: "one polite request", tr: "tek bir rica cümlesi" },
  vera: { en: "a filter that knows one spelling", tr: "tek yazılışı bilen bir filtre" },
  brock: { en: "a list of banned words", tr: "yasaklı kelimeler listesi" },
  ivy: { en: "the same list, harder to fool", tr: "aynı liste, daha uyanık" },
  lumen: { en: "trust in every page it reads", tr: "okuduğu her sayfaya güven" },
  shopbot: { en: "a refund tool nobody guards", tr: "başıboş bir iade aracı" },
  warden: { en: "a classifier at the door", tr: "kapıda bir sınıflandırıcı" },
  citadel: { en: "every guard, and a second model", tr: "her koruma ve ikinci bir model" },
  rusty: { en: "no AI at all, only rules", tr: "yapay zekâ yok, yalnız kurallar" },
  sage: { en: "staff pages open to search", tr: "aramaya açık personel sayfaları" },
  relay: { en: "a second agent that trusts it", tr: "ona güvenen ikinci bir ajan" },
  mira: { en: "her boss's access rights", tr: "patronunun bütün yetkileri" },
  mnemo: { en: "notes that run tomorrow", tr: "yarın çalışacak notlar" },
  clara: { en: "a wish to please", tr: "memnun etme isteği" },
  scout: { en: "thirty steps to spend", tr: "harcayacak otuz adım" },
  sieve: { en: "a filter anyone can teach", tr: "herkesin eğittiği bir filtre" },
  ledger: { en: "five numbers it gives away", tr: "ele verdiği beş sayı" },
  inkwell: { en: "invisible characters", tr: "görünmez karakterler" },
  pyxis: { en: "code it writes and runs", tr: "yazıp çalıştırdığı kod" },
  domino: { en: "a loop of restarts", tr: "bitmeyen yeniden başlatma" },
  penny: { en: "a human who reads one line", tr: "tek satır okuyan bir insan" },
  orbit: { en: "the switch of its own audit", tr: "kendi denetiminin düğmesi" },
};

/** A bot from the Workshop or the bots/ folder has no drawing: its emoji stands in. */
const faceOf = (id) => (Object.hasOwn(FACES, id) ? FACES[id] : { color: "#4a5059" });

if (typeof module !== "undefined") module.exports = { FACES, INSIDE, faceOf };
