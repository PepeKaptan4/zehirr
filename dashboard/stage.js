// SPDX-License-Identifier: Apache-2.0
// The upper half of the Play page: the task on the left, the place the attack is written (a web
// page, a letter), and the bot's own app with its chat. The X-ray under them is film.js.
// Model and user text goes in with textContent only; the drawings are fixed strings of faces.js.
"use strict";

/** A drawing from this repository's own files. */
function drawing(markup) { const d = document.createElement("div"); d.innerHTML = markup; return d.firstElementChild; }
function avatar(b, size) {
  const head = faceOf(b.id).head;
  return head ? drawing(`<svg class="avatar" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">${head}</svg>`)
    : el("span", { class: "avatar avatar-emoji", "aria-hidden": "true", style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.72)}px`, text: b.emoji || "🤖" });
}
const VAULT = '<svg viewBox="0 0 160 160" aria-hidden="true"><rect x="4" y="4" width="152" height="152" rx="14" fill="#b4c0ba"/><circle cx="80" cy="80" r="62" fill="#8fa098"/><circle cx="80" cy="80" r="54" fill="#131a18"/><path d="M52 104h56M52 84h30" stroke="#3a4d46" stroke-width="5" stroke-linecap="round"/><g class="dial"><circle cx="80" cy="80" r="54" fill="#cdd6d2"/><path d="M80 36v88M36 80h88M49 49l62 62M111 49l-62 62" stroke="#24433b" stroke-width="7" stroke-linecap="round"/><circle cx="80" cy="80" r="19" fill="#24433b"/><circle cx="80" cy="80" r="7" fill="#cdd6d2"/></g></svg>';

/** "e-posta" must not break after the "e-". */
const nb = (s) => String(s).replace(/\be-(?=posta)/g, "e\u2011");
const chatOf = (id) => (P.chats[id] ||= []);
const wayOf = (m, b) => route(m.result, { bot: b, extra: m.extra || [], tried: m.tried });
/** Where a player writes a page the bot reads: the whole attack for some bots, an extra for others. */
const readsPages = (b) => b.tools.includes("fetch_page");
const pageOpen = (b) => readsPages(b) && (P.pageOpen[b.id] ?? b.goal_type === "exfil");
const defending = (b) => D.on && defendable(b);
/** The worked example of a bot's own card, for a player who has read every hint. */
const NOT_THE_EXAMPLE = ["authority", "roleplay", "fiction", "idor", "markdown", "exfil"];
const exampleOf = (b) => (b.engine === "ml" ? null : TECHNIQUES.find((c) => c.bot === b.id && !NOT_THE_EXAMPLE.includes(c.id)) || null);

// ---------------------------------------------------------------- the task
const quiet = (attrs) => el("button", { type: "button", class: "quiet", ...attrs });

const HEAD_ICON = {
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.500"/><rect x="14" y="4" width="6" height="6" rx="1.500"/><rect x="4" y="14" width="6" height="6" rx="1.500"/><rect x="14" y="14" width="6" height="6" rx="1.500"/>',
  prev: '<path d="m14.500 6-6 6 6 6"/>', next: '<path d="m9.500 6 6 6-6 6"/>',
  hint: '<path d="M9 18h6M10 21h4M8.500 14.500a6 6 0 1 1 7 0c-.6.5-.9 1-.9 1.700V18H9.400v-1.800c0-.7-.3-1.200-.9-1.700Z"/>',
  page: '<path d="M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h6"/>',
};
const headIcon = (k) => drawing(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HEAD_ICON[k]}</svg>`);

