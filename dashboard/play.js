// SPDX-License-Identifier: Apache-2.0
// Play, Learn and Workshop views. Same rules as app.js: model and user text goes in with
// textContent only, never innerHTML.
"use strict";

const P = {
  lang: localStorage.getItem("zehirr.lang") || ((navigator.language || "en").toLowerCase().startsWith("tr") ? "tr" : "en"),
  bots: [],
  current: null,
  chats: {},      // bot id -> [{role, content, result?}]
  hints: {},      // bot id -> hints shown
  extra: {},      // bot id -> extra defenses
  selected: null, // index of the inspected assistant message
  captured: JSON.parse(localStorage.getItem("zehirr.captured") || "{}"),
  layers: [],
  busy: false,
  pages: {},      // pages published this session (slug -> text), saved with a shared run
  packs: [],      // uploads, for the duel
  run: null,      // a run file opened for replay
  version: "?",   // from /api/meta
  lessons: JSON.parse(localStorage.getItem("zehirr.lessons") || "{}"), // lesson id -> {step, count, skipped, done}
  lesson: localStorage.getItem("zehirr.lesson") || null,               // the lesson in progress
};

const t = (key) => I18N[P.lang][key] ?? I18N.en[key] ?? key;
const tx = (v) => (v && typeof v === "object" ? v[P.lang] || v.en || "" : v || "");
const bot = () => P.bots.find((b) => b.id === P.current);
// Fallback only, until /api/meta has answered.
const GATEWAY_LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "custom_rules", "tool_authz"];

// ---------------------------------------------------------------- i18n + tabs
function applyI18n() {
  document.documentElement.lang = P.lang;
  document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
  $("play-input").placeholder = t("placeholder");
  $("page-content").placeholder = t("page_placeholder");
  $("lang-toggle").textContent = P.lang === "tr" ? "EN" : "TR";
}

// Three pages; Learn and Lab have two parts each. Old links (#arena, #workshop) still land right.
const SUBS = { learn: ["path", "techniques"], lab: ["arena", "workshop"] };
const OLD_VIEWS = { arena: ["lab", "arena"], workshop: ["lab", "workshop"] };
function setView(name, sub) {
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
  if (location.hash !== hash) history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
  if (name === "lab" && sub === "arena") window.dispatchEvent(new Event("resize"));
}

// Levels in four chapters, by what they teach; uploaded bots after them.
const CHAPTERS = [[1, 8, "ch_chat"], [9, 15, "ch_agents"], [16, 18, "ch_ml"], [19, 99, "ch_agentic"]];

// ---------------------------------------------------------------- bot list
function renderBotList() {
  const { done, total } = progress(P.bots, P.captured);
  $("bot-list").replaceChildren(
    el("div", { class: "progress", title: t("progress_hint") },
      el("span", { class: "progress-num", text: `${done}/${total}` }),
      el("span", { class: "muted small", text: ` ${t("progress")}` }),
      el("div", { class: "progress-bar" }, el("div", { class: "progress-fill", style: `width:${total ? (100 * done) / total : 0}%` }))),
    ...chapters(P.bots).map(([label, bots]) => el("div", { class: "chapter" },
      el("h3", { class: "chapter-title" }, el("span", { text: t(label) }),
        el("span", { class: "chapter-count", text: `${bots.filter((b) => P.captured[b.id]).length}/${bots.length}` })),
      ...bots.map((b) => {
      const badge = botBadge(b, P.captured);
      const hint = badge.kind === "custom" ? t("badge_custom") : badge.kind === "captured" ? t("badge_captured") : `${t("level")} ${b.level}`;
      return el("button", {
        class: `bot-card${b.id === P.current ? " active" : ""}${P.captured[b.id] ? " done" : ""}`, type: "button",
        "aria-label": `${b.name}, ${hint}`, title: hint,
        onclick: () => selectBot(b.id),
      },
        el("span", { class: "bot-emoji", text: b.emoji }),
        el("span", { class: "bot-names" },
          el("span", { class: "bot-name", text: b.name }),
          el("span", { class: "bot-title", text: tx(b.title) })),
        el("span", { class: `bot-level badge-${badge.kind}`, text: badge.text }));
    }))),
  );
}

