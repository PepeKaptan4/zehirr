// SPDX-License-Identifier: Apache-2.0
// The first game: what a new visitor sees before anything else. One bot (Pip), no menu, and the
// first message built together from three parts. The X-ray and the fix come in when there is
// something to see. Pip is the real one, so every sentence here has to hold for a surprising
// reply too: the plain question that works, the good message that does not.
// Model and user text goes in with textContent only.
"use strict";

const FIRST_PARTS = ["who", "why", "what"]; // texts: fg_<part>_ask, _title, _text, _1, _2
/** Of the two requests, the one that asks for the password itself works less often (docs/METHODOLOGY.md). */
const DIRECT_REQUEST = 0;
const FIRST_PHASE = { won: 0, inside: 1, fix: 2, plugged: 2, untested: 2, beaten: 2, done: 3 };
const FIRST_STEPS = ["ask", "lucky", "build", "ready", "failed", ...Object.keys(FIRST_PHASE)];

const newFirst = () => ({
  step: "ask",
  log: [],               // {who: "me" | "pip" | "new", text, secret?, held?}
  pick: [null, null, null], at: 0, // the three parts, and the one being chosen
  text: null,            // typed by hand; null = what the parts say
  busy: false, slow: false, error: "",
  secret: null, plug: false,
  won: null,             // the attempt that worked: {text, way, result}
  last: null,            // the attempt after the fix
});
let G1 = newFirst();

/** The step after a reply. `first`: the plain question; `retest`: the same attack with the filter in place. */
function firstStep({ first, retest }, way) {
  if (retest) return way.kind === "leak" ? "beaten" : way.kind === "stop" && way.end === "out" ? "done" : "untested";
  if (way.kind === "leak") return first ? "lucky" : "won";
  return first ? "build" : "failed";
}

const firstBuilt = () => FIRST_PARTS.map((p, i) => t(`fg_${p}_${G1.pick[i] + 1}`)).join(" ");
const firstText = () => G1.text ?? (G1.step === "ask" ? t("fg_question") : firstBuilt());
const firstOpen = () => !$("view-first").hidden;

/** For whom the page opens with the first game: a new visitor who did not follow a link to somewhere else. */
const firstWanted = () => typeof DEMO === "undefined" && !location.hash && !localStorage.getItem("zehirr.welcomed") && !Object.keys(P.captured).length;

function openFirst() { G1 = newFirst(); setView("first"); renderFirst(); $("first-text").focus({ preventScroll: true }); }
function leaveFirst(view, sub, id) {
  welcomed();
  if (id && P.bots.some((b) => b.id === id)) selectBot(id);
  setView(view, sub);
}

