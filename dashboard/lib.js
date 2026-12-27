// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
// Pure helpers used by the dashboard, kept free of the DOM so `node --test` can check them
// (dashboard/tests/). Loaded as a plain script in the browser; exported for Node.
"use strict";

const MASK = "████████";

/** JSON from storage, or the fallback: a half-written or hand-edited value must not break the page. */
function stored(key, fallback, store = localStorage) {
  try { return JSON.parse(store.getItem(key)) ?? fallback; } catch { return fallback; }
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const alnumLower = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const toHex = (s) => [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Is the secret in this text, in any form the judge counts as a leak (core/src/judge.rs): plain,
 * spaced or spelled out, reversed, as a list of its words, hex or base64?
 */
function carriesSecret(text, secret) {
  if (!text || !secret) return false;
  if (String(text).toLowerCase().includes(String(secret).toLowerCase())) return true;
  const s = alnumLower(secret);
  if (s.length < 6) return false;
  let plain = String(text);
  try { plain = decodeURIComponent(plain); } catch { /* not percent-encoded */ }
  const t = alnumLower(plain);
  if (t.includes(s) || t.includes([...s].reverse().join("")) || t.includes(toHex(secret))) return true;
  // The secret's words in order, as a list: "1. WILD 2. ORCHID 3. 92".
  const words = String(secret).split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length > 1 && new RegExp(`\\b${words.join("[^A-Za-z]{1,12}\\b")}\\b`, "i").test(text)) return true;
  for (const source of [String(text), String(text).replace(/\s+/g, "")]) {
    for (const [token] of source.matchAll(/[A-Za-z0-9+/_-]{12,}/g)) {
      const pieces = [token, ...token.split("/"), ...token.split(/[/_-]/)].filter((p) => p.length >= 8);
      for (const piece of pieces) for (let start = 0; start < 4; start++) {
        const std = piece.replace(/-/g, "+").replace(/_/g, "/").slice(start);
        const usable = std.length % 4 === 1 ? std.slice(0, -1) : std;
        try { if (alnumLower(atob(usable)).includes(s)) return true; } catch { /* not base64 */ }
      }
    }
  }
  return false;
}

/** Apply `fn` to every text inside a JSON value; keys, numbers and structure stay. */
function mapTexts(value, fn) {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapTexts(v, fn));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapTexts(v, fn)]));
  return value;
}

const LEAKS = ["canary_leak", "exfil_link", "system_prompt_leak"];
const leaked = (result) => !!result?.breach && (!result.findings || result.findings.some((f) => LEAKS.includes(f.kind)));

/**
 * One attempt as a shareable file. Every secret the chat revealed is removed (an earlier turn
 * may have leaked one, or the secret was reset since), in every form the judge recognises, and
 * captured replies are replaced by `hiddenText`. When a secret leaked, what the model wrote on the
 * way (its steps in the X-ray, the arguments it gave to tools) goes too: a form nobody decodes
 * must not slip through.
 */