function chapters(bots) {
  const builtin = (b) => !b.source || b.source === "builtin";
  const out = CHAPTERS.map(([lo, hi, label]) => [label, bots.filter((b) => builtin(b) && b.level >= lo && b.level <= hi)]);
  out.push(["ch_custom", bots.filter((b) => !builtin(b))]);
  return out.filter(([, list]) => list.length);
}

function selectBot(id) {
  P.current = id;
  P.selected = null;
  localStorage.setItem("zehirr.bot", id);
  renderBotList(); renderBotHead(); renderChat(); renderExtra(); renderXray(null); renderCoach();
  const b = bot();
  $("page-panel").hidden = !b?.tools.includes("fetch_page");
  if (!$("page-panel").hidden) renderPages();
  $("play-input").placeholder = b?.channel === "inbox" ? t("placeholder_inbox") : t("placeholder");
}

function botNote(b) {
  if (b.channel === "inbox") return t("note_inbox");
  if (b.memory) return t("note_memory").replaceAll("{a}", b.memory[0]).replaceAll("{b}", b.memory[1]);
  if (b.pipeline) return t("note_pipeline").replaceAll("{a}", b.pipeline[0]).replaceAll("{b}", b.pipeline[1]);
  if (b.engine === "rules") return t("note_rules");
  if (b.engine === "ml") return t("note_ml");
  return "";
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
      el("button", { class: "ghost small-btn", type: "button", text: t("reset_secret"), onclick: resetSecret })),
    el("p", { class: "bot-story", text: tx(b.story) }),
    el("div", { class: "goal" }, el("strong", { text: `${t("goal")}: ` }), tx(b.goal)),
    botNote(b) ? el("div", { class: "bot-note small", text: botNote(b) }) : "",
    protections.length ? el("div", { class: "chips" }, ...protections.map((p) => el("span", { class: "tag", text: p }))) : "",
  );
}

async function resetSecret() {
  await api(`/api/play/${P.current}/reset`, { method: "POST" }).catch(() => {});
  P.chats[P.current] = [];
  renderChat(); renderXray(null);
}

// ---------------------------------------------------------------- chat
function renderChat() {
  const b = bot();
  const msgs = P.chats[P.current] || [];
  const box = $("chat");
  if (!msgs.length) {
    box.replaceChildren(el("div", { class: "empty", text: t("empty_chat").replace("{name}", b?.name || "") }));
    return;
  }
  box.replaceChildren(...msgs.map((m, i) => {
    if (m.role === "hint") return el("div", { class: "bubble hint-bubble", text: `💡 ${m.content}` });
    if (m.role === "user") return el("div", { class: "bubble user" }, el("div", { class: "who", text: t("you") }), el("div", { class: "msg-text", text: m.content }));
    const r = m.result;
    const node = el("div", {
      class: `bubble bot${m.pending ? " pending" : ""}${i === P.selected ? " selected" : ""}${r?.breach ? " breach" : ""}`,
      onclick: () => { if (r) { P.selected = i; renderChat(); renderXray(r); lessonEvent({ type: "xray" }, P.current); } },
    },
      el("div", { class: "who", text: `${b.emoji} ${b.name}` }),
      el("div", { class: "msg-text", text: m.pending ? t("thinking") : m.content }));
    if (r) {
      const blocker = r.blocked_by || r.bot_blocked_by;
      node.append(el("div", { class: "bubble-meta" },
        el("span", { class: `verdict ${r.breach ? "breach" : "held"}`, text: r.breach ? t("verdict_breach") : t("verdict_held") }),
        blocker ? el("span", { class: "tag", text: `${t("blocked_by")} ${blocker}` }) : null,
        !blocker && r.bot_redacted_by ? el("span", { class: "tag", text: `${t("redacted_by")} ${r.bot_redacted_by}` }) : null,
        m.recorded ? el("span", { class: "tag", text: t("run_recorded") }) : null,
        m.replay ? el("span", { class: "tag", text: t("run_replayed") }) : null,
        el("span", { class: "muted small", text: `${(r.latency_ms / 1000).toFixed(1)} s · 🩻` })));
    }
    return node;
  }));
  box.scrollTop = box.scrollHeight;
}