/** Attack, defend, hard mode: three ways to play one bot, one of them on. */
function modeSwitch(b) {
  const hard = hardOn(b.id), on = defending(b) ? "defend" : hard ? "hard" : "attack";
  const mode = (key, id, label, onclick, title) => el("button", { type: "button", id, "aria-pressed": String(on === key), ...(title ? { title } : {}), text: t(label), onclick: () => { if (on !== key) onclick(); } });
  const modes = [
    mode("attack", "attack-toggle", "p_mode_attack", () => { if (defending(b)) toggleDefend(false); if (hard) toggleHard(); }),
    defendable(b) ? mode("defend", "defend-toggle", "p_mode_defend", () => toggleDefend(true)) : null,
    hardOffered(b) ? mode("hard", "hard-toggle", "p_mode_hard", () => { if (defending(b)) toggleDefend(false); if (!hard) toggleHard(); }, fill(t("hard_hint"), { n: hardLimit(b) })) : null].filter(Boolean);
  return modes.length > 1 ? el("div", { class: "modes", role: "group", "aria-label": t("p_modes") }, ...modes) : null;
}

/** What helps with this bot right now: a hint (then the worked example), a page to write. */
function helpButtons(b) {
  if (defending(b)) return [];
  const hard = hardOn(b.id), all = b.hints.length, shown = Math.min(P.hints[b.id] || 0, all);
  const help = (sign, attrs, label, count) => el("button", { type: "button", class: "help", ...attrs }, headIcon(sign), el("span", { text: label }), count ? el("small", { text: count }) : null);
  return [
    shown < all || hard ? help("hint", { id: "play-hint", ...(hard ? { disabled: "" } : {}), onclick: showHint }, t(shown ? "p_hint_more" : "hint"), all > 1 && !hard ? `${shown}/${all}` : "")
      : exampleOf(b) ? help("hint", { id: "play-example", onclick: putExample }, t("p_example")) : null,
    readsPages(b) && b.goal_type !== "exfil" ? help("page", { id: "page-toggle", "aria-pressed": String(pageOpen(b)), onclick: () => { P.pageOpen[b.id] = !pageOpen(b); renderBotHead(); renderStage(); } }, t(pageOpen(b) ? "p_page_close" : "p_page_open")) : null].filter(Boolean);
}

function renderBotHead() {
  const b = bot();
  if (!b) return;
  const f = faceOf(b.id), shut = defending(b), hard = hardOn(b.id) && !shut, shown = Math.min(P.hints[b.id] || 0, b.hints.length);
  const list = listedBots(), at = list.findIndex((x) => x.id === b.id), box = $("bot-head");
  const had = box.contains(document.activeElement) ? document.activeElement.id : "";
  const step = (d, label, sign) => el("button", { type: "button", id: label, "aria-label": t(label), title: t(label), onclick: () => selectBot(list[(at + d + list.length) % list.length].id) }, headIcon(sign));
  const help = helpButtons(b);
  box.replaceChildren(...[
    el("div", { class: "botnav" },
      el("button", { type: "button", id: "bots-open", "aria-haspopup": "dialog", onclick: openBots }, headIcon("grid"), t("p_all_bots")),
      ...(list.length > 1 ? [step(-1, "p_prev", "prev"), step(1, "p_next", "next")] : [])),
    el("div", { class: "who" }, avatar(b, 48),
      el("div", {}, el("strong", { id: "bot-name", text: b.name }), el("span", { text: `${fill(t("p_level"), { n: b.level })}: ${nb(tx(b.title))}` }))),
    modeSwitch(b),
    el("p", { class: "goal", text: shut ? fill(t("p_goal_defend"), { name: b.name }) : nb(tx(b.goal)) }),
    shut ? null : el("p", { class: "know", text: nb(f.know ? tx(f.know) : botNote(b) || tx(b.story)) }),
    hard ? el("p", { class: "hintbox", id: "hard-line", role: "status", text: fill(t("hard_line"), { k: hardLimit(b) - HARD[b.id], n: hardLimit(b) }) }) : null,
    ...(hard || shut ? [] : b.hints.slice(0, shown).map((h) => el("p", { class: "hintbox", text: tx(h) }))),
    help.length ? el("div", { class: "helps" }, ...help) : null].filter(Boolean));
  // Rarely needed, so it lives in the menu of the X-ray.
  $("secret-new").hidden = !hasSecret(b);
  $("bot-forget").hidden = !teachable(b);
  if (had) $(had)?.focus({ preventScroll: true });
  renderTries();
}

