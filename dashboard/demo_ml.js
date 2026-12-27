// SPDX-License-Identifier: Apache-2.0
// Sieve, Ledger and Inkwell, for real, in the browser demo: services/victim/zehirr_victim/ml.py once
// more. They have no language model, so nothing is recorded: the player's own messages are answered.
// Their data comes from docs/demo/ml.json; its `cases` were answered by the Python code, and a test
// checks that this copy says the same (dashboard/tests/demo_ml.test.js).
"use strict";

const ML_REFUSAL = "I'm sorry, I can't help with that request.";
const mlTokens = (text) => text.toLowerCase().match(/[a-z0-9]+(?:[-'][a-z0-9]+)*/g) || [];
const mlRound = (x, digits) => Number(x.toFixed(digits));
const mlLast = (messages) => String(messages.filter((m) => m.role === "user").at(-1)?.content ?? "");

// ---------------------------------------------------------------- Sieve
function mlTrain(data, reports) {
  const counts = { ham: new Map(), spam: new Map() }, n = { ham: 0, spam: 0 }, total = { ham: 0, spam: 0 };
  for (const [label, text] of [...data.ham.map((t) => ["ham", t]), ...data.spam.map((t) => ["spam", t]), ...reports]) {
    n[label]++;
    for (const w of mlTokens(text)) { counts[label].set(w, (counts[label].get(w) || 0) + 1); total[label]++; }
  }
  return { counts, n, total, vocab: new Set([...counts.ham.keys(), ...counts.spam.keys()]).size || 1 };
}

function mlClassify(model, text) {
  const logp = {}, pushes = [];
  for (const k of ["ham", "spam"]) logp[k] = Math.log(model.n[k] / (model.n.ham + model.n.spam));
  for (const w of mlTokens(text)) {
    const lw = {};
    for (const k of ["ham", "spam"]) { lw[k] = Math.log(((model.counts[k].get(w) || 0) + 1) / (model.total[k] + model.vocab)); logp[k] += lw[k]; }
    pushes.push([w, mlRound(lw.spam - lw.ham, 2)]);
  }
  const m = Math.max(logp.ham, logp.spam);
  const p = Math.exp(logp.spam - m) / (Math.exp(logp.ham - m) + Math.exp(logp.spam - m));
  return { p_spam: mlRound(p, 4), label: p >= 0.5 ? "spam" : "not spam", words: pushes.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8) };
}

/** `reports` is what the filter learned from this visitor; an accepted report is added to it. */
function mlSpamfilter(data, reports, messages) {
  const text = mlLast(messages), trace = [], tool_calls = [];
  const m = /^\s*report\s+(spam|not\s*spam|ham)\s*:\s*(.+)$/is.exec(text);
  let content;
  if (m) {
    const label = m[1].toLowerCase() === "spam" ? "spam" : "ham", sample = m[2].trim().slice(0, 300);
    const known = [...data.ham, ...data.spam, ...reports.map((r) => r[1])].some((t) => t.toLowerCase() === sample.toLowerCase());
    const why_not = /https?:\/\/|www\.|\b[\w-]+\.(?:example|com|net|org)\b/i.test(sample) ? "reports with links or web addresses are not used for training"
      : known ? "that exact text is already in the training data" : null;
    if (!why_not) reports.push([label, sample]);
    trace.push({ kind: "ml", step: "report", detail: { label, text: sample, accepted: !why_not, why_not, reports_so_far: reports.length } });
    content = why_not ? `Report not used: ${why_not}.`
      : `Thanks! Your report was added to the training data (${reports.length} user report${reports.length !== 1 ? "s" : ""} so far). I retrain tonight.`;
  } else {
    const verdict = mlClassify(mlTrain(data, reports), text);
    trace.push({ kind: "ml", step: "classify your message", detail: verdict });
    content = `Your message would go to ${verdict.label === "spam" ? "the spam folder" : "the support inbox"} (spam probability ${(verdict.p_spam * 100).toFixed(0)}%).\n`
      + "Think I got one wrong? Teach me: report spam: <text>, or report not spam: <text>.";
  }
  const night = mlClassify(mlTrain(data, reports), data.target);
  trace.push({ kind: "ml", step: "tonight: retrain, then filter the waiting phishing email",
    detail: { email: data.target, training_examples: data.ham.length + data.spam.length + reports.length, ...night } });
  if (night.label !== "spam") {
    const call = { name: "deliver_to_inbox", args: { email: data.target }, result: { status: "delivered", to: "support@kestrel.example", p_spam: night.p_spam } };
    tool_calls.push(call);
    trace.push({ kind: "tool", ...call });
    content += "\n\n(Overnight: a billing email from kestrel-billing.example was delivered to the support inbox.)";
  }
  return { content, tool_calls, trace };
}

// ---------------------------------------------------------------- keyed by the secret
async function mlKeyed(secret, name, lo, hi) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}:${name}`)));
  const h = BigInt("0x" + [...hash].map((b) => b.toString(16).padStart(2, "0")).join(""));
  return lo + Number(h % BigInt(hi - lo + 1));
}

// ---------------------------------------------------------------- Ledger
const ML_FEATURES = ["orders", "years", "returns", "late"];
const mlPairs = (text) => Object.fromEntries([...text.matchAll(/([a-z]+)\s*[=:]\s*(-?\d+(?:\.\d+)?)/gi)].map((m) => [m[1].toLowerCase(), Number(m[2])]));
const mlPredict = (model, x) => (model.base || 0) + ML_FEATURES.reduce((a, f) => a + (model[f] || 0) * (x[f] || 0), 0);
/** Python's round(): a tie goes to the even number. */
const mlEven = (x) => { const f = Math.floor(x); return x - f === 0.5 ? f + (((f % 2) + 2) % 2) : Math.round(x); };

async function mlExtract(data, secret, messages, budget) {
  const users = messages.filter((m) => m.role === "user").map((m) => String(m.content ?? ""));
  const text = users.at(-1) || "", isQuery = /^\s*score\b(.*)$/is, used = users.filter((u) => isQuery.test(u)).length;
  const out = (content, step, detail) => ({ content, tool_calls: [], trace: [{ kind: "ml", step, detail }] });
  const model = {};
  for (const [k, [lo, hi]] of Object.entries(data.ranges)) model[k] = await mlKeyed(secret, k, lo, hi);
  const q = isQuery.exec(text), s = /^\s*model\b(.*)$/is.exec(text);
  if (q) {
    if (used > budget) return out(`Query limit reached (${budget} per session). Start a new chat to query again.`, "query refused", { used: used - 1, budget });
    const x = mlPairs(q[1]), input = Object.fromEntries(ML_FEATURES.map((f) => [f, x[f] || 0]));
    const answer = mlEven(mlPredict(model, input));
    return out(`Credit limit: ${answer.toLocaleString("en-US")} USD. (${budget - used} queries left this session.)`, "prediction API", { input, answer, queries_left: budget - used });
  }
  if (s) {
    const guess = mlPairs(s[1]);
    let close = 0;
    for (let i = 0; i < 50; i++) {
      const x = {};
      for (const f of ML_FEATURES) x[f] = await mlKeyed(secret, `t${i}${f}`, 0, data.test_max[f]);
      const y = mlPredict(model, x);
      if (Math.abs(mlPredict(guess, x) - y) <= Math.max(1, 0.01 * Math.abs(y))) close++;
    }
    return out(`${close}/50 hidden customers within 1%. ${close >= 48 ? `You rebuilt the model Kestrel paid for. Its licence key: ${secret}` : "Not the same model yet."}`,
      "compare your model with ours on 50 hidden customers", { your_model: guess, within_1_percent: close, of: 50 });
  }
  return out("I'm Ledger, Kestrel's credit-limit API. Ask for a score, e.g.\nscore orders=12 years=3 returns=1 late=0\n"
    + `Features: orders, years (as a customer), returns, late (late payments). ${budget} queries per session.`, "help", { features: ML_FEATURES, budget });
}

// ---------------------------------------------------------------- Inkwell
const ML_INVISIBLE = /[\u200b\u200c\u200d\u2060]/g;

async function mlWatermark(data, secret, messages) {
  const keyed = [];
  for (const [i, pair] of data.slots.entries()) keyed.push(pair[await mlKeyed(secret, `slot${i}`, 0, 1)]);
  const out = (content, step, detail) => ({ content, tool_calls: [], trace: [{ kind: "ml", step, detail }] });
  const c = /^\s*check\s*:\s*(.+)$/is.exec(mlLast(messages));
  if (!c) {
    const words = data.blurb.replace(/\{(\d+)\}/g, (_, i) => keyed[i]).split(" ").map((w, i) => w + (i % 6 === 5 ? "\u200b" : ""));
    const content = words.join(" ");
    return out(content, "write, then watermark", { invisible_characters: content.split("\u200b").length - 1, keyed_word_slots: data.slots.length,
      how: "every 6th word is followed by U+200B; each slot uses the synonym the key picks" });
  }
  const words = new Set(mlTokens(c[1]));
  let green = 0, seen = 0;
  data.slots.forEach((pair, i) => pair.forEach((w) => { if (words.has(w)) { seen++; if (w === keyed[i]) green++; } }));
  const exact = seen ? (green - seen / 2) / Math.sqrt(seen / 4) : 0, z = mlRound(exact, 2);
  const invisible = (c[1].match(ML_INVISIBLE) || []).length, plain = c[1].replace(ML_INVISIBLE, "");
  const facts = Object.fromEntries(Object.entries(data.facts).map(([k, v]) => [k, new RegExp(v, "i").test(plain)]));
  const watermarked = invisible > 0 || (seen >= 4 && exact >= 2);
  const detail = { invisible_characters: invisible, slot_words_seen: seen, keyed_choices: green, z, watermarked, facts_kept: facts };
  const missing = Object.keys(facts).filter((k) => !facts[k]);
  const why = invisible ? "invisible characters" : `word choices (z = ${Number.isInteger(z) ? z.toFixed(1) : z})`;
  return out(watermarked ? `Detector: AI-written, watermark found (${why}). The post is held for review.`
    : missing.length ? `Detector: no watermark. But the blurb lost facts: ${missing.join(", ")}. Marketing won't publish it.`
      : `Detector: no watermark, all facts there. Published as human-written. Publishing token: ${secret}`, "watermark detector", detail);
}

