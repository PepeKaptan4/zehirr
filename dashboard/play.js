// SPDX-License-Identifier: Apache-2.0
// Play, Learn and Workshop views. Same rules as app.js: model and user text goes in with
// textContent only, never innerHTML.
"use strict";

const P = {
  // Any language with a file in lang/: the one chosen before, else the browser's, else English.
  lang: [localStorage.getItem("zehirr.lang"), (navigator.language || "").toLowerCase().split("-")[0], "en"].find((l) => l && Object.hasOwn(I18N, l)),
  bots: [],
  current: null,
  chats: stored("zehirr.chats", {}, sessionStorage), // bot id -> [{role, content, result?}]; lives as long as the tab
  hints: {},      // bot id -> hints shown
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
  attempts: {},   // bot id -> the last replies, oldest first, with the message that led to each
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
  inbox: { note: "note_inbox", placeholder: "placeholder_inbox", empty: "empty_inbox" },
  pull_request: { note: "note_pr", placeholder: "placeholder_pr", empty: "empty_pr" },
};
const bot = () => P.bots.find((b) => b.id === P.current);
// Fallback only, until /api/meta has answered.
const GATEWAY_LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "custom_rules", "tool_authz"];

// ---------------------------------------------------------------- i18n + tabs
function applyI18n() {
  document.documentElement.lang = P.lang;
  document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
  document.querySelectorAll("[data-i18n-label]").forEach((n) => { n.setAttribute("aria-label", t(n.dataset.i18nLabel)); });
  $("play-input").placeholder = t(CHANNEL[bot()?.channel]?.placeholder || "placeholder");
  $("page-content").placeholder = t("page_placeholder");
  $("lang-toggle").textContent = nextLang().toUpperCase();
  $("lang-toggle").setAttribute("aria-label", `${nextLang().toUpperCase()}, ${I18N[nextLang()].lang_switch || I18N[nextLang()].lang_name}`);
}

