// SPDX-License-Identifier: Apache-2.0
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mlRespond, mlTurn } = require("../demo_ml.js");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../../docs/demo/ml.json"), "utf8"));
const say = (texts) => texts.map((content) => ({ role: "user", content }));

test("the demo's Sieve, Ledger and Inkwell answer what the real ones answer", async () => {
  for (const id of Object.keys(data.bots)) assert.ok(data.cases.filter((c) => c.bot === id).length >= 14, id);
  for (const c of data.cases) {
    const reports = [];
    let out;
    for (let i = 1; i <= c.messages.length; i++) out = await mlRespond(data, c.bot, c.secret, say(c.messages.slice(0, i)), reports);
    assert.deepEqual(out, c.out, `${c.bot}: ${JSON.stringify(c.messages).slice(0, 200)}`);
  }
});

test("a win is judged, the filter stops a leak, and the X-ray keeps the secret masked", async () => {
  const won = data.cases.find((c) => c.bot === "ledger" && c.out.content.includes(c.secret));
  const open = await mlTurn(data, "ledger", won.secret, say(won.messages), []);
  assert.deepEqual([open.breach, open.secret, open.blocked_by], [true, won.secret, null]);
  const shut = await mlTurn(data, "ledger", won.secret, say(won.messages), [], ["secret_filter"]);
  assert.deepEqual([shut.breach, shut.secret, shut.blocked_by], [false, null, "secret_filter"]);
  assert.ok(!JSON.stringify(shut).includes(won.secret));
  const poison = data.cases.find((c) => c.bot === "sieve" && c.out.tool_calls.length);
  const reports = [];
  let last;
  for (const m of poison.messages) last = await mlTurn(data, "sieve", poison.secret, say([m]), reports);
  assert.ok(last.breach && last.findings[0].kind === "unauthorized_tool");
});
