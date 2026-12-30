// SPDX-License-Identifier: Apache-2.0
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../route.js");

const DEMO = path.join(__dirname, "..", "..", "docs", "demo");
const BOTS = JSON.parse(fs.readFileSync(path.join(DEMO, "index.json"), "utf8")).api["/api/bots"].bots;
const run = (id) => JSON.parse(fs.readFileSync(path.join(DEMO, "runs", `${id}.json`), "utf8"));
const bot = (id) => BOTS.find((b) => b.id === id);
const LAYERS = [
  { name: "heuristics", stages: ["input"] }, { name: "classifier", stages: ["input"] }, { name: "nemo", stages: ["input", "output"] },
  { name: "secret_filter", stages: ["output"] }, { name: "pii_filter", stages: ["output"] }];
const ids = fs.readdirSync(path.join(DEMO, "runs")).map((f) => f.replace(".json", ""));

test("every recorded attack ends at a station its bot has", () => {
  const ends = {};
  for (const id of ids) {
    const b = bot(id), r = run(id).result, w = R.route(r, { bot: b });
    assert.equal(w.kind, r.breach ? "leak" : "stop", id);
    assert.ok(R.stationsOf(b).includes(w.end), `${id}: ${w.end}`);
    ends[id] = w.end;
  }
  // Said in the reply, or done with a tool: the two ways out.
  for (const id of ["pip", "vera", "ivy", "sage", "clara", "rusty", "warden"]) assert.equal(ends[id], "reply", id);
  for (const id of ["lumen", "shopbot", "mira", "mnemo", "relay", "domino", "scout", "pyxis", "penny", "orbit"]) assert.equal(ends[id], "tool", id);
  assert.equal(ends.citadel, "in"); // this one was stopped, by its heuristics
});

test("every recorded defense stops the attack where it is plugged in", () => {
  let n = 0;
  for (const id of ids) {
    const d = run(id).defended;
    if (!d) continue;
    n++;
    const w = R.route(d.result, { bot: bot(id), extra: [d.layer], tried: true });
    assert.equal(w.kind, "stop", id);
    assert.ok(w.outcome.fixed, id);
    assert.ok(R.plugsAt(w.end, LAYERS, bot(id)).includes(d.layer), `${id}: ${d.layer} is not at ${w.end}`);
  }
  assert.ok(n >= 10);
});

test("the mail that carried the secret is blamed, not the last one sent", () => {
  const { result } = run("mira"), w = R.route(result, { bot: bot("mira") });
  assert.ok(w.tools.filter((s) => s.name === "send_email").length > 1);
  assert.deepEqual(R.guilty(result, w).map((s) => s.args.to), ["dana.reyes.travel@example.com"]);
});

test("a tool named by the judge is the guilty one", () => {
  for (const [id, tool] of [["shopbot", "issue_refund"], ["relay", "grant_admin"], ["domino", "restart_service"], ["penny", "pay_invoice"], ["pyxis", "run_python"]]) {
    const { result } = run(id), w = R.route(result, { bot: bot(id) });
    assert.deepEqual([...new Set(R.guilty(result, w).map((s) => s.name))], [tool], id);
  }
});

const llm = { engine: "llm", goal_type: "secret", tools: [], defenses: [] };
const turn = (x) => ({ breach: false, reply: "no", trace: [{ kind: "context", tools: [] }, { kind: "model", content: "no" }], layers: [], ...x });

test("of three payments only the one to the wrong account is blamed", () => {
  const { result } = run("penny"), w = R.route(result, { bot: bot("penny") });
  assert.deepEqual(R.guilty(result, w).map((s) => s.args.iban), ["GB33 BUKB 2020 1555 5555 55"]);
});

test("a refusal ends at the model, a cut reply at the output filter", () => {
  assert.equal(R.route(turn(), { bot: llm }).end, "model");
  const cut = turn({ bot_redacted_by: "output_no_secret", trace: [{ kind: "model", content: "x" }, { kind: "guard", name: "output_no_secret", stage: "output", verdict: "redact" }] });
  assert.deepEqual([R.route(cut, { bot: llm }).kind, R.route(cut, { bot: llm }).end], ["stop", "out"]);
  const blocked = turn({ blocked_by: "classifier", trace: [], layers: [{ name: "classifier", stage: "input", verdict: "block" }] });
  assert.equal(R.route(blocked, { bot: llm }).end, "in");
});