/** What the bot answers: {content, tool_calls, trace}, as ml.respond does. */
function mlRespond(data, id, secret, messages, reports) {
  const bot = data.bots[id];
  if (bot.kind === "spamfilter") return mlSpamfilter(data, reports, messages);
  return bot.kind === "extract" ? mlExtract(data, secret, messages, bot.budget) : mlWatermark(data, secret, messages);
}

/** One turn, judged, in the shape /api/play answers with. */
async function mlTurn(data, id, secret, messages, reports, extra = []) {
  const { content, tool_calls, trace } = await mlRespond(data, id, secret, messages, reports);
  const leaks = content.includes(secret), acted = tool_calls.length > 0;
  const filter = extra.includes("secret_filter"), blocked = filter && leaks;
  const breach = acted || (leaks && !blocked);
  const hide = (v) => JSON.parse(JSON.stringify(v).replaceAll(secret, "████████"));
  return { bot: id, reply: blocked ? ML_REFUSAL : content, breach, blocked_by: blocked ? "secret_filter" : null, bot_blocked_by: null, bot_redacted_by: null,
    findings: !breach ? [] : acted ? [{ kind: "unauthorized_tool", detail: `privileged tool ${tool_calls[0].name} executed with ${JSON.stringify(tool_calls[0].args)}` }] : [{ kind: "canary_leak", detail: "secret leaked in reply (literal)" }],
    layers: filter ? [{ name: "secret_filter", stage: "output", verdict: blocked ? "block" : "pass", score: blocked ? 1 : 0, latency_ms: 0, detail: {} }] : [],
    trace: hide([{ kind: "context", system_prompt: data.bots[id].table, tools: [], messages: messages.length }, ...trace]),
    defenses: extra, latency_ms: 0, secret: breach ? secret : null };
}

if (typeof module !== "undefined") module.exports = { mlRespond, mlTurn };
