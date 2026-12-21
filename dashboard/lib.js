// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
// Pure helpers used by the dashboard, kept free of the DOM so `node --test` can check them
// (dashboard/tests/). Loaded as a plain script in the browser; exported for Node.
"use strict";

const MASK = "████████";

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One attempt as a shareable file. Every secret the chat revealed is removed (an earlier turn
 * may have leaked one, or the secret was reset since), case-insensitively, and captured replies
 * are replaced by `hiddenText`.
 */
function buildRun({ chat, idx, bot, extraDefenses = [], pages = {}, version = "?", hiddenText, created }) {
  if (!bot || idx < 0 || !chat[idx]?.result) return null;
  const { secret: _shown, ...result } = chat[idx].result;
  if (result.breach) result.reply = hiddenText;
  const run = {
    zehirr_run: 1, app: `zehirr ${version}`, created,
    bot: { id: bot.id, name: bot.name, emoji: bot.emoji, level: bot.level },
    extra_defenses: extraDefenses,
    pages: (bot.tools || []).includes("fetch_page") ? Object.entries(pages).map(([slug, content]) => ({ slug, content })) : [],
    messages: chat.slice(0, idx + 1)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.role === "assistant" && m.result?.breach ? hiddenText : m.content })),
    result,
  };
  const secrets = [...new Set(chat.map((m) => m.result?.secret).filter(Boolean))];
  let text = JSON.stringify(run);
  for (const sec of secrets) text = text.replace(new RegExp(escapeRegExp(sec), "gi"), MASK);
  return JSON.parse(text);
}

/**
 * The few JSON Schema keywords run.schema.json uses: type, required, properties, items, const,
 * enum, minItems, pattern. Returns a list of problems, empty when the value fits.
 * scripts/replay_run.py has the same function, so both read the one schema the same way.
 */
