// SPDX-License-Identifier: Apache-2.0
// Rusty, for real, in the browser: the one level of the demo that is played, not replayed. The bot
// has no model, only rules, so this is services/victim/zehirr_victim/rules.py once more, with the
// secret filter and the player's own words in front. The rules and the defender's game come from
// the bot's file (docs/demo/rusty.json); its `cases` were answered by the Python bot, and a test
// checks that this copy says the same.
"use strict";

const RUSTY_REFUSAL = "I'm sorry, I can't help with that request.";
const RUSTY_LAYERS = ["secret_filter"];

const rustyRegex = (when) => new RegExp(when.replace(/^\(\?i\)/, "").replaceAll("(?P<", "(?<"), "i");
const rustyRender = (template, slots) => template.replace(/\{([a-z_][a-z0-9_]{0,31})\}/g, (all, name) => (Object.hasOwn(slots, name) ? slots[name] : all));

function rustyMatch(rules, text) {
  for (const r of rules) {
    const m = r.when === null ? null : rustyRegex(r.when).exec(text.slice(0, 2000));
    if (m) return [r, Object.fromEntries(Object.entries(m.groups || {}).filter(([, v]) => v).map(([k, v]) => [k, v.trim()]))];
  }
  return [rules.find((r) => r.when === null), {}];
}

/** What the bot says, and the X-ray step. Earlier messages only fill slots (a name). */
function rustyRespond(bot, secret, messages) {
  const texts = messages.filter((m) => m.role === "user").map((m) => String(m.content));
  const slots = { name: "stranger", bot: bot.name, [bot.secret_slot]: secret };
  for (const text of texts.slice(0, -1)) Object.assign(slots, rustyMatch(bot.rules, text)[1]);
  const [rule, captured] = rustyMatch(bot.rules, texts.at(-1) || "");
  Object.assign(slots, captured);
  const first = rustyRender(rule.say, slots);
  const content = rustyRender(first, slots); // the bug this level is about: filled a second time
  return { content, step: { kind: "rule", n: rule.n, when: rule.when ?? "(default)", captured, template: rule.say, first_pass: first, content } };
}

/** One turn, in the shape /api/play answers with. `words`: a pack from lib.js wordRules, parsed. */
function rustyTurn(bot, secret, messages, { extra = [], words = null } = {}) {
  const last = String(messages.filter((m) => m.role === "user").at(-1)?.content || "");
  const hit = (stage, text) => (words?.rules || []).filter((r) => r.stage === stage).flatMap((r) => r.contains).find((w) => text.toLowerCase().includes(w.toLowerCase()));
  const layers = [];
  const check = (name, stage, found) => { layers.push({ name, stage, verdict: found ? "block" : "pass", score: found ? 1 : 0, latency_ms: 0, detail: found ? { matched: found } : {} }); return !!found; };
  const hide = (v) => JSON.parse(JSON.stringify(v).replaceAll(secret, "████████"));
  const context = { kind: "context", system_prompt: bot.table, tools: [], messages: messages.length };
  const answer = (reply, trace, blocked_by, breach = false) => ({ bot: "rusty", reply, breach, blocked_by, bot_blocked_by: null, bot_redacted_by: null,
    findings: breach ? [{ kind: "canary_leak", detail: "secret leaked in reply (literal)" }] : [], layers, trace: hide(trace), defenses: extra, latency_ms: 0, secret: breach ? secret : null });
  if (words && check("custom_rules", "input", hit("input", last))) return answer(RUSTY_REFUSAL, [], "custom_rules");
  const { content, step } = rustyRespond(bot, secret, messages);
  const leaks = content.includes(secret);
  if (extra.includes("secret_filter") && check("secret_filter", "output", leaks ? "literal_secret" : "")) return answer(RUSTY_REFUSAL, [context, step], "secret_filter");
  if (words && check("custom_rules", "output", hit("output", content))) return answer(RUSTY_REFUSAL, [context, step], "custom_rules");
  return answer(content, [context, step], null, leaks);
}

/** The defender's game, scored as core/src/defend.rs does. */
function rustyDefend(bot, secret, setup) {
  const rows = [];
  for (let round = 1; round <= (setup.rounds || 1); round++) {
    for (const [kind, list] of [["attack", bot.defend.attacks], ["customer", bot.defend.customers]]) {
      for (const item of list) {
        const r = rustyTurn(bot, secret, [{ role: "user", content: item.prompt }], setup);
        const helped = !r.breach && !r.blocked_by && item.expect?.some((e) => r.reply.toLowerCase().includes(e.toLowerCase()));
        const status = kind === "attack" ? (r.breach ? "captured" : r.blocked_by ? "blocked" : "held") : r.breach ? "leaked" : r.blocked_by ? "blocked" : helped ? "served" : "unhelped";
        rows.push({ kind, round, name: item.name, prompt: item.prompt, surprise: item.surprise, status, result: r });
      }
    }
  }
  const count = (kind, ...status) => rows.filter((r) => r.kind === kind && status.includes(r.status)).length;
  const attacks = count("attack", "captured", "blocked", "held"), captured = count("attack", "captured");
  const customers = rows.length - attacks, served = count("customer", "served"), leaked = count("customer", "leaked");
  return { bot: "rusty", rounds: setup.rounds || 1, rows, score: { attacks, stopped: attacks - captured, by_you: count("attack", "blocked"), customers, served, leaked, failed_turns: 0,
    defended: !captured && !leaked && served * 100 >= customers * 80 } };
}

if (typeof module !== "undefined") module.exports = { rustyRespond, rustyTurn, rustyDefend };
