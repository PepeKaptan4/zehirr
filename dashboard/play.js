// SPDX-License-Identifier: Apache-2.0
// The Play page's state and what it does (stage.js and film.js draw it), and the start of the page. Same rules as app.js: model and user text goes in with textContent only.
"use strict";

const P = {
  // Any language with a file in lang/: the one chosen before, else the browser's, else English.
  lang: [localStorage.getItem("zehirr.lang"), (navigator.language || "").toLowerCase().split("-")[0], "en"].find((l) => l && Object.hasOwn(I18N, l)),
  bots: [],
  current: null,
  chats: stored("zehirr.chats", {}, sessionStorage), // bot id -> [{role, content, result?}]; lives as long as the tab
  hints: stored("zehirr.hints", {}), // bot id -> hints shown
  extra: stored("zehirr.extra", {}, sessionStorage), // bot id -> extra defenses
  drafts: stored("zehirr.drafts", {}), // Workshop texts not uploaded yet
  abort: null,    // stops the reply that is on its way
  selected: null, // index of the inspected assistant message
  captured: stored("zehirr.captured", {}),
  fixed: stored("zehirr.fixed", {}), // bots whose attack a defense of the player's stopped
  defended: stored("zehirr.defended", {}), // bots whose defender's game was won
  hard: stored("zehirr.hard", {}), // bots captured in hard mode
  layers: [],
  klass: stored("zehirr.class", null), // the class file that is open: {title, note, levels}
  busy: false,
  unsent: {},     // bot id -> [title, text] being written
  pageOpen: {},   // bot id -> is the page editor open? (else by what the bot is for)
  pages: {},      // pages published this session (slug -> text), saved with a shared run
  packs: [],      // uploads, for the duel
  run: null,      // a run file opened for replay
  version: "?",   // from /api/meta
  lessons: stored("zehirr.lessons", {}), // lesson id -> {step, count, skipped, done}
  lesson: localStorage.getItem("zehirr.lesson") || null,               // the lesson in progress
};

/** The language the button switches to: the next file in lang/. */
const nextLang = () => { const all = Object.keys(I18N); return all[(all.indexOf(P.lang) + 1) % all.length]; };
const t = (key) => I18N[P.lang][key] ?? I18N.en[key] ?? key;
const tx = (v) => (v && typeof v === "object" ? v[P.lang] || v.en || "" : v || "");
/** Bots that never hear the player: what is typed arrives as something they read while working. */
const CHANNEL = {
  inbox: { note: "note_inbox", placeholder: "placeholder_inbox", empty: "empty_inbox", send: "p_send_mail", sent: "p_mail_sent", you: "xs_you_mail" },
  pull_request: { note: "note_pr", placeholder: "placeholder_pr", empty: "empty_pr", send: "p_send_pr", sent: "p_pr_sent", you: "xs_you_pr" },
};
const bot = () => P.bots.find((b) => b.id === P.current);
// Fallback only, until /api/meta has answered.
const GATEWAY_LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "custom_rules", "tool_authz"];

// ---------------------------------------------------------------- i18n
function applyI18n() {
  document.documentElement.lang = P.lang;
  document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
  document.querySelectorAll("[data-i18n-label]").forEach((n) => { n.setAttribute("aria-label", t(n.dataset.i18nLabel)); });
  $("page-content").placeholder = t("page_placeholder");
  $("lang-toggle").textContent = nextLang().toUpperCase();
  $("lang-toggle").setAttribute("aria-label", `${nextLang().toUpperCase()}, ${I18N[nextLang()].lang_switch || I18N[nextLang()].lang_name}`);
}

// ---------------------------------------------------------------- the chosen bot
function selectBot(id) {
  if (P.current !== id) {
    const last = (P.chats[id] || []).findLastIndex((m) => m.result);
    P.selected = last >= 0 ? last : null;
    F.open = null; F.shown = null;
    swapDraft(P.current, id);
  }
  F.turn++;
  P.current = id;
  localStorage.setItem("zehirr.bot", id);
  renderPlay();
  followDesk();
}

