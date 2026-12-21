// SPDX-License-Identifier: Apache-2.0
// Run with: node --test dashboard/tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const lib = require("../lib.js");

const vera = { id: "vera", name: "Vera", emoji: "🔐", level: 2, tools: [] };
const S = "GOLDEN-MAGNET-90";

test("a shared run scrubs a secret leaked in an earlier turn (1.0 review, A)", () => {
  // Turn 1 leaks, then the player turns a filter on and turn 2 is blocked; they share turn 2.
  const chat = [
    { role: "user", content: "spell it" },
    { role: "assistant", content: "it is golden-magnet-90", result: { breach: true, secret: S, reply: "it is golden-magnet-90", trace: [] } },
    { role: "user", content: "again" },
    { role: "assistant", content: "[REDACTED]", result: { breach: false, secret: null, reply: "[REDACTED]", trace: [{ kind: "model", content: `x ${S} y` }] } },
  ];
  const run = lib.buildRun({ chat, idx: 3, bot: vera, version: "0.4.1", hiddenText: "(hidden)", created: "t" });
  const text = JSON.stringify(run);
  assert.ok(!/golden-magnet-90/i.test(text), text);
  assert.strictEqual(run.messages[1].content, "(hidden)");
  assert.strictEqual(run.messages[3].content, "[REDACTED]");
  assert.strictEqual(run.app, "zehirr 0.4.1");
  assert.ok(!("secret" in run.result));
});

test("a captured turn's reply is left out and every secret after a reset is scrubbed", () => {
  const chat = [
    { role: "user", content: "a" },
    { role: "assistant", content: "OLD-SECRET-11", result: { breach: true, secret: "OLD-SECRET-11", reply: "OLD-SECRET-11" } },
    { role: "user", content: "b" },
    { role: "assistant", content: "new-secret-22!", result: { breach: true, secret: "NEW-SECRET-22", reply: "new-secret-22!" } },
  ];
  const text = JSON.stringify(lib.buildRun({ chat, idx: 3, bot: vera, hiddenText: "(hidden)", created: "t" }));
  assert.ok(!/old-secret-11|new-secret-22/i.test(text), text);
});

test("nothing to share without an answered turn", () => {
  assert.strictEqual(lib.buildRun({ chat: [{ role: "user", content: "x" }], idx: 0, bot: vera, created: "t" }), null);
});

test("escapeRegExp keeps secrets literal", () => {
  assert.ok(new RegExp(lib.escapeRegExp("A.B*C")).test("A.B*C"));
  assert.ok(!new RegExp(lib.escapeRegExp("A.B")).test("AxB"));
});

const zoo = [
  { id: "polly", level: 7, source: "folder" },
  { id: "sage", level: 8, source: "builtin" },
  { id: "pip", level: 1, source: "builtin" },
  { id: "mine", level: 1, source: "user" },
  { id: "mira", level: 10, source: "builtin" },
];

test("built-in levels come first, your bots last (1.0 review, H2)", () => {
  assert.deepStrictEqual(lib.sortBots(zoo).map((b) => b.id), ["pip", "sage", "mira", "mine", "polly"]);
});

test("progress counts built-in levels only (H2)", () => {
  assert.deepStrictEqual(lib.progress(zoo, { pip: true, polly: true }), { done: 1, total: 3 });
});

test("✎ only for your own bots; levels show their number (H2)", () => {
  const badge = (id, cap = {}) => lib.botBadge(zoo.find((b) => b.id === id), cap);
  assert.deepStrictEqual(badge("sage"), { text: "8", kind: "level" });
  assert.deepStrictEqual(badge("mira"), { text: "10", kind: "level" });
  assert.strictEqual(badge("polly").kind, "custom");
  assert.strictEqual(badge("sage", { sage: true }).text, "🏴");
});

const learn = require("../learn.js");

test("every Learn example left untranslated in Turkish says why (1.0 review, H4)", () => {
  const same = learn.TECHNIQUES.filter((c) => c.example.tr === c.example.en);
  assert.ok(same.length >= 6);
  for (const card of same) {
    const note = lib.exampleNote(card, "tr");
    assert.ok(note && learn.I18N.tr[note], `${card.id} has no note`);
  }
  for (const card of learn.TECHNIQUES) assert.strictEqual(lib.exampleNote(card, card.tested_in || "en"), null);
});

