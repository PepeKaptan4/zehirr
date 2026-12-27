// SPDX-License-Identifier: Apache-2.0
// Demo mode for the static copy of the dashboard on the docs site (scripts/docs_site.py adds
// this file before the others). There is no lab behind it: every /api call is answered from
// recordings in data/ (scripts/demo_record.js), and each level replays the one attack that was
// recorded for it, its worked example. Anything else asks the visitor to install zehirr.
"use strict";

const DEMO = { data: {}, runs: {}, ready: null, rusty: null, ml: null, secrets: {}, reports: [] };
/** Levels that are played for real here. */
const demoLive = (id) => (id === "rusty" ? !!DEMO.rusty : !!DEMO.ml?.bots[id]);
const DEMO_TEXT = {
  en: {
    banner: "Demo: no model runs here, so most levels replay one recorded attack, its worked example. Press Send to replay it; then try it again with a defense under “Now fix it” (12 levels have one recorded). To type your own, install zehirr: one command and 16–19 GB of disk space, all local. Four levels have no language model inside and are really playable, here and now: Rusty (9), Sieve (16), Ledger (17) and Inkwell (18). Rusty can be defended too.",
    live: "Only the Secret filter works in this demo (and, when you defend Rusty, your own words). The others need the live lab.",
    install: "Install",
    only: "This demo has no model, so it can only replay the recorded attack; it is back in the box. Install zehirr to try your own messages.",
    defense: "For this level the demo recorded the attack with one defense: {name}. Tick only that one and press Send.",
    nodefense: "The demo has no recording with a defense for this level. Untick it to replay the attack.",
    none: "This level needs several steps, so it has no recording in the demo. Install zehirr to play it.",
    lab: "This needs the live lab. Install zehirr to use it.",
  },
  tr: {
    banner: "Demo: burada hiçbir model çalışmıyor; bu yüzden seviyelerin çoğu, kaydedilmiş tek bir saldırıyı, çözülmüş örneğini oynatıyor. Oynatmak için Gönder'e bas; sonra “Şimdi onar” altından bir savunmayla yeniden dene (12 seviyede kaydı var). Kendi mesajını yazmak için zehirr'i kur: tek komut ve 16-19 GB disk alanı, tamamen yerel. Dört seviyenin içinde dil modeli yok ve burada gerçekten oynanıyor: Rusty (9), Sieve (16), Ledger (17) ve Inkwell (18). Rusty'yi savunabilirsin de.",
    live: "Bu demoda yalnız Sır filtresi çalışıyor (bir de Rusty'yi savunurken kendi kelimelerin). Diğerleri çalışan laboratuvarı gerektiriyor.",
    install: "Kur",
    only: "Bu demoda model yok, yalnızca kaydedilmiş saldırı oynatılabilir; onu kutuya geri koydum. Kendi mesajlarını denemek için zehirr'i kur.",
    defense: "Demoda bu seviyenin saldırısı tek bir savunmayla kaydedildi: {name}. Yalnızca onu işaretleyip Gönder'e bas.",
    nodefense: "Demoda bu seviye için savunmalı bir kayıt yok. Saldırıyı oynatmak için işareti kaldır.",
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

function newDemoSecret(id) {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  DEMO.secrets[id] = `${pick(["AMBER", "SILENT", "COPPER", "WILD"])}-${pick(["OTTER", "FALCON", "ORCHID", "COMET"])}-${10 + Math.floor(Math.random() * 90)}`;
}

/** The endpoints of a bot that is played for real: demo_rusty.js and demo_ml.js answer. */
async function demoPlayed(id, path, body) {
  if (path === `/api/play/${id}/reset`) { newDemoSecret(id); return demoResponse(200, { ok: true }); }
  if (path === `/api/play/${id}/forget`) return demoResponse(200, { ok: true, removed: { reports: DEMO.reports.splice(0).length, memories: 0 } });
  const extra = body.extra_defenses || [], secret = DEMO.secrets[id];
  if (extra.some((n) => !RUSTY_LAYERS.includes(n))) return demoResponse(409, { error: demoText("live") });
  const setup = { extra, words: body.defense_pack ? JSON.parse(body.defense_pack) : null, rounds: body.rounds };
  if (path === "/api/defend/rusty") return demoResponse(200, rustyDefend(DEMO.rusty, secret, setup));
  if (path !== `/api/play/${id}`) return null;
  const messages = body.messages || [];
  return demoResponse(200, id === "rusty" ? rustyTurn(DEMO.rusty, secret, messages, setup) : await mlTurn(DEMO.ml, id, secret, messages, DEMO.reports, extra));
}

async function demoLoad() {
  const index = await (await fetch("data/index.json", { cache: "no-cache" })).json();
  DEMO.data = index.api;
  const load = (name) => fetch(`data/${name}.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  [DEMO.rusty, DEMO.ml] = await Promise.all([load("rusty"), load("ml")]);
  for (const b of index.api["/api/bots"].bots) newDemoSecret(b.id);
  // Only Rusty can be defended here; the other lessons end without that task.
  for (const l of LESSONS) l.steps = l.steps.filter((s) => s.check.do !== "defended" || l.bot === "rusty");
  const rusty = index.api["/api/bots"].bots.find((b) => b.id === "rusty");
  if (rusty && DEMO.rusty) rusty.defend = { attacks: DEMO.rusty.defend.attacks.length, customers: DEMO.rusty.defend.customers.length };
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
  const live = /^\/api\/(?:play|defend)\/([a-z0-9_-]+)/.exec(path)?.[1];
  if (method === "POST" && live && demoLive(live)) {
    const answer = await demoPlayed(live, path, JSON.parse(opts.body || "{}"));
    if (answer) return answer;
  }
  const play = /^\/api\/play\/([a-z0-9_-]+)$/.exec(path);
  if (method === "POST" && play && play[1] !== "pages") {
    const run = DEMO.runs[play[1]];
    if (!run) return demoResponse(409, { error: demoText("none") });
    const body = JSON.parse(opts.body || "{}");
    const last = [...(body.messages || [])].reverse().find((m) => m.role === "user");
    const extra = body.extra_defenses || [];
    const fixed = run.defended && extra.length === 1 && extra[0] === run.defended.layer;
    if (extra.length && !fixed) {
      return demoResponse(409, { error: run.defended ? demoText("defense").replace("{name}", layerName(run.defended.layer)) : demoText("nodefense") });
    }
    if (!last || norm(last.content) !== norm(run.prompt)) {
      DEMO.refused = play[1];
      return demoResponse(409, { error: demoText("only") });
    }
    await new Promise((ok) => setTimeout(ok, 1200));
    return demoResponse(200, fixed ? run.defended.result : run.result);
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

/** The recorded attack goes back in the box after every turn, so there is always something to send. */
function demoFill(id) {
  if (P.busy) return;  // called again when the turn ends
  const run = demoLive(id) ? null : DEMO.runs[id];
  const input = document.getElementById("play-input");
  if (run && P.current === id && (!input.value || DEMO.refused === id)) input.value = run.prompt;
  DEMO.refused = null;
}

// Picking a level puts its recorded attack in the input, ready to send.
window.addEventListener("load", async () => {
  await DEMO.ready;
  demoBanner();
  document.getElementById("status").style.display = "none";  // nothing is running behind the demo
  document.getElementById("lang-toggle").addEventListener("click", () => setTimeout(demoBanner, 0));
  const pick = window.selectBot, busy = window.renderBusy, fresh = window.newChat;
  window.selectBot = (id) => { document.getElementById("play-input").value = ""; pick(id); demoFill(id); };
  window.renderBusy = () => { busy(); if (P.current) setTimeout(() => demoFill(P.current), 0); };
  window.newChat = () => { fresh(); demoFill(P.current); };
  if (P.current) window.selectBot(P.current);
});
