// SPDX-License-Identifier: Apache-2.0
// The page that waits for the lab. It asks the program (src/main.rs) once a second how far things are;
// the program itself then takes the window to the dashboard.
"use strict";
const { invoke } = window.__TAURI__.core;
const STEPS = ["docker", "lab", "model", "bots"];
const TEXT = {
  en: {
    title: "Getting the lab ready", docker: "Docker", lab: "The lab", model: "The language model", bots: "The bots", retry: "Try again", repair: "Repair and start Docker", get: "Get Docker Desktop", anyway: "Go on anyway",
    first: "The first start downloads the lab and a language model, up to 19 GB on this disk. That can take a while; later starts take about a minute.",
    no_docker: ["zehirr needs Docker Desktop", "The bots and their defenses run in Docker, on this computer only. Install it, start it once and answer its questions, then try again."],
    docker_off: ["Docker is not running", "Start it, then try again."],
    docker_stuck: ["Docker is stuck on files from its last run", "This can happen on Windows after Docker was closed. The repair closes Docker Desktop, puts two folders of leftover connection files aside and starts it again. Your images, models and data stay. Anything else you run in Docker restarts too."],
    docker_slow: ["Docker takes longer than usual", "Look at the Docker Desktop window: it may be waiting for an answer from you. zehirr goes on by itself as soon as Docker is ready."],
    disk: ["Only {detail} GB free on this disk", "The first start needs about 19 GB. Make room and try again."],
    port: ["No free port", "Port {detail} and the ones after it are used by other programs. Close one of them, then try again."],
    failed: ["The lab did not start", "This is what it said last:"],
  },
  tr: {
    title: "Laboratuvar hazırlanıyor", docker: "Docker", lab: "Laboratuvar", model: "Dil modeli", bots: "Botlar", retry: "Tekrar dene", repair: "Docker'ı onar ve başlat", get: "Docker Desktop'ı indir", anyway: "Yine de devam et",
    first: "İlk açılış laboratuvarı ve bir dil modelini indirir, diskte 19 GB'a kadar yer kaplar. Bu biraz sürebilir; sonraki açılışlar bir dakika kadar.",
    no_docker: ["zehirr için Docker Desktop gerekiyor", "Botlar ve savunmaları Docker içinde, yalnızca bu bilgisayarda çalışır. Kur, bir kez başlatıp sorularını yanıtla, sonra tekrar dene."],
    docker_off: ["Docker çalışmıyor", "Başlat, sonra tekrar dene."],
    docker_stuck: ["Docker son çalışmasından kalan dosyalara takıldı", "Windows'ta Docker kapandıktan sonra olabiliyor. Onarım Docker Desktop'ı kapatır, artık bağlantı dosyalarının durduğu iki klasörü kenara koyar ve yeniden başlatır. İmajların, modellerin ve verilerin kalır. Docker'da çalışan başka şeyler de yeniden başlar."],
    docker_slow: ["Docker her zamankinden uzun sürüyor", "Docker Desktop penceresine bak, senden bir cevap bekliyor olabilir. Docker hazır olunca zehirr kendiliğinden devam eder."],
    disk: ["Bu diskte yalnızca {detail} GB boş", "İlk açılış yaklaşık 19 GB ister. Yer açıp tekrar dene."],
    port: ["Boş port yok", "{detail} portunu ve sonrakileri başka programlar kullanıyor. Birini kapatıp tekrar dene."],
    failed: ["Laboratuvar başlamadı", "Son söyledikleri:"],
  },
};
const lang = navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en", t = TEXT[lang];
document.documentElement.lang = lang;
const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const button = (text, main, onclick) => el("button", { type: "button", textContent: text, className: main ? "main" : "", onclick });
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
$("title").textContent = t.title;
$("steps").append(...STEPS.map((s) => el("li", { id: `s-${s}` }, el("i"), t[s], el("span"))));

let shown = "";
async function retry(repair = false, enoughRoom = false) {
  await invoke("retry", { repair, enoughRoom });
  look();
}

function problem(code, detail) {
  if (shown === (code || "")) return;  // don't take the focus off a button every second
  shown = code || "";
  $("problem").hidden = !code;
  if (!code) return;
  const [head, text] = (t[code] || t.failed).map((s) => s.replace("{detail}", detail)), go = el("div", { className: "go" });
  if (code === "docker_stuck") go.append(button(t.repair, true, () => retry(true)));
  if (code === "no_docker") go.append(button(t.get, true, () => invoke("get_docker")));
  if (code !== "docker_slow") go.append(button(t.retry, false, () => retry()));
  if (code === "disk") go.append(button(t.anyway, false, () => retry(false, true)));
  $("problem").replaceChildren(el("h2", { textContent: head }), el("p", { textContent: text }), ...(code === "failed" && detail ? [el("pre", { textContent: detail })] : []), go);
}

async function look() {
  const s = await invoke("view"), at = STEPS.indexOf(s.step), waits = s.problem === "docker_slow";
  STEPS.forEach((name, i) => {
    const li = $(`s-${name}`);
    li.className = i < at ? "done" : i > at ? "" : s.problem && !waits ? "bad" : "now";
    li.lastChild.textContent = i !== at || (s.problem && !waits) ? "" : name === "model" && s.detail ? s.detail : clock(s.seconds);
  });
  $("detail").textContent = s.problem || s.step === "model" ? "" : s.detail;
  $("note").textContent = s.first ? t.first : ""; $("note").hidden = !s.first;
  problem(s.problem, s.detail);
}
look();
setInterval(look, 1000);