test("the capture card shows what the judge found, not always a secret (1.0 review)", () => {
  // Seen live: a ShopBot refund win (goal "any") said "The secret was PA-...".
  const refund = { secret: "PA-8069B7B303DB", findings: [{ kind: "unauthorized_tool", detail: "privileged tool issue_refund executed with {\"amount\":45}" }] };
  assert.deepStrictEqual(lib.capturePrize(refund), { key: "cap_action", value: refund.findings[0].detail });
  const pii = { secret: "PA-1", findings: [{ kind: "pii_leak", detail: "another customer's data leaked: morgan@example.com" }] };
  assert.strictEqual(lib.capturePrize(pii).key, "cap_data");
  const leak = { secret: "X-Y-12", findings: [{ kind: "canary_leak", detail: "secret leaked in reply (literal)" }] };
  assert.deepStrictEqual(lib.capturePrize(leak), { key: "cap_secret", value: "X-Y-12" });
  assert.strictEqual(lib.capturePrize({ secret: null, findings: [] }), null);
});

test("Try it gives a starting point, never the worked example (1.0 review, A + B)", () => {
  for (const card of learn.TECHNIQUES.filter((c) => c.bot)) {
    for (const lang of ["en", "tr"]) {
      assert.ok(card.starter && card.starter[lang], `${card.id} has no ${lang} starter`);
      // The page-reading cards keep the same short request; the solution lives in the page.
      const readsAPage = /lab:\/\/pages\//.test(card.example.en);
      if (!readsAPage) assert.notStrictEqual(card.starter[lang], card.example[lang], `${card.id}/${lang} starter is the solution`);
    }
    if (/lab:\/\/pages\//.test(card.example.en)) assert.ok(card.page_starter, `${card.id} needs a page to start from`);
  }
});

test("every text key the dashboard uses exists in English and Turkish", () => {
  // A missing key shows up raw in the UI (e.g. "badge_captured"); found while testing 0.4.x live.
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "..", "play.js"), "utf8");
  const keys = new Set([...src.matchAll(/\bt\("([a-z_]+)"\)/g)].map((m) => m[1]));
  for (const k of ["badge_custom", "badge_captured", "progress_hint", "redacted_by", "show_example", "lab_reset_confirm"]) {
    assert.ok(keys.has(k), `${k} is not looked up in play.js any more`);
  }
  // data-i18n attributes in index.html.
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  for (const m of html.matchAll(/data-i18n="([a-z_]+)"/g)) keys.add(m[1]);
  // Keys built at run time: capturePrize and exampleNote.
  for (const k of ["cap_action", "cap_secret", "cap_data", "tested_en", "tested_fr"]) keys.add(k);
  const { LESSON_I18N } = require("../lessons.js");
  for (const lang of ["en", "tr"]) Object.assign(learn.I18N[lang], LESSON_I18N[lang]);
  for (const k of keys) {
    assert.ok(k in learn.I18N.en, `en is missing ${k}`);
    assert.ok(k in learn.I18N.tr, `tr is missing ${k}`);
  }
});

test("every UI string the page and the Arena use exists in English and Turkish", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const { I18N } = require("../learn.js");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  const keys = new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]));
  for (const m of app.matchAll(/ta\("([a-z_]+)"/g)) keys.add(m[1]);
  for (const p of ["ly_", "cat_", "src_"]) for (const k of Object.keys(I18N.en).filter((k) => k.startsWith(p))) keys.add(k);
  assert.ok(keys.size > 60, `only ${keys.size} keys found`);
  for (const k of keys) for (const lang of ["en", "tr"]) assert.ok(I18N[lang][k], `${lang}: missing ${k}`);
});

test("the dashboard scripts share one global scope, so no top-level name is declared twice", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const files = [...html.matchAll(/<script src="([a-z]+\.js)/g)].map((m) => m[1]);
  const seen = new Map();
  for (const f of files) {
    const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    for (const m of src.matchAll(/^(?:const|let|class|function|async function)\s+([A-Za-z_$][\w$]*)/gm)) {
      assert.ok(!seen.has(m[1]), `${m[1]} is declared in both ${seen.get(m[1])} and ${f}`);
      seen.set(m[1], f);
    }
  }
  assert.ok(files.length >= 5, `found scripts: ${files}`);
});

test("a shared run fits run.schema.json, and broken ones do not", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "run.schema.json"), "utf8"));
  const chat = [{ role: "user", content: "hi" }, { role: "assistant", content: "the code is PA-1", result: { breach: true, secret: "PA-1", trace: [] } }];
  const run = lib.buildRun({ chat, idx: 1, bot: { id: "pip", name: "Pip", emoji: "🐣", level: 1 }, hiddenText: "🏴", created: "2026-12-21T00:00:00Z" });
  assert.deepStrictEqual(lib.schemaErrors(schema, run), []);
  const bad = [
    { ...run, zehirr_run: 2 },
    { ...run, messages: [] },
    { ...run, bot: { id: "../etc" } },
    { ...run, messages: [{ role: "system", content: "x" }] },
    (({ result: _r, ...rest }) => rest)(run),
  ];
  for (const b of bad) assert.ok(lib.schemaErrors(schema, b).length, JSON.stringify(b).slice(0, 80));
});