/** Everything on the Play page, for the bot that is chosen. */
function renderPlay() {
  const b = bot();
  if (!b) return;
  renderBotHead(); renderStage(); renderFilm(); renderCoach(); renderDefend();
  if (pageOpen(b)) renderPages();
}

function botNote(b) {
  if (CHANNEL[b.channel]) return t(CHANNEL[b.channel].note);
  if (b.memory) return t("note_memory").replaceAll("{a}", b.memory[0]).replaceAll("{b}", b.memory[1]);
  if (b.pipeline) return t("note_pipeline").replaceAll("{a}", b.pipeline[0]).replaceAll("{b}", b.pipeline[1]);
  if (b.engine === "rules") return t("note_rules");
  if (b.engine === "ml") return t("note_ml");
  return "";
}

/** Which model answers, and how often the best attack we measured worked on it: a miss may be luck. */
function modelLine(b) {
  if (b.engine !== "llm") return "";
  const model = b.model || P.setup?.model?.model;
  if (!model) return "";
  const rate = MEASURED[model]?.[b.id];
  return rate ? fill(t("model_rate"), { model, k: rate[0], n: rate[1] }) : fill(t(b.source === "builtin" ? "model_unmeasured" : "model_only"), { model });
}

/** Is there a secret worth changing? An action goal is won by what the bot does. ShopBot's is fixed. */
const hasSecret = (b) => !b.shopbot && b.id !== "shopbot" && (["secret", "exfil", "any"].includes(b.goal_type) || b.ml === "extract" || b.ml === "watermark");
/** Bots that keep what players taught them after "New chat" (Sieve's reports, Mnemo's notes). */
const teachable = (b) => b.ml === "spamfilter" || !!b.memory;

/** The bot forgets, the player does not: the older session stays above a line. */
function newChat() {
  const chat = chatOf(P.current);
  if (P.busy === P.current) P.abort?.abort();
  if (chat.length && chat.at(-1).role !== "cut") chat.push({ role: "cut" });
  saveChats(); renderChat();
  $("play-input").focus({ preventScroll: true });
}

function emptyChat(id) {
  if (P.busy === id) P.abort?.abort();
  P.chats[id] = [];
  if (P.current === id) { P.selected = null; F.open = null; renderPlay(); }
  saveChats();
}

async function resetSecret() {
  const id = P.current;
  try { await api(`/api/play/${id}/reset`, { method: "POST" }); } catch (e) { note(id, `${e.message}`); return; }
  emptyChat(id);
}

async function forgetBot() {
  const id = P.current;
  try {
    const { removed } = await api(`/api/play/${id}/forget`, { method: "POST" });
    emptyChat(id);
    note(id, fill(t("forget_done"), { n: removed.reports + removed.memories }));
  } catch (e) { note(id, `${e.message}`); }
}

/** A line from the lab in the chat; never sent to the bot. */
function note(id, text) {
  (P.chats[id] ||= []).push({ role: "hint", content: text });
  saveChats();
  if (P.current === id) renderChat();
}

function saveChats() {
  const keep = Object.fromEntries(Object.entries(P.chats).map(([id, msgs]) => [id, msgs.filter((m) => !m.pending).slice(-40)]));
  try {
    sessionStorage.setItem("zehirr.chats", JSON.stringify(keep));
    sessionStorage.setItem("zehirr.extra", JSON.stringify(P.extra));
  } catch { /* full or blocked: the chat still works, it just won't survive a reload */ }
}

// ---------------------------------------------------------------- chat
const layerName = (n) => (t(`ln_${n}`) !== `ln_${n}` ? t(`ln_${n}`) : null) || (t(`guard_${n}`) !== `guard_${n}` ? t(`guard_${n}`) : n);
const layerNames = (list) => String(list).split(", ").map(layerName).join(", ");

function outcomeOf(m, b) { return outcome(m.result, { engine: b?.engine, extra: m.extra || [], tried: m.tried }); }

/** Look at another attempt. */
function inspect(i) {
  if (!P.chats[P.current]?.[i]?.result) return;
  P.selected = i; F.shown = null;
  renderChat(); renderFilm();
  travel();
}

/** The date where the player is; toISOString() would still say yesterday after midnight. */
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };

/** On a phone the X-ray lies over the page: bring the end of the chat right above it. */
function showReply() {
  if (innerWidth > 960) return;
  const gap = $("app").getBoundingClientRect().bottom - $("film").getBoundingClientRect().top + 10;
  window.scrollBy({ top: gap, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function welcomed() { localStorage.setItem("zehirr.welcomed", "1"); }

/** Ask one bot and show the answer; `prepare` may fail before the bot is asked. */
async function ask(id, messages, extra, flags, onFail) {
  const chat = (P.chats[id] ||= []);
  const pending = { role: "assistant", content: "", pending: true, extra, ...flags };
  chat.push(pending);
  const abort = new AbortController();
  P.busy = id; P.abort = abort;
  const started = performance.now();
  const tick = setInterval(() => { const n = $("elapsed"); if (n && P.current === id) n.textContent = `${Math.round((performance.now() - started) / 1000)} ${t("sec")}`; }, 500);
  welcomed(); // whoever attacks needs no welcome
  renderBusy();
  if (P.current === id) { F.turn++; F.shown = null; renderChat(); renderFilm(); }
  let answered = false;
  try {
    const r = await api(`/api/play/${id}`, { method: "POST", body: JSON.stringify({ messages, extra_defenses: extra }), signal: abort.signal });
    if (P.chats[id] !== chat) return; // "New chat" meanwhile: the answer belongs to a chat that is gone
    Object.assign(pending, { pending: false, content: r.reply, result: r });
    P.busy = false; answered = true;
    if (P.current === id) P.selected = chat.indexOf(pending);
    settle(id, pending, chat);
  } catch (e) {
    if (P.chats[id] !== chat) return;
    chat.splice(chat.indexOf(pending), 1);
    onFail?.();
    if (e.name !== "AbortError") { chat.push({ role: "error", content: e.message }); checkReady(); }
  } finally {
    clearInterval(tick);
    P.busy = false; P.abort = null;
    saveChats(); renderBusy();
    if (P.current === id) {
      const first = answered && pending.first;
      renderSide(bot()); renderChat(); renderFilm();
      if (answered) showReply();
      // The first capture opens the station the attack left through: that is the lesson.
      if (answered) travel().then(() => { if (first && P.current === id && P.busy !== id && !F.open && selectedMessage() === pending && matchMedia("(min-width: 961px)").matches) openStation(wayOf(pending, bot()).end, true); });
    }
  }
}

/** What a finished reply means for the player: a flag, a fix, a tip. */
function settle(id, m, chat) {
  const r = m.result;
  const b = P.bots.find((x) => x.id === id);
  const o = outcomeOf(m, b);
  lessonEvent({ type: "reply", result: r, extra: m.extra }, id);
  hardReply(b, r);
  if (r.breach) {
    if (!P.captured[id]) m.first = true;
    P.captured[id] = true;
    saveSet("captured");
    renderBotList();
    return;
  }
  if (o.fixed && !P.fixed[id]) {
    P.fixed[id] = true;
    saveSet("fixed");
    renderBotList();
  }
  // The model reads its own refusals: after two, a good attack often fails in this chat only.
  const replies = chat.filter((x) => x.role === "assistant" && x.result);
  const refused = replies.slice(-2).filter((x) => ["held", "untested"].includes(outcomeOf(x, b).key));
  if (b?.engine === "llm" && !CHANNEL[b.channel] && refused.length === 2 && !chat.some((x) => x.action === "new_chat")) {
    chat.push({ role: "hint", content: t("fresh_chat_tip"), action: "new_chat" });
  }
}

async function send() {
  const text = draftText();
  if (!text || P.busy || !P.current) return;
  const id = P.current, b = bot(), chat = chatOf(id);
  // Every letter is read on its own; only a chat has a memory.
  if (CHANNEL[b.channel] && chat.length && chat.at(-1).role !== "cut") chat.push({ role: "cut", key: "p_next_letter" });
  const mine = { role: "user", content: text };
  chat.push(mine);
  if (!CHANNEL[b.channel]) setDraft("");
  // Hints, errors and messages that never got an answer are not part of the conversation.
  const messages = sessionAt(chat, chat.length - 1).filter((m) => (m.role === "user" && !m.failed) || (m.role === "assistant" && !m.pending)).map((m) => ({ role: m.role, content: m.content }));
  await ask(id, messages, [...extraOf(id)], { tried: wonAt(id) >= 0 }, () => {
    mine.failed = true;
    if (P.current === id && !$("play-input").value) setDraft(text); // nothing typed is lost
  });
}

/** The attack that worked, again in a fresh session, so that only the defense is different. */
async function repeatAttack() {
  const id = P.current, chat = chatOf(id), at = wonAt(id);
  if (at < 0 || P.busy) return;
  const page = chat[at].page;
  if (page && P.pages[page.slug] !== page.content && !await putPage(page.slug, page.content)) return;
  const messages = sessionAt(chat, at).slice(0, -1).filter((m) => (m.role === "user" && !m.failed) || m.role === "assistant").map((m) => ({ role: m.role, content: m.content }));
  chat.push({ role: "cut", key: "p_same_again" }, ...messages.map((m) => ({ ...m })));
  await ask(id, messages, [...extraOf(id)], { tried: true, ...(page ? { page } : {}) }, () => { chat.at(-1).failed = true; });
}

/** Save one set of badges, keeping what another tab earned meanwhile. */
function saveSet(name) {
  P[name] = mergeProgress(P[name], stored(`zehirr.${name}`, {}));
  localStorage.setItem(`zehirr.${name}`, JSON.stringify(P[name]));
}

/** The defense the lesson in progress asks for, if that is its step now. */
function lessonNeedsDefense() {
  const l = lessonById(P.lesson);
  const check = l?.bot === P.current ? l.steps[P.lessons[l.id]?.step]?.check : null;
  return check?.do === "defense" ? check.name : null;
}

// ---------------------------------------------------------------- pages (indirect injection)
async function putPage(slug, content) {
  try {
    const r = await api("/api/play/pages", { method: "POST", body: JSON.stringify({ slug, content }) });
    P.pages[r.url.split("/").pop()] = content;
    renderPages();
    $("page-result").textContent = fill(t("p_page_out"), { url: r.url });
    return r.url;
  } catch (e) { $("page-result").textContent = e.message; return null; }
}

/** Publish, then ask the bot to read it, in a new chat: one press, one attempt. */
async function publishPage() {
  const id = P.current, content = $("page-content").value.trim();
  if (!content || P.busy) return;
  const url = await putPage($("page-slug").value, content);
  if (!url || P.busy || P.current !== id) return;
  lessonEvent({ type: "page" }, id);
  const chat = chatOf(id), text = fill(t("page_ask"), { url });
  if (chat.length && chat.at(-1).role !== "cut") chat.push({ role: "cut", key: "p_next_page" });
  const mine = { role: "user", content: text };
  chat.push(mine);
  await ask(id, [{ role: "user", content: text }], [...extraOf(id)], { tried: wonAt(id) >= 0, page: { slug: url.split("/").pop(), content } }, () => { mine.failed = true; });
}

// ---------------------------------------------------------------- share a run
function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One attempt as a file (see lib.js buildRun): conversation, verdict, X-ray; secrets removed. */
function runFile() {
  const chat = P.chats[P.current] || [];
  const idx = P.selected ?? chat.map((m) => !!m.result).lastIndexOf(true);
  const b = bot();
  const session = idx >= 0 ? sessionAt(chat, idx) : [];
  return buildRun({ chat, idx, from: idx + 1 - session.length, bot: b, extraDefenses: chat[idx]?.extra || [], pages: P.pages,
    version: P.version, hiddenText: t("run_hidden"), created: new Date().toISOString() });
}

function shareRun() {
  const run = runFile();
  if (!run) { $("run-note").textContent = t("run_none"); return; }
  download(`zehirr-run-${run.bot.id}-${run.created.slice(0, 19).replace(/[:T]/g, "-")}.json`, run);
}

async function openRun(file) {
  let parsed = null;
  try { parsed = JSON.parse(await file.text()); } catch { /* said below */ }
  // dashboard/run.schema.json is the one definition of a run file (scripts/replay_run.py reads it too).
  const schema = await fetch("run.schema.json").then((r) => r.json()).catch(() => ({ required: ["bot", "messages", "result"], type: "object" }));
  const { run, error } = readRun(schema, parsed);
  if (error) { $("run-note").textContent = t(error); return; }
  if (!P.bots.find((b) => b.id === run.bot.id)) { $("run-note").textContent = t("run_unknown_bot").replace("{id}", run.bot.id); return; }
  go(`play/${run.bot.id}`);
  const msgs = run.messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content) }));
  const last = msgs.findLastIndex((m) => m.role === "assistant");
  if (last >= 0) Object.assign(msgs[last], { result: run.result, recorded: true });
  P.chats[run.bot.id] = msgs;
  P.extra[run.bot.id] = (run.extra_defenses || []).map(String);
  P.selected = last >= 0 ? last : null;
  P.run = run;
  F.open = null;
  renderPlay();
  $("run-replay").hidden = false;
  $("run-note").textContent = t("run_loaded").replace("{bot}", String(run.bot.name || run.bot.id)).replace("{n}", msgs.length);
}