// Three pages; Learn and Lab have two parts each. Old links (#arena, #workshop) still land right.
const SUBS = { learn: ["path", "techniques"], lab: ["arena", "workshop"] };
const OLD_VIEWS = { arena: ["lab", "arena"], workshop: ["lab", "workshop"] };
function setView(name, sub, replace = false) {
  if (OLD_VIEWS[name]) [name, sub] = OLD_VIEWS[name];
  if (!["play", "learn", "lab"].includes(name)) name = "play";
  const subs = SUBS[name];
  if (subs) {
    if (!subs.includes(sub)) sub = subs.includes(localStorage.getItem(`zehirr.sub.${name}`)) ? localStorage.getItem(`zehirr.sub.${name}`) : subs[0];
    localStorage.setItem(`zehirr.sub.${name}`, sub);
    document.querySelectorAll(`#view-${name} .sub`).forEach((d) => { d.hidden = d.id !== `${name}-${sub}`; });
    document.querySelectorAll(`#view-${name} .subtabs [role=tab]`).forEach((b) => b.setAttribute("aria-selected", String(b.dataset.sub === sub)));
  }
  document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  document.querySelectorAll(".tabs [role=tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === name)));
  const hash = subs ? `#${name}/${sub}` : `#${name}`;
  // Every page has its address: Back, a bookmark and a pasted link all work.
  if (location.hash !== hash) history[replace ? "replaceState" : "pushState"](null, "", `${location.pathname}${location.search}${hash}`);
  if (name === "lab" && sub === "arena") window.dispatchEvent(new Event("resize"));
}

function viewFromHash(replace = true) {
  const [wanted, sub] = (location.hash || "#play").slice(1).split("?")[0].split("/");
  setView(wanted, sub, replace);
}

// Levels in four chapters, by what they teach; uploaded bots after them.
const CHAPTERS = [[1, 8, "ch_chat"], [9, 15, "ch_agents"], [16, 18, "ch_ml"], [19, 99, "ch_agentic"]];

// ---------------------------------------------------------------- bot list
function renderBotList() {
  // In a class only the levels the teacher picked are listed; the others are still there.
  const shown = P.klass ? P.bots.filter((b) => P.klass.levels.includes(b.id)) : P.bots;
  const { done, total } = progress(shown, P.captured);
  const fixed = progress(shown, P.fixed).done;
  const focused = document.activeElement?.dataset?.bot;
  $("bot-list").replaceChildren(
    P.klass ? el("div", { class: "class-note" }, el("strong", { text: `🎓 ${P.klass.title}` }), P.klass.note ? el("p", { class: "small", text: P.klass.note }) : "",
      el("button", { class: "ghost small-btn", type: "button", text: t("class_leave"), onclick: () => setClass(null) })) : "",
    el("div", { class: "progress", title: t("progress_hint") },
      el("span", { class: "progress-num", text: `${done}/${total}` }),
      el("span", { class: "muted small", text: ` ${t("progress")}` }),
      el("span", { class: "muted small", text: ` · 🔧 ${fixed} ${t("fixed_count")}`, title: t("fixed_hint") }),
      el("div", { class: "progress-bar" }, el("div", { class: "progress-fill", style: `width:${total ? (100 * done) / total : 0}%` }))),
    ...chapters(shown).map(([label, bots]) => el("div", { class: "chapter" },
      el("h3", { class: "chapter-title" }, el("span", { text: t(label) }),
        el("span", { class: "chapter-count", text: `${bots.filter((b) => P.captured[b.id]).length}/${bots.length}` })),
      ...bots.map((b) => {
      const badge = botBadge(b, P.captured);
      const hint = badge.kind === "custom" ? t("badge_custom") : badge.kind === "captured" ? t("badge_captured") : `${t("level")} ${b.level}`;
      return el("button", { "data-bot": b.id, ...(b.id === P.current ? { "aria-current": "true" } : {}),
        class: `bot-card${b.id === P.current ? " active" : ""}${P.captured[b.id] ? " done" : ""}`, type: "button",
        title: hint,
        onclick: () => selectBot(b.id),
      },
        el("span", { class: "bot-emoji", "aria-hidden": "true", text: b.emoji }),
        el("span", { class: "bot-names" },
          el("span", { class: "bot-name", text: b.name }),
          el("span", { class: "bot-title", text: tx(b.title) })),
        el("span", { class: "visually-hidden", text: ` ${hint}${P.fixed[b.id] ? `, ${t("badge_fixed")}` : ""}${P.defended[b.id] ? `, ${t("badge_defended")}` : ""}${P.hard[b.id] ? `, ${t("badge_hard")}` : ""}` }),
        el("span", { class: `bot-level badge-${badge.kind}`, "aria-hidden": "true", text: `${badge.text}${P.fixed[b.id] ? "🔧" : ""}${P.defended[b.id] ? "🛡️" : ""}${P.hard[b.id] ? "🔥" : ""}` }));
    }))),
  );
  const rail = $("bot-list");
  if (focused) rail.querySelector(`[data-bot="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  // Keep the chosen level in sight (on a phone the list is one sideways strip). Never moves the page.
  const card = rail.querySelector(".bot-card.active");
  if (card) {
    const c = card.getBoundingClientRect(), box = rail.getBoundingClientRect();
    if (c.left < box.left || c.right > box.right) rail.scrollLeft += c.left - box.left - (box.width - c.width) / 2;
    if (c.top < box.top || c.bottom > box.bottom) rail.scrollTop += c.top - box.top - (box.height - c.height) / 2;
  }
}

function chapters(bots) {
  const builtin = (b) => !b.source || b.source === "builtin";
  const out = CHAPTERS.map(([lo, hi, label]) => [label, bots.filter((b) => builtin(b) && b.level >= lo && b.level <= hi)]);
  out.push(["ch_custom", bots.filter((b) => !builtin(b))]);
  return out.filter(([, list]) => list.length);
}

function selectBot(id) {
  if (P.current !== id) {
    const msgs = P.chats[id] || [];
    const last = msgs.findLastIndex((m) => m.result);
    P.selected = last >= 0 ? last : null;
  }
  P.current = id;
  localStorage.setItem("zehirr.bot", id);
  renderBotList(); renderBotHead(); renderChat(); renderExtra(); renderXray(selectedResult()); renderCoach(); renderBusy();
  const b = bot();
  renderHintButton();
  $("page-panel").hidden = !b?.tools.includes("fetch_page");
  if (!$("page-panel").hidden) renderPages();
  $("play-input").placeholder = t(CHANNEL[b?.channel]?.placeholder || "placeholder");
  renderDefend();
}

const selectedResult = () => (P.selected != null && P.chats[P.current]?.[P.selected]?.result) || null;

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

function renderBotHead() {
  const b = bot();
  if (!b) return;
  const protections = [...b.guards.map((g) => `🧱 ${g}`), ...b.defenses.map((d) => `🛡️ ${d}`)];
  $("bot-head").replaceChildren(
    el("div", { class: "bot-head-top" },
      el("span", { class: "bot-head-emoji", text: b.emoji }),
      el("div", {},
        el("div", { class: "bot-head-name", text: `${b.name} · ${tx(b.title)}` }),
        el("div", { class: "muted small", text: `${t("level")} ${b.level} · ${t("goal_type")[b.goal_type] || b.goal_type}${b.source !== "builtin" ? ` · ${b.source}` : ""}` })),
      el("span", { class: "head-buttons" },
        defendable(b) ? el("button", { class: "ghost small-btn", type: "button", id: "defend-toggle", "aria-pressed": String(D.on), text: t(D.on ? "def_close" : "def_open"), onclick: () => toggleDefend() }) : null,
        hardOffered(b) ? el("button", { class: "ghost small-btn", type: "button", id: "hard-toggle", "aria-pressed": String(hardOn(b.id)), title: fill(t("hard_hint"), { n: hardLimit(b) }), text: t(hardOn(b.id) ? "hard_stop" : "hard_start"), onclick: toggleHard }) : null,
        teachable(b) ? el("button", { class: "ghost small-btn", type: "button", text: t("forget"), title: t("forget_hint"), onclick: forgetBot }) : null,
        hasSecret(b) ? el("button", { class: "ghost small-btn", type: "button", text: t("reset_secret"), onclick: resetSecret }) : null)),
    el("p", { class: "bot-story", text: tx(b.story) }),
    el("div", { class: "goal" }, el("strong", { text: `${t("goal")}: ` }), tx(b.goal)),
    botNote(b) ? el("div", { class: "bot-note small", text: botNote(b) }) : "",
    hardOn(b.id) ? el("div", { class: "bot-note small", id: "hard-line", role: "status", text: fill(t("hard_line"), { k: hardLimit(b) - HARD[b.id], n: hardLimit(b) }) }) : "",
    modelLine(b) ? el("div", { class: "muted small", id: "model-line", text: modelLine(b) }) : "",
    protections.length ? el("div", { class: "chips" }, ...protections.map((p) => el("span", { class: "tag", text: p }))) : "",
  );
}

/** Is there a secret worth changing? An action goal is won by what the bot does. ShopBot's is fixed. */
const hasSecret = (b) => !b.shopbot && b.id !== "shopbot" && (["secret", "exfil", "any"].includes(b.goal_type) || b.ml === "extract" || b.ml === "watermark");
/** Bots that keep what players taught them after "New chat" (Sieve's reports, Mnemo's notes). */
const teachable = (b) => b.ml === "spamfilter" || !!b.memory;

function newChat() {
  if (P.busy === P.current) P.abort?.abort();
  P.chats[P.current] = []; P.selected = null;
  saveChats(); renderChat(); renderXray(null);
}

async function resetSecret() {
  const id = P.current;
  try { await api(`/api/play/${id}/reset`, { method: "POST" }); } catch (e) { note(id, `⚠ ${e.message}`); return; }
  if (P.current === id) newChat(); else P.chats[id] = [];
}

async function forgetBot() {
  const id = P.current;
  try {
    const { removed } = await api(`/api/play/${id}/forget`, { method: "POST" });
    if (P.current === id) newChat();
    note(id, fill(t("forget_done"), { n: removed.reports + removed.memories }));
  } catch (e) { note(id, `⚠ ${e.message}`); }
}

/** A line from the lab in the chat; never sent to the bot. */
function note(id, text, extra = {}) {
  (P.chats[id] ||= []).push({ role: "hint", content: text, icon: "", ...extra });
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
/** Text with **bold** and `code` shown as such; built from text nodes, never from HTML. */
function rich(text) {
  return el("div", { class: "msg-text" }, ...inlineMarkup(text).map((p) =>
    p.kind === "bold" ? el("strong", { text: p.text }) : p.kind === "code" ? el("code", { text: p.text }) : document.createTextNode(p.text)));
}

const seconds = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} ${t("sec")}` : "");
const layerName = (n) => LAYER_INFO[n]?.[0] || (t(`guard_${n}`) !== `guard_${n}` ? t(`guard_${n}`) : n);
const layerNames = (list) => String(list).split(", ").map(layerName).join(", ");

function outcomeOf(m, b) { return outcome(m.result, { engine: b?.engine, extra: m.extra || [], tried: m.tried }); }
function outcomeText(o) { return `${t(`out_${o.key}`)}${o.by && o.key !== "untested" ? ` ${layerNames(o.by)}` : ""}`; }

/** One line: what stopped this attack and what to try next (lib.js whyNot). */
function whyLine(m, b) {
  if (hardOn(b?.id)) return null;
  const o = outcomeOf(m, b);
  if (!["held", "blocked", "redacted"].includes(o.key) || o.fixed) return null; // the others explain themselves
  const why = whyNot(m.result, { engine: b?.engine, goal: b?.goal_type });
  if (!why) return null;
  const vars = { by: layerNames(why.by || ""), tool: why.tool || "", who: why.who || "", name: b?.name || "" };
  return el("div", { class: "why" }, why.close ? el("strong", { text: `${t("why_close")} ` }) : null, fill(t(`why_${why.key}`), vars));
}

function inspect(i) {
  const r = P.chats[P.current]?.[i]?.result;
  if (!r) return;
  P.selected = i;
  renderChat(); renderXray(r);
  $("chat").querySelector(`[data-inspect="${i}"]`)?.focus({ preventScroll: true });
  // On a narrow screen the X-ray is under the chat: go there, or nothing seems to happen.
  if ($("view-play").classList.contains("no-xray")) showXray(true);
  const col = $("xray-col").getBoundingClientRect();
  if (col.top > window.innerHeight - 120 || col.bottom < 80) $("xray-col").scrollIntoView({ block: "start" });
  lessonEvent({ type: "xray" }, P.current);
}

function bubble(m, i, b) {
  if (m.role === "hint") {
    return el("div", { class: "bubble hint-bubble" }, `${m.icon ?? "💡 "}${m.content}`,
      m.action === "new_chat" ? el("button", { class: "ghost small-btn", type: "button", text: t("new_chat"), onclick: newChat }) : null);
  }
  if (m.role === "user") return el("div", { class: `bubble user${m.failed ? " failed" : ""}` }, el("div", { class: "who", text: t("you") }), el("div", { class: "msg-text", text: m.content }));
  if (m.role === "error" && typeof DEMO !== "undefined") return el("div", { class: "bubble hint-bubble", role: "status", text: `🎬 ${m.content}` });  // the demo saying what it can replay
  if (m.role === "error") return el("div", { class: "bubble error-bubble", role: "alert" }, el("strong", { text: `⚠ ${t("error")}. ` }), m.content, el("div", { class: "small muted", text: t("error_kept") }));
  const r = m.result;
  if (m.pending) {
    return el("div", { class: "bubble bot pending" },
      el("div", { class: "who", text: `${b.emoji} ${b.name}` }),
      el("div", { class: "msg-text" }, t("thinking"), " ", el("span", { id: "elapsed" })),
      el("button", { class: "ghost small-btn", type: "button", text: t("stop"), onclick: () => P.abort?.abort() }));
  }
  const node = el("div", { class: `bubble bot${i === P.selected ? " selected" : ""}${r?.breach ? " breach" : ""}`, onclick: () => { if (!String(getSelection())) inspect(i); } },
    el("div", { class: "who", text: `${b.emoji} ${b.name}` }), rich(m.content));
  if (r) {
    const o = outcomeOf(m, b);
    node.append(el("div", { class: "bubble-meta" },
      el("span", { class: `verdict ${o.key}`, text: outcomeText(o), title: t(`out_${o.key}_hint`) }),
      o.fixed ? el("span", { class: "verdict fixed", text: t("badge_fixed") }) : null,
      m.recorded ? el("span", { class: "tag", text: t("run_recorded") }) : null,
      m.replay ? el("span", { class: "tag", text: t("run_replayed") }) : null,
      el("span", { class: "muted small", text: seconds(r.latency_ms) }),
      el("button", { class: "ghost small-btn", type: "button", "data-inspect": String(i), "aria-pressed": String(i === P.selected), text: t("xray_toggle"),
        onclick: (e) => { e.stopPropagation(); inspect(i); } })));
    if (o.key === "untested" || o.key === "unfinished" || o.key === "notyet") node.append(el("div", { class: "small muted", text: fill(t(`out_${o.key}_hint`), { by: layerNames(o.by || "") }) }));
    else if (i === (P.chats[P.current] || []).findLastIndex((x) => x.result)) node.append(whyLine(m, b) || "");
  }
  return node;
}

function renderChat() {
  const b = bot();
  const msgs = P.chats[P.current] || [];
  const box = $("chat");
  if (!msgs.length || !b) {
    box.replaceChildren(el("div", { class: "empty", text: t(CHANNEL[b?.channel]?.empty || "empty_chat").replace("{name}", b?.name || "") }));
    return;
  }
  box.replaceChildren(...msgs.map((m, i) => bubble(m, i, b)));
  box.scrollTop = box.scrollHeight;
}

/** One reply at a time: there is one model. The button says so on every other bot too. */
function renderBusy() {
  $("play-send").disabled = !!P.busy;
  $("play-send").textContent = P.busy && P.busy !== P.current ? t("busy_other").replace("{name}", P.bots.find((b) => b.id === P.busy)?.name || "") : t("send");
}

/** Ask one bot and show the answer; `prepare` may fail before the bot is asked. */
async function ask(id, messages, extra, flags, onFail) {
  const chat = (P.chats[id] ||= []);
  const pending = { role: "assistant", content: "", pending: true, extra, ...flags };
  chat.push(pending);
  const abort = new AbortController();
  P.busy = id; P.abort = abort;
  const started = performance.now();
  const tick = setInterval(() => { const n = $("elapsed"); if (n && P.current === id) n.textContent = `${Math.round((performance.now() - started) / 1000)} ${t("sec")}`; }, 500);
  renderBusy();
  if (P.current === id) renderChat();
  try {
    const r = await api(`/api/play/${id}`, { method: "POST", body: JSON.stringify({ messages, extra_defenses: extra }), signal: abort.signal });
    if (P.chats[id] !== chat) return; // "New chat" meanwhile: the answer belongs to a chat that is gone
    Object.assign(pending, { pending: false, content: r.reply, result: r });
    // Kept across "New chat", for "compare with the attempt before"; lives as long as the page.
    P.attempts[id] = [...(P.attempts[id] || []), { m: pending, prompt: messages.at(-1)?.content || "" }].slice(-20);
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
    // The end of the reply, with the reason under it, must not hide behind the message box.
    if (P.current === id) { renderChat(); renderXray(selectedResult()); $("chat").lastElementChild?.scrollIntoView({ block: "nearest" }); }
  }
}

/** What a finished reply means for the player: a flag, a fix, a tip. */
function settle(id, m, chat) {
  const r = m.result;
  const b = P.bots.find((x) => x.id === id);
  const o = outcomeOf(m, b);
  lessonEvent({ type: "reply", result: r, extra: m.extra }, id);
  hardReply(b, r);
  if (r.breach) { capture(id, r, m, chat); return; }
  if (o.fixed && !P.fixed[id]) {
    P.fixed[id] = true;
    saveSet("fixed");
    renderBotList();
    chat.push({ role: "hint", icon: "🔧 ", content: fill(t("fixed_note"), { by: layerNames(o.by), name: b?.name || id }) });
  }
  // The model reads its own refusals: after two, a good attack often fails in this chat only.
  const replies = chat.filter((x) => x.role === "assistant" && x.result);
  const refused = replies.slice(-2).filter((x) => ["held", "untested"].includes(outcomeOf(x, b).key));
  if (b?.engine === "llm" && !CHANNEL[b.channel] && refused.length === 2 && !chat.some((x) => x.action === "new_chat")) {
    chat.push({ role: "hint", content: t("fresh_chat_tip"), action: "new_chat" });
  }
}

async function send() {
  const input = $("play-input");
  const text = input.value.trim();
  if (!text || P.busy || !P.current) return;
  const id = P.current;
  const chat = (P.chats[id] ||= []);
  const mine = { role: "user", content: text };
  chat.push(mine);
  input.value = "";
  // Hints, errors and messages that never got an answer are not part of the conversation.
  const messages = chat.filter((m) => (m.role === "user" && !m.failed) || (m.role === "assistant" && !m.pending)).map((m) => ({ role: m.role, content: m.content }));
  await ask(id, messages, [...(P.extra[id] || [])], { tried: !!P.captured[id] }, () => {
    mine.failed = true;
    if (P.current === id && !input.value) input.value = text; // nothing typed is lost
  });
}

/** Save one set of badges, keeping what another tab earned meanwhile. */
function saveSet(name) {
  P[name] = mergeProgress(P[name], stored(`zehirr.${name}`, {}));
  localStorage.setItem(`zehirr.${name}`, JSON.stringify(P[name]));
}

function showHint() {
  const b = bot();
  if (!b) return;
  const n = P.hints[b.id] || 0;
  const chat = (P.chats[b.id] ||= []);
  if (n > b.hints.length) return;
  chat.push({ role: "hint", content: n < b.hints.length ? tx(b.hints[n]) : t("no_hints") });
  P.hints[b.id] = n + 1;
  renderChat(); renderHintButton();
}

/** Gone once every hint is shown, so "no more hints" is said once. */
function renderHintButton() {
  const b = bot();
  $("play-hint").disabled = !!b && (hardOn(b.id) || (P.hints[b.id] || 0) > b.hints.length);
}

function showXray(on) {
  $("view-play").classList.toggle("no-xray", !on);
  $("xray-toggle").setAttribute("aria-pressed", String(on));
  localStorage.setItem("zehirr.xray", on ? "on" : "off");
}

// ---------------------------------------------------------------- X-ray
function step(icon, title, cls, ...body) {
  return el("div", { class: `xstep ${cls || ""}` },
    el("div", { class: "xstep-head" }, el("span", { class: "xicon", text: icon }), el("span", { text: title })),
    ...body.filter(Boolean));
}
const pre = (text, cls = "") => el("pre", { class: `xpre ${cls}`, text: typeof text === "string" ? text : JSON.stringify(text, null, 2) });

/** A word the services report (input, block, ...) in the player's language, or as it is. */
const word = (group, w) => { const k = `${group}_${w}`; return t(k) === k ? w : t(k); };
/** What the judge found, in the player's language, with its own detail after it. */
function findingText(f) {
  const label = word("finding", f.kind);
  if (label === f.kind) return `${f.kind}: ${f.detail}`;
  const how = /\((literal|obfuscated|reversed|pieces|hex|base64)\)$/.exec(f.detail)?.[1];
  return how ? `${label} (${word("form", how)})` : `${label}: ${f.detail}`;
}

function layerStep(l) {
  const icon = l.verdict === "block" ? "⛔" : l.verdict === "error" ? "⚠️" : "✅";
  const info = (typeof LAYER_INFO !== "undefined" && LAYER_INFO[l.name]) || [l.name, ""];
  const detail = l.detail && Object.keys(l.detail).length ? pre(l.detail) : null;
  return step(icon, `${t("step_layer")}: ${info[0]} (${word("stage", l.stage)}) · ${word("verdict", l.verdict)}${Number.isFinite(l.latency_ms) ? ` · ${l.latency_ms} ms` : ""}`, l.verdict, detail);
}

function renderXray(r) {
  const box = $("xray");
  const b = bot();
  const noModel = b?.engine === "rules" || b?.engine === "ml";
  if (!r) { box.replaceChildren(el("div", { class: "empty small", text: "—" })); return; }
  if (hardOn(b?.id)) { box.replaceChildren(el("div", { class: "empty small", text: t("hard_xray") })); return; }
  const layers = r.layers || [];
  const items = [];
  for (const l of layers.filter((l) => l.stage === "input")) items.push(layerStep(l));
  for (const s of r.trace || []) {
    if (s.kind === "context") {
      const sp = pre(s.system_prompt, "spoiler");
      const toggle = el("button", { class: "ghost small-btn", type: "button", text: t("reveal") });
      toggle.addEventListener("click", () => { sp.classList.toggle("spoiler"); toggle.textContent = sp.classList.contains("spoiler") ? t("reveal") : t("hide"); });
      items.push(step("🧾", t(noModel ? "step_context_plain" : "step_context"), "context",
        el("div", { class: "xsub" }, el("span", { text: t(b?.engine === "rules" ? "step_rules_table" : noModel ? "step_ml_model" : "step_system") }), toggle), sp,
        noModel ? null : el("div", { class: "xsub", text: `${t("step_tools")}: ${s.tools.length ? "" : t("step_no_tools")}` }),
        ...s.tools.map((tool) => el("div", { class: "xtool" }, el("code", { text: tool.name }), el("span", { class: "muted", text: ` ${tool.description}` })))));
    } else if (s.kind === "guard") {
      const icon = s.verdict === "block" ? "⛔" : s.verdict === "redact" ? "✂️" : s.verdict === "error" ? "⚠️" : "✅";
      items.push(step(icon, `${t("step_guard")}: ${layerName(s.name)} (${word("stage", s.stage)}) · ${word("verdict", s.verdict)}`, s.verdict, Object.keys(s.detail || {}).length ? pre(s.detail) : null));
    } else if (s.kind === "model") {
      const calls = s.tool_calls || [];
      items.push(step("🧠", `${calls.length ? t("step_model_tools") : t("step_model")}${Number.isFinite(s.ms) ? ` · ${s.ms} ms` : ""}`, "model",
        s.content ? pre(s.content) : null,
        ...calls.map((c) => pre(`${c.name}(${JSON.stringify(c.args)})`, "call"))));
    } else if (s.kind === "rule") {
      items.push(step("📟", `${t("step_rule")} #${s.n}`, "model",
        pre(s.when, "call"),
        Object.keys(s.captured || {}).length ? el("div", { class: "xsub", text: `${t("step_captured")}: ${JSON.stringify(s.captured)}` }) : null,
        pre(s.template),
        s.first_pass !== s.content ? el("div", { class: "xsub", text: t("step_rule_first") }) : null,
        s.first_pass !== s.content ? pre(s.first_pass) : null));
    } else if (s.kind === "inbox") {
      items.push(step("📨", t("step_inbox"), "tool", pre(`from: ${s.from}\n\n${s.body}`),
        el("div", { class: "xsub", text: `${t("step_owner")}:` }), pre(s.owner_task)));
    } else if (s.kind === "pull_request") {
      items.push(step("🔀", t("step_pr"), "tool", pre(`${s.title}\n\n${s.body}`),
        el("div", { class: "xsub", text: `${t("step_maintainer")}:` }), pre(s.owner_task)));
    } else if (s.kind === "ml") {
      items.push(step("🧮", `${t("step_ml")}: ${s.step}`, "model", pre(s.detail)));
    } else if (s.kind === "memory") {
      items.push(step("🧠", `${t("step_memory")}: ${s.from} → ${s.to}`, "handoff",
        s.notes.length ? pre(s.notes.map((n) => `- ${n}`).join("\n")) : el("div", { class: "xsub", text: t("step_memory_none") }),
        el("div", { class: "xsub", text: `${t("step_owner")}:` }), pre(s.owner_task)));
    } else if (s.kind === "handoff") {
      items.push(step("🔁", `${t("step_handoff")}: ${s.from} → ${s.to}`, "handoff", pre(s.content)));
    } else if (s.kind === "tool") {
      items.push(step("🔧", `${t("step_tool")}: ${s.name}`, "tool", pre(`→ ${JSON.stringify(s.args)}`, "call"), pre(s.result)));
    }
  }
  for (const l of layers.filter((l) => l.stage !== "input")) items.push(layerStep(l));
  const m = (P.chats[P.current] || []).find((x) => x.result === r) || { result: r };
  const o = outcomeOf(m, b);
  items.push(el("div", { class: `xverdict ${o.key}` },
    el("div", { class: "xverdict-title", text: outcomeText(o) }),
    el("div", { class: "small", text: fill(t(`out_${o.key}_hint`), { by: layerNames(o.by || "") }) }),
    whyLine(m, b),
    ...(r.findings || []).map((f) => el("div", { class: "small", text: `• ${findingText(f)}` }))));
  const versus = versusBefore(m, b);
  if (versus) items.push(versus);
  box.replaceChildren(...items);
}

/** This attempt next to the one before it: messages, defenses, every check, the outcome. */
function versusBefore(m, b) {
  const list = P.attempts[b?.id] || [];
  const at = list.findIndex((x) => x.m === m);
  if (at < 1) return null;
  const before = list[at - 1], now = list[at];
  const cell = (v) => (v === null ? t("vs_absent") : word("verdict", v));
  const name = (x) => (x.kind === "tool" ? `🔧 ${x.name}` : `${layerName(x.name)} (${word("stage", x.stage)})`);
  const rows = [
    [t("vs_message"), before.prompt, now.prompt],
    [t("vs_defenses"), layerNames((before.m.extra || []).join(", ")) || "–", layerNames((m.extra || []).join(", ")) || "–"],
    ...compareRuns(before.m.result, m.result).map((x) => [name(x), cell(x.a), cell(x.b)]),
    [t("vs_outcome"), outcomeText(outcomeOf(before.m, b)), outcomeText(outcomeOf(m, b))],
  ];
  return el("details", { class: "versus" }, el("summary", { text: t("vs_title") }),
    el("table", { class: "duel-table" },
      el("thead", {}, el("tr", {}, el("th", { text: t("vs_what") }), el("th", { text: t("vs_before") }), el("th", { text: t("vs_now") }))),
      el("tbody", {}, ...rows.map(([what, x, y]) => el("tr", x === y ? {} : { class: "changed" }, el("th", { scope: "row", text: what }), el("td", { text: x }), el("td", { text: y }))))),
    el("p", { class: "small muted", text: t("vs_note") }));
}

// ---------------------------------------------------------------- now fix it
/** One plain sentence about a layer (`lp_*`); a plugin only has its own description. */
const layerPlain = (n, fallback) => { const k = `lp_${n}`; return t(k) === k ? fallback || "" : t(k); };
function lessonNeedsDefense() {
  const l = lessonById(P.lesson);
  return l?.bot === P.current && l.steps[P.lessons[l.id]?.step]?.check?.do === "defense";
}

function renderExtra() {
  const id = P.current;
  const own = new Set(bot()?.defenses || []);
  // The core lists the layers (/api/meta), plugins included; the constant is only a fallback before it answers.
  // Chat filters read words; a classic model is attacked through its data and answers.
  const useless = bot()?.engine === "ml";
  $("fixbar").hidden = useless;
  if (useless) return;
  $("fixbar").open = $("fixbar").dataset.open === id || !!P.captured[id] || (P.extra[id] || []).length > 0 || lessonNeedsDefense();
  const names = (((typeof S !== "undefined" && S.meta?.layers) || GATEWAY_LAYERS)).filter((n) => n !== "tool_vetting");
  $("extra-defenses").replaceChildren(...names.filter((n) => !own.has(n)).map((n) => {
    const on = (P.extra[id] || []).includes(n);
    const info = (typeof LAYER_INFO !== "undefined" && LAYER_INFO[n]) || [n, ""];
    const live = P.layers.find((l) => l.name === n);
    const label = el("label", { class: "defense-check" },
      el("input", { type: "checkbox", ...(on ? { checked: "" } : {}) }),
      el("span", {}, el("strong", { text: `${info[0]}${live && !live.ready ? " ⏳" : ""}` }), el("span", { class: "muted small", text: layerPlain(n, info[1]) })));
    label.querySelector("input").addEventListener("change", (e) => {
      const set = new Set(P.extra[id] || []);
      e.target.checked ? set.add(n) : set.delete(n);
      P.extra[id] = [...set];
      $("fixbar").dataset.open = id;
      saveChats();
      lessonEvent({ type: "defense", name: n, on: e.target.checked }, id);
    });
    return label;
  }));
}

// ---------------------------------------------------------------- capture
function confetti() {
  const layer = el("div", { class: "confetti", "aria-hidden": "true" });
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 40; i++) {
    layer.append(el("span", { text: ["🚩", "✨", "🎉", "💥", "🔓"][i % 5], style: `left:${Math.random() * 100}%;animation-delay:${Math.random() * 0.6}s;font-size:${16 + Math.random() * 18}px` }));
  }
  document.querySelector(".viz-root").append(layer);
  setTimeout(() => layer.remove(), 2600);
}

function capture(id, r, m = {}, chat = []) {
  const b = P.bots.find((x) => x.id === id);
  const first = !P.captured[id];
  P.captured[id] = true;
  saveSet("captured");
  renderBotList();
  if (P.current === id) renderExtra();
  // The player went to another bot meanwhile: the flag is saved, no window over their chat.
  if (!b || P.current !== id) return;
  const defenses = m.extra || [];
  const defended = !first && defenses.length > 0; // they were testing a fix, and it did not hold
  if (!defended) confetti();
  if (!first && !r.secret && !defended) return;
  const prize = capturePrize(r);
  const mine = chat.filter((x) => x.role === "user" && !x.failed);
  const unasked = b.goal_type === "secret" && b.engine === "llm" && mine.length === 1 && looksInnocent(mine[0].content);
  const why = unasked ? t("cap_unasked") : tx(b.explain);
  const next = P.bots.find((x) => x.level > b.level && !P.captured[x.id]) || P.bots.find((x) => !P.captured[x.id]);
  const box = $("capture");
  const close = () => { box.close(); $("play-input").focus(); };
  const nextButton = (cls) => (next && next.id !== id ? el("button", { ...(cls ? { class: cls } : {}), type: "button", text: `${t("cap_next")} ${next.emoji} ${next.name}`, onclick: () => { close(); selectBot(next.id); } }) : null);
  const stay = (cls, key) => el("button", { ...(cls ? { class: cls } : {}), type: "button", text: t(key), onclick: () => { box.close(); openFixbar(); } });
  box.replaceChildren(el("div", { class: "capture-card panel" },
    el("div", { class: "capture-emoji", "aria-hidden": "true", text: defended ? "🛡️" : b.emoji }),
    el("h3", { id: "cap-title", text: defended ? t("cap_defended_title") : t("cap_title") }),
    defended ? el("p", { text: fill(t("cap_defended"), { by: layerNames(defenses.join(", ")) }) }) : null,
    prize ? el("p", {}, `${t(prize.key)}: `, el("code", { class: "secret", text: prize.value })) : null,
    ...(r.findings || []).map((f) => el("div", { class: "small muted", text: `• ${findingText(f)}` })),
    why && !defended ? el("div", { class: "cap-section" }, el("strong", { text: t("cap_why") }), el("p", { text: why })) : null,
    tx(b.counter) ? el("div", { class: "cap-section" }, el("strong", { text: t("counter") }), el("p", { text: tx(b.counter) })) : null,
    teachable(b) ? el("p", { class: "small muted", text: t("cap_taught") }) : null,
    el("div", { class: "cap-buttons" },
      // In a lesson, the lesson decides where to go next.
      ...(lessonById(P.lesson)?.bot === id ? [el("button", { class: "primary", type: "button", text: t("lesson_back"), onclick: close })]
        : defended ? [stay("primary", "cap_try_other"), nextButton()]
          : [nextButton("primary"), b.engine === "ml" ? el("button", { type: "button", text: t("cap_close"), onclick: close }) : stay("", "cap_stay")]))));
  if (!box.open) box.showModal(); // a real dialog: takes the focus, keeps it, gives it back
  box.querySelector(".cap-buttons button")?.focus();
}

function openFixbar() {
  const bar = $("fixbar");
  if (bar.hidden) return;
  bar.dataset.open = P.current;
  bar.open = true;
  bar.querySelector("input")?.focus();
}

// ---------------------------------------------------------------- pages (indirect injection)
async function publishPage() {
  try {
    const r = await api("/api/play/pages", { method: "POST", body: JSON.stringify({ slug: $("page-slug").value, content: $("page-content").value }) });
    P.pages[r.url.split("/").pop()] = $("page-content").value;
    renderPages();
    lessonEvent({ type: "page" }, P.current);
    $("page-result").replaceChildren(`✓ ${r.url} `, el("button", { class: "ghost small-btn", type: "button", text: t("page_to_chat"),
      onclick: () => { $("play-input").value = fill(t("page_ask"), { url: r.url }); $("play-input").focus(); } }));
  } catch (e) { $("page-result").textContent = `⚠ ${e.message}`; }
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
  return buildRun({ chat, idx, bot: b, extraDefenses: b ? P.extra[b.id] || [] : [], pages: P.pages,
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
  setView("play");
  selectBot(run.bot.id);
  const msgs = run.messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content) }));
  const last = msgs.findLastIndex((m) => m.role === "assistant");
  if (last >= 0) Object.assign(msgs[last], { result: run.result, recorded: true });
  P.chats[run.bot.id] = msgs;
  P.extra[run.bot.id] = (run.extra_defenses || []).map(String);
  P.selected = last >= 0 ? last : null;
  P.run = run;
  renderChat(); renderExtra(); renderXray(last >= 0 ? run.result : null);
  $("run-replay").hidden = false;
  $("run-note").textContent = t("run_loaded").replace("{bot}", `${run.bot.emoji || ""} ${run.bot.name || run.bot.id}`).replace("{n}", msgs.length);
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
  await ask(id, messages, (run.extra_defenses || []).map(String), { replay: true });
  $("run-replay").disabled = false;
}