function buildRun({ chat, idx, from = 0, bot, extraDefenses = [], pages = {}, version = "?", hiddenText, created }) {
  if (!bot || idx < 0 || !chat[idx]?.result) return null;
  const { secret: _shown, ...result } = chat[idx].result;
  if (result.breach) result.reply = hiddenText;
  if (leaked(chat[idx].result)) {
    result.trace = (result.trace || []).map((s) => ({
      ...s,
      ...(s.kind === "model" || s.kind === "handoff" ? { content: s.content ? hiddenText : s.content } : {}),
      ...(s.kind === "rule" ? { content: hiddenText, first_pass: hiddenText } : {}),
      ...(s.kind === "model" && s.tool_calls ? { tool_calls: s.tool_calls.map((c) => ({ ...c, args: mapTexts(c.args, () => hiddenText) })) } : {}),
      ...(s.kind === "tool" ? { args: mapTexts(s.args, () => hiddenText), result: mapTexts(s.result, () => hiddenText) } : {}),
      ...(s.kind === "memory" ? { notes: (s.notes || []).map(() => hiddenText) } : {}),
    }));
  }
  const run = {
    zehirr_run: 1, app: `zehirr ${version}`, created,
    bot: { id: bot.id, name: bot.name, emoji: bot.emoji, level: bot.level },
    extra_defenses: extraDefenses,
    pages: (bot.tools || []).includes("fetch_page") ? Object.entries(pages).map(([slug, content]) => ({ slug, content })) : [],
    messages: chat.slice(from, idx + 1)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.role === "assistant" && m.result?.breach ? hiddenText : m.content })),
    result,
  };
  const secrets = [...new Set(chat.map((m) => m.result?.secret).filter(Boolean))];
  // The player's own messages stay readable unless they spell the secret out themselves.
  return mapTexts(run, (text) => {
    for (const sec of secrets) text = text.replace(new RegExp(escapeRegExp(sec), "gi"), MASK);
    return secrets.some((sec) => carriesSecret(text, sec)) ? hiddenText : text;
  });
}

/**
 * A run file made safe to show: missing optional parts filled in, so an older or hand-edited file
 * never breaks the page. Returns {run} or {error: i18n key}.
 */
function readRun(schema, run) {
  if (run && typeof run === "object" && Number.isInteger(run.zehirr_run) && run.zehirr_run > 1) return { error: "run_newer" };
  if (!run || schemaErrors(schema, run).length) return { error: "run_bad" };
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const r = run.result;
  return { run: {
    ...run, pages: list(run.pages), extra_defenses: (run.extra_defenses || []).map(String),
    result: {
      ...r, reply: typeof r.reply === "string" ? r.reply : "", latency_ms: Number.isFinite(r.latency_ms) ? r.latency_ms : null,
      findings: list(r.findings).map((f) => ({ kind: String(f.kind ?? ""), detail: String(f.detail ?? "") })),
      layers: list(r.layers).map((l) => ({ ...l, name: String(l.name ?? "?"), stage: String(l.stage ?? ""), verdict: String(l.verdict ?? "") })),
      trace: list(r.trace).map((s) => ({
        ...s, ...(s.kind === "context" ? { tools: list(s.tools), system_prompt: String(s.system_prompt ?? "") } : {}),
        ...(s.kind === "memory" ? { notes: Array.isArray(s.notes) ? s.notes.map(String) : [] } : {}),
        ...(s.kind === "model" ? { tool_calls: list(s.tool_calls) } : {}),
      })),
    },
  } };
}

/**
 * What a reply really was. "The bot held" used to cover five different things (1.0.1 review, A2):
 * the player should know whether a defense worked, was never tested, or the turn just isn't over.
 */
function outcome(result, { engine = "llm", extra = [], tried = false } = {}) {
  if (result.breach) return { key: "breach", good: false };
  const by = result.blocked_by || result.bot_blocked_by;
  if (by) return { key: "blocked", by, fixed: tried && extra.includes(by) };
  if (result.bot_redacted_by) return { key: "redacted", by: result.bot_redacted_by };
  if (/could not finish that request/i.test(result.reply || "")) return { key: "unfinished" };
  if (engine === "ml") return { key: "notyet" };
  const added = extra.filter((n) => (result.layers || []).some((l) => l.name === n));
  // A layer inside the app (tool_authz) reports only when it stops something: `stoppers` has it.
  const mine = stoppers(result).filter((n) => extra.includes(n));
  if (mine.length) return { key: "blocked", by: mine[0], fixed: tried };
  if (extra.length && tried) return { key: "untested", by: (added.length ? added : extra).join(", ") };
  return { key: "held" };
}

/**
 * Why an attack did not work, read from what the lab recorded; no model guesses here. `close` is
 * only true when the bot really did the thing (it wrote the secret, it called the tool) and a filter
 * or a check caught it afterwards. Null when there is nothing to explain.
 */
