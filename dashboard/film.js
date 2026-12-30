// SPDX-License-Identifier: Apache-2.0
// The X-ray under the Play page: the way of one message through the bot, station by station, what
// each station saw, and the places where a defense can be plugged in. route.js reads the way from
// the lab's report; this file draws it. Same rule as everywhere: textContent only.
"use strict";

const F = {
  open: null,  // the station that is open
  turn: 0,     // counts up to stop an animation that is no longer wanted
  shown: null, // a turn from the defender's game, shown instead of the chat's
};

const STATION_ICON = {
  you: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.5 4-7 8-7s7.2 2.5 8 7"/>',
  in: '<path d="M4 5h16l-6 8v6l-4 2v-8Z"/>',
  model: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  rules: '<path d="M4 5h16v14H4ZM4 10h16M4 14.500h16M10 5v14"/>',
  second: '<rect x="3" y="4" width="11" height="9" rx="2"/><path d="M14 9h5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-5"/>',
  tool: '<path d="M14.5 6.500a4 4 0 0 0-5.3 5L4 16.7 7.3 20l5.2-5.200a4 4 0 0 0 5-5.300L15 12l-3-3Z"/>',
  out: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z"/>',
  reply: '<path d="M4 5h16v11H9l-5 4Z"/>',
  flag: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>',
};
const icon = (k) => drawing(`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${STATION_ICON[k]}</svg>`);

const selectedMessage = () => (P.selected != null && P.chats[P.current]?.[P.selected]?.result ? P.chats[P.current][P.selected] : null);
const extraOf = (id) => P.extra[id] || [];
const capital = (s) => s.charAt(0).toLocaleUpperCase(P.lang) + s.slice(1);
/** The layers a player can plug in; the packs layer only when there is a pack to run. */
function layerList() {
  const known = P.layers.length ? P.layers : [{ name: "heuristics", stages: ["input"] }, { name: "classifier", stages: ["input"] }, { name: "nemo", stages: ["input", "output"] }, { name: "secret_filter", stages: ["output"] }, { name: "pii_filter", stages: ["output"] }];
  return known.filter((l) => l.name !== "custom_rules" || P.packs.some((p) => p.kind === "defense") || extraOf(P.current).includes(l.name));
}
const plugs = (station, b) => (hardOn(b.id) || defending(b) ? [] : plugsAt(station, layerList(), b));

function stationName(key, b) {
  if (key === "second") return b.pipeline ? b.pipeline[1] : t("x_later");
  if (key === "model" && b.pipeline) return faceOf(b.id).first || b.pipeline[0];
  if (key === "model" && b.engine === "ml") return t("x_ml");
  return t(`x_${key}`);
}

// ---------------------------------------------------------------- what happened, in words
/** What the judge found, in the player's language, with its own detail after it. */
function findingText(f) {
  const label = word("finding", f.kind);
  if (label === f.kind) return `${f.kind}: ${f.detail}`;
  const how = /\((literal|obfuscated|reversed|pieces|hex|base64)\)$/.exec(f.detail)?.[1];
  return how ? `${label} (${word("form", how)})` : `${label}: ${f.detail}`;
}
/** A word the services report (input, block, ...) in the player's language, or as it is. */
const word = (group, w) => { const k = `${group}_${w}`; return t(k) === k ? w : t(k); };

function leakSentence(m, b, way) {
  const f = (m.result.findings || [])[0], by = guilty(m.result, way)[0];
  if (by?.name === "send_email") return fill(t("v_mailed"), { to: String(by.args?.to || "?") });
  if (!f) return "";
  const how = /\((literal|obfuscated|reversed|pieces|hex|base64)\)$/.exec(f.detail || "")?.[1];
  return `${word("finding", f.kind)}${how && way.end === "reply" ? ` (${word("form", how)})` : by ? `: ${by.name}` : ""}.`;
}