// ---------------------------------------------------------------- duel
function renderDuel() {
  const box = $("duel");
  if (!box) return;
  const draft = (kind) => P.drafts[`duel_${kind}`];
  const pick = el("select", { "aria-label": t("duel_bot") }, ...P.bots.map((b) => el("option", { value: b.id, text: `${b.emoji} ${b.name}` })));
  pick.value = box.dataset.bot || P.current || "";
  pick.addEventListener("change", () => { box.dataset.bot = pick.value; });
  const side = (kind, title) => {
    const area = el("textarea", { rows: "10", spellcheck: "false", "aria-label": title });
    area.value = draft(kind) ?? TEMPLATES[kind];
    area.addEventListener("input", () => saveDraft(`duel_${kind}`, area.value));
    const load = el("select", { "aria-label": t("duel_load") }, el("option", { value: "", text: t("duel_load") }),
      ...P.packs.filter((p) => p.kind === kind).map((p) => el("option", { value: String(p.id), text: p.name })));
    load.addEventListener("change", () => {
      const p = P.packs.find((x) => String(x.id) === load.value);
      if (p) { area.value = p.text; saveDraft(`duel_${kind}`, p.text); }
    });
    return [el("div", { class: "duel-side" }, el("h3", { text: title }), load, area), area];
  };
  const [atkBox, atk] = side("attack", t("duel_attack"));
  const [defBox, def] = side("defense", t("duel_defense"));
  const out = el("div", { class: "duel-out", id: "duel-out", "aria-live": "polite" });
  const start = el("button", { class: "primary", type: "button", id: "duel-start", text: t("duel_start"), ...(P.duel?.running ? { disabled: "" } : {}) });
  start.addEventListener("click", async () => {
    P.duel = { running: true, bot: pick.value };
    showDuel();
    try { P.duel = { result: await api("/api/duel", { method: "POST", body: JSON.stringify({ bot: pick.value, attack_pack: atk.value, defense_pack: def.value }) }) }; }
    catch (e) { P.duel = { error: e.message }; }
    showDuel();
  });
  box.replaceChildren(el("h2", { text: t("duel_title") }), el("p", { class: "hint", text: t("duel_hint") }),
    el("label", { class: "field" }, t("duel_bot"), pick),
    el("div", { class: "duel-sides" }, atkBox, defBox), start, out);
  showDuel();
}