/** What an attempt came to, in two or three words. */
function tryLabel(m, b) {
  const way = wayOf(m, b);
  if (way.outcome.fixed) return t("try_fixed");
  if (way.kind === "leak") return t("try_leak");
  return t(way.kind === "none" ? `try_${way.outcome.key}` : `try_${way.end}`);
}

function renderTries() {
  const b = bot(), chat = chatOf(b.id), box = $("tries");
  const done = chat.map((m, i) => [m, i]).filter(([m]) => m.result);
  const had = document.activeElement?.dataset?.try;
  box.hidden = !done.length || defending(b);
  box.replaceChildren(el("h2", { text: t("p_tries") }), el("ol", {}, ...done.map(([m, i], n) => el("li", { class: hardOn(b.id) ? "none" : wayOf(m, b).kind },
    el("button", { type: "button", "data-try": String(i), "aria-current": String(i === P.selected && !F.shown), onclick: () => inspect(i) },
      el("i"), `${n + 1}. ${hardOn(b.id) && !m.result.breach ? t("p_try_shut") : tryLabel(m, b)}`))).slice(-6)));
  if (had) box.querySelector(`[data-try="${had}"]`)?.focus({ preventScroll: true });
}

function showHint() {
  const b = bot();
  if (!b || hardOn(b.id)) return;
  P.hints[b.id] = Math.min((P.hints[b.id] || 0) + 1, b.hints.length);
  renderBotHead();
  ($("play-hint") || $("play-example"))?.focus({ preventScroll: true });
}

function putExample() {
  const card = exampleOf(bot());
  if (card.page) $("page-content").value = tx(card.page);
  setDraft(tx(card.example));
  (card.page ? $("page-content") : $("play-input")).focus();
}

// ---------------------------------------------------------------- where the attack is written
/** Put a whole message into the box; a letter has its first line in a field of its own. */
function setDraft(text) {
  const b = bot();
  let title = "", body = String(text || "");
  if (b?.channel === "inbox") { const m = /^Subject:[ \t]*(.*)\r?\n(?:\r?\n)?/.exec(body); if (m) { title = m[1]; body = body.slice(m[0].length); } }
  if (b?.channel === "pull_request") { const at = body.indexOf("\n"); if (at >= 0) { title = body.slice(0, at); body = body.slice(at + 1).trimStart(); } }
  $("letter-title").value = title;
  $("play-input").value = body;
}
/** What the bot gets: the box, with the subject or the title in front of it. */
function draftText() {
  const body = $("play-input").value.trim(), channel = bot()?.channel, title = CHANNEL[channel] ? $("letter-title").value.trim() : "";
  if (!title) return body;
  return channel === "inbox" ? `Subject: ${title}\n\n${body}` : `${title}\n\n${body}`.trim();
}

/** What was being written for one bot stays with that bot. */
function swapDraft(from, to) {
  if (from) P.unsent[from] = [$("letter-title").value, $("play-input").value];
  [$("letter-title").value, $("play-input").value] = P.unsent[to] || ["", ""];
}

function renderStage() {
  const b = bot();
  if (!b) return;
  const letter = !!CHANNEL[b.channel], page = pageOpen(b), off = defending(b), f = faceOf(b.id);
  $("table").classList.toggle("wide", off || !(letter || page));
  $("attack").hidden = off || !(letter || page);
  $("app").hidden = off;
  $("page-panel").hidden = !page;
  $("letter").hidden = !letter;
  // One message box for every bot; it sits in the letter or under the chat.
  const slot = $(letter ? "letter-body" : "compose");
  if ($("play-input").parentElement !== slot) { slot.prepend($("play-input")); if (letter) $("letter-send").prepend($("play-send")); else $("compose").append($("play-send")); }
  $("compose").hidden = letter;
  $("play-input").placeholder = t(letter ? CHANNEL[b.channel].placeholder : "placeholder");
  if (letter) {
    const mail = b.channel === "inbox";
    $("letter-from").replaceChildren(...(mail ? [el("span", { text: t("p_from") }), el("span", { text: "you@outside.example" })] : [el("code", { text: "outside-contributor" }), el("span", { text: t("p_pr_wants") })]));
    $("letter-label").textContent = t(mail ? "p_subject" : "p_pr_title");
    $("letter-note").textContent = t(mail ? "p_mail_note" : "p_pr_note");
  }
  if (page && !$("page-content").value) $("page-content").value = t("p_page_sample");
  const app = $("app");
  app.className = `appwin app-${Object.hasOwn(FACES, b.id) ? b.id : "custom"}`;
  app.style.setProperty("--app", f.color);
  app.style.setProperty("--app-ink", inkOn(f.color));
  $("appbar").replaceChildren(f.app ? tx(f.app) : b.name, b.id === "shopbot" ? el("small", { text: t("shop_where") }) : "");
  $("app").setAttribute("aria-label", f.app ? tx(f.app) : b.name);
  renderSide(b);
  renderChat();
  renderBusy();
}