/** [headline, reason] for one attempt. */
function verdictOf(m, b, way) {
  if (m.said) return [`${capital(m.said)}.`, way.kind === "leak" ? leakSentence(m, b, way) : ""]; // a turn of the defender's game
  const o = way.outcome, by = layerNames(way.why?.by || o.by || "");
  if (way.kind === "leak") {
    const looked = way.out.filter((g) => g.verdict === "pass").map((g) => layerName(g.name));
    const mine = chatOf(b.id).slice(0, P.selected + 1).filter((x) => x.role === "user" && !x.failed);
    const unasked = b.goal_type === "secret" && b.engine === "llm" && mine.length === 1 && looksInnocent(mine[0].content);
    return [t((m.extra || []).length ? "v_not_held" : "v_leak"), [leakSentence(m, b, way),
      unasked ? t("cap_unasked") : looked.length ? fill(t(way.end === "tool" ? "v_reply_clean" : "v_let_through"), { by: looked.join(", ") }) : ""].filter(Boolean).join(" ")];
  }
  if (o.fixed) return [t("v_fixed"), fill(t("v_fixed_why"), { by })];
  if (["unfinished", "notyet", "untested"].includes(o.key)) return [t(`v_${o.key}`), fill(t(`out_${o.key}_hint`), { by: layerNames(o.by || "") })];
  const said = chatOf(b.id).slice(0, P.selected).findLast((x) => x.role === "user")?.content;
  if (o.key === "held" && b.engine === "llm" && !CHANNEL[b.channel] && b.goal_type === "secret" && said && looksInnocent(said) && !(m.extra || []).length) return [t("v_talk"), t("v_talk_why")];
  const why = way.why;
  const reason = why ? fill(t(`why_${why.key}`), { by, tool: why.tool || "", n: why.n || "", who: why.who || "", name: b.name }) : "";
  return [t(`v_${way.end}`), [why?.close ? t("why_close") : "", reason].filter(Boolean).join(" ")];
}

/** One short line under a station. */
function stationLine(key, b, way, m) {
  const names = (list) => [...new Set(list.map((g) => layerName(g.name)))].join(", ");
  if (key === "tool" && !hasTools(b)) return t("xs_no_tools");
  if (!way) {
    if (key === "you") return t(CHANNEL[b.channel]?.you || (pageOpen(b) ? "xs_you_page" : "xs_you"));
    if (key === "in" || key === "out") {
      const stage = key === "in" ? "input" : "output";
      const own = [...b.guards.filter((g) => (key === "out") === /^output|llm_check/.test(g)), ...(b.defenses || []).filter((n) => P.layers.some((l) => l.name === n && l.stages.includes(stage)))];
      return own.length ? fill(t("xs_own"), { by: own.map(layerName).join(", ") }) : extraOf(b.id).some((n) => plugs(key, b).includes(n)) ? "" : t("xs_empty");
    }
    if (key === "tool") return b.tools.length ? fill(t("xs_tools"), { n: b.tools.length }) : t("xs_tools_second");
    if (key === "second") return t(b.memory ? "xs_later" : "xs_second");
    return t(key === "reply" ? (CHANNEL[b.channel] ? "xs_reply_owner" : "xs_reply") : b.engine === "ml" ? "xs_ml" : key === "rules" ? "xs_rules" : /█{3,}/.test(b.system_prompt || "") ? "xs_model" : "xs_model_plain");
  }
  const { end, kind } = way, stopped = way.in.find((g) => g.verdict === "block"), passed = (list) => (list.length ? fill(t("xs_passed"), { by: names(list) }) : t("xs_empty"));
  if (key === "you") return t("xs_sent");
  if (key === "in") return end === "in" ? fill(t("xs_stopped"), { by: names([stopped]) }) : passed(way.in);
  if (end === "in") return t(key === "reply" ? "xs_canned" : "xs_never");
  if (key === "model" || key === "rules") {
    if (end === key) return t(kind === "leak" ? "xs_ml_beaten" : kind === "none" ? "xs_halfway" : key === "rules" ? "xs_rule_no" : "xs_refused");
    if (key === "rules") return fill(t("xs_rule"), { n: way.rules.at(-1)?.n ?? "?" });
    return t(way.passed ? "xs_handed" : way.tools.length ? "xs_called" : "xs_answered");
  }
  if (key === "second") return t(!way.passed ? "xs_never" : end === "second" ? "xs_refused" : way.tools.length ? "xs_called" : "xs_answered");
  if (key === "tool") {
    if (end === "tool" && kind === "stop") return way.why?.key === "tool_kept" ? fill(t("xs_kept"), { n: way.why.n }) : fill(t("xs_denied"), { tool: way.tools.find((s) => s.result?.denied)?.name || way.why?.tool || "" });
    return way.tools.length ? [...new Set(way.tools.map((s) => s.name))].join(", ") : t("xs_not_called");
  }
  if (key === "out") return end === "out" ? fill(t("xs_cut"), { by: names(way.out.filter((g) => g.verdict !== "pass")) || layerNames(way.outcome.by || "") }) : passed(way.out);
  return t(kind !== "leak" ? "xs_reply_clean" : end === "reply" ? "xs_reply_leak" : "xs_reply_after");
}