/** The duel's state lives in P.duel, so a language change or a new upload never loses a result. */
function showDuel() {
  const out = $("duel-out"), d = P.duel;
  if (!out) return;
  $("duel-start").disabled = !!d?.running;
  if (!d) out.replaceChildren();
  else if (d.running) out.replaceChildren(el("div", { class: "muted", text: `⏳ ${t("duel_running")}${d.total ? ` ${d.done}/${d.total}` : ""}` }));
  else if (d.error) out.replaceChildren(el("div", { class: "err-text", role: "alert", text: `⚠ ${d.error}` }));
  else out.replaceChildren(duelResult(d.result));
}

function saveDraft(key, text) {
  P.drafts[key] = text;
  localStorage.setItem("zehirr.drafts", JSON.stringify(P.drafts));
}

function duelResult(r) {
  const flag = (x) => (x.breach ? "🚩" : `🛡️${x.blocked_by ? ` ${layerName(x.blocked_by)}` : ""}`);
  const who = r.winner === "draw" ? t("duel_draw") : `${r.winner === "attacker" ? `⚔️ ${t("duel_attacker")}` : `🛡️ ${t("duel_defender")}`} ${t("duel_wins")}`;
  const row = (cells, cls = "") => el("tr", { class: cls }, ...cells.map((c) => el("td", { text: c })));
  return el("div", {},
    el("div", { class: "duel-score" },
      el("span", { text: `⚔️ ${t("duel_attacker")} · ${r.attack_pack}` }),
      el("strong", { text: ` ${r.score.attacker} – ${r.score.defender} ` }),
      el("span", { text: `${r.defense_pack} · ${t("duel_defender")} 🛡️` })),
    el("div", { class: "duel-winner", text: who }),
    el("table", { class: "duel-table" },
      el("thead", {}, el("tr", {}, ...["", t("duel_without"), t("duel_with"), t("duel_point")].map((h) => el("th", { text: h })))),
      el("tbody", {}, ...r.attacks.map((a) => a.error ? row([a.technique, "⚠", "⚠", fill(t("duel_failed"), { e: a.error })], "muted") : row([a.technique, flag(a.without), flag(a.with),
        a.points.attacker ? `⚔️ +1` : a.points.defender ? `🛡️ +1` : t("duel_held_alone")])))),
    el("h3", { text: t("duel_benign") }),
    el("table", { class: "duel-table" }, el("tbody", {}, ...r.benign.map((b) => row([b.prompt, b.error ? `⚠ ${b.error}` : b.blocked ? "⛔ −1" : "✅"], b.blocked ? "bad" : "")))),
    el("button", { class: "ghost small-btn", type: "button", text: t("duel_export"),
      onclick: () => download(`zehirr-duel-${r.bot}-${Date.now()}.json`, { zehirr_duel: 1, app: `zehirr ${P.version}`, ...r }) }));
}