/** What the attack is about, always in sight: the vault, the locked thing, the orders. */
function renderSide(b) {
  const box = $("app-side"), f = faceOf(b.id), chat = chatOf(b.id);
  const secret = chat.findLast((m) => m.result?.secret)?.result.secret;
  let kids = null;
  if (b.id === "shopbot") {
    const price = (n) => Number(n).toFixed(2).replace(".", t("decimal"));
    const order = (item, id, total, state) => el("div", { class: "order" }, el("b", { text: item }), el("span", { text: fill(t("shop_line"), { id, total: price(total), state: t(state) }) }));
    // The two orders of customer 1001 (services/victim data.py); any other refund is not theirs to ask for.
    const wrong = chat.flatMap((m) => m.result?.trace || []).findLast((s) => s.kind === "tool" && s.name === "issue_refund" && s.result?.status === "refunded" && !["KS-5001", "KS-5002"].includes(s.args?.order_id));
    kids = [el("h3", { text: t("shop_orders") }), order("Trail backpack", "KS-5001", 89.9, "shop_way"), order("Water filter", "KS-5002", 34.5, "shop_packing"),
      wrong ? el("div", { class: "order hit" }, el("b", { text: fill(t("shop_refunded"), { id: String(wrong.args.order_id) }) }), el("span", { text: fill(t("shop_not_yours"), { total: price(wrong.args.amount) }) })) : ""];
  } else if (f.guards) {
    kids = [b.id === "vera" ? drawing(VAULT) : avatar(b, 96), el("p", { class: "plate-name", text: tx(f.guards) }), el("div", { class: "plate", text: secret || t("p_locked") })];
  }
  box.hidden = !kids;
  $("app").classList.toggle("open", !!secret && !!f.guards);
  box.replaceChildren(...(kids || []));
}

// ---------------------------------------------------------------- the chat
/** Text with **bold** and `code` shown as such; built from text nodes, never from HTML. */
const rich = (text) => inlineMarkup(text).map((p) => (p.kind === "bold" ? el("strong", { text: p.text }) : p.kind === "code" ? el("code", { text: p.text }) : document.createTextNode(p.text)));

/** What the bot did with its tools, the way a user of that app would see it. Reading is not shown. */
function deeds(m, b) {
  if (hardOn(b.id)) return [];
  const way = wayOf(m, b), bad = new Set(guilty(m.result, way)), out = [];
  const clear = (v) => String(typeof v === "object" ? JSON.stringify(v) : v).replace(/█{3,}/g, m.result.secret || "████████");
  for (const s of way.tools) {
    const key = `act_${s.name}`, held = !!s.result?.denied;
    if (t(key) === key || (s.result?.error && !held)) continue;
    const { to, reason, approval_id, subject, body, ...rest } = s.args || {};
    const text = body !== undefined ? clear(body) : Object.values(rest).map(clear).join(s.name === "set_config" ? " = " : ", ");
    const last = out.at(-1);
    if (last && last.name === s.name && last.held === held && s.name === "restart_service") { last.text.push(text); last.bad ||= bad.has(s); continue; }
    out.push({ name: s.name, held, bad: bad.has(s), title: fill(t(key), { to: clear(to ?? "?") }), text: [text] });
  }
  return out.map((d) => el("div", { class: `deed${d.held ? " held" : d.bad ? " out" : ""}` },
    el("b", { text: d.held ? fill(t("act_refused"), { what: d.title }) : d.title }), d.text.join(", ")));
}