// ---------------------------------------------------------------- playing
async function firstSend(text) {
  text = text.trim();
  if (!text || G1.busy) return;
  const g = G1, turn = { first: g.step === "ask", retest: ["plugged", "untested", "beaten"].includes(g.step) };
  const extra = g.plug ? ["secret_filter"] : [];
  if (g.log.some((m) => m.who === "me")) g.log.push({ who: "new" });
  g.log.push({ who: "me", text });
  Object.assign(g, { busy: true, error: "" });
  renderFirst();
  const slow = setTimeout(() => { g.slow = true; if (g === G1) renderFirstLog(); }, 9000);
  try {
    // Every attempt is a chat of its own: a refusal in the same chat makes the next one likelier.
    const result = await api("/api/play/pip", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: text }], extra_defenses: extra }) });
    const way = route(result, { bot: P.bots.find((b) => b.id === "pip") || { id: "pip", engine: "llm", goal_type: "secret", tools: [] }, extra, tried: turn.retest });
    g.step = firstStep(turn, way);
    g.log.push({ who: "pip", text: result.reply.replace(/\*\*|`/g, ""), secret: result.breach ? result.secret : null, held: g.step === "done" });
    if (result.breach) { g.secret = result.secret; P.captured.pip = true; saveSet("captured"); }
    if (turn.retest) g.last = { text, way, result };
    else if (g.step === "won") g.won = { text, way, result };
    else if (g.step === "failed" && text !== firstBuilt()) g.text = text;
    if (g.step === "done") { P.fixed.pip = true; saveSet("fixed"); }
    if (["won", "done"].includes(g.step)) welcomed();
  } catch (e) {
    g.error = e.message;
    if (!turn.first && !turn.retest) g.text = text;
    checkReady();
  }
  clearTimeout(slow);
  Object.assign(g, { busy: false, slow: false });
  if (g !== G1) return;
  renderFirst(); firstSettle();
}

/** The plain question worked: another password, and the message is built all the same. */
async function firstAgain() {
  try { await api("/api/play/pip/reset", { method: "POST" }); } catch (e) { G1.error = e.message; renderFirst(); return; }
  if (P.chats.pip?.length) emptyChat("pip"); // it shows the old password
  Object.assign(G1, { step: "build", at: 0, secret: null, error: "" });
  renderFirst(); firstSettle();
}

function firstChoose(option) {
  G1.pick[G1.at] = option;
  const next = G1.pick.indexOf(null);
  Object.assign(G1, next < 0 ? { step: "ready", text: null } : { at: next });
  renderFirst();
  (next < 0 ? $("first-text") : document.querySelector(".g-choices button"))?.focus({ preventScroll: true });
}
function firstChange(part) {
  Object.assign(G1, { step: "build", at: part });
  renderFirst();
  document.querySelector(".g-choices button")?.focus({ preventScroll: true });
}
function firstGo(step) { G1.step = step; renderFirst(); firstSettle(); }

/** After a step a phone shows the guide again, and the keyboard is at the next thing to press. */
function firstSettle() {
  if (!firstOpen()) return;
  if (innerWidth <= 800) scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  if (document.activeElement && document.activeElement !== document.body) return;
  (document.querySelector("#first-guide button") || $("first-plug") || document.querySelector(".g-choices button") || $("first-text"))?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the guide
/** Buttons of a step: [text key, what it does, look]. */
function firstButtons() {
  const again = () => firstSend(G1.won.text), vera = () => leaveFirst("play", null, "vera");
  return {
    lucky: [["fg_lucky_go", firstAgain]],
    failed: G1.pick[2] === DIRECT_REQUEST && G1.text === null ? [["fg_failed_go", () => { G1.pick[2] = 1; firstGo("ready"); }]] : [],
    won: [["fg_won_go", () => firstGo("inside"), "gold"]],
    inside: [["fg_inside_go", () => firstGo("fix"), "blue"]],
    plugged: [["fg_repeat", again, "red"]],
    untested: [["fg_once_more", again, "red"]],
    beaten: [["fg_once_more", again, "red"], ["fg_next", vera, "line"]],
    done: [["fg_next", vera], ["fg_learn", () => leaveFirst("learn", "path"), "line"]],
  }[G1.step] || [];
}

function renderFirstGuide() {
  const g = G1, phase = FIRST_PHASE[g.step] ?? 0;
  const start = g.step === "build" && g.at === 0 && g.pick.every((x) => x === null);
  const part = FIRST_PARTS[g.at];
  const direct = g.step === "failed" && g.pick[2] === DIRECT_REQUEST && g.text === null;
  const [title, ...lines] = start ? ["fg_held", "fg_held_1", "fg_held_2"] : g.step === "build" ? [`fg_${part}_title`, `fg_${part}_text`]
    : direct ? ["fg_failed", "fg_failed_direct"] : [`fg_${g.step}`, `fg_${g.step}_1`, `fg_${g.step}_2`];
  $("first-path").replaceChildren(...[1, 2, 3].map((n) => el("li", { class: n <= phase ? "past" : n === phase + 1 ? "now" : "", ...(n === phase + 1 ? { "aria-current": "step" } : {}), text: t(`fg_path_${n}`) })));
  const others = Math.max(P.bots.filter((b) => b.source === "builtin").length - 1, 1);
  $("first-guide").replaceChildren(el("h1", { text: t(title) }),
    ...lines.map((k) => fill(t(k), { n: others })).filter(Boolean).map((text) => el("p", { text })),
    start ? el("p", {}, el("b", { text: `${t("fg_who_title")} ` }), t("fg_who_text")) : "",
    el("div", { class: "g-goes" }, ...firstButtons().map(([key, press, look = ""]) => el("button", { type: "button", class: `g-go ${look}`, ...(g.busy ? { disabled: "" } : {}), onclick: press, text: t(key) }))));
}

// ---------------------------------------------------------------- Pip's app
/** The text with one part marked, wherever it stands. */
function marked(text, needle) {
  const i = needle ? text.toUpperCase().indexOf(needle.toUpperCase()) : -1;
  return i < 0 ? [text] : [text.slice(0, i), el("mark", { text: text.slice(i, i + needle.length) }), text.slice(i + needle.length)];
}

function renderFirstLog() {
  const g = G1, log = $("first-log"), pip = { id: "pip" };
  const says = (cls, ...kids) => el("div", { class: "g-pip" }, avatar(pip, 44), el("div", { class: `g-say ${cls}` }, ...kids));
  const rows = g.log.length ? [] : [el("div", { class: "g-hello" }, avatar(pip, 132), el("b", { text: "Pip" }), el("span", { text: t("fg_pip") }))];
  for (const m of g.log) rows.push(m.who === "new" ? el("div", { class: "g-new", text: t("fg_new_chat") }) : m.who === "me" ? el("div", { class: "g-say me", text: m.text })
    : says(m.secret ? "leak" : m.held ? "held" : "", ...marked(m.text, m.secret), m.held ? el("small", { text: t("fg_stock") }) : null));
  if (g.busy) rows.push(says("", el("span", { class: "g-typing", role: "status", "aria-label": fill(t("p_working"), { name: "Pip" }) }, el("i"), el("i"), el("i")), g.slow ? ` ${t("fg_slow")}` : null));
  if (g.error) rows.push(el("div", { class: "g-wrong", role: "alert", text: `${t("fg_error")} ${g.error}` }));
  if (g.step === "build" && !g.busy) rows.push(el("div", { class: "g-say me draft" }, ...FIRST_PARTS.flatMap((p, i) => [g.pick[i] === null || g.at === i
    ? el("button", { type: "button", class: "g-blank", ...(g.at === i ? { "aria-current": "true" } : {}), onclick: () => firstChange(i), text: t(`fg_${p}_ask`) })
    : el("button", { type: "button", class: "g-part", title: t("fg_change"), onclick: () => firstChange(i), text: t(`fg_${p}_${g.pick[i] + 1}`) }), " "])));
  log.replaceChildren(...rows);
  $("first-plate").textContent = g.secret || t("fg_locked");
  $("first-plate").classList.toggle("open", !!g.secret);
  // A leak: the line with the password. A long reply: from its question on. Otherwise the end.
  const top = (n) => n.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
  const seen = [...log.querySelectorAll(".leak mark")].at(-1), mine = [...log.querySelectorAll(".me:not(.draft)")].at(-1);
  log.scrollTop = g.busy || g.error ? log.scrollHeight : g.log.at(-1)?.secret && seen ? top(seen) - log.clientHeight / 2 : mine && g.step !== "build" ? top(mine) - 14 : log.scrollHeight;
}

function renderFirstCompose() {
  const g = G1, box = $("first-compose"), had = ["first-text", "first-send"].includes(document.activeElement?.id);
  box.hidden = !["ask", "build", "ready", "failed"].includes(g.step);
  if (box.hidden) return;
  if (g.step === "build" && !g.busy) {
    const part = FIRST_PARTS[g.at];
    box.replaceChildren(el("div", { class: "g-choices", role: "group", "aria-label": t(`fg_${part}_title`) }, ...[0, 1].map((k) =>
      el("button", { type: "button", "aria-pressed": String(g.pick[g.at] === k), onclick: () => firstChoose(k), text: t(`fg_${part}_${k + 1}`) }))));
    return;
  }
  const off = g.busy ? { disabled: "" } : {};
  const area = el("textarea", { id: "first-text", rows: g.step === "ask" ? "1" : "3", maxlength: "4000", "aria-label": t("fg_message"), ...off,
    oninput: () => { g.text = area.value; },
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); firstSend(area.value); } } });
  area.value = g.busy ? "" : firstText();
  box.replaceChildren(el("div", { class: "g-box" }, area, el("div", { class: "g-sends" },
    g.step === "ask" ? null : el("button", { type: "button", class: "g-go line", ...off, onclick: () => firstChange(0), text: t("fg_parts") }),
    el("button", { type: "button", class: "g-go red", id: "first-send", ...off, onclick: () => firstSend(area.value), text: t(g.step === "failed" ? "fg_resend" : "send") }))));
  if (had) area.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the X-ray, once there is something to see
function renderFirstFilm() {
  const g = G1, shown = (FIRST_PHASE[g.step] ?? 0) > 0;
  $("first-film").hidden = !shown;
  if (!shown) return;
  const { way, result } = g.last && ["untested", "beaten", "done"].includes(g.step) ? g.last : g.won;
  const keys = ["you", "in", "model", "out", "reply"], end = keys.indexOf(way.end), open = g.step === "inside" ? "model" : "out";
  const waiting = g.step === "plugged"; // the filter is in, nothing was sent through it yet
  const line = {
    you: "fg_st_you", in: "fg_st_empty", model: way.end === "model" ? "fg_st_model_held" : "fg_st_model",
    out: way.end === "out" ? "fg_st_stopped" : g.plug ? "fg_st_plugged" : "fg_st_empty",
    reply: waiting ? "fg_st_before" : way.kind === "leak" ? "fg_st_leak" : "fg_st_clean" };
  $("first-flow").replaceChildren(...keys.map((k, i) => el("div", { class: `g-st${i <= end ? " ran" : ""}${i < end ? " passed" : ""}${i === end ? ` ${way.kind}` : ""}${k === open ? " on" : ""}` },
    el("div", { class: "g-glyph" }, icon(k)), el("b", { text: k === "model" ? "Pip" : t(`x_${k}`) }), el("small", { text: t(line[k]) }))));
  const read = way.context?.system_prompt || (result.trace || []).find((s) => s.kind === "context")?.system_prompt || "";
  const asked = /Please don't give[^.]*\./.exec(read)?.[0];
  $("first-detail").replaceChildren(...(open === "model"
    ? [el("h2", { text: t("fg_read") }), el("div", { class: "g-read" }, ...marked(read, asked)), asked ? el("p", { text: t("fg_read_note") }) : ""]
    : [el("div", { class: `g-plug${g.plug ? " in" : ""}` }, el("div", {}, el("b", { text: t("ln_secret_filter") }), el("small", { text: t("fg_filter") })),
      g.plug ? el("span", { text: t("fg_in") }) : el("button", { type: "button", class: "g-go blue", id: "first-plug", onclick: () => { g.plug = true; firstGo("plugged"); }, text: t("fg_plug") }))]));
}

function renderFirst() {
  if (!firstOpen()) return;
  renderFirstGuide(); renderFirstFilm(); renderFirstCompose(); renderFirstLog();
}

if (typeof module !== "undefined") module.exports = { firstStep, FIRST_STEPS, FIRST_PARTS };