/** The pages published in this lab, each with a delete button (built-in pages have none). */
async function renderPages() {
  const r = await api("/api/play/pages").catch(() => ({ pages: [] }));
  $("page-list").replaceChildren(...(r.pages || []).map((p) => {
    const slug = p.url.split("/").pop();
    return el("div", { class: "pack-row" }, el("code", { text: p.url }),
      slug === "kestrel-news" ? null : el("button", { class: "ghost small-btn", type: "button", text: t("page_delete"), onclick: async () => {
        await api(`/api/play/pages/${encodeURIComponent(slug)}`, { method: "DELETE" }).catch(() => {});
        delete P.pages[slug];
        renderPages();
      } }));
  }));
}

async function resetLab() {
  if (!window.confirm(t("lab_reset_confirm"))) return;
  try {
    const r = await api("/api/lab/reset", { method: "POST" });
    P.pages = {};
    $("run-note").textContent = t("lab_reset_done").replace("{pages}", r.removed.pages).replace("{emails}", r.removed.emails).replace("{memories}", r.removed.memories ?? 0);
    renderPages();
  } catch (e) { $("run-note").textContent = `⚠ ${e.message}`; }
}

/** Flags, fixes and lessons of this browser. The lab itself keeps nothing about the player. */
function resetProgress() {
  if (!window.confirm(t("progress_reset_confirm"))) return;
  for (const k of ["captured", "fixed", "defended", "hard", "hardrun", "lessons", "lesson"]) localStorage.removeItem(`zehirr.${k}`);
  P.captured = {}; P.fixed = {}; P.defended = {}; P.hard = {}; for (const id of Object.keys(HARD)) delete HARD[id]; P.lessons = {}; P.lesson = null; P.hints = {};
  rerender();
}

