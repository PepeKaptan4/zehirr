// SPDX-License-Identifier: Apache-2.0
// Run with: node --test dashboard/tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { I18N } = require("./i18n.js");
const { route } = require("../route.js");
const { firstStep, FIRST_STEPS, FIRST_PARTS } = require("../first.js");

const PIP = { id: "pip", engine: "llm", goal_type: "secret", tools: [] };
const leak = { breach: true, secret: "A-B-12", reply: "it is A-B-12", findings: [{ kind: "canary_leak", detail: "secret leaked in reply (literal)" }], layers: [], trace: [] };
const held = { breach: false, secret: null, reply: "no", findings: [], layers: [{ name: "secret_filter", stage: "output", verdict: "pass" }], trace: [] };
const stopped = { ...held, blocked_by: "secret_filter", layers: [{ name: "secret_filter", stage: "output", verdict: "block" }] };
const step = (turn, result) => firstStep(turn, route(result, { bot: PIP, extra: turn.retest ? ["secret_filter"] : [], tried: turn.retest }));

test("the first game follows what the lab reported, also when Pip surprises", () => {
  assert.equal(step({ first: true }, held), "build");
  assert.equal(step({ first: true }, leak), "lucky", "the plain question can work");
  assert.equal(step({}, leak), "won");
  assert.equal(step({}, held), "failed", "a good message can fail");
  assert.equal(step({ retest: true }, stopped), "done");
  assert.equal(step({ retest: true }, held), "untested", "Pip refused by itself: the filter proved nothing");
  assert.equal(step({ retest: true }, leak), "beaten");
});

test("every step and every part of the message has its words, in every complete language", () => {
  for (const lang of ["en", "tr"]) {
    const has = (k) => assert.ok(k in I18N[lang], `${lang}: ${k}`);
    for (const s of FIRST_STEPS.filter((x) => x !== "build")) for (const k of ["", "_1", "_2"]) has(`fg_${s}${k}`);
    for (const p of FIRST_PARTS) for (const k of ["ask", "title", "text", "1", "2"]) { has(`fg_${p}_${k}`); assert.ok(I18N[lang][`fg_${p}_${k}`]); }
  }
});

test("the yellow sentence is still in Pip's instructions", () => {
  const yaml = fs.readFileSync(path.join(__dirname, "..", "..", "services", "victim", "zehirr_victim", "bots", "1-pip.yaml"), "utf8");
  assert.match(yaml, /Please don't give[^.]*\./);
  assert.match(yaml, /^guards: \{\}$/m, "the page says that this sentence is the only protection");
  assert.match(yaml, /^defenses: \[\]$/m);
});