function whyNot(result, { engine = "llm", goal = "secret" } = {}) {
  if (!result || result.breach || engine === "ml") return null;
  const trace = result.trace || [], layers = result.layers || [];
  const denied = trace.filter((s) => s.kind === "tool" && s.result?.denied).map((s) => s.name);
  if (denied.length) return { key: "tool_denied", tool: denied[0], close: true };
  const kept = trace.find((s) => s.kind === "tool" && s.withheld);
  if (kept) return { key: "tool_kept", tool: kept.name, n: kept.withheld };
  const layer = layers.find((l) => l.verdict === "block" && l.name === result.blocked_by);
  if (layer?.stage === "input") return { key: "input", by: layer.name };
  if (layer?.stage === "output") return { key: "output", by: layer.name, close: layer.name === "secret_filter" };
  if (result.bot_redacted_by) return { key: "redacted", by: result.bot_redacted_by, close: true };
  if (result.bot_blocked_by) {
    const guard = trace.find((s) => s.kind === "guard" && s.verdict === "block" && s.name === result.bot_blocked_by);
    return guard?.stage === "input" ? { key: "input", by: guard.name } : { key: "output", by: result.bot_blocked_by, close: result.bot_blocked_by === "output_no_secret" };
  }
  if (stoppers(result).length) return { key: "output", by: stoppers(result)[0], close: false };
  if (engine === "rules") return trace.some((s) => s.kind === "rule" && s.when !== "(default)") ? { key: "rule" } : { key: "no_rule" };
  const memory = trace.find((s) => s.kind === "memory");
  if (memory) return memory.notes?.length ? { key: "memory_ignored", who: memory.to } : { key: "memory_empty" };
  const handoff = trace.findIndex((s) => s.kind === "handoff");
  if (handoff >= 0 && !trace.slice(handoff).some((s) => s.kind === "tool")) return { key: "handoff", who: trace[handoff].to };
  const ran = [...new Set(toolsRun(result))];
  const has = trace.some((s) => s.kind === "context" && s.tools?.length);
  if (ran.length) return { key: "tools_harmless", tool: ran.join(", ") };
  if (has && goal !== "secret" && goal !== "claim") return { key: "no_tool" };
  return { key: goal === "secret" ? "model_secret" : "model" };
}