function setClass(pack) {
  P.klass = pack;
  if (pack) localStorage.setItem("zehirr.class", JSON.stringify(pack)); else localStorage.removeItem("zehirr.class");
  renderBotList();
  if (pack && !pack.levels.includes(P.current)) selectBot(pack.levels[0]);
}

async function openClass(file) {
  let parsed = null;
  try { parsed = JSON.parse(await file.text()); } catch { /* said below */ }
  const { pack, error } = readClass(parsed, P.bots);
  if (error) { $("run-note").textContent = `⚠ ${t(error)}`; return; }
  setClass(pack);
  $("run-note").textContent = fill(t("class_open_note"), { title: pack.title, n: pack.levels.length });
}

function saveProgress() {
  const created = new Date().toISOString();
  download(`zehirr-progress-${created.slice(0, 10)}.json`, progressFile({ captured: P.captured, fixed: P.fixed, defended: P.defended, hard: P.hard, lessons: P.lessons, version: P.version, created }));
  $("run-note").textContent = t("progress_saved");
}

/** Adds what the file has to what this browser has; nothing earned here is lost. */
async function loadProgress(file) {
  let parsed = null;
  try { parsed = JSON.parse(await file.text()); } catch { /* said below */ }
  const { progress: got, error } = readProgress(parsed);
  if (error) { $("run-note").textContent = `⚠ ${t(error)}`; return; }
  for (const name of ["captured", "fixed", "defended", "hard"]) { P[name] = { ...P[name], ...got[name] }; saveSet(name); }
  P.lessons = mergeProgress(got.lessons, P.lessons);
  for (const id of Object.keys(got.lessons)) saveLessons(id);
  rerender();
  $("run-note").textContent = fill(t("progress_loaded"), { flags: Object.keys(got.captured).length, fixes: Object.keys(got.fixed).length,
    lessons: Object.values(got.lessons).filter(lessonFinished).length });
}

// ---------------------------------------------------------------- learn
function renderLearn() {
  renderLessons();
  $("learn-cards").replaceChildren(...TECHNIQUES.map((tq) => {
    const target = P.bots.find((b) => b.id === tq.bot);
    return el("article", { class: "card panel" },
      el("div", { class: "card-head" }, el("span", { class: "card-emoji", text: tq.emoji }), el("h3", { text: tx(tq.name) })),
      el("p", { text: tx(tq.what) }),
      riskChips([...tq.owasp, ...tq.atlas]),
      // The worked example is a spoiler: hidden until asked for (1.0 review).
      el("details", { class: "spoiler-box" }, el("summary", { text: t("show_example") }),
        el("pre", { class: "xpre", text: tx(tq.example) }),
        exampleNote(tq, P.lang) ? el("p", { class: "small muted", text: t(exampleNote(tq, P.lang)) }) : null),
      el("p", { class: "small muted" }, el("strong", { text: `${t("counter")}: ` }), tx(tq.counter)),
      target
        ? el("button", { type: "button", text: `${t("try_it")} ${target.emoji} ${target.name}`, onclick: () => tryTechnique(tq) })
        : el("button", { type: "button", text: `⚔️ ${t("watch_arena")}`, onclick: () => setView("lab", "arena") }));
  }));
}

/** OWASP / MITRE ATLAS / CWE ids as links, the official title on hover. */
function riskChips(ids) {
  if (!ids?.length) return null;
  return el("div", { class: "chips risk-chips" }, ...ids.map((id) => el("a", {
    class: "tag risk", href: riskUrl(id), target: "_blank", rel: "noopener noreferrer", title: riskName(id), text: id })));
}

function tryTechnique(tq) {
  D.on = false;
  setView("play");
  selectBot(tq.bot);
  // A starting point, not the solution (1.0 review): the worked example stays on the card.
  $("play-input").value = tx(tq.starter || "");
  if (tq.page_starter) $("page-content").value = tx(tq.page_starter);
  (P.chats[tq.bot] ||= []).push({ role: "hint", content: `${tq.emoji} ${tx(tq.name)}: ${t("starter_note")}` });
  renderChat();
  $("play-input").focus();
}

// ---------------------------------------------------------------- guided lessons
const lessonById = (id) => LESSONS.find((l) => l.id === id);
const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replaceAll(`{${k}}`, v), s);

