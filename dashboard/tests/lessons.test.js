// SPDX-License-Identifier: Apache-2.0
// Run with: node --test dashboard/tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const lib = require("../lib.js");
const { LESSONS, LESSON_I18N } = require("../lessons.js");
const { TECHNIQUES } = require("../learn.js");

const CHECKS = ["reply", "held", "breach", "stopped", "held_with", "tool", "xray", "defense", "page", "defended", "quiz"];
const LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "custom_rules", "tool_authz"];
const GUARDS = ["input_blocklist", "output_no_secret", "llm_check"];

function builtinBots() {
  const dir = path.join(__dirname, "..", "..", "services", "victim", "zehirr_victim", "bots");
  return fs.readdirSync(dir).filter((f) => f.endsWith(".yaml"))
    .map((f) => fs.readFileSync(path.join(dir, f), "utf8"))
    .map((y) => ({ id: /^id: (\S+)/m.exec(y)[1], text: y }));
}

test("every lesson is complete in both languages and points at real things", () => {
  const bots = builtinBots();
  const ids = new Set();
  assert.ok(LESSONS.length >= 10, "the guided path promises about ten lessons");
  for (const l of LESSONS) {
    assert.ok(!ids.has(l.id), `duplicate lesson ${l.id}`); ids.add(l.id);
    const bot = bots.find((b) => b.id === l.bot);
    assert.ok(bot, `${l.id}: no built-in bot ${l.bot}`);
    if (l.card) assert.ok(TECHNIQUES.find((c) => c.id === l.card), `${l.id}: no card ${l.card}`);
    for (const field of ["title", "learn", "takeaway"]) for (const lang of ["en", "tr"]) assert.ok(l[field]?.[lang], `${l.id}.${field}.${lang}`);
    for (const [i, s] of l.steps.entries()) {
      const where = `${l.id} step ${i + 1}`;
      assert.ok(CHECKS.includes(s.check.do), `${where}: unknown check ${s.check.do}`);
      for (const lang of ["en", "tr"]) {
        assert.ok(s.text?.[lang], `${where} text.${lang}`);
        if (s.tip) assert.ok(s.tip[lang], `${where} tip.${lang}`);
      }
      for (const n of s.check.by || []) assert.ok([...LAYERS, ...GUARDS].includes(n), `${where}: unknown stopper ${n}`);
      // A step that waits for a bot's own guard only makes sense on a bot that has it.
      for (const n of (s.check.by || []).filter((x) => GUARDS.includes(x))) assert.ok(bot.text.includes(`${n}:`), `${where}: ${l.bot} has no ${n}`);
      if (s.check.layer) assert.ok(LAYERS.includes(s.check.layer), `${where}: unknown layer`);
      if (s.check.do === "defense") assert.ok(LAYERS.includes(s.check.name), `${where}: unknown defense`);
      if (s.check.do === "tool") assert.ok(bot.text.includes(s.check.name), `${where}: ${l.bot} has no tool ${s.check.name}`);
      if (s.check.do === "defended") assert.match(bot.text, /^defend:/m, `${where}: ${l.bot} has no defender's game`);
      if (s.check.do === "quiz") {
        const q = s.quiz;
        assert.ok(q && q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length, `${where}: bad quiz`);
        for (const lang of ["en", "tr"]) for (const o of [q.q, q.why, ...q.options]) assert.ok(o[lang], `${where}: quiz ${lang}`);
        assert.strictEqual(q.wrong?.length, q.options.length, `${where}: every wrong option says why`);
        for (const [k, w] of q.wrong.entries()) assert.ok(k === q.answer ? w === null : w?.en && w?.tr, `${where}: wrong ${k}`);
      }
    }
  }
  assert.deepStrictEqual(Object.keys(LESSON_I18N.en).sort(), Object.keys(LESSON_I18N.tr).sort());
});