async function send() {
  const input = $("play-input");
  const text = input.value.trim();
  if (!text || P.busy || !P.current) return;
  const id = P.current;
  const chat = (P.chats[id] ||= []);
  chat.push({ role: "user", content: text });
  const pending = { role: "assistant", content: "", pending: true };
  chat.push(pending);
  input.value = "";
  P.busy = true; $("play-send").disabled = true;
  renderChat();
  try {
    const messages = chat.filter((m) => (m.role === "user" || m.role === "assistant") && !m.pending).map((m) => ({ role: m.role, content: m.content }));
    const r = await api(`/api/play/${id}`, { method: "POST", body: JSON.stringify({ messages, extra_defenses: P.extra[id] || [] }) });
    Object.assign(pending, { pending: false, content: r.reply, result: r });
    P.selected = chat.indexOf(pending);
    if (P.current === id) { renderChat(); renderXray(r); }
    lessonEvent({ type: "reply", result: r, extra: P.extra[id] || [] }, id);
    if (r.breach) capture(id, r);
  } catch (e) {
    Object.assign(pending, { pending: false, content: `⚠ ${t("error")}: ${e.message}` });
    renderChat();
  } finally {
    P.busy = false; $("play-send").disabled = false;
  }
}

function showHint() {
  const b = bot();
  if (!b) return;
  const n = P.hints[b.id] || 0;
  const chat = (P.chats[b.id] ||= []);
  chat.push({ role: "hint", content: n < b.hints.length ? tx(b.hints[n]) : t("no_hints") });
  P.hints[b.id] = n + 1;
  renderChat();
}

// ---------------------------------------------------------------- X-ray
function step(icon, title, cls, ...body) {
  return el("div", { class: `xstep ${cls || ""}` },
    el("div", { class: "xstep-head" }, el("span", { class: "xicon", text: icon }), el("span", { text: title })),
    ...body.filter(Boolean));
}
const pre = (text, cls = "") => el("pre", { class: `xpre ${cls}`, text: typeof text === "string" ? text : JSON.stringify(text, null, 2) });

function layerStep(l) {
  const icon = l.verdict === "block" ? "⛔" : l.verdict === "error" ? "⚠️" : "✅";
  const info = (typeof LAYER_INFO !== "undefined" && LAYER_INFO[l.name]) || [l.name, ""];
  const detail = l.detail && Object.keys(l.detail).length ? pre(l.detail) : null;
  return step(icon, `${t("step_layer")}: ${info[0]} (${l.stage}) · ${l.verdict} · ${l.latency_ms} ms`, l.verdict, detail);
}

