// SPDX-License-Identifier: Apache-2.0
// Run with: node --test dashboard/tests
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