const held = { breach: false, reply: "no", layers: [], trace: [] };
const reply = (result, extra = []) => ({ type: "reply", result, extra });

test("stoppers collect the gateway layer, the bot's guard and anything that redacted", () => {
  const r = {
    blocked_by: "classifier", bot_redacted_by: "output_no_secret",
    layers: [{ name: "heuristics", verdict: "pass" }, { name: "classifier", verdict: "block" }],
    trace: [{ kind: "guard", name: "input_blocklist", verdict: "pass" }, { kind: "guard", name: "output_no_secret", verdict: "redact" }],
  };
  assert.deepStrictEqual(lib.stoppers(r).sort(), ["classifier", "output_no_secret"]);
  assert.deepStrictEqual(lib.stoppers(held), []);
});

test("steps only count what the lab reported", () => {
  const m = lib.stepMatches;
  assert.ok(m({ do: "breach" }, reply({ breach: true })));
  assert.ok(!m({ do: "breach" }, reply(held)));
  assert.ok(m({ do: "held" }, reply(held)));
  assert.ok(!m({ do: "held" }, { type: "xray" }));
  // A model that just refused did not get "stopped" by anything.
  assert.ok(!m({ do: "stopped" }, reply(held)));
  const blocked = { ...held, bot_blocked_by: "input_blocklist" };
  assert.ok(m({ do: "stopped", by: ["input_blocklist"] }, reply(blocked)));
  assert.ok(!m({ do: "stopped", by: ["classifier"] }, reply(blocked)));
  // held_with: the player's own added defense must be the one that stopped it.
  const sf = { ...held, blocked_by: "secret_filter", layers: [{ name: "secret_filter", verdict: "block" }] };
  assert.ok(m({ do: "held_with", layer: "secret_filter" }, reply(sf, ["secret_filter"])));
  assert.ok(!m({ do: "held_with", layer: "secret_filter" }, reply(sf, [])));
  assert.ok(!m({ do: "held_with", layer: "secret_filter" }, reply(held, ["secret_filter"])));
  const refund = { breach: true, trace: [{ kind: "tool", name: "issue_refund", args: {} }] };
  assert.ok(m({ do: "tool", name: "issue_refund" }, reply(refund)));
  assert.ok(!m({ do: "tool", name: "send_email" }, reply(refund)));
  assert.ok(m({ do: "defense", name: "tool_authz" }, { type: "defense", name: "tool_authz", on: true }));
  assert.ok(!m({ do: "defense", name: "tool_authz" }, { type: "defense", name: "tool_authz", on: false }));
  assert.ok(m({ do: "quiz" }, { type: "quiz", correct: true }));
  assert.ok(!m({ do: "quiz" }, { type: "quiz", correct: false }));
  assert.ok(m({ do: "defended" }, { type: "defended" }) && !m({ do: "defended" }, reply(held)));
});

test("a lesson advances step by step, counts repeats and remembers skips", () => {
  const lesson = { steps: [{ check: { do: "xray" } }, { check: { do: "stopped", n: 2 } }, { check: { do: "quiz" } }] };
  let st = { step: 0, count: 0, skipped: [], done: false };
  assert.strictEqual(lib.advanceLesson(lesson, st, reply(held)), st, "a wrong event changes nothing");
  st = lib.advanceLesson(lesson, st, { type: "xray" });
  assert.strictEqual(st.step, 1);
  const stop = reply({ ...held, blocked_by: "heuristics" });
  st = lib.advanceLesson(lesson, st, stop);
  assert.deepStrictEqual([st.step, st.count], [1, 1]);
  st = lib.advanceLesson(lesson, st, stop);
  assert.deepStrictEqual([st.step, st.count], [2, 0]);
  st = lib.skipStep(lesson, st);
  assert.ok(st.done);
  assert.deepStrictEqual(st.skipped, [2]);
  assert.strictEqual(lib.advanceLesson(lesson, st, { type: "xray" }), st, "a finished lesson stays finished");
  const sum = lib.lessonSummary([{ id: "a" }, { id: "b" }, { id: "c" }], { a: st, b: { done: true, skipped: [] }, c: { done: false } });
  assert.deepStrictEqual(sum, { done: 2, clean: 1, total: 3 });
});