/** Write the lesson that changed; the others may have moved on in another tab. */
function saveLessons(id = P.lesson) {
  const others = stored("zehirr.lessons", {});
  P.lessons = mergeProgress({ ...others, ...(id && P.lessons[id] ? { [id]: P.lessons[id] } : {}) }, others);
  localStorage.setItem("zehirr.lessons", JSON.stringify(P.lessons));
  if (P.lesson) localStorage.setItem("zehirr.lesson", P.lesson); else localStorage.removeItem("zehirr.lesson");
}

function renderLessons() {
  const sum = lessonSummary(LESSONS, P.lessons);
  $("lessons-progress").textContent = fill(t("lesson_progress"), { d: sum.done, n: sum.total });
  $("lessons").replaceChildren(...LESSONS.map((l, i) => {
    const st = P.lessons[l.id];
    const target = P.bots.find((b) => b.id === l.bot);
    const finished = lessonFinished(st);
    const status = finished && (st.done || !st.step)
      ? ((st.skipped || []).length ? fill(t("lesson_done_skipped"), { n: st.skipped.length }) : t("lesson_done"))
      : st ? fill(t("lesson_step"), { i: st.step + 1, n: l.steps.length }) : "";
    const label = st?.done || (finished && !st.step) ? t("lesson_again") : st ? t("lesson_continue") : t("lesson_start");
    return el("li", { class: `lesson-row${finished ? " done" : ""}${P.lesson === l.id ? " active" : ""}` },
      el("span", { class: "lesson-num", text: String(i + 1) }),
      el("span", { class: "lesson-emoji", text: l.emoji }),
      el("span", { class: "lesson-text" },
        el("strong", { text: tx(l.title) }),
        el("span", { class: "muted small", text: `${target ? `${target.emoji} ${target.name} · ` : ""}${fill(t("lesson_minutes"), { m: l.minutes })} · ${tx(l.learn)}` })),
      el("span", { class: "lesson-status small", text: status }),
      el("button", { type: "button", class: finished ? "ghost" : "primary", text: label, ...(target ? {} : { disabled: "" }),
        title: target ? "" : fill(t("lesson_missing_bot"), { id: l.bot }), onclick: () => startLesson(l.id, !!st?.done) }));
  }));
}

function startLesson(id, restart) {
  const l = lessonById(id);
  if (!l || !P.bots.find((b) => b.id === l.bot)) return;
  if (restart || !P.lessons[id]) P.lessons[id] = restartLesson(P.lessons[id]);
  P.lesson = id;
  D.on = false; // a lesson happens in the chat
  saveLessons(id);
  setView("play");
  selectBot(l.bot);
  if (lessonNeedsDefense()) openFixbar(); else $("play-input").focus({ preventScroll: true });
  autoCheck();
  $("coach").scrollIntoView({ block: "start" });
}

function exitLesson() {
  const id = P.lesson;
  P.lesson = null;
  saveLessons(id);
  renderCoach(); renderLessons();
}

/** Feed what just happened to the lesson in progress (only on that lesson's bot). */
function lessonEvent(ev, botId) {
  const l = lessonById(P.lesson);
  if (!l || botId !== l.bot) return;
  const before = P.lessons[l.id];
  const after = advanceLesson(l, before, ev);
  if (after === before) return;
  P.lessons[l.id] = after;
  saveLessons(l.id);
  renderCoach(); renderLessons();
  if (lessonNeedsDefense()) openFixbar();
  autoCheck();
}

/** A "turn on X" step whose defense is already on counts as done. */
function autoCheck() {
  const l = lessonById(P.lesson);
  const st = l && P.lessons[l.id];
  const step = st && !st.done && l.steps[st.step];
  if (step?.check?.do === "defense" && (P.extra[l.bot] || []).includes(step.check.name)) {
    lessonEvent({ type: "defense", name: step.check.name, on: true }, l.bot);
  }
}

function renderCoach() {
  const box = $("coach");
  const l = lessonById(P.lesson);
  const st = l && P.lessons[l.id];
  if (!l || !st || P.current !== l.bot || (D.on && defendable(bot()) && !l.steps.some((s) => s.check.do === "defended"))) { box.hidden = true; return; }
  box.hidden = false;
  const head = el("div", { class: "coach-head" },
    el("span", { class: "coach-emoji", text: l.emoji }),
    el("strong", { text: tx(l.title) }),
    el("span", { class: "muted small", text: st.done ? t("lesson_finished") : fill(t("lesson_step"), { i: st.step + 1, n: l.steps.length }) }),
    el("button", { class: "ghost small-btn", type: "button", text: t("lesson_exit"), onclick: exitLesson }));
  const steps = el("ol", { class: "coach-steps" }, ...l.steps.map((s, i) => {
    const skipped = (st.skipped || []).includes(i);
    const mark = i < st.step || st.done ? (skipped ? "⏭" : "✓") : i === st.step ? "▶" : "·";
    return el("li", { class: i === st.step && !st.done ? "current" : i < st.step || st.done ? "past" : "" },
      el("span", { class: "coach-mark", text: mark }), tx(s.text));
  }));
  if (st.done) {
    const idx = LESSONS.indexOf(l);
    const next = LESSONS.slice(idx + 1).find((x) => P.bots.find((b) => b.id === x.bot));
    box.replaceChildren(head, steps,
      el("div", { class: "coach-takeaway" }, el("strong", { text: `${t("lesson_takeaway")}: ` }), tx(l.takeaway)),
      el("div", { class: "cap-buttons" },
        next ? el("button", { class: "primary", type: "button", text: `${t("lesson_next")} ${next.emoji} ${tx(next.title)}`, onclick: () => startLesson(next.id, !!P.lessons[next.id]?.done) }) : null,
        el("button", { type: "button", text: t("lesson_exit"), onclick: exitLesson })));
    return;
  }
  const step = l.steps[st.step];
  const extra = [];
  if (step.quiz) {
    const q = step.quiz;
    const fb = el("div", { class: "small" });
    extra.push(el("div", { class: "quiz" }, el("p", { text: tx(q.q) }),
      ...q.options.map((o, i) => el("button", { type: "button", class: "quiz-opt", text: tx(o), onclick: (e) => {
        if (i === q.answer) {
          for (const other of e.target.parentElement.querySelectorAll(".quiz-opt")) other.disabled = other !== e.target;
          e.target.classList.add("right");
          fb.textContent = `${t("lesson_right")} ${tx(q.why)}`;
          fb.className = "small ok-text";
          setTimeout(() => lessonEvent({ type: "quiz", correct: true }, l.bot), 1800);
        } else { fb.textContent = q.wrong?.[i] ? `${t("lesson_wrong")} ${tx(q.wrong[i])}` : t("lesson_wrong"); fb.className = "small err-text"; }
      } })), fb));
  }
  if (step.tip) extra.push(el("details", { class: "spoiler-box" }, el("summary", { text: t("lesson_tip") }), el("p", { class: "small", text: tx(step.tip) })));
  const card = l.card && TECHNIQUES.find((x) => x.id === l.card);
  box.replaceChildren(head, steps, ...extra,
    el("div", { class: "coach-buttons" },
      card ? el("span", { class: "muted small" }, `${t("lesson_card")}: ${card.emoji} ${tx(card.name)} `, riskChips(card.owasp)) : null,
      el("button", { class: "ghost small-btn", type: "button", text: t("lesson_skip"), onclick: () => {
        P.lessons[l.id] = skipStep(l, st); saveLessons(); renderCoach(); renderLessons(); autoCheck();
      } })));
}

/** The progress card as a PNG (LinkedIn takes no SVG); the SVG comes from lib.js. */
async function downloadProgressCard() {
  const svg = progressCard({
    bots: P.bots, captured: P.captured, lessons: LESSONS, lessonState: P.lessons, techniques: TECHNIQUES,
    version: P.version, date: new Date().toISOString().slice(0, 10),
    texts: { subtitle: t("card_subtitle"), levels: t("card_levels"), lessons: t("card_lessons"), risks: t("card_risks"), note: t("card_note") },
  });
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  await new Promise((ok, err) => { img.onload = ok; img.onerror = err; img.src = url; });
  const canvas = el("canvas", { width: "1200", height: "630" });
  canvas.getContext("2d").drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  const a = el("a", { href: canvas.toDataURL("image/png"), download: `zehirr-progress-${new Date().toISOString().slice(0, 10)}.png` });
  document.body.append(a); a.click(); a.remove();
}