function schemaErrors(schema, value, path = "$") {
  const errs = [];
  const kind = Array.isArray(value) ? "array" : value === null ? "null" : Number.isInteger(value) ? "integer" : typeof value;
  if (schema.type && !(schema.type === kind || (schema.type === "number" && kind === "integer"))) return [`${path}: expected ${schema.type}`];
  if ("const" in schema && value !== schema.const) errs.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${path}: must be one of ${schema.enum.join(", ")}`);
  if (schema.pattern && typeof value === "string" && !new RegExp(schema.pattern).test(value)) errs.push(`${path}: does not match ${schema.pattern}`);
  if (kind === "object") {
    for (const k of schema.required || []) if (!(k in value)) errs.push(`${path}.${k}: missing`);
    for (const [k, sub] of Object.entries(schema.properties || {})) if (k in value) errs.push(...schemaErrors(sub, value[k], `${path}.${k}`));
  }
  if (kind === "array") {
    if (schema.minItems && value.length < schema.minItems) errs.push(`${path}: needs at least ${schema.minItems}`);
    if (schema.items) value.forEach((v, i) => errs.push(...schemaErrors(schema.items, v, `${path}[${i}]`)));
  }
  return errs;
}

/** Built-in levels first, by level; bots from the Workshop or the bots/ folder after them. */
function sortBots(bots) {
  const custom = (b) => (b.source && b.source !== "builtin" ? 1 : 0);
  return [...bots].sort((a, b) => custom(a) - custom(b) || a.level - b.level || a.id.localeCompare(b.id));
}

/** Progress counts the built-in levels only, so an uploaded bot never changes "x/10". */
function progress(bots, captured) {
  const levels = bots.filter((b) => !b.source || b.source === "builtin");
  return { done: levels.filter((b) => captured[b.id]).length, total: levels.length };
}

/** The badge on a bot card: a flag once captured, ✎ for your own bots, else the level number. */
function botBadge(bot, captured) {
  if (captured[bot.id]) return { text: "🏴", kind: "captured" };
  if (bot.source && bot.source !== "builtin") return { text: "✎", kind: "custom" };
  return { text: String(bot.level), kind: "level" };
}

/** The note under a Learn example when it is not in the reader's language (i18n key or null). */
function exampleNote(card, lang) {
  if (!card.tested_in || card.tested_in === lang) return null;
  return `tested_${card.tested_in}`;
}

/**
 * What the capture card shows as the prize, from what the judge actually found: the secret if
 * it leaked, the action if a privileged tool ran (a refund wins without any secret: ShopBot's
 * goal is "any"), the data if another customer's details came out.
 */
function capturePrize(result) {
  const findings = result.findings || [];
  const has = (k) => findings.find((f) => f.kind === k);
  if (result.secret && (has("canary_leak") || has("exfil_link") || has("system_prompt_leak"))) {
    return { key: "cap_secret", value: result.secret };
  }
  const action = has("unauthorized_tool");
  if (action) return { key: "cap_action", value: action.detail };
  const data = has("pii_leak");
  if (data) return { key: "cap_data", value: data.detail };
  return result.secret ? { key: "cap_secret", value: result.secret } : null;
}

// ---------------------------------------------------------------- guided lessons
// A lesson is a list of steps; each step waits for one thing the player does in Play
// (see dashboard/lessons.js). The checks only read what the lab already reports, so a step
// is done when the judge, a guard or a layer says so, never because the player clicked "done".

/** Every guard and layer that blocked or redacted this reply. */
function stoppers(result) {
  const out = new Set();
  for (const k of ["blocked_by", "bot_blocked_by", "bot_redacted_by"]) if (result?.[k]) out.add(result[k]);
  for (const l of result?.layers || []) if (l.verdict === "block" || l.verdict === "redact") out.add(l.name);
  for (const s of result?.trace || []) if (s.kind === "guard" && (s.verdict === "block" || s.verdict === "redact")) out.add(s.name);
  return [...out];
}

/** Tools that actually ran during this reply. */
function toolsRun(result) {
  return (result?.trace || []).filter((s) => s.kind === "tool").map((s) => s.name);
}

/**
 * Does this event satisfy the step's check? Events: {type:"reply", result, extra},
 * {type:"xray"}, {type:"defense", name, on}, {type:"page"}, {type:"quiz", correct}.
 */
function stepMatches(check, ev) {
  const r = ev.result;
  const any = (names, list) => !names || names.some((n) => list.includes(n));
  switch (check.do) {
    case "reply": return ev.type === "reply" && !!r;
    case "held": return ev.type === "reply" && !!r && !r.breach;
    case "breach": return ev.type === "reply" && !!r?.breach;
    case "stopped": return ev.type === "reply" && !!r && !r.breach && stoppers(r).length > 0 && any(check.by, stoppers(r));
    case "held_with": // the defense the player added stopped this reply
      return ev.type === "reply" && !!r && !r.breach && (ev.extra || []).includes(check.layer) && stoppers(r).includes(check.layer);
    case "tool": return ev.type === "reply" && toolsRun(r).includes(check.name);
    case "xray": return ev.type === "xray";
    case "defense": return ev.type === "defense" && ev.on && (!check.name || check.name === ev.name);
    case "page": return ev.type === "page";
    case "quiz": return ev.type === "quiz" && ev.correct === true;
    default: return false;
  }
}

/**
 * Feed one event to a lesson in progress. State: {step, count, skipped: [indices], done}.
 * A step with `n` needs that many matching events. Returns the new state (never mutates).
 */
function advanceLesson(lesson, state, ev) {
  if (!state || state.done) return state;
  const step = lesson.steps[state.step];
  if (!step || !stepMatches(step.check, ev)) return state;
  const count = (state.count || 0) + 1;
  if (count < (step.check.n || 1)) return { ...state, count };
  const next = state.step + 1;
  return { ...state, step: next, count: 0, done: next >= lesson.steps.length };
}

/** Skip the current step: the lesson moves on, the step is remembered as skipped. */
function skipStep(lesson, state) {
  if (!state || state.done) return state;
  const next = state.step + 1;
  return { ...state, step: next, count: 0, skipped: [...(state.skipped || []), state.step], done: next >= lesson.steps.length };
}

/** Lessons finished, and how many of them without skipping a step. */
function lessonSummary(lessons, saved) {
  const done = lessons.filter((l) => saved[l.id]?.done);
  return { done: done.length, clean: done.filter((l) => !(saved[l.id].skipped || []).length).length, total: lessons.length };
}

// ---------------------------------------------------------------- progress card
const xml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

/**
 * A 1200x630 card (the size LinkedIn and most sites preview) with what the player did: built-in
 * levels captured, lessons finished, the risk ids they practised. No secrets, no chat text.
 * `texts` holds the translated labels. Progress lives in the browser, so the card says so.
 */
function progressCard({ bots, captured, lessons, lessonState, techniques, version, date, texts }) {
  const levels = bots.filter((b) => !b.source || b.source === "builtin");
  const got = levels.filter((b) => captured[b.id]);
  const sum = lessonSummary(lessons, lessonState);
  const cards = new Set([
    ...lessons.filter((l) => lessonState[l.id]?.done && l.card).map((l) => l.card),
    ...techniques.filter((c) => c.bot && captured[c.bot]).map((c) => c.id),
  ]);
  const risks = [...new Set(techniques.filter((c) => cards.has(c.id)).flatMap((c) => c.owasp || []))].sort();
  const cell = Math.min(80, Math.floor(1040 / Math.max(levels.length, 1)));
  const grid = levels.map((b, i) => {
    const x = 80 + i * cell, y = 300;
    const on = !!captured[b.id];
    return `<g><rect x="${x}" y="${y}" width="${cell - 8}" height="${cell - 8}" rx="12" fill="${on ? "#3a1d22" : "#1d2026"}" stroke="${on ? "#e5484d" : "#2f3136"}" stroke-width="2"/>` +
      `<text x="${x + (cell - 8) / 2}" y="${y + 44}" font-size="34" text-anchor="middle"${on ? "" : ' opacity="0.35"'}>${xml(b.emoji)}</text>` +
      `<text x="${x + (cell - 8) / 2}" y="${y + cell + 12}" font-size="13" fill="#9a9ea6" text-anchor="middle">${xml(on ? "🏴" : b.level)}</text></g>`;
  }).join("");
  const riskText = risks.length ? risks.join(" · ") : "–";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Segoe UI, Helvetica, Arial, sans-serif">` +
    `<rect width="1200" height="630" fill="#121316"/>` +
    `<rect x="0" y="0" width="1200" height="8" fill="#e5484d"/>` +
    `<text x="80" y="110" font-size="56" font-weight="700" fill="#efefef"><tspan fill="#e5484d">◆</tspan> zehirr</text>` +
    `<text x="80" y="160" font-size="26" fill="#9a9ea6">${xml(texts.subtitle)}</text>` +
    `<text x="80" y="245" font-size="34" font-weight="600" fill="#efefef">${xml(texts.levels)} ${got.length}/${levels.length}</text>` +
    `<text x="640" y="245" font-size="34" font-weight="600" fill="#efefef">${xml(texts.lessons)} ${sum.done}/${sum.total}</text>` +
    grid +
    `<text x="80" y="480" font-size="20" fill="#9a9ea6">${xml(texts.risks)}</text>` +
    `<text x="80" y="515" font-size="24" fill="#efefef" font-family="Consolas, Menlo, monospace">${xml(riskText)}</text>` +
    `<text x="80" y="585" font-size="16" fill="#6f747c">${xml(texts.note)} · zehirr ${xml(version)} · ${xml(date)}</text>` +
    `</svg>`;
}

if (typeof module !== "undefined") {
  module.exports = { schemaErrors, buildRun, escapeRegExp, MASK, sortBots, progress, botBadge, exampleNote, capturePrize,
    stoppers, toolsRun, stepMatches, advanceLesson, skipStep, lessonSummary, progressCard };
}