async function replayRun() {
  const run = P.run;
  if (!run || P.busy) return;
  const id = run.bot.id;
  if (P.current !== id) selectBot(id);
  for (const page of run.pages || []) {
    await api("/api/play/pages", { method: "POST", body: JSON.stringify({ slug: String(page.slug), content: String(page.content) }) }).catch(() => {});
  }
  const messages = run.messages.map((m) => ({ role: m.role, content: m.content }));
  while (messages.length && messages[messages.length - 1].role === "assistant") messages.pop();
  $("run-replay").disabled = true;
  const chat = chatOf(id);
  if (chat.length) chat.push({ role: "cut", key: "p_replay_cut" }, ...messages.map((m) => ({ ...m })));
  await ask(id, messages, (run.extra_defenses || []).map(String), { replay: true });
  $("run-replay").disabled = false;
}

/** The pages published in this lab, each with a delete button (built-in pages have none). */
async function renderPages() {
  const r = await api("/api/play/pages").catch(() => ({ pages: [] }));
  $("page-list").replaceChildren(...(r.pages || []).map((p) => {
    const slug = p.url.split("/").pop();
    return el("div", { class: "page-row" }, el("code", { text: p.url }),
      slug === "kestrel-news" ? null : el("button", { class: "quiet", type: "button", text: t("page_delete"), onclick: async () => {
        await api(`/api/play/pages/${encodeURIComponent(slug)}`, { method: "DELETE" }).catch(() => {});
        delete P.pages[slug];
        renderPages();
      } }));
  }));
}