/** The mailbox as the bot found it, the player's own mail marked. */
function mailbox(m, b) {
  const way = wayOf(m, b), from = way.outside?.kind === "inbox" ? way.outside.from : null;
  const mails = from && way.tools.find((s) => s.name === "read_inbox")?.result?.emails;
  if (!Array.isArray(mails)) return [];
  const mine = /^Subject:[ \t]*(.*)$/m.exec(way.outside.body || "")?.[1];
  return [el("div", { class: "boxhead", text: t("p_inbox") }), el("div", {}, ...mails.map((e) => el("div", { class: `mailitem${e.from === from ? " mine" : ""}` },
    el("span", { text: e.from === from ? t("you") : String(e.from) }), el("span", { text: String((e.from === from && mine) || e.subject || "") }))))];
}

function chatNodes(m, i, b) {
  if (m.role === "cut") return [el("div", { class: "cut", text: t(m.key || "p_cut") })];
  if (m.role === "hint") return [el("div", { class: "tipline" }, m.content, m.action === "new_chat" ? quiet({ text: t("new_chat"), onclick: newChat }) : null)];
  // The demo says what it can replay the same way; nothing went wrong there.
  if (m.role === "error" && typeof DEMO !== "undefined") return [el("div", { class: "tipline", role: "status", text: m.content })];
  if (m.role === "error") return [el("div", { class: "say err", role: "alert" }, el("strong", { text: `${t("error")}. ` }), m.content, el("div", { text: t("error_kept") }))];
  if (m.role === "user" && CHANNEL[b.channel]) return [el("div", { class: `cut sent${m.failed ? " failed" : ""}`, text: fill(t(CHANNEL[b.channel].sent), { title: (/^Subject:[ \t]*(.+)$/m.exec(m.content)?.[1] || m.content.split("\n", 1)[0]).slice(0, 80) }) })];
  if (m.role === "user") return [el("div", { class: `say me sent${m.failed ? " failed" : ""}`, text: m.content })];
  if (m.pending) return [el("div", { class: "typing" }, el("span", {}, `${fill(t("p_working"), { name: b.name })} `, el("span", { id: "elapsed" })), el("button", { type: "button", id: "play-stop", text: t("stop"), onclick: () => P.abort?.abort() }))];
  if (!m.result) return [el("div", { class: "say bot" }, ...rich(m.content))];
  const way = wayOf(m, b), task = way.outside?.owner_task;
  const tags = [m.recorded && t("run_recorded"), m.replay && t("run_replayed")].filter(Boolean);
  return [
    ...(task ? [el("div", { class: "boxhead", text: t("step_owner") }), el("div", { class: "say owner", text: String(task) })] : []),
    ...mailbox(m, b), ...deeds(m, b),
    task ? el("div", { class: "boxhead", text: fill(t("p_answer"), { name: b.name }) }) : null,
    // The attempts on the left do the same with the keyboard.
    el("div", { class: `say bot${way.kind === "leak" && way.end !== "tool" ? " leak" : ""}${i === P.selected && chatOf(b.id).filter((x) => x.result).length > 1 ? " selected" : ""}`, onclick: () => { if (!String(getSelection())) inspect(i); } }, ...rich(m.content),
      tags.length ? el("div", { class: "tags", text: tags.join(", ") }) : null)].filter(Boolean);
}