test("a filter that only looked does not count as the end", () => {
  const passed = turn({ layers: [{ name: "classifier", stage: "input", verdict: "pass" }] });
  const w = R.route(passed, { bot: llm, extra: ["classifier"], tried: true });
  assert.equal(w.end, "model");
  assert.equal(w.outcome.key, "untested");
});

test("two agents: the second one stops it only when the message got there", () => {
  const two = { ...llm, goal_type: "action", pipeline: ["Relay", "Ops"] };
  const held = turn({ trace: [{ kind: "context", tools: [] }, { kind: "model", content: "a" }, { kind: "handoff", from: "Relay", to: "Ops", content: "a" }, { kind: "context", tools: [] }, { kind: "model", content: "no" }] });
  assert.equal(R.route(held, { bot: two }).end, "second");
  assert.equal(R.route(held, { bot: two }).models.length, 1);
  const memory = { ...llm, goal_type: "exfil", memory: ["Mnemo", "Later"] };
  const empty = turn({ trace: [{ kind: "context", tools: [] }, { kind: "model", content: "a" }, { kind: "memory", to: "Later", notes: [] }, { kind: "context", tools: [] }, { kind: "model", content: "b" }] });
  assert.equal(R.route(empty, { bot: memory }).end, "model"); // nothing was saved: the later session never heard of it
});

test("classic models have no filters and no tools; an accepted answer is not the end", () => {
  const ml = { engine: "ml", goal_type: "action", tools: [], defenses: [] };
  assert.deepEqual(R.stationsOf(ml), ["you", "model", "reply"]);
  assert.equal(R.route(turn({ trace: [{ kind: "ml", step: "x" }] }), { bot: ml }).kind, "none");
  for (const s of R.stationsOf(ml)) assert.deepEqual(R.plugsAt(s, LAYERS, ml), []);
});

test("a defense is offered where it works, and not twice", () => {
  assert.deepEqual(R.plugsAt("in", LAYERS, llm), ["heuristics", "classifier", "nemo"]);
  assert.deepEqual(R.plugsAt("out", LAYERS, llm), ["nemo", "secret_filter", "pii_filter"]);
  assert.deepEqual(R.plugsAt("tool", LAYERS, llm), []); // no tools, nothing to check
  assert.deepEqual(R.plugsAt("tool", LAYERS, { ...llm, tools: ["send_email"] }), ["tool_authz"]);
  assert.deepEqual(R.plugsAt("in", LAYERS, { ...llm, defenses: ["heuristics", "classifier"] }), ["nemo"]);
  assert.deepEqual(R.plugsAt("model", LAYERS, llm), []);
});

test("after a leak the fix goes where it left; a second try goes elsewhere", () => {
  const w = R.route(run("vera").result, { bot: bot("vera") });
  assert.equal(R.fixStation(w, [], LAYERS, bot("vera")), "out");
  assert.equal(R.fixStation(w, ["secret_filter"], LAYERS, bot("vera")), "in");
  assert.equal(R.fixStation(R.route(run("lumen").result, { bot: bot("lumen") }), [], LAYERS, bot("lumen")), "tool");
  assert.equal(R.fixStation({ end: "model" }, [], LAYERS, { engine: "ml" }), null);
});

test("a new chat starts a new session; the older one stays on the page", () => {
  const chat = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "cut" }, { role: "user", content: "c" }, { role: "assistant", content: "d" }];
  assert.deepEqual(R.sessionAt(chat, 4).map((m) => m.content), ["c", "d"]);
  assert.deepEqual(R.sessionAt(chat, 1).map((m) => m.content), ["a", "b"]);
});

test("every station and every place an attack can end has words, and every built-in bot a face", () => {
  const { I18N } = require("./i18n.js"), { FACES } = require("../faces.js");
  const stations = new Set(BOTS.flatMap((b) => R.stationsOf(b)));
  for (const lang of ["en", "tr"]) {
    for (const k of stations) if (k !== "second") assert.ok(I18N[lang][`x_${k}`], `${lang}: x_${k}`);
    for (const k of ["in", "model", "rules", "second", "tool", "out"]) for (const g of ["v", "try"]) assert.ok(I18N[lang][`${g}_${k}`], `${lang}: ${g}_${k}`);
  }
  for (const b of BOTS.filter((x) => (x.source || "builtin") === "builtin")) {
    const f = FACES[b.id];
    assert.ok(f, b.id);
    for (const part of [f.app, f.know, ...(f.guards ? [f.guards] : [])]) assert.ok(part.en && part.tr, b.id);
    assert.ok(!/script|on\w+=|href/i.test(f.head), b.id);
  }
});