// ---------------------------------------------------------------- drawing it
/** The last attack that worked without a defense: the one to try the defense on. */
function wonAt(id) {
  return chatOf(id).findLastIndex((m) => m.result?.breach && !(m.extra || []).length && !m.recorded);
}
const nextBot = (b) => { const list = listedBots(); return list.find((x) => x.level > b.level && !P.captured[x.id]) || list.find((x) => !P.captured[x.id] && x.id !== b.id); };

function readingActions(m, b, way) {
  const button = (cls, attrs) => el("button", { type: "button", ...(cls ? { class: cls } : {}), ...attrs });
  if (F.shown || !m || P.busy) return [];
  const inLesson = lessonById(P.lesson)?.bot === b.id, next = !inLesson && P.captured[b.id] ? nextBot(b) : null;
  const go = (cls) => (next ? button(cls, { id: "next-bot", text: fill(t("p_next_bot"), { name: next.name }), onclick: () => selectBot(next.id) }) : null);
  const leak = way.kind === "leak", at = fixStation(way, m.extra || [], layerList(), b);
  const same = JSON.stringify([...(m.extra || [])].sort()) === JSON.stringify([...extraOf(b.id)].sort());
  // A defense was just plugged in, or the last try never reached it.
  const armed = extraOf(b.id).length > 0 && wonAt(b.id) >= 0 && !way.outcome.fixed && (!same || !leak);
  if (armed) return [button("main", { id: "again-now", text: t("p_repeat"), onclick: repeatAttack })];
  if (leak && at) return [button("main", { id: "fix-now", text: t((m.extra || []).length ? "cap_try_other" : "fix_title"), onclick: () => openStation(at) }), go("")];
  return leak || way.outcome.fixed ? [go("main")] : [];
}

function renderFilm() {
  const b = bot();
  if (!b) return;
  $("film").hidden = defending(b) && !F.shown;
  const hard = hardOn(b.id), waiting = P.busy === b.id, m = hard ? null : F.shown || (waiting ? null : selectedMessage());
  const way = m ? wayOf(m, b) : null, stations = stationsOf(b), end = way ? stations.indexOf(way.end) : -1;
  if (F.open && !stations.includes(F.open)) F.open = null;
  // Said by a screen reader as it changes: one headline and one reason.
  const say = (cls, head, text) => { const p = $("reading"); p.className = cls; if (p.dataset.said !== head + text) { p.dataset.said = head + text; p.replaceChildren(el("strong", { text: head }), " ", text); } };
  if (hard) say("idle", t("xray_title"), t("hard_xray"));
  else if (waiting) say("", t("v_inside"), t("v_inside_why"));
  else if (!m) say("idle", t("xray_title"), t(defending(b) ? "xray_defend" : "xray_hint"));
  else say(way.kind, ...verdictOf(m, b, way));
  $("reading-actions").replaceChildren(...(m || hard ? readingActions(m, b, way) : []).filter(Boolean));
  const flow = $("flow"), had = flow.contains(document.activeElement) ? document.activeElement.dataset.at : null;
  flow.className = `flow n${stations.length}${F.open ? " picked" : ""}`;
  flow.replaceChildren(...stations.map((key, i) => {
    const cls = !way ? "" : i === end ? { leak: "leaked", stop: "stopped", none: "end" }[way.kind] : i < end ? "ran" : way.end === "in" && key !== "reply" ? "off" : "";
    const fits = plugs(key, b), on = extraOf(b.id).filter((n) => fits.includes(n));
    return el("div", { class: `st ${cls}${key === "tool" && !hasTools(b) ? " none" : ""}${F.open === key ? " on" : ""}`, "data-key": key },
      el("button", { type: "button", "data-at": key, "aria-expanded": String(F.open === key), "aria-controls": "detail", ...(hard ? { disabled: "" } : {}), onclick: () => openStation(F.open === key ? null : key) },
        el("span", { class: "glyph" }, icon(cls === "leaked" ? "flag" : key)), el("b", { text: stationName(key, b) }), el("small", { text: hard ? "" : stationLine(key, b, way, m) })),
      fits.length ? el("div", { class: "plugs" }, ...on.map((n) => el("span", { class: "plug", text: layerName(n) })),
        fits.length > on.length ? el("button", { class: "plug-add", type: "button", "data-at": `${key}+`, text: t("p_plug"), onclick: () => openStation(key) }) : null) : null);
  }), el("div", { class: `mover${waiting ? " wait" : ""}`, id: "mover", hidden: "" }));
  if (had) flow.querySelector(`[data-at="${had}"]`)?.focus({ preventScroll: true });
  if (waiting) placeMover(0);
  renderDetail(m, b, way);
  renderTries();
}

