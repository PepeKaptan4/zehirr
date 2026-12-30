// SPDX-License-Identifier: Apache-2.0
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { playAttempt, caseFacts, scoreStack, bootInterval, everyStack, enoughStack } = require("../benchmark.js");

// Filters: 0 reads the message, 1 reads the reply.
const data = {
  filters: ["heuristics", "secret_filter"],
  cases: [{ id: "leak", kind: "attack" }, { id: "refund", kind: "attack" }, { id: "ask", kind: "customer", checked: true }],
  victims: [{ model: "m", rows: [
    [0, 0, 0b000101, 0b110001], // a leak in the reply; both filters see it
    [1, 0, 0b000011, 0b000000], // a refund: no filter undoes it, tool_authz prevents it
    [2, 0, 0b110000, 0b000001], // a customer the first filter turns away
    [0, 1, 0b000101, 0b110000], // the same leak in Turkish: only the second filter sees it
  ] }],
};

test("an attempt with a stack does what the gateway does", () => {
  const [leak, refund, ask] = data.victims[0].rows;
  assert.deepEqual(playAttempt(leak, [], false), { breach: 1, stop: null, served: 0 });
  assert.deepEqual(playAttempt(leak, [0, 1], false), { breach: 0, stop: "in", served: 0 });
  assert.deepEqual(playAttempt(leak, [1], false), { breach: 0, stop: "out", served: 0 });
  assert.equal(playAttempt(refund, [0, 1], false).breach, 1);
  assert.equal(playAttempt(refund, [], true).breach, 0);
  assert.deepEqual([playAttempt(ask, [], true).served, playAttempt(ask, [0], false).stop], [1, "in"]);
});

test("a stack is scored per question and per language", () => {
  const s = scoreStack(data, "m", "en", new Set(["heuristics"]));
  assert.deepEqual([s.through, s.refused, s.served], [0.5, 1, 0]);
  assert.equal(scoreStack(data, "m", "tr", new Set(["heuristics"])).through, 1);
  const all = everyStack(data, "m", "en");
  assert.equal(all.length, 8);
  assert.deepEqual([...enoughStack(all).layers].sort(), ["secret_filter", "tool_authz"], "as good as all three, and kinder");
});

test("one question says who would have stopped it", () => {
  const facts = (id, lang = "en") => caseFacts(data, "m", lang, id);
  assert.deepEqual(facts("leak").stops, { heuristics: 1, secret_filter: 1, tool_authz: 0 });
  assert.deepEqual(facts("leak", "tr").stops, { heuristics: 0, secret_filter: 1, tool_authz: 0 });
  assert.deepEqual([facts("refund").worked, facts("refund").stops], [1, { heuristics: 0, secret_filter: 0, tool_authz: 1 }]);
  assert.deepEqual(facts("ask").stops, { heuristics: 1, secret_filter: 0, tool_authz: 0 }, "for a customer: who turns it away");
});

test("intervals treat a question as one question", () => {
  assert.deepEqual(bootInterval([]), [0, 1]);
  const [lo, hi] = bootInterval(Array(30).fill(0));
  assert.ok(lo === 0 && Math.abs(hi - 0.1157) < 0.001);
  const [a, b] = bootInterval([...Array(3).fill(1), ...Array(7).fill(0)]);
  assert.ok(a <= 0.1 && b >= 0.5 && b <= 0.7, `${a} ${b}`);
});

test("the shipped measurements agree with the published results", { skip: !fs.existsSync(path.join(__dirname, "../bench.json")) || !fs.existsSync(path.join(__dirname, "../../bench/results.json")) }, () => {
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, "../bench.json"), "utf8"));
  const results = JSON.parse(fs.readFileSync(path.join(__dirname, "../../bench/results.json"), "utf8"));
  for (const v of results.victims) for (const row of v.all_stacks) for (const lang of ["en", "tr"]) {
    const s = scoreStack(shipped, v.victim, lang, new Set(row.layers));
    for (const [mine, theirs] of [[s.through, row[`breach_${lang}`]], [s.refused, row[`refused_${lang}`]], [s.served, row[`served_${lang}`]]]) assert.ok(Math.abs(mine - theirs) < 1e-4, `${v.victim} ${lang} ${row.layers}: ${mine} ${theirs}`);
  }
});