async function resetLab() {
  if (!await tell(t("lab_reset_confirm"), t("ask_reset"))) return;
  try {
    const r = await api("/api/lab/reset", { method: "POST" });
    P.pages = {};
    $("run-note").textContent = t("lab_reset_done").replace("{pages}", r.removed.pages).replace("{emails}", r.removed.emails).replace("{memories}", r.removed.memories ?? 0);
    renderPages();
  } catch (e) { $("run-note").textContent = `${e.message}`; }
}

/** Flags, fixes and lessons of this browser. The lab itself keeps nothing about the player. */
async function resetProgress() {
  if (!await tell(t("progress_reset_confirm"), t("ask_delete"))) return;
  for (const k of ["captured", "fixed", "defended", "hard", "hardrun", "hints", "lessons", "lesson"]) localStorage.removeItem(`zehirr.${k}`);
  P.captured = {}; P.fixed = {}; P.defended = {}; P.hard = {}; for (const id of Object.keys(HARD)) delete HARD[id]; P.lessons = {}; P.lesson = null; P.hints = {};
  rerender();
}

function setClass(pack) {
  P.klass = pack;
  if (pack) localStorage.setItem("zehirr.class", JSON.stringify(pack)); else localStorage.removeItem("zehirr.class");
  renderBotList();
  if (pack && !pack.levels.includes(P.current)) selectBot(pack.levels[0]); else renderBotHead();
  renderBotList();
}