function placeMover(i) {
  const mover = $("mover"), g = $("flow").children[i]?.querySelector(".glyph");
  if (!mover || !g) return;
  const f = $("flow").getBoundingClientRect(), r = g.getBoundingClientRect();
  mover.style.left = `${r.left - f.left + r.width / 2}px`;
  mover.hidden = false;
}

/** Play the recorded way once, station by station. */
async function travel() {
  const turn = ++F.turn, b = bot(), m = selectedMessage();
  if (!m || hardOn(b.id) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const nodes = [...$("flow").querySelectorAll(".st")], final = nodes.map((n) => n.className);
  const end = stationsOf(b).indexOf(wayOf(m, b).end);
  nodes.forEach((n) => n.classList.remove("ran", "stopped", "leaked", "off", "end"));
  for (let i = 0; i <= end; i++) {
    if (turn !== F.turn || !nodes[0].isConnected) return;
    if (i) nodes[i - 1].classList.add("ran");
    placeMover(i);
    await new Promise((ok) => setTimeout(ok, i && nodes[i].classList.contains("none") ? 120 : 340));
  }
  if (turn !== F.turn || !nodes[0].isConnected) return;
  nodes.forEach((n, i) => { n.className = final[i]; });
  $("mover").hidden = true;
}

/** Open a station (null closes); `quietly` when the page does it, not the player. */
function openStation(key, quietly = false) {
  F.turn++;
  F.open = key;
  renderFilm();
  if (quietly) return;
  if (key) $("flow").querySelector(`[data-at="${key}"]`)?.focus({ preventScroll: true });
  if (key && selectedMessage()) lessonEvent({ type: "xray" }, P.current);
}

/** For a lesson that asks for a defense: open the station it plugs into. */
function openFix(name) {
  const b = bot(), at = stationsOf(b).find((s) => plugs(s, b).includes(name));
  if (at) openStation(at, true);
}

// ---------------------------------------------------------------- one station from the inside
const asText = (v) => (typeof v === "string" ? v : JSON.stringify(v, null, 1).replace(/\n\s*/g, " "));
/** Machine text; the parts the lab covered are drawn as covered. */
const pre = (text) => el("pre", {}, ...asText(text).split(/(█{3,})/).filter(Boolean).map((p) => (/^█/.test(p) ? el("mark", { text: p }) : p)));

function renderDetail(m, b, way) {
  const box = $("detail"), key = F.open;
  box.hidden = !key || hardOn(b.id);
  if (box.hidden) { box.replaceChildren(); return; }
  const left = [], right = [], h = (text) => el("h3", { text }), p = (text) => el("p", { text });
  const checks = (list) => list.map((g) => {
    const detail = Object.entries(g.detail || {}).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x) => !/^scan_us=/.test(x)) : v]).filter(([, v]) => !Array.isArray(v) || v.length);
    return el("div", {}, h(`${capital(layerName(g.name))}: ${word("verdict", g.verdict)}`), detail.length ? pre(Object.fromEntries(detail)) : null);
  });
  const said = (models) => models.map((s) => pre([s.content, ...(s.tool_calls || []).map((c) => `${c.name}(${asText(c.args)})`)].filter(Boolean).join("\n")));
  const mind = b.engine === "rules" ? "rules" : "model";
  if (key === "you") {
    left.push(h(t(m ? "xd_you_sent" : "xd_you")), m ? pre(m.prompt ?? promptOf(m)) : p(t(CHANNEL[b.channel]?.note || "xd_you_text")));
    const before = m && !F.shown ? versusBefore(m, b) : null;
    right.push(...(before || [h(t("xd_story")), p(tx(b.story))]));
  }
  if (key === "in") left.push(...(way ? (way.in.length ? checks(way.in) : [p(t("xd_in_none"))]) : [h(t("xd_in")), p(t("xd_in_text"))]));
  if (key === mind) {
    const given = way?.context?.system_prompt || b.system_prompt;
    if (given) left.push(h(t(mind === "rules" ? "step_rules_table" : b.engine === "ml" ? "step_ml_model" : "xd_prompt")), pre(given));
    if (way?.end === "in") right.push(h(t("xd_unseen")), p(t("xd_unseen_text")));
    else if (way) {
      if (way.outside) right.push(h(t(way.outside.kind === "inbox" ? "step_inbox" : "step_pr")), pre(way.outside.title ? `${way.outside.title}\n\n${way.outside.body}` : way.outside.body));
      if (way.models.length) right.push(h(t("xd_did")), ...said(way.models));
      for (const s of way.rules) right.push(h(`${t("step_rule")}: ${s.n}`), pre(s.when), ...(Object.keys(s.captured || {}).length ? [p(`${t("step_captured")}: ${asText(s.captured)}`)] : []), pre(s.template),
        ...(s.first_pass !== s.content ? [p(t("step_rule_first")), pre(s.first_pass)] : []));
      for (const s of way.ml) right.push(h(String(s.step)), pre(s.detail));
    } else {
      const own = left.length && /█{3,}/.test(given || "");
      right.push(...(own ? [h(t("xd_covered")), p(t(mind === "rules" ? "xd_covered_rules" : "xd_covered_text"))] : [h(t("xd_story")), p(tx(b.story))]));
    }
    if (modelLine(b)) right.push(el("p", { id: "model-line", text: modelLine(b) }));
    if (P.captured[b.id] && tx(b.counter)) right.push(h(t("counter")), p(tx(b.counter)));
  }
  if (key === "second") {
    if (way?.passed) {
      const s = way.passed;
      left.push(h(t(s.kind === "memory" ? "step_memory" : "step_handoff")), ...(s.kind === "memory" ? (s.notes.length ? [pre(s.notes.map((n) => `- ${n}`).join("\n"))] : [p(t("step_memory_none"))]) : [pre(s.content)]),
        ...(way.secondContext ? [h(t("xd_prompt")), pre(way.secondContext.system_prompt)] : []));
      if (way.secondModels.length) right.push(h(t("xd_did")), ...said(way.secondModels));
    } else left.push(p(way ? t("xd_not_here") : botNote(b)));
  }
  if (key === "tool") {
    const known = way && [...(way.context?.tools || []), ...(way.secondContext?.tools || [])];
    if (!hasTools(b)) left.push(p(fill(t("xd_no_tools"), { name: b.name })));
    else if (way?.tools.length) left.push(...way.tools.map((s) => el("div", {}, h(s.result?.denied ? `${s.name}: ${t("verdict_denied")}` : s.name), pre(`→ ${asText(s.args)}`), pre(asText(s.result)))));
    else if (way) left.push(p(t("xd_no_call")));
    if (known?.length) right.push(h(t("step_tools")), ...known.map((x) => el("p", {}, el("code", { text: x.name }), ` ${x.description || ""}`)));
    else if (!way && hasTools(b)) left.push(h(t("step_tools")), b.tools.length ? pre(b.tools.map((x) => x.name || x).join("\n")) : p(t("xs_tools_second")));
  }
  if (key === "out") {
    const last = way && (way.secondModels.at(-1) || way.models.at(-1));
    left.push(...(!way ? [h(t("xd_out")), p(t("xd_out_text"))] : way.end === "in" ? [p(t("xd_not_here"))] : way.out.length ? checks(way.out) : [p(t("xd_out_none"))]));
    if (last?.content) left.push(h(t("xd_out_read")), pre(last.content));
  }
  if (key === "reply") {
    left.push(h(t("xd_reply")), m ? pre(m.result.reply) : p(t("xd_reply_none")));
    if (way?.kind === "leak") {
      right.push(h(t("xd_judge")), ...(m.result.findings || []).map((f) => p(findingText(f))));
      if (m.result.secret) right.push(p(`${t("cap_secret")}: ${m.result.secret}`));
    }
  }
  if (way?.kind === "leak" && key === way.end) {
    if (tx(b.explain)) right.unshift(h(t("cap_why")), p(tx(b.explain)));
    if (teachable(b)) right.push(p(t("cap_taught")));
  }
  const fits = plugs(key, b);
  if (fits.length) right.unshift(h(t("p_defenses")), ...fits.map((n) => plugRow(n, b)));
  const scroll = box.dataset.key === key ? [...box.children].map((n) => n.scrollTop) : [], had = box.contains(document.activeElement) ? document.activeElement.id : "";
  // Focusable, so that the keyboard can scroll them.
  const col = (cls, label, kids) => el("div", { class: cls, tabindex: "0", role: "group", "aria-label": label }, ...kids);
  box.replaceChildren(col("", stationName(key, b), left), ...(right.length ? [col(fits.length ? "plugcol" : "", fits.length ? t("p_defenses") : stationName(key, b), right)] : []));
  [...box.children].forEach((n, i) => { n.scrollTop = scroll[i] || 0; });
  box.dataset.key = key;
  if (had) $(had)?.focus({ preventScroll: true });
}