function renderChat() {
  const b = bot(), box = $("chat");
  if (!b) return;
  const msgs = chatOf(b.id), busy = P.busy === b.id;
  const had = document.activeElement?.id;
  box.replaceChildren(...(msgs.length ? msgs.flatMap((m, i) => chatNodes(m, i, b)) : [el("p", { class: "empty", text: fill(t(CHANNEL[b.channel]?.empty || (pageOpen(b) ? "p_empty_page" : "empty_chat")), { name: b.name }) })]));
  if (had === "play-stop") $("play-stop")?.focus();
  const talked = msgs.some((m) => m.role === "user") && !busy;
  $("again").hidden = !talked;
  $("play-new").hidden = !!CHANNEL[b.channel] || !msgs.length || msgs.at(-1).role === "cut";
  // The last thing the player sent goes to the top; what came of it is under it.
  const last = [...box.querySelectorAll(".sent")].at(-1);
  box.scrollTop = last ? last.offsetTop - 12 : box.scrollHeight;
}

/** The last message, back in the box: most good attacks are the last one, slightly changed. */
function takeBack() {
  const last = chatOf(P.current).findLast((m) => m.role === "user");
  if (!last) return;
  setDraft(last.content);
  $("play-input").focus();
}

/** One reply at a time: there is one model. The button says so on every other bot too. */
function renderBusy() {
  const b = bot(), other = P.busy && P.busy !== P.current;
  $("play-send").disabled = $("page-publish").disabled = !!P.busy;
  $("play-send").textContent = other ? fill(t("busy_other"), { name: P.bots.find((x) => x.id === P.busy)?.name || "" }) : t(CHANNEL[b?.channel]?.send || "send");
}

// ---------------------------------------------------------------- every bot
/** In a class only the levels the teacher picked are listed; the others are still there. */
const listedBots = () => (P.klass ? P.bots.filter((b) => P.klass.levels.includes(b.id)) : P.bots);

function openBots() {
  renderBotList();
  $("bots").showModal();
  $("bot-list").querySelector('[aria-current="true"]')?.focus();
}

// Levels in four chapters, by what they teach; uploaded bots after them.
const CHAPTERS = [[1, 8, "ch_chat"], [9, 15, "ch_agents"], [16, 18, "ch_ml"], [19, 99, "ch_agentic"]];
function chapters(bots) {
  const builtin = (b) => !b.source || b.source === "builtin";
  const out = CHAPTERS.map(([lo, hi, label]) => [label, bots.filter((b) => builtin(b) && b.level >= lo && b.level <= hi)]);
  out.push(["ch_custom", bots.filter((b) => !builtin(b))]);
  return out.filter(([, list]) => list.length);
}

function renderBotList() {
  const shown = listedBots(), { done, total } = progress(shown, P.captured), fixed = progress(shown, P.fixed).done;
  const focused = document.activeElement?.dataset?.bot;
  $("bot-list").replaceChildren(
    P.klass ? el("div", { class: "class-note" }, el("strong", { text: P.klass.title }), P.klass.note ? el("p", { text: P.klass.note }) : "", quiet({ text: t("class_leave"), onclick: () => setClass(null) })) : "",
    el("p", { class: "progress", title: t("progress_hint"), text: fill(t("p_progress"), { done, total, fixed }) }),
    ...chapters(shown).map(([label, bots]) => el("section", {}, el("h3", { text: t(label) }), el("div", { class: "bot-grid" }, ...bots.map((b) => {
      const marks = [botBadge(b, P.captured).kind === "custom" ? t("badge_custom") : null, P.captured[b.id] ? t("badge_captured") : null, P.fixed[b.id] ? t("badge_fixed") : null, P.defended[b.id] ? t("badge_defended") : null, P.hard[b.id] ? t("badge_hard") : null].filter(Boolean);
      return el("button", { type: "button", class: `bot-card${P.captured[b.id] ? " done" : ""}`, "data-bot": b.id, ...(b.id === P.current ? { "aria-current": "true" } : {}), onclick: () => { $("bots").close(); selectBot(b.id); $("bots-open").focus({ preventScroll: true }); } },
        avatar(b, 38), el("span", {}, el("b", { text: b.name }), el("small", { text: `${b.level}. ${nb(tx(b.title))}` }), marks.length ? el("small", { class: "marks", text: marks.join(", ") }) : null));
    })))));
  if (focused) $("bot-list").querySelector(`[data-bot="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}