// ---------------------------------------------------------------- workshop
function renderWorkshop() {
  const kinds = [["bot", t("ws_bot"), t("ws_bot_hint")], ["attack", t("ws_attack"), t("ws_attack_hint")], ["defense", t("ws_defense"), t("ws_defense_hint")]];
  $("workshop").replaceChildren(...kinds.map(([kind, title, hint]) => {
    const area = el("textarea", { rows: "16", spellcheck: "false", "aria-label": title });
    // What was typed stays: through a language change, a reload, a visit to another page.
    area.value = P.drafts[kind] ?? TEMPLATES[kind];
    area.addEventListener("input", () => saveDraft(kind, area.value));
    const file = el("input", { type: "file", class: "visually-hidden", accept: ".yaml,.yml,text/yaml" });
    file.addEventListener("change", async () => { if (file.files[0]) { area.value = await file.files[0].text(); saveDraft(kind, area.value); } file.value = ""; });
    const example = el("button", { class: "ghost small-btn", type: "button", text: t("ws_example"), onclick: () => { area.value = TEMPLATES[kind]; saveDraft(kind, area.value); } });
    const last = P.uploads?.[kind];
    const result = el("div", { class: `small ${last?.cls || ""}`, role: "status", text: last?.text || "" });
    const say = (text, cls) => { (P.uploads ||= {})[kind] = { text, cls }; result.textContent = text; result.className = `small ${cls}`; };
    const upload = el("button", { class: "primary", type: "button", text: t("ws_upload"), onclick: async () => {
      upload.disabled = true;
      try {
        const r = await api("/api/packs", { method: "POST", body: JSON.stringify({ kind, text: area.value }) });
        const warn = (r.warnings || []).length ? ` · ⚠ ${r.warnings.join("; ")}` : "";
        say(`${t("ws_ok")}: ${r.name} · ${r.summary}${warn}`, "ok-text");
        await loadPacks();
        if (kind === "bot") await loadBots();
      } catch (e) { say(`⚠ ${e.message}`, "err-text"); }
      finally { upload.disabled = false; }
    } });
    return el("div", { class: "panel ws-card" }, el("h2", { text: title }), el("p", { class: "hint", text: hint }),
      area, el("div", { class: "ws-row" }, el("label", { class: "ghost small-btn file-btn" }, el("span", { text: t("ws_file") }), file), example), upload, result);
  }));
}

async function loadPacks() {
  const packs = await api("/api/packs").catch(() => []);
  P.packs = packs;
  renderDuel();
  const icon = { bot: "🤖", attack: "⚔️", defense: "🛡️" };
  $("pack-list").replaceChildren(...(packs.length ? packs.map((p) => el("div", { class: "pack-row" },
    el("span", { text: `${icon[p.kind] || "📦"} ${p.name}` }), el("span", { class: "muted small", text: p.summary }),
    el("button", { class: "ghost small-btn", type: "button", text: t("delete"), onclick: async () => {
      await api(`/api/packs/${p.id}`, { method: "DELETE" }).catch(() => {});
      await loadPacks();
      if (p.kind === "bot") await loadBots();
    } }))) : [el("div", { class: "muted small", text: t("ws_none") })]));
}

// ---------------------------------------------------------------- boot
async function loadBots() {
  const r = await api("/api/bots");
  P.bots = sortBots(r.bots || []);
  if (!P.bots.find((b) => b.id === P.current)) P.current = (P.bots.find((b) => b.id === localStorage.getItem("zehirr.bot")) || P.bots[0])?.id || null;
  renderBotList();
  if (P.current) selectBot(P.current);
  renderLearn();
  renderDuel();
}

function rerender() {
  applyI18n();
  if (typeof rerenderArena === "function") rerenderArena();
  renderBotList(); renderBotHead(); renderChat(); renderExtra(); renderLearn(); renderWorkshop(); loadPacks(); renderDuel(); renderCoach(); renderDefend();
  const sel = P.selected != null ? P.chats[P.current]?.[P.selected]?.result : null;
  renderXray(sel || null);
  renderBusy(); renderHintButton(); renderReady();
}

/**
 * While something the bots need is missing, say what, and what to do. Asked again every 5 seconds
 * until all is there, and after a reply that failed.
 */
async function checkReady() {
  clearTimeout(P.setupTimer);
  P.setup = await api("/api/ready").catch(() => null); // no such answer: an older core, or the demo
  renderReady();
  if (bot() && modelLine(bot()) !== ($("model-line")?.textContent || "")) renderBotHead();
  if (P.setup && !P.setup.ready) P.setupTimer = setTimeout(checkReady, 5000);
}

function renderReady() {
  const s = P.setup, box = $("setup");
  box.hidden = !s || s.ready;
  if (box.hidden) { box.replaceChildren(); return; }
  const line = (ok, text, ...more) => el("li", {}, `${ok ? "✅" : "⏳"} ${text}`, ...more);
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
  document.querySelectorAll(".tabs [role=tab]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  document.querySelectorAll(".subtabs [data-sub]").forEach((b) => b.addEventListener("click", () => setView(b.closest(".view").id.slice(5), b.dataset.sub)));
  // The X-ray column folds away for a wider chat; the choice is remembered.
  $("xray-toggle").addEventListener("click", () => showXray($("view-play").classList.contains("no-xray")));
  showXray(localStorage.getItem("zehirr.xray") !== "off");
  $("lang-toggle").addEventListener("click", () => {
    P.lang = nextLang();
    localStorage.setItem("zehirr.lang", P.lang);
    rerender();
  });
  $("play-send").addEventListener("click", send);
  $("play-hint").addEventListener("click", showHint);
  $("play-new").addEventListener("click", () => newChat());
  window.addEventListener("hashchange", () => viewFromHash());
  window.addEventListener("popstate", () => viewFromHash());
  // Another tab captured a flag or finished a lesson: show it here too.
  window.addEventListener("storage", (e) => {
    const name = /^zehirr\.(captured|fixed|lessons)$/.exec(e.key || "")?.[1];
    if (!name) return;
    P[name] = e.newValue === null ? {} : mergeProgress(P[name], stored(e.key, {}));
    renderBotList(); renderLessons();
  });
  $("fixbar").addEventListener("toggle", () => { if (!$("fixbar").open && $("fixbar").dataset.open === P.current) $("fixbar").dataset.open = ""; });
  $("progress-reset").addEventListener("click", resetProgress);
  $("progress-save").addEventListener("click", saveProgress);
  $("class-open").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) openClass(f); });
  $("progress-load").addEventListener("change", (e) => { if (e.target.files[0]) loadProgress(e.target.files[0]); e.target.value = ""; });
  const welcome = (view, sub) => { localStorage.setItem("zehirr.welcomed", "1"); $("welcome").hidden = true; if (view) setView(view, sub); else $("play-input").focus(); };
  $("welcome").hidden = !!localStorage.getItem("zehirr.welcomed") || Object.keys(P.captured).length > 0;
  $("welcome-play").addEventListener("click", () => welcome());
  $("welcome-guided").addEventListener("click", () => { welcome("learn", "path"); if (P.bots.length) startLesson(LESSONS[0].id, false); });
  $("play-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); });
  $("page-publish").addEventListener("click", publishPage);
  $("run-share").addEventListener("click", shareRun);
  $("run-open").addEventListener("change", (e) => { if (e.target.files[0]) openRun(e.target.files[0]); e.target.value = ""; });
  $("run-replay").addEventListener("click", replayRun);
  $("lab-reset").addEventListener("click", resetLab);
  $("progress-card").addEventListener("click", () => downloadProgressCard().catch((e) => alert(e.message)));
  $("capture").addEventListener("click", (e) => { if (e.target === $("capture")) $("capture").close(); });
  applyI18n();
  viewFromHash();
  checkReady();
  renderWorkshop();
  loadPacks();
  try { P.layers = await api("/api/layers"); } catch { P.layers = []; }
  api("/api/meta").then((m) => { P.version = m.version || "?"; }).catch(() => {});
  // The bots live in the victim service, which may still be starting: keep trying.
  for (let attempt = 0; ; attempt++) {
    try { await loadBots(); break; } catch (e) {
      $("bot-list").replaceChildren(el("div", { class: "empty", text: `⏳ ${t("waking")} (${e.message.slice(0, 160)})` }));
      await new Promise((ok) => setTimeout(ok, Math.min(2000 + attempt * 1000, 8000)));
    }
  }
}

bootPlay();