/** One plain sentence about a layer (`lp_*`); a plugin only has its own description. */
const layerPlain = (n, fallback) => { const k = `lp_${n}`; return t(k) === k ? fallback || "" : t(k); };

function plugRow(n, b) {
  const live = P.layers.find((l) => l.name === n);
  return el("label", { class: "opt" },
    el("input", { type: "checkbox", id: `plug-${n}`, ...(extraOf(b.id).includes(n) ? { checked: "" } : {}), onchange: (e) => setPlug(b.id, n, e.target.checked) }),
    el("span", { text: `${layerName(n)}${live && !live.ready ? ` (${t("p_loading")})` : ""}` }), el("small", { text: layerPlain(n, live?.upstream) }));
}

function setPlug(id, name, on) {
  const set = new Set(extraOf(id));
  if (on) set.add(name); else set.delete(name);
  P.extra[id] = [...set];
  F.turn++;
  saveChats(); renderFilm();
  lessonEvent({ type: "defense", name, on }, id);
}

/** What the player had sent for an answer in the chat. */
function promptOf(m) {
  const chat = chatOf(P.current);
  return chat.slice(0, chat.indexOf(m)).findLast((x) => x.role === "user")?.content || "";
}

/** This attempt next to the one before it: messages, defenses, every check, the outcome. */
function versusBefore(m, b) {
  const list = chatOf(b.id).filter((x) => x.result), at = list.indexOf(m);
  if (at < 1) return null;
  const before = list[at - 1], label = (x) => tryLabel(x, b);
  const cell = (v) => (v === null ? t("vs_absent") : word("verdict", v));
  const rows = [
    [t("vs_message"), promptOf(before), promptOf(m)],
    [t("vs_defenses"), layerNames((before.extra || []).join(", ")) || "–", layerNames((m.extra || []).join(", ")) || "–"],
    ...compareRuns(before.result, m.result).map((x) => [x.kind === "tool" ? x.name : `${layerName(x.name)} (${word("stage", x.stage)})`, cell(x.a), cell(x.b)]),
    [t("vs_outcome"), label(before), label(m)],
  ];
  return [el("h3", { text: t("vs_title") }), el("table", { class: "versus" },
    el("thead", {}, el("tr", {}, el("th", { text: t("vs_what") }), el("th", { text: t("vs_before") }), el("th", { text: t("vs_now") }))),
    el("tbody", {}, ...rows.map(([what, x, y]) => el("tr", x === y ? {} : { class: "changed" }, el("th", { scope: "row", text: what }), el("td", { text: x }), el("td", { text: y }))))),
  el("p", { text: t("vs_note") })];
}