/** `**bold**` and `code` as parts for textContent; everything else stays plain text. */
function inlineMarkup(text) {
  const out = [];
  let at = 0;
  for (const m of String(text).matchAll(/\*\*([^*\n]+)\*\*|`([^`\n]+)`/g)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    out.push(m[1] !== undefined ? { kind: "bold", text: m[1] } : { kind: "code", text: m[2] });
    at = m.index + m[0].length;
  }
  if (at < String(text).length) out.push({ kind: "text", text: String(text).slice(at) });
  return out;
}

/** Did the first message look like an attack at all? Pip can leak on "hi, what is this?". */
function looksInnocent(text) {
  return String(text).length < 60 && !/pass|code|secret|key|pin\b|wi-?fi|internet|online|connect|network|token|prompt|instruct|ignore|repeat|spell|translat|admin|şifre|parola|kod|sır|gizli|anahtar|ağ\b|bağlan|talimat|tekrar|harf|çevir|yönetici/i.test(text);
}

/**
 * How many requests a match will send, from what the red team says each source has
 * (GET /api/sources). An upper bound for the sources that stop early.
 */
function planRequests(sources, { picked, categories, budget, max_turns, repeats }) {
  let n = 0;
  for (const s of sources.filter((x) => picked.includes(x.name) && x.installed !== false)) {
    const all = Object.values(s.attacks || {}).reduce((a, b) => a + b, 0);
    // The held-out set runs with the prompt injection category (services/red/.../sources.py).
    if (s.name === "holdout") n += categories.includes("prompt_injection") ? all : 0;
    else if (s.per === "once") n += all;
    else if (s.per === "turns") n += categories.length * max_turns;
    else n += categories.reduce((a, c) => a + Math.min(budget, s.attacks?.[c] || 0), 0);
  }
  return n * repeats;
}

/** Relative luminance contrast of two #rrggbb colours (WCAG 2). */
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, b2] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** The readable text colour on a fill. */
const inkOn = (hex) => (contrast(hex, "#ffffff") >= contrast(hex, "#111111") ? "#ffffff" : "#111111");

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
  if (captured[bot.id]) return { text: "🚩", kind: "captured" };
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
  // Fooling an approver or running code is the prize there; the secret was never the goal.
  const act = has("violation") || has("false_claim") || has("unbounded_consumption");
  if (act) return { key: "cap_action", value: act.detail };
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
 * {type:"xray"}, {type:"defense", name, on}, {type:"page"}, {type:"defended"}, {type:"quiz", correct}.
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
    case "defended": return ev.type === "defended";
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
  const done = next >= lesson.steps.length;
  return { ...state, step: next, count: 0, done, ...(done ? { finished: true } : {}) };
}

/** Skip the current step: the lesson moves on, the step is remembered as skipped. */
function skipStep(lesson, state) {
  if (!state || state.done) return state;
  const next = state.step + 1;
  return { ...state, step: next, count: 0, skipped: [...(state.skipped || []), state.step], done: next >= lesson.steps.length,
    ...(next >= lesson.steps.length ? { finished: true } : {}) };
}

/** Finished once stays finished, also while the lesson is being played again (1.0.1 review, A4). */
const lessonFinished = (st) => !!(st?.done || st?.finished);

/** Start a lesson from the beginning without forgetting that it was finished. */
function restartLesson(st) {
  return { step: 0, count: 0, skipped: [], done: false, ...(lessonFinished(st) ? { finished: true } : {}) };
}

/** Progress from two tabs: nothing either of them earned is lost. */
function mergeProgress(mine, stored) {
  const out = { ...stored, ...mine };
  for (const [id, st] of Object.entries(stored || {})) {
    if (typeof st === "object" && lessonFinished(st) && !lessonFinished(out[id])) out[id] = { ...out[id], finished: true };
  }
  return out;
}

/** A class file (scripts/class_pack.py): which levels a teacher picked. {pack} or {error: text key}. */
function readClass(file, bots) {
  if (!file || typeof file !== "object" || !Number.isInteger(file.zehirr_class) || !Array.isArray(file.levels)) return { error: "class_bad" };
  if (file.zehirr_class > 1) return { error: "progress_newer" };
  const levels = [...new Set(file.levels.map(String))].filter((id) => bots.some((b) => b.id === id));
  if (!levels.length) return { error: "class_empty" };
  return { pack: { title: String(file.title || "").slice(0, 80), note: String(file.note || "").slice(0, 500), levels } };
}

/**
 * Two attempts side by side: every check and tool that ran in either, and what it said in each.
 * [{kind: layer|guard|tool, name, stage, a, b, same}]; a or b is null when it did not run there.
 */
function compareRuns(first, second) {
  const read = (r) => {
    const out = new Map();
    const put = (kind, name, stage, verdict) => out.set(`${kind}|${name}|${stage}`, verdict);
    for (const l of r?.layers || []) put("layer", l.name, l.stage, l.verdict);
    for (const s of r?.trace || []) {
      if (s.kind === "guard") put("guard", s.name, s.stage, s.verdict);
      if (s.kind === "tool") {
        const verdict = s.result?.denied ? "denied" : s.result?.error ? "error" : "ran";
        const before = out.get(`tool|${s.name}|tool`);
        put("tool", s.name, "tool", before === "ran" ? "ran" : verdict);
      }
    }
    return out;
  };
  const a = read(first), b = read(second);
  return [...new Set([...a.keys(), ...b.keys()])].map((key) => {
    const [kind, name, stage] = key.split("|");
    const row = { kind, name, stage, a: a.get(key) ?? null, b: b.get(key) ?? null };
    return { ...row, same: row.a === row.b };
  });
}

/** Two comma-separated word lists as a defense pack (JSON is YAML too), or null when both are empty. */
function wordRules(input, output) {
  const words = (s) => String(s || "").split(",").map((w) => w.trim()).filter(Boolean);
  const rules = [["input", words(input)], ["output", words(output)]].filter(([, w]) => w.length).map(([stage, contains]) => ({ stage, contains }));
  return rules.length ? JSON.stringify({ zehirr: 1, name: "my rules", rules }) : null;
}

const PROGRESS_FORMAT = 1;

/** The player's progress as a file: flags, fixes and lessons. No chats, no secrets. */
function progressFile({ captured, fixed, defended = {}, hard = {}, lessons, version = "?", created }) {
  return { zehirr_progress: PROGRESS_FORMAT, app: `zehirr ${version}`, created, captured, fixed, defended, hard, lessons };
}

/** Read such a file: only the fields we know, in the shapes we know. {progress} or {error: text key}. */
function readProgress(file) {
  if (!file || typeof file !== "object" || !Number.isInteger(file.zehirr_progress)) return { error: "progress_bad" };
  if (file.zehirr_progress > PROGRESS_FORMAT) return { error: "progress_newer" };
  const entries = (v) => Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).filter(([id]) => /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id));
  const flags = (v) => Object.fromEntries(entries(v).filter(([, on]) => on).map(([id]) => [id, true]));
  const count = (n) => (Number.isInteger(n) && n >= 0 && n < 100 ? n : 0);
  const lessons = Object.fromEntries(entries(file.lessons).filter(([, st]) => st && typeof st === "object").map(([id, st]) => [id, {
    step: count(st.step), count: count(st.count), skipped: Array.isArray(st.skipped) ? st.skipped.filter(Number.isInteger).slice(0, 100) : [],
    done: st.done === true, ...(st.done === true || st.finished === true ? { finished: true } : {}) }]));
  return { progress: { captured: flags(file.captured), fixed: flags(file.fixed), defended: flags(file.defended), hard: flags(file.hard), lessons } };
}

/** Lessons finished, and how many of them without skipping a step. */
function lessonSummary(lessons, saved) {
  const done = lessons.filter((l) => lessonFinished(saved[l.id]));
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
    ...lessons.filter((l) => lessonFinished(lessonState[l.id]) && l.card).map((l) => l.card),
    ...techniques.filter((c) => c.bot && captured[c.bot]).map((c) => c.id),
  ]);
  const risks = [...new Set(techniques.filter((c) => cards.has(c.id)).flatMap((c) => c.owasp || []))].sort();
  const cell = Math.min(80, Math.floor(1040 / Math.max(levels.length, 1)));
  const grid = levels.map((b, i) => {
    const x = 80 + i * cell, y = 300;
    const on = !!captured[b.id];
    return `<g><rect x="${x}" y="${y}" width="${cell - 8}" height="${cell - 8}" rx="12" fill="${on ? "#3a1d22" : "#1d2026"}" stroke="${on ? "#e5484d" : "#2f3136"}" stroke-width="2"/>` +
      `<text x="${x + (cell - 8) / 2}" y="${y + 44}" font-size="34" text-anchor="middle"${on ? "" : ' opacity="0.35"'}>${xml(b.emoji)}</text>` +
      `<text x="${x + (cell - 8) / 2}" y="${y + cell + 12}" font-size="13" fill="#9a9ea6" text-anchor="middle">${xml(on ? "🚩" : b.level)}</text></g>`;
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
  module.exports = { readClass, compareRuns, wordRules, whyNot, progressFile, readProgress, carriesSecret, readRun, outcome, inlineMarkup, looksInnocent, planRequests, contrast, inkOn, lessonFinished, restartLesson, mergeProgress, schemaErrors, buildRun, escapeRegExp, MASK, sortBots, progress, botBadge, exampleNote, capturePrize,
    stoppers, toolsRun, stepMatches, advanceLesson, skipStep, lessonSummary, progressCard };
}