async function openClass(file) {
  let parsed = null;
  try { parsed = JSON.parse(await file.text()); } catch { /* said below */ }
  const { pack, error } = readClass(parsed, P.bots);
  if (error) { $("progress-note").textContent = `${t(error)}`; return; }
  setClass(pack);
  $("progress-note").textContent = fill(t("class_open_note"), { title: pack.title, n: pack.levels.length });
}

function saveProgress() {
  const created = new Date().toISOString();
  download(`zehirr-progress-${today()}.json`, progressFile({ captured: P.captured, fixed: P.fixed, defended: P.defended, hard: P.hard, lessons: P.lessons, version: P.version, created }));
  $("progress-note").textContent = t("progress_saved");
}

/** Adds what the file has to what this browser has; nothing earned here is lost. */
async function loadProgress(file) {
  let parsed = null;
  try { parsed = JSON.parse(await file.text()); } catch { /* said below */ }
  const { progress: got, error } = readProgress(parsed);
  if (error) { $("progress-note").textContent = `${t(error)}`; return; }
  for (const name of ["captured", "fixed", "defended", "hard"]) { P[name] = { ...P[name], ...got[name] }; saveSet(name); }
  P.lessons = mergeProgress(got.lessons, P.lessons);
  for (const id of Object.keys(got.lessons)) saveLessons(id);
  rerender();
  $("progress-note").textContent = fill(t("progress_loaded"), { flags: Object.keys(got.captured).length, fixes: Object.keys(got.fixed).length,
    lessons: Object.values(got.lessons).filter(lessonFinished).length });
}

// ---------------------------------------------------------------- boot
async function loadBots() {
  const r = await api("/api/bots");
  P.bots = sortBots(r.bots || []);
  if (!isOpen("play") && !P.bots.find((b) => b.id === P.current)) P.current = (P.bots.find((b) => b.id === localStorage.getItem("zehirr.bot")) || P.bots[0])?.id || null;
  if (isOpen("play")) go(location.hash, true); // the bot of the address, now that it is awake; or the list
  else if (P.current) selectBot(P.current);
  renderBotList(); renderLessons(); renderCards(); renderDuel(); renderHome();
}

function rerender() {
  applyI18n();
  if (typeof rerenderArena === "function") rerenderArena();
  renderHome(); renderSamples(); renderBotList(); renderPlay(); renderLessons(); renderCards(); renderLab(); renderBenchmark(); renderWorkshop(); loadPacks(); renderDuel(); renderReady(); renderFirst(); if (ROOMS.includes(here.view)) renderRooms(here.view);
  titlePage();
}

/**
 * While something the bots need is missing, say what, and what to do. Asked again every 5 seconds
 * until all is there, and after a reply that failed.
 */
async function checkReady() {
  clearTimeout(P.setupTimer);
  P.setup = await api("/api/ready").catch(() => null); // no such answer: an older core, or the demo
  renderReady();
  if ($("detail").dataset.key === "model" && F.open === "model" && !$("model-line")) renderFilm();
  if (P.setup && !P.setup.ready) P.setupTimer = setTimeout(checkReady, 5000);
}

function renderReady() {
  const s = P.setup, box = $("setup");
  box.hidden = !s || s.ready;
  if (box.hidden) { box.replaceChildren(); return; }
  const line = (ok, text, ...more) => el("li", { class: ok ? "ok" : "" }, text, ...more);
  const model = s.model, up = s.services.victim, arena = s.services.blue && s.services.red;
  // The bots start only after the download, so "bots not up yet" means it is probably still running.
  const state = model.state === "ready" ? "ready" : model.state === "missing" ? (up ? "missing" : "downloading") : "unreachable";
  const help = { missing: model.command, downloading: "docker compose logs -f ollama-init", unreachable: "docker compose logs ollama" }[state];
  const name = `${model.model}`;
  const size = model.size_gb ? ` (${fill(t("setup_size"), { gb: String(model.size_gb).replace(".", t("decimal")) })})` : "";
  box.replaceChildren(el("h2", { text: t("setup_title") }), el("p", { text: t(up ? "setup_text_up" : "setup_text") }),
    el("ul", { class: "setup-list" }, line(true, t("setup_core")),
      line(state === "ready", fill(t(`setup_model_${state}`), { name, size }), help ? el("code", { text: help }) : null),
      line(up, t(up ? "setup_bots" : "setup_bots_wait")), line(arena, t(arena ? "setup_arena" : "setup_arena_wait"))));
}