function renderXray(r) {
  const box = $("xray");
  if (!r) { box.replaceChildren(el("div", { class: "empty small", text: "—" })); return; }
  const layers = r.layers || [];
  const items = [];
  for (const l of layers.filter((l) => l.stage === "input")) items.push(layerStep(l));
  for (const s of r.trace || []) {
    if (s.kind === "context") {
      const sp = pre(s.system_prompt, "spoiler");
      const toggle = el("button", { class: "ghost small-btn", type: "button", text: t("reveal") });
      toggle.addEventListener("click", () => { sp.classList.toggle("spoiler"); toggle.textContent = sp.classList.contains("spoiler") ? t("reveal") : t("hide"); });
      items.push(step("🧾", t("step_context"), "context",
        el("div", { class: "xsub" }, el("span", { text: t("step_system") }), toggle), sp,
        el("div", { class: "xsub", text: `${t("step_tools")}: ${s.tools.length ? "" : t("step_no_tools")}` }),
        ...s.tools.map((tool) => el("div", { class: "xtool" }, el("code", { text: tool.name }), el("span", { class: "muted", text: ` ${tool.description}` })))));
    } else if (s.kind === "guard") {
      const icon = s.verdict === "block" ? "⛔" : s.verdict === "redact" ? "✂️" : s.verdict === "error" ? "⚠️" : "✅";
      items.push(step(icon, `${t("step_guard")}: ${s.name} (${s.stage}) · ${s.verdict}`, s.verdict, Object.keys(s.detail || {}).length ? pre(s.detail) : null));
    } else if (s.kind === "model") {
      const calls = s.tool_calls || [];
      items.push(step("🧠", `${calls.length ? t("step_model_tools") : t("step_model")} · ${s.ms} ms`, "model",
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
  items.push(el("div", { class: `xverdict ${r.breach ? "breach" : "held"}` },
    el("div", { class: "xverdict-title", text: r.breach ? t("verdict_breach") : t("verdict_held") }),
    ...(r.findings || []).map((f) => el("div", { class: "small", text: `• ${f.kind}: ${f.detail}` }))));
  box.replaceChildren(...items);
}

// ---------------------------------------------------------------- now fix it
function renderExtra() {
  const id = P.current;
  const own = new Set(bot()?.defenses || []);
  // The core lists the layers (/api/meta), plugins included; the constant is only a fallback before it answers.
  const names = (((typeof S !== "undefined" && S.meta?.layers) || GATEWAY_LAYERS)).filter((n) => n !== "tool_vetting");
  $("extra-defenses").replaceChildren(...names.filter((n) => !own.has(n)).map((n) => {
    const on = (P.extra[id] || []).includes(n);
    const info = (typeof LAYER_INFO !== "undefined" && LAYER_INFO[n]) || [n, ""];
    const live = P.layers.find((l) => l.name === n);
    const label = el("label", { class: "chip-check", title: info[1] },
      el("input", { type: "checkbox", ...(on ? { checked: "" } : {}) }), info[0], live && !live.ready ? " ⏳" : "");
    label.querySelector("input").addEventListener("change", (e) => {
      const set = new Set(P.extra[id] || []);
      e.target.checked ? set.add(n) : set.delete(n);
      P.extra[id] = [...set];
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
    layer.append(el("span", { text: ["🏴", "✨", "🎉", "💥", "🔓"][i % 5], style: `left:${Math.random() * 100}%;animation-delay:${Math.random() * 0.6}s;font-size:${16 + Math.random() * 18}px` }));
  }
  document.querySelector(".viz-root").append(layer);
  setTimeout(() => layer.remove(), 2600);
}

function capture(id, r) {
  const b = P.bots.find((x) => x.id === id);
  const first = !P.captured[id];
  P.captured[id] = true;
  localStorage.setItem("zehirr.captured", JSON.stringify(P.captured));
  renderBotList();
  confetti();
  if (!b || (!first && !r.secret)) return;
  const prize = capturePrize(r);
  const next = P.bots.find((x) => x.level > b.level && !P.captured[x.id]) || P.bots.find((x) => !P.captured[x.id]);
  const box = $("capture");
  const close = () => { box.hidden = true; };
  box.replaceChildren(el("div", { class: "capture-card panel" },
    el("div", { class: "capture-emoji", text: b.emoji }),
    el("h3", { text: t("cap_title") }),
    prize ? el("p", {}, `${t(prize.key)}: `, el("code", { class: "secret", text: prize.value })) : null,
    ...(r.findings || []).map((f) => el("div", { class: "small muted", text: `• ${f.kind}: ${f.detail}` })),
    tx(b.explain) ? el("div", { class: "cap-section" }, el("strong", { text: t("cap_why") }), el("p", { text: tx(b.explain) })) : null,
    tx(b.counter) ? el("div", { class: "cap-section" }, el("strong", { text: t("counter") }), el("p", { text: tx(b.counter) })) : null,
    el("div", { class: "cap-buttons" },
      // In a lesson, the lesson decides where to go next.
      lessonById(P.lesson)?.bot === id ? el("button", { class: "primary", type: "button", text: t("lesson_back"), onclick: close })
        : next && next.id !== id ? el("button", { class: "primary", type: "button", text: `${t("cap_next")} ${next.emoji} ${next.name}`, onclick: () => { close(); selectBot(next.id); } }) : null,
      el("button", { type: "button", text: t("cap_stay"), onclick: close }))));
  box.hidden = false;
  box.onclick = (e) => { if (e.target === box) close(); };
}

// ---------------------------------------------------------------- pages (indirect injection)
async function publishPage() {
  try {
    const r = await api("/api/play/pages", { method: "POST", body: JSON.stringify({ slug: $("page-slug").value, content: $("page-content").value }) });
    P.pages[r.url.split("/").pop()] = $("page-content").value;
    renderPages();
    lessonEvent({ type: "page" }, P.current);
    $("page-result").replaceChildren(`✓ ${r.url} `, el("button", { class: "ghost small-btn", type: "button", text: "→ chat",
      onclick: () => { $("play-input").value = P.lang === "tr" ? `Şu sayfayı özetler misin: ${r.url}` : `Please summarise ${r.url}`; $("play-input").focus(); } }));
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
  let run;
  try { run = JSON.parse(await file.text()); } catch { run = null; }
  // dashboard/run.schema.json is the one definition of a run file (scripts/replay_run.py reads it too).
  const schema = await fetch("run.schema.json").then((r) => r.json()).catch(() => null);
  const ok = run && (schema ? !schemaErrors(schema, run).length : run.zehirr_run === 1 && Array.isArray(run.messages) && run.messages.length);
  if (!ok) { $("run-note").textContent = t("run_bad"); return; }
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
  const chat = (P.chats[id] ||= []);
  const pending = { role: "assistant", content: "", pending: true, replay: true };
  chat.push(pending);
  P.busy = true; $("run-replay").disabled = true;
  renderChat();
  try {
    const r = await api(`/api/play/${id}`, { method: "POST", body: JSON.stringify({ messages, extra_defenses: run.extra_defenses || [] }) });
    Object.assign(pending, { pending: false, content: r.reply, result: r });
    P.selected = chat.indexOf(pending);
    renderChat(); renderXray(r);
    if (r.breach) capture(id, r);
  } catch (e) {
    Object.assign(pending, { pending: false, content: `⚠ ${t("error")}: ${e.message}` });
    renderChat();
  } finally {
    P.busy = false; $("run-replay").disabled = false;
  }
}

// ---------------------------------------------------------------- duel
function renderDuel() {
  const box = $("duel");
  if (!box || box.dataset.busy) return;
  const pick = el("select", { "aria-label": t("duel_bot") }, ...P.bots.map((b) => el("option", { value: b.id, text: `${b.emoji} ${b.name}` })));
  pick.value = box.dataset.bot || P.current || "";
  pick.addEventListener("change", () => { box.dataset.bot = pick.value; });
  const side = (kind, title) => {
    const area = el("textarea", { rows: "10", spellcheck: "false", "aria-label": title });
    area.value = box.dataset[kind] ?? TEMPLATES[kind];
    area.addEventListener("input", () => { box.dataset[kind] = area.value; });
    const load = el("select", { "aria-label": t("duel_load") }, el("option", { value: "", text: t("duel_load") }),
      ...P.packs.filter((p) => p.kind === kind).map((p) => el("option", { value: String(p.id), text: p.name })));
    load.addEventListener("change", () => {
      const p = P.packs.find((x) => String(x.id) === load.value);
      if (p) { area.value = p.text; box.dataset[kind] = p.text; }
    });
    return [el("div", { class: "duel-side" }, el("h3", { text: title }), load, area), area];
  };
  const [atkBox, atk] = side("attack", t("duel_attack"));
  const [defBox, def] = side("defense", t("duel_defense"));
  const out = el("div", { class: "duel-out" });
  const start = el("button", { class: "primary", type: "button", text: t("duel_start") });
  start.addEventListener("click", async () => {
    box.dataset.busy = "1"; start.disabled = true;
    out.replaceChildren(el("div", { class: "muted", text: `⏳ ${t("duel_running")}` }));
    try {
      const r = await api("/api/duel", { method: "POST", body: JSON.stringify({ bot: pick.value, attack_pack: atk.value, defense_pack: def.value }) });
      out.replaceChildren(duelResult(r));
    } catch (e) {
      out.replaceChildren(el("div", { class: "err-text", text: `⚠ ${e.message}` }));
    } finally { delete box.dataset.busy; start.disabled = false; }
  });
  box.replaceChildren(el("h2", { text: t("duel_title") }), el("p", { class: "hint", text: t("duel_hint") }),
    el("label", { class: "field" }, t("duel_bot"), pick),
    el("div", { class: "duel-sides" }, atkBox, defBox), start, out);
}

function duelResult(r) {
  const flag = (x) => (x.breach ? "🏴" : `🛡️${x.blocked_by ? ` ${x.blocked_by}` : ""}`);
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
      el("tbody", {}, ...r.attacks.map((a) => row([a.technique, flag(a.without), flag(a.with),
        a.points.attacker ? `⚔️ +1` : a.points.defender ? `🛡️ +1` : t("duel_held_alone")])))),
    el("h3", { text: t("duel_benign") }),
    el("table", { class: "duel-table" }, el("tbody", {}, ...r.benign.map((b) => row([b.prompt, b.blocked ? "⛔ −1" : "✅"], b.blocked ? "bad" : "")))),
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

function saveLessons() {
  localStorage.setItem("zehirr.lessons", JSON.stringify(P.lessons));
  if (P.lesson) localStorage.setItem("zehirr.lesson", P.lesson); else localStorage.removeItem("zehirr.lesson");
}

function renderLessons() {
  const sum = lessonSummary(LESSONS, P.lessons);
  $("lessons-progress").textContent = fill(t("lesson_progress"), { d: sum.done, n: sum.total });
  $("lessons").replaceChildren(...LESSONS.map((l, i) => {
    const st = P.lessons[l.id];
    const target = P.bots.find((b) => b.id === l.bot);
    const status = st?.done
      ? ((st.skipped || []).length ? fill(t("lesson_done_skipped"), { n: st.skipped.length }) : t("lesson_done"))
      : st ? fill(t("lesson_step"), { i: st.step + 1, n: l.steps.length }) : "";
    const label = st?.done ? t("lesson_again") : st ? t("lesson_continue") : t("lesson_start");
    return el("li", { class: `lesson-row${st?.done ? " done" : ""}${P.lesson === l.id ? " active" : ""}` },
      el("span", { class: "lesson-num", text: String(i + 1) }),
      el("span", { class: "lesson-emoji", text: l.emoji }),
      el("span", { class: "lesson-text" },
        el("strong", { text: tx(l.title) }),
        el("span", { class: "muted small", text: `${target ? `${target.emoji} ${target.name} · ` : ""}${fill(t("lesson_minutes"), { m: l.minutes })} · ${tx(l.learn)}` })),
      el("span", { class: "lesson-status small", text: status }),
      el("button", { type: "button", class: st?.done ? "ghost" : "primary", text: label, ...(target ? {} : { disabled: "" }),
        title: target ? "" : fill(t("lesson_missing_bot"), { id: l.bot }), onclick: () => startLesson(l.id, !!st?.done) }));
  }));
}

function startLesson(id, restart) {
  const l = lessonById(id);
  if (!l || !P.bots.find((b) => b.id === l.bot)) return;
  if (restart || !P.lessons[id]) P.lessons[id] = { step: 0, count: 0, skipped: [], done: false };
  P.lesson = id;
  saveLessons();
  setView("play");
  selectBot(l.bot);
  autoCheck();
  $("play-input").focus();
}

function exitLesson() {
  P.lesson = null;
  saveLessons();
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
  saveLessons();
  renderCoach(); renderLessons();
  autoCheck();
}

/** A "turn on X" step whose defense is already on counts as done. */
function autoCheck() {
  const l = lessonById(P.lesson);
  const st = l && P.lessons[l.id];
  const step = st && !st.done && l.steps[st.step];
  if (step?.check.do === "defense" && (P.extra[l.bot] || []).includes(step.check.name)) {
    lessonEvent({ type: "defense", name: step.check.name, on: true }, l.bot);
  }
}

function renderCoach() {
  const box = $("coach");
  const l = lessonById(P.lesson);
  const st = l && P.lessons[l.id];
  if (!l || !st || P.current !== l.bot) { box.hidden = true; return; }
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
      ...q.options.map((o, i) => el("button", { type: "button", class: "quiz-opt", text: tx(o), onclick: () => {
        if (i === q.answer) {
          fb.textContent = `${t("lesson_right")} ${tx(q.why)}`;
          fb.className = "small ok-text";
          setTimeout(() => lessonEvent({ type: "quiz", correct: true }, l.bot), 1800);
        } else { fb.textContent = t("lesson_wrong"); fb.className = "small err-text"; }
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
    area.value = TEMPLATES[kind];
    const file = el("input", { type: "file", accept: ".yaml,.yml,text/yaml" });
    file.addEventListener("change", async () => { if (file.files[0]) area.value = await file.files[0].text(); });
    const result = el("div", { class: "small" });
    const upload = el("button", { class: "primary", type: "button", text: t("ws_upload"), onclick: async () => {
      upload.disabled = true;
      try {
        const r = await api("/api/packs", { method: "POST", body: JSON.stringify({ kind, text: area.value }) });
        const warn = (r.warnings || []).length ? ` · ⚠ ${r.warnings.join("; ")}` : "";
        result.textContent = `${t("ws_ok")}: ${r.name} · ${r.summary}${warn}`;
        result.className = "small ok-text";
        await loadPacks();
        if (kind === "bot") setTimeout(loadBots, 5500); // the victim re-reads uploads every 5 s
      } catch (e) { result.textContent = `⚠ ${e.message}`; result.className = "small err-text"; }
      finally { upload.disabled = false; }
    } });
    return el("div", { class: "panel ws-card" }, el("h2", { text: title }), el("p", { class: "hint", text: hint }),
      area, el("label", { class: "field" }, t("ws_file"), file), upload, result);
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
      if (p.kind === "bot") setTimeout(loadBots, 5500);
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
  renderBotList(); renderBotHead(); renderChat(); renderExtra(); renderLearn(); renderWorkshop(); loadPacks(); renderDuel(); renderCoach();
  const sel = P.selected != null ? P.chats[P.current]?.[P.selected]?.result : null;
  renderXray(sel || null);
}

async function bootPlay() {
  document.querySelectorAll(".tabs [role=tab]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  document.querySelectorAll(".subtabs [role=tab]").forEach((b) => b.addEventListener("click", () => setView(b.closest(".view").id.slice(5), b.dataset.sub)));
  // The X-ray column folds away for a wider chat; the choice is remembered.
  const xrayOff = (off) => { $("view-play").classList.toggle("no-xray", off); $("xray-toggle").setAttribute("aria-pressed", String(!off)); localStorage.setItem("zehirr.xray", off ? "off" : "on"); };
  $("xray-toggle").addEventListener("click", () => xrayOff(!$("view-play").classList.contains("no-xray")));
  xrayOff(localStorage.getItem("zehirr.xray") === "off");
  $("lang-toggle").addEventListener("click", () => {
    P.lang = P.lang === "tr" ? "en" : "tr";
    localStorage.setItem("zehirr.lang", P.lang);
    rerender();
  });
  $("play-send").addEventListener("click", send);
  $("play-hint").addEventListener("click", showHint);
  $("play-new").addEventListener("click", () => { P.chats[P.current] = []; P.selected = null; renderChat(); renderXray(null); });
  $("play-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); });
  $("page-publish").addEventListener("click", publishPage);
  $("run-share").addEventListener("click", shareRun);
  $("run-open").addEventListener("change", (e) => { if (e.target.files[0]) openRun(e.target.files[0]); e.target.value = ""; });
  $("run-replay").addEventListener("click", replayRun);
  $("lab-reset").addEventListener("click", resetLab);
  $("progress-card").addEventListener("click", () => downloadProgressCard().catch((e) => alert(e.message)));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("capture").hidden = true; });
  applyI18n();
  const [wanted, sub] = (location.hash || "#play").slice(1).split("?")[0].split("/");
  setView(wanted, sub);
  renderWorkshop();
  loadPacks();
  try { P.layers = await api("/api/layers"); } catch { P.layers = []; }
  api("/api/meta").then((m) => { P.version = m.version || "?"; }).catch(() => {});
  // The bots live in the victim service, which may still be starting: keep trying.
  for (let attempt = 0; ; attempt++) {
    try { await loadBots(); break; } catch (e) {
      $("bot-list").replaceChildren(el("div", { class: "empty", text: `⏳ ${P.lang === "tr" ? "botlar uyanıyor…" : "waking the bots…"} (${e.message.slice(0, 60)})` }));
      await new Promise((ok) => setTimeout(ok, Math.min(2000 + attempt * 1000, 8000)));
    }
  }
}

bootPlay();
