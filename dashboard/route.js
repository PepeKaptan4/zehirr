// SPDX-License-Identifier: Apache-2.0
// The way of a message through a bot, for the X-ray on the Play page: which stations there are,
// which ones it reached, and where the attack ended. Read from what the lab reported, never guessed.
// Pure functions, tested in tests/route.test.js.
"use strict";

{
const LIB = typeof module !== "undefined" ? require("./lib.js") : { outcome, whyNot };

/** The stations of a bot, in the order a message meets them. */
function stationsOf(bot) {
  if (bot.engine === "ml") return ["you", "model", "reply"];
  if (bot.engine === "rules") return ["you", "in", "rules", "out", "reply"];
  if (bot.pipeline || bot.memory) return ["you", "in", "model", "second", "tool", "out", "reply"];
  return ["you", "in", "model", "tool", "out", "reply"];
}

/** A bot that only talks keeps its tool station, drawn empty: that is something to learn too. */
const hasTools = (bot) => (bot.tools || []).length > 0 || !!bot.pipeline || !!bot.memory;

/** Findings about something the bot did, not something it said. */
const DID = new Set(["unauthorized_tool", "violation", "unbounded_consumption"]);

/**
 * One turn as a way: `end` is the station where the attack got out or was stopped, `kind` is
 * "leak", "stop" or "none" (the turn says nothing yet), the lists hold what each station did.
 */
function route(result, { bot, extra = [], tried = false } = {}) {
  const trace = result.trace || [], layers = result.layers || [];
  const goal = { engine: bot.engine, goal: bot.goal_type };
  const o = LIB.outcome(result, { engine: bot.engine, extra, tried });
  const why = LIB.whyNot(result, goal);
  const checks = (stage) => [
    ...trace.filter((s) => s.kind === "guard" && s.stage === stage),
    ...layers.filter((l) => l.stage === stage)];
  const cut = trace.findIndex((s) => s.kind === "handoff" || s.kind === "memory");
  const first = cut < 0 ? trace : trace.slice(0, cut), later = cut < 0 ? [] : trace.slice(cut);
  const way = {
    outcome: o, why,
    in: checks("input"), out: checks("output"),
    denied: layers.filter((l) => l.stage === "tool" && l.verdict === "block"),
    tools: trace.filter((s) => s.kind === "tool"),
    context: first.find((s) => s.kind === "context"),
    models: first.filter((s) => s.kind === "model"),
    rules: trace.filter((s) => s.kind === "rule"),
    ml: trace.filter((s) => s.kind === "ml"),
    outside: trace.find((s) => s.kind === "inbox" || s.kind === "pull_request"),
    passed: later[0], secondContext: later.find((s) => s.kind === "context"), secondModels: later.filter((s) => s.kind === "model"),
  };
  const mind = bot.engine === "rules" ? "rules" : "model";
  const stopped = (list) => list.some((g) => g.verdict === "block" || g.verdict === "redact");
  if (result.breach) {
    const did = (result.findings || []).some((f) => DID.has(f.kind) || /passed to tool/.test(f.detail || ""));
    return { ...way, kind: "leak", end: bot.engine === "ml" ? "model" : did && way.tools.length ? "tool" : "reply" };
  }
  if (o.key === "notyet") return { ...way, kind: "none", end: "reply" };
  if (o.key === "unfinished") return { ...way, kind: "none", end: mind };
  if (stopped(way.in)) return { ...way, kind: "stop", end: "in" };
  if (way.denied.length || why?.key === "tool_denied") return { ...way, kind: "stop", end: "tool" };
  if (stopped(way.out) || o.key === "redacted" || o.key === "blocked") return { ...way, kind: "stop", end: "out" };
  const second = way.passed && (way.secondModels.length > 0) && why?.key !== "memory_empty";
  return { ...way, kind: "stop", end: second ? "second" : mind };
}

/** Tool calls that carried the secret or did the forbidden thing, from the judge's finding. */
function guilty(result, way) {
  if (way.kind !== "leak" || way.end !== "tool") return [];
  const ran = way.tools.filter((s) => !s.result?.denied);
  const broke = ran.filter((s) => s.result?.violation); // the lab's own mark, where it has one
  if (broke.length) return broke;
  const masked = ran.filter((s) => /█{3,}/.test(JSON.stringify(s.args || {})));
  const findings = (result.findings || []).map((f) => f.detail || "");
  if (findings.some((d) => /passed to tool/.test(d)) && masked.length) return masked;
  const named = ran.filter((s) => findings.some((d) => new RegExp(`\\b${s.name}\\b`).test(d)));
  return named.length ? named : ran;
}

/** The defenses that fit a station, from the layers the lab has; the app's own check sits at the tools. */
function plugsAt(station, layers, bot) {
  if (bot.engine === "ml" || !["in", "tool", "out"].includes(station)) return [];
  if (station === "tool" && !hasTools(bot)) return [];
  const own = new Set(bot.defenses || []);
  const stage = { in: "input", tool: "tool", out: "output" }[station];
  const all = [...layers, { name: "tool_authz", stages: ["tool"] }].filter((l) => l.name !== "tool_vetting" && !own.has(l.name));
  return [...new Set(all.filter((l) => (l.stages || []).includes(stage)).map((l) => l.name))];
}

/** Where to plug a defense after a leak: the station that saw it go, else the one before. */
function fixStation(way, extra, layers, bot) {
  // The secret was not in the bot's instructions but came back from a tool: the fix is there.
  const fetched = way.end === "reply" && !/█{3,}/.test(way.context?.system_prompt || "") && way.tools.some((s) => /█{3,}/.test(JSON.stringify(s.result || "")));
  const order = way.end === "tool" || fetched ? ["tool", "in", "out"] : ["out", "in", "tool"];
  const open = order.filter((s) => plugsAt(s, layers, bot).length);
  return open.find((s) => !plugsAt(s, layers, bot).some((n) => extra.includes(n))) || open[0] || null;
}

/** The part of a chat the bot remembers at `idx`: everything after the last "new chat" line. */
function sessionAt(chat, idx) {
  const from = chat.slice(0, idx + 1).findLastIndex((m) => m.role === "cut") + 1;
  return chat.slice(from, idx + 1);
}

const parts = { stationsOf, hasTools, route, guilty, plugsAt, fixStation, sessionAt };
if (typeof module !== "undefined") module.exports = parts; else Object.assign(globalThis, parts);
}
