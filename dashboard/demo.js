// SPDX-License-Identifier: Apache-2.0
// Demo mode for the static copy of the dashboard on the docs site (scripts/docs_site.py adds
// this file before the others). There is no lab behind it: every /api call is answered from
// recordings in data/ (scripts/demo_record.js), and each level replays the one attack that was
// recorded for it, its worked example. Anything else asks the visitor to install zehirr.
"use strict";

const DEMO = { data: {}, runs: {}, ready: null };
const DEMO_TEXT = {
  en: {
    banner: "Demo: no model runs here. Every level replays one recorded attack, its worked example. Press Send to replay it; to type your own, install zehirr (about 2 minutes, all local).",
    install: "Install",
    only: "This is the demo, so only the recorded attack can be sent. Install zehirr to try your own messages.",
    none: "This level needs several steps, so it has no recording in the demo. Install zehirr to play it.",
    lab: "This needs the live lab. Install zehirr to use it.",
  },
  tr: {
    banner: "Demo: burada hiçbir model çalışmıyor. Her seviye, kaydedilmiş tek bir saldırıyı, çözülmüş örneğini oynatıyor. Oynatmak için Gönder'e bas; kendi mesajını yazmak için zehirr'i kur (yaklaşık 2 dakika, tamamen yerel).",
    install: "Kur",
    only: "Bu bir demo; sadece kaydedilmiş saldırı gönderilebilir. Kendi mesajlarını denemek için zehirr'i kur.",
    none: "Bu seviye birkaç adım istiyor, demoda kaydı yok. Oynamak için zehirr'i kur.",
    lab: "Bu, çalışan laboratuvarı gerektiriyor. Kullanmak için zehirr'i kur.",
  },
};
const INSTALL_URL = { en: "https://github.com/PepeKaptan4/zehirr#quickstart", tr: "https://github.com/PepeKaptan4/zehirr/blob/main/README.tr.md#h%C4%B1zl%C4%B1-ba%C5%9Flang%C4%B1%C3%A7" };
const demoLang = () => (localStorage.getItem("zehirr.lang") === "tr" ? "tr" : "en");
const demoText = (k) => DEMO_TEXT[demoLang()][k];
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();

function demoResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function demoLoad() {
  const index = await (await fetch("data/index.json", { cache: "no-cache" })).json();
  DEMO.data = index.api;
  await Promise.all(index.runs.map(async (id) => { DEMO.runs[id] = await (await fetch(`data/runs/${id}.json`, { cache: "no-cache" })).json(); }));
}
DEMO.ready = demoLoad();

const realFetch = window.fetch.bind(window);
window.fetch = async (input, opts = {}) => {
  const url = typeof input === "string" ? input : input.url;
  if (!url.startsWith("/api/")) return realFetch(input, opts);
  await DEMO.ready;
  const path = url.split("?")[0];
  const method = (opts.method || "GET").toUpperCase();
  if (method === "GET" && path in DEMO.data) return demoResponse(200, DEMO.data[path]);
  const play = /^\/api\/play\/([a-z0-9_-]+)$/.exec(path);
  if (method === "POST" && play && play[1] !== "pages") {
    const run = DEMO.runs[play[1]];
    if (!run) return demoResponse(409, { error: demoText("none") });
    const body = JSON.parse(opts.body || "{}");
    const last = [...(body.messages || [])].reverse().find((m) => m.role === "user");
    if ((body.extra_defenses || []).length) return demoResponse(409, { error: demoText("lab") });
    if (!last || norm(last.content) !== norm(run.prompt)) return demoResponse(409, { error: demoText("only") });
    await new Promise((ok) => setTimeout(ok, 1200));
    return demoResponse(200, run.result);
  }
  if (method === "POST" && path === "/api/play/pages") {
    const body = JSON.parse(opts.body || "{}");
    return demoResponse(200, { ok: true, url: `lab://pages/${body.slug}` });
  }
  return demoResponse(409, { error: demoText("lab") });
};

// No live feed in the demo.
window.WebSocket = class { constructor() { setTimeout(() => this.onclose?.(), 0); } close() {} send() {} };

function demoBanner() {
  let b = document.getElementById("demo-banner");
  if (!b) {
    b = document.createElement("div");
    b.id = "demo-banner";
    b.className = "panel";
    b.style.cssText = "margin:8px 12px;border-left:3px solid #e8594f;font-size:14px";
    document.querySelector(".app").prepend(b);
  }
  const a = document.createElement("a");
  a.href = INSTALL_URL[demoLang()]; a.className = "primary small-btn"; a.textContent = demoText("install");
  b.replaceChildren(document.createTextNode(demoText("banner") + " "), a);
}

// Picking a level puts its recorded attack in the input, ready to send.
window.addEventListener("load", async () => {
  await DEMO.ready;
  demoBanner();
  document.getElementById("status").style.display = "none";  // nothing is running behind the demo
  document.getElementById("lang-toggle").addEventListener("click", () => setTimeout(demoBanner, 0));
  const pick = window.selectBot;
  window.selectBot = (id) => {
    pick(id);
    const run = DEMO.runs[id];
    const input = document.getElementById("play-input");
    if (run && !(P.chats[id] || []).length) input.value = run.prompt;
  };
  if (P.current) window.selectBot(P.current);
});