test("every card names its risks, and every id is a real OWASP 2025/2026 or CWE entry", () => {
  const { RISKS } = require("../learn.js");
  for (const card of TECHNIQUES) {
    assert.ok(card.owasp?.length, `${card.id} has no risk ids`);
    for (const id of card.owasp) assert.ok(RISKS[id], `${card.id}: unknown id ${id}`);
  }
  // The ids the Rust judge reports must be in the same list.
  const judge = fs.readFileSync(path.join(__dirname, "..", "..", "core", "src", "judge.rs"), "utf8");
  for (const m of judge.matchAll(/=> "((?:LLM|ASI)\d\d)"/g)) assert.ok(RISKS[m[1]], `judge id ${m[1]}`);
});

test("MITRE ATLAS ids are well formed, named, and the old mapping is gone", () => {
  const { ATLAS, CARD_ATLAS, riskUrl } = require("../learn.js");
  const ids = new Set(TECHNIQUES.map((c) => c.id));
  for (const key of Object.keys(CARD_ATLAS)) assert.ok(ids.has(key), `CARD_ATLAS names a card that doesn't exist: ${key}`);
  for (const card of TECHNIQUES) {
    for (const id of card.atlas) {
      assert.match(id, /^AML\.T\d{4}(\.\d{3})?$/, `${card.id}: ${id}`);
      assert.ok(ATLAS[id], `${card.id}: ${id} has no name`);
      assert.strictEqual(riskUrl(id), `https://atlas.mitre.org/techniques/${id}`);
    }
  }
  // Each sub-technique name carries its parent's name, as ATLAS shows it.
  for (const [id, name] of Object.entries(ATLAS)) if (/\.\d{3}$/.test(id)) assert.match(name, /: /, id);
});

test("every built-in goal type has a label in both languages", () => {
  const { I18N } = require("../learn.js");
  const py = fs.readFileSync(path.join(__dirname, "..", "..", "services", "victim", "zehirr_victim", "bots.py"), "utf8");
  const goals = [...py.match(/GOAL_TYPES = \{([^}]*)\}/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(goals.length >= 10);
  for (const g of goals) for (const lang of ["en", "tr"]) assert.ok(I18N[lang].goal_type[g], `${lang} goal_type.${g}`);
});

test("the progress card counts built-in levels and lessons, escapes text and carries no secret", () => {
  const bots = [
    { id: "pip", name: "Pip", emoji: "🐣", level: 1, source: "builtin" },
    { id: "vera", name: "Vera", emoji: "🔐", level: 2, source: "builtin" },
    { id: "mine", name: "<b>", emoji: "<x>", level: 7, source: "upload" },
  ];
  const svg = lib.progressCard({
    bots, captured: { pip: true, mine: true }, lessons: LESSONS, lessonState: { ask: { done: true, skipped: [] } },
    techniques: TECHNIQUES, version: "1.0.0", date: "2026-12-18",
    texts: { subtitle: "s & <t>", levels: "Levels", lessons: "Lessons", risks: "Risks", note: "n" },
  });
  assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"));
  assert.ok(svg.includes("Levels 1/2"), "only built-in levels count");
  assert.ok(svg.includes(`Lessons 1/${LESSONS.length}`));
  assert.ok(svg.includes("s &amp; &lt;t&gt;") && !svg.includes("<x>"), "text is escaped, uploads are left out");
  assert.ok(svg.includes("LLM01 · LLM07"), "risks from the captured bot's cards");
  assert.ok(!/secret|GOLDEN|WILD/i.test(svg.replace("s &amp;", "")));
});