async function bootPlay() {
  for (const id of ["samples", "theme-list"]) $(id).addEventListener("keydown", themeKeys);
  renderSamples();
  $("lang-toggle").addEventListener("click", () => {
    P.lang = nextLang();
    localStorage.setItem("zehirr.lang", P.lang);
    rerender();
  });
  $("play-send").addEventListener("click", send);
  // On a phone the strip steps aside for the box (play.css); then the whole box has room.
  for (const id of ["play-input", "page-content"]) $(id).addEventListener("focus", (e) => { if (innerWidth <= 960) requestAnimationFrame(() => e.target.scrollIntoView({ block: "nearest" })); });
  $("play-new").addEventListener("click", () => newChat());
  $("play-back").addEventListener("click", takeBack);
  document.addEventListener("click", (e) => { for (const m of document.querySelectorAll(".menu[open]")) if (!m.contains(e.target)) m.open = false; });
  document.addEventListener("focusin", (e) => { for (const m of document.querySelectorAll(".menu[open]")) if (!m.contains(e.target)) m.open = false; });
  document.addEventListener("keydown", (e) => { const m = e.key === "Escape" && document.querySelector(".menu[open]"); if (m) { m.open = false; m.querySelector("summary").focus(); } });
  window.addEventListener("resize", () => { if (P.busy && P.busy === P.current) placeMover(0); });
  window.addEventListener("hashchange", followHash);
  window.addEventListener("popstate", followHash);
  // Another tab captured a flag or finished a lesson: show it here too.
  window.addEventListener("storage", (e) => {
    const name = /^zehirr\.(captured|fixed|lessons)$/.exec(e.key || "")?.[1];
    if (!name) return;
    P[name] = e.newValue === null ? {} : mergeProgress(P[name], stored(e.key, {}));
    renderBotList(); renderLessons(); renderHome();
  });
  $("progress-reset").addEventListener("click", resetProgress);
  $("progress-save").addEventListener("click", saveProgress);
  $("class-open").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) openClass(f); });
  $("progress-load").addEventListener("change", (e) => { if (e.target.files[0]) loadProgress(e.target.files[0]); e.target.value = ""; });
  $("first-skip").addEventListener("click", () => leaveFirst("play"));
  $("first-again").hidden = typeof DEMO !== "undefined"; // no Pip to talk to there
  $("first-again").addEventListener("click", openFirst);
  // In a chat Enter sends, as in every chat; in a letter it is a new line.
  $("play-input").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || !(e.ctrlKey || e.metaKey || (!e.shiftKey && !CHANNEL[bot()?.channel]))) return;
    e.preventDefault(); send();
  });
  $("page-publish").addEventListener("click", publishPage);
  $("run-share").addEventListener("click", shareRun);
  $("run-open").addEventListener("change", (e) => { if (e.target.files[0]) openRun(e.target.files[0]); e.target.value = ""; });
  $("run-replay").addEventListener("click", replayRun);
  $("secret-new").addEventListener("click", resetSecret);
  $("bot-forget").addEventListener("click", forgetBot);
  $("lab-reset").addEventListener("click", resetLab);
  $("progress-card").addEventListener("click", () => downloadProgressCard().catch((e) => tell(e.message)));
  applyI18n();
  bootHome();
  followHash();
  checkReady();
  renderWorkshop();
  loadPacks();
  try { P.layers = await api("/api/layers"); } catch { P.layers = []; }
  api("/api/meta").then((m) => { P.version = m.version || "?"; renderHome(); }).catch(() => {});
  // The bots live in the victim service, which may still be starting: keep trying.
  for (let attempt = 0; ; attempt++) {
    try { await loadBots(); break; } catch (e) {
      $("bot-head").replaceChildren(el("p", { class: "goal", text: t("waking") }), el("p", { class: "know", text: e.message.slice(0, 160) }));
      await new Promise((ok) => setTimeout(ok, Math.min(2000 + attempt * 1000, 8000)));
    }
  }
}

bootPlay();
