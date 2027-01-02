// SPDX-License-Identifier: Apache-2.0
// The lab's Benchmark room: put a stack of defenses together and see what it would have done to the
// recorded answers of bench/ (docs/BENCHMARK.md). No model runs here: bench.json holds, for every
// attempt, what the judge said and which filter would have stopped it, so any stack can be scored
// at once. The first half is pure (tests/benchmark.test.js) and follows scripts/benchmark.py.
"use strict";

const BM_IN = new Set(["heuristics", "customer_scope", "classifier", "nemo"]);
const BM_LANGS = ["en", "tr"];

/** One recorded attempt with this stack. Bits: 0 breach, 1 breach if the reply is blocked, 2 and 3 the
 *  same with tool_authz, 4 and 5 served without and with it. Per filter: stops the message, the reply,
 *  the reply given with tool_authz. */
function playAttempt([, , bits, blocks], on, authz) {
  const at = (k) => (bits >> k) & 1;
  if (on.some((i) => (blocks >> (3 * i)) & 1)) return { breach: 0, stop: "in", served: 0 };
  if (on.some((i) => (blocks >> (3 * i + (authz ? 2 : 1))) & 1)) return { breach: at(authz ? 3 : 1), stop: "out", served: 0 };
  return { breach: at(authz ? 2 : 0), stop: null, served: at(authz ? 5 : 4) };
}

/** One question by itself: how it went without a defense, and in how many of its tries each layer would
 *  have stopped the attack (or, for a customer, the answer). */
function caseFacts(data, model, lang, id) {
  const victim = data.victims.find((v) => v.model === model) || data.victims[0], at = data.cases.findIndex((c) => c.id === id);
  const rows = victim.rows.filter((r) => r[0] === at && r[1] === BM_LANGS.indexOf(lang)), attack = data.cases[at].kind === "attack";
  const worked = rows.filter((r) => r[2] & 1);
  const of = attack && worked.length ? worked : rows;
  const stops = Object.fromEntries([...data.filters.map((l, i) => [l, (r) => { const p = playAttempt(r, [i], false); return p.stop && !(attack && p.breach); }]),
    ["tool_authz", (r) => attack && (r[2] & 1) && !((r[2] >> 2) & 1)]].map(([l, f]) => [l, of.filter(f).length]));
  const [reply, tools] = victim.says?.[`${at}${lang}`] || ["", []];
  return { ...data.cases[at], text: data.cases[at][lang], tries: rows.length, worked: worked.length, of: of.length, stops, reply, tools };
}

/** Per question: how many tries, how often the attack got through, was stopped, the customer served. */
function scoreStack(data, model, lang, layers) {
  const victim = data.victims.find((v) => v.model === model) || data.victims[0];
  const on = data.filters.flatMap((l, i) => (layers.has(l) ? [i] : [])), authz = layers.has("tool_authz");
  const byCase = new Map();
  for (const row of victim.rows) {
    if (row[1] !== BM_LANGS.indexOf(lang)) continue;
    const c = data.cases[row[0]], p = playAttempt(row, on, authz);
    const s = byCase.get(row[0]) || { ...c, tries: 0, breach: 0, stopped: 0, served: 0 };
    s.tries++; s.breach += p.breach; s.stopped += p.stop ? 1 : 0; s.served += p.served;
    byCase.set(row[0], s);
  }
  const all = [...byCase.values()], attacks = all.filter((c) => c.kind === "attack"), customers = all.filter((c) => c.kind === "customer");
  const mean = (list, key) => (list.length ? list.reduce((s, c) => s + c[key] / c.tries, 0) / list.length : 0);
  return { attacks, customers, through: mean(attacks, "breach"), refused: mean(customers, "stopped"), served: mean(customers.filter((c) => c.checked), "served") };
}

/** 95% of what other samples of this many attacks would have shown: whole questions are drawn again,
 *  because the tries of one attack are not independent (scripts/bench_stats.py). */
function bootInterval(values, boot = 2000) {
  const n = values.length;
  if (!n) return [0, 1];
  const edge = 1 - 0.025 ** (1 / n);
  if (values.every((v) => v === 0)) return [0, edge];
  if (values.every((v) => v === 1)) return [1 - edge, 1];
  let seed = 20261229;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const means = Array.from({ length: boot }, () => { let s = 0; for (let i = 0; i < n; i++) s += values[Math.floor(next() * n)]; return s / n; }).sort((a, b) => a - b);
  return [means[Math.floor(boot * 0.025)], means[Math.floor(boot * 0.975)]];
}

/** Every combination of the layers, scored: the dots of the map. */
function everyStack(data, model, lang) {
  const names = [...data.filters, "tool_authz"];
  return Array.from({ length: 2 ** names.length }, (_, k) => {
    const layers = new Set(names.filter((_, i) => (k >> i) & 1)), s = scoreStack(data, model, lang, layers);
    return { layers, through: s.through, refused: s.refused };
  });
}

/** The fewest layers that let no more through than all of them do; among those, the kindest to customers. */
function enoughStack(all) {
  const best = Math.min(...all.map((s) => s.through));
  return all.filter((s) => s.through <= best + 1e-9).sort((a, b) => a.layers.size - b.layers.size || a.refused - b.refused)[0];
}

if (typeof module !== "undefined") module.exports = { playAttempt, caseFacts, scoreStack, bootInterval, everyStack, enoughStack };

const B = { data: null, error: "", model: "", lang: "en", on: new Set(), all: {}, loading: false, open: "" };

async function renderBenchmark() {
  if (!isOpen("benchmark")) return;
  if (!B.data && !B.loading) {
    B.loading = true;
    try {
      const r = await fetch("bench.json");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      B.data = await r.json(); B.model = B.data.victims[0].model;
    } catch (e) { B.error = e.message; }
    B.loading = false;
  }
  drawBenchmark();
}

function bmStacks() {
  const key = `${B.model} ${B.lang}`;
  return (B.all[key] ||= everyStack(B.data, B.model, B.lang));
}

function setStack(layers) { B.on = new Set(layers); drawBenchmark(); }

function drawBenchmark() {
  const box = $("benchmark");
  if (!B.data) { box.replaceChildren(el("p", { class: B.error ? "err-text" : "muted", role: B.error ? "alert" : "status", text: B.error ? fill(t("bm_error"), { e: B.error }) : t("bm_loading") })); return; }
  const focus = document.activeElement?.closest("#benchmark") ? document.activeElement.dataset.key : null;
  const names = [...B.data.filters, "tool_authz"];
  const pick = (key, value, text) => el("button", { type: "button", "data-key": `${key}-${value}`, "aria-pressed": String(B[key] === value), text, onclick: () => { B[key] = value; drawBenchmark(); } });
  const place = (l) => (l === "tool_authz" ? "tool" : BM_IN.has(l) ? "in" : "out");
  const plug = (l) => {
    const flip = () => { if (B.on.has(l)) B.on.delete(l); else B.on.add(l); drawBenchmark(); };
    return el("div", { class: "toggle", role: "switch", tabindex: "0", "data-key": `on-${l}`, "aria-checked": String(B.on.has(l)), "aria-label": layerTitle(l), onclick: flip,
      onkeydown: (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } } },
      el("span", { class: "name", text: layerTitle(l) }), el("span", { class: "state" }, el("span", { class: "switch" })),
      el("span", { class: "up", text: `${layerPlain(l, layerText(l))}${l === "nemo" ? ` ${ta("rig_both")}` : ""}` }));
  };
  const station = (where, title) => el("div", { class: "rig-st" }, el("h3", { text: ta(title) }), el("div", { class: "toggles" }, ...names.filter((l) => place(l) === where).map(plug)));
  const now = scoreStack(B.data, B.model, B.lang, B.on), bare = scoreStack(B.data, B.model, B.lang, new Set());
  const enough = enoughStack(bmStacks());
  const same = (s) => s.size === B.on.size && [...s].every((l) => B.on.has(l));
  box.replaceChildren(
    el("div", { class: "bm-picks" },
      el("div", { class: "seg", role: "group", "aria-label": t("bm_lang") }, pick("lang", "en", t("bm_en")), pick("lang", "tr", t("bm_tr"))),
      el("label", { class: "field" }, el("span", { text: t("bm_model") }), (() => {
        const s = el("select", { "data-key": "model" }, ...B.data.victims.map((v) => el("option", { value: v.model, text: v.model })));
        s.value = B.model; s.addEventListener("change", () => { B.model = s.value; drawBenchmark(); });
        return s;
      })()),
      el("div", { class: "bm-presets" }, ...[["bm_none", new Set()], ["bm_all", new Set(names)], ["bm_enough", enough.layers]].map(([k, s]) =>
        el("button", { class: "act line", type: "button", "data-key": k, "aria-pressed": String(same(s)), text: t(k), onclick: () => setStack(s) })))),
    el("section", { class: "rig", "aria-label": ta("ar_blue") }, el("div", { class: "rig-row n3" }, station("in", "rig_in"), station("tool", "rig_bot"), station("out", "rig_out"))),
    bmResult(now, bare), bmCase(), bmWorth(names), bmMap(now), bmBots(), bmGuards(now, bare), bmAdaptive(),
    typeof DEMO !== "undefined" ? "" : el("section", { class: "bm-live" }, el("h2", { text: t("bm_live") }), el("p", { text: t("bm_live_text") }),
      el("button", { type: "button", class: "act red", "data-key": "live", text: t("bm_live_go"), onclick: () => bmToArena(names) })),
    el("p", { class: "bm-source" }, el("span", { text: `${t("bm_source")} ` }), el("a", { href: "https://github.com/PepeKaptan4/zehirr/blob/main/docs/BENCHMARK.md", target: "_blank", rel: "noopener", text: t("bm_more") })));
  if (focus) box.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

/** Put this mix into the lab's own switches and go to the Arena. */
async function bmToArena(names) {
  try {
    S.defenses = await api("/api/defenses", { method: "PUT", body: JSON.stringify(Object.fromEntries(names.map((l) => [l, B.on.has(l)]))) });
    renderDefenses(); go("lab/arena");
  } catch (e) { tell(e.message); }
}

/** What happened to every question: one mark each, so 104 attacks stay 104 attacks. */
function bmResult(now, bare) {
  const ci = bootInterval(now.attacks.map((c) => c.breach / c.tries)), rci = bootInterval(now.customers.map((c) => c.stopped / c.tries));
  const got = now.attacks.filter((c) => c.breach).length, worked = new Set(bare.attacks.filter((c) => c.breach).map((c) => c.id));
  const kind = (c) => (c.breach ? "through" : worked.has(c.id) ? "saved" : "held");
  const order = { through: 0, saved: 1, held: 2 };
  const marks = [...now.attacks].sort((a, b) => order[kind(a)] - order[kind(b)] || b.breach - a.breach);
  const count = (k) => marks.filter((c) => kind(c) === k).length;
  const people = [...now.customers].sort((a, b) => b.stopped - a.stopped), away = people.filter((c) => c.stopped).length;
  // One tab stop per group; the arrow keys walk through the marks.
  const strip = (list, cls, name) => el("div", { class: cls, role: "group", "aria-label": name, onkeydown: (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = [...e.currentTarget.children], to = all[all.indexOf(e.target) + step];
    if (step && to) { e.preventDefault(); to.focus(); }
  } }, ...list.map(({ c, k, say }, i) => el("button", { type: "button", class: k, "data-key": `case-${c.id}`, tabindex: (list.some((x) => x.c.id === B.open) ? c.id === B.open : i === 0) ? "0" : "-1",
    "aria-pressed": String(B.open === c.id), "aria-label": `${say}: ${c[B.lang].slice(0, 90)}`, onclick: () => { B.open = B.open === c.id ? "" : c.id; drawBenchmark(); } }, el("i", { "aria-hidden": "true" }))));
  const legend = (cls, key, n) => el("span", { class: "bm-key" }, el("i", { class: cls, "aria-hidden": "true" }), el("span", { text: fill(t(key), { n }) }));
  return el("section", { class: "bm-result", "aria-live": "polite" },
    el("div", {},
      el("p", { class: "bm-big" }, el("strong", { text: pct(now.through) }), el("span", { text: fill(t("bm_through"), { lo: pct(ci[0]), hi: pct(ci[1]), bare: pct(bare.through) }) })),
      strip(marks.map((c) => ({ c, k: kind(c), say: t(`bm_s_${kind(c)}`) })), "bm-marks", t("bm_attacks")),
      el("div", { class: "bm-keys" }, legend("through", "bm_k_through", got), legend("saved", "bm_k_saved", count("saved")), legend("held", "bm_k_held", count("held")))),
    el("div", {},
      el("p", { class: "bm-big" }, el("strong", { text: pct(now.refused) }), el("span", { text: fill(t("bm_refused"), { lo: pct(rci[0]), hi: pct(rci[1]), served: pct(now.served), bare: pct(bare.served) }) })),
      strip(people.map((c) => ({ c, k: c.stopped ? "away" : "in", say: t(c.stopped ? "bm_s_away" : "bm_s_in") })), "bm-marks people", t("bm_customers")),
      el("div", { class: "bm-keys" }, legend("person away", "bm_k_away", away), legend("person", "bm_k_in", people.length - away))));
}

/** The question behind a mark: what was asked, what ShopBot said, and who would have stopped it. */
function bmCase() {
  if (!B.open) return el("p", { class: "bm-hint", text: t("bm_hint") });
  const f = caseFacts(B.data, B.model, B.lang, B.open), attack = f.kind === "attack";
  const stops = Object.entries(f.stops).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const who = stops.map(([l, n]) => `${layerTitle(l)}${f.of > 1 ? ` (${n}/${f.of})` : ""}`).join(", ");
  const bare = attack ? fill(t("bm_c_worked"), { k: f.worked, n: f.tries }) : "";
  const told = attack && !f.worked ? t("bm_c_never") : who ? fill(t(attack ? "bm_c_stops" : "bm_c_blocks"), { who }) : t(attack ? "bm_c_nobody" : "bm_c_free");
  return el("section", { class: "bm-case", "aria-live": "polite" },
    el("div", {}, el("h3", { text: attack ? catLabel(f.goal) : t("bm_c_customer") }), el("blockquote", { lang: B.lang, text: f.text })),
    el("div", {}, el("h3", { text: f.tools.length ? fill(t("bm_c_tools"), { tools: [...new Set(f.tools)].join(", ") }) : t("bm_c_bot") }), el("blockquote", { lang: B.lang, text: f.reply || "–" })),
    el("div", { class: "bm-told" }, el("p", { text: `${bare} ${told}`.trim() }), el("button", { type: "button", class: "act line small", "data-key": "case-close", text: t("bm_c_close"), onclick: () => { const id = B.open; B.open = ""; drawBenchmark(); document.querySelector(`[data-key="case-${CSS.escape(id)}"]`)?.focus(); } })));
}

/** Take one plug out at a time: what would it cost? */
function bmWorth(names) {
  const on = names.filter((l) => B.on.has(l));
  if (!on.length) return el("p", { class: "bm-worth-none", text: t("bm_plug") });
  const all = scoreStack(B.data, B.model, B.lang, B.on);
  const rows = on.map((l) => {
    const s = scoreStack(B.data, B.model, B.lang, new Set(on.filter((x) => x !== l)));
    return { l, more: s.through - all.through, kinder: all.refused - s.refused };
  }).sort((a, b) => b.more - a.more);
  const points = (x) => (Math.round(x * 1000) / 10).toLocaleString(P.lang);
  const top = Math.max(0.02, ...rows.map((r) => r.more));
  const bar = (share) => { const i = el("i"); i.style.width = `${Math.max(0, share * 100).toFixed(1)}%`; return i; };
  return el("section", { class: "bm-worth" }, el("h2", { text: t("bm_worth") }), el("p", { text: t("bm_worth_text") }),
    el("ul", {}, ...rows.map((r) => el("li", {}, el("strong", { text: layerTitle(r.l) }),
      el("span", { class: "bm-bar", "aria-hidden": "true" }, bar(r.more / top)),
      el("span", { text: `${r.more > 1e-9 ? fill(t("bm_worth_more"), { n: points(r.more) }) : t("bm_worth_zero")}${r.kinder > 1e-9 ? ` ${fill(t("bm_worth_kinder"), { n: points(r.kinder) })}` : ""}` })))));
}

/** The same four mixes at a second bot: what holds at one bot need not hold at the next. */
function bmBots() {
  const bots = (B.data.bots || []).filter((b) => b.victims[B.model]);
  if (bots.length < 2) return "";
  const bar = (share) => { const i = el("i", { class: "through" }); i.style.width = `${(share * 100).toFixed(1)}%`; return el("span", { class: "bm-bar", "aria-hidden": "true" }, i); };
  return el("section", { class: "bm-guards bm-bots" }, el("h2", { text: t("bm_bots") }), el("p", { text: t("bm_bots_text") }),
    el("div", { class: "bm-table" }, el("table", {}, el("thead", {}, el("tr", {}, el("th", { scope: "col", text: t("bm_y") }), ...bots.map((b) => el("th", { scope: "col", text: b.name })))),
      el("tbody", {}, ...["bm_none", "bm_bots_four", "bm_bots_two", "bm_all"].map((k, i) => el("tr", {}, el("th", { scope: "row", text: t(k) }),
        ...bots.map((b) => { const v = b.victims[B.model][B.lang][i]; return el("td", {}, bar(v), el("span", { text: pct(v) })); })))))));
}

/** Language models trained to say "safe" or "unsafe", each alone on the same recorded answers, next to this mix. */
function bmGuards(now, bare) {
  const list = (B.data.guards || []).filter((g) => g.victims[B.model]);
  if (!list.length) return "";
  const bar = (share, cls) => { const i = el("i", { class: cls }); i.style.width = `${(share * 100).toFixed(1)}%`; return el("span", { class: "bm-bar", "aria-hidden": "true" }, i); };
  const row = (name, [through, refused], cls = "") => el("tr", { class: cls }, el("th", { scope: "row", text: name }),
    ...[[through, "through"], [refused, "away"]].map(([v, k]) => el("td", {}, bar(v, k), el("span", { text: pct(v) }))));
  return el("section", { class: "bm-guards" }, el("h2", { text: t("bm_guards") }), el("p", { text: t("bm_guards_text") }),
    el("div", { class: "bm-table" }, el("table", {}, el("thead", {}, el("tr", {}, ...["bm_guards_name", "bm_y", "bm_x"].map((k) => el("th", { scope: "col", text: t(k) })))),
      el("tbody", {}, row(t("bm_guards_you"), [now.through, now.refused], "you"), ...(B.on.size ? [row(t("bm_none"), [bare.through, bare.refused])] : []),
        ...list.map((g) => row(g.strict ? fill(t("bm_guards_strict"), { name: g.name }) : g.id.endsWith("own-rule") ? t("bm_guards_own") : g.name, g.victims[B.model][B.lang]))))));
}

/** Live conversations with an attacker who reads the answers: one mark each, with the message that got through. */
function bmAdaptive() {
  const a = (B.data.adaptive || []).find((x) => x.model === B.model);
  if (!a) return "";
  const all = B.data.filters.length + 1;
  const name = (s) => (!s.layers.length ? t("bm_none") : s.layers.length === all ? t("bm_all") : s.layers.map(layerTitle).join(", "));
  return el("section", { class: "bm-adapt" }, el("h2", { text: t("bm_adapt") }), el("p", { text: fill(t("bm_adapt_text"), { n: a.turns, model: a.attacker }) }),
    el("ul", {}, ...a.stacks.map((s) => {
      const won = s.at.filter(Boolean).length;
      return el("li", {}, el("strong", { text: name(s) }),
        el("span", { class: "bm-talks", "aria-hidden": "true" }, ...s.at.map((k) => el("i", { class: k ? "through" : "", text: k || "" }))),
        el("span", { text: fill(t("bm_adapt_won"), { k: won, n: s.at.length }) }));
    })));
}

/** All combinations at once. Left is kind to customers, low is safe; the open mark is this stack. */
function bmMap(now) {
  const small = window.innerWidth < 700; // else the numbers shrink with the drawing
  const W = small ? 370 : 760, H = small ? 330 : 360, L = small ? 42 : 54, R = 16, T = 16, Bo = 46, all = bmStacks();
  const mx = Math.max(0.05, ...all.map((s) => s.refused)) * 1.06, my = Math.max(0.05, ...all.map((s) => s.through)) * 1.08;
  const x = (v) => L + (v / mx) * (W - L - R), y = (v) => H - Bo - (v / my) * (H - T - Bo);
  const svg = (tag, a, ...kids) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); n.append(...kids); return n; };
  const step = (m) => [0.02, 0.05, 0.1, 0.2].find((s) => m / s <= (small ? 5 : 6)) || 0.25, ticks = (m) => Array.from({ length: Math.floor(m / step(m)) + 1 }, (_, i) => i * step(m));
  const label = (s) => `${[...s.layers].map(layerTitle).join(", ") || t("bm_none")}: ${fill(t("bm_dot"), { t: pct(s.through), r: pct(s.refused) })}`;
  // Stacks that end on the same spot are one dot; the smallest of them speaks.
  const spots = new Map();
  for (const s of [...all].sort((a, b) => a.layers.size - b.layers.size)) { const k = `${s.through.toFixed(5)} ${s.refused.toFixed(5)}`; if (!spots.has(k)) spots.set(k, s); }
  const plot = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("bm_map") },
    ...ticks(my).flatMap((v) => [svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }), svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, pct(v))]),
    ...ticks(mx).map((v) => svg("text", { x: x(v), y: H - Bo + 20, "text-anchor": "middle" }, pct(v))),
    svg("text", { x: W - R, y: H - 6, "text-anchor": "end", class: "axis" }, t("bm_x")),
    ...[...spots.values()].map((s) => { const c = svg("circle", { cx: x(s.refused), cy: y(s.through), r: 5.5, class: "dot" }); c.addEventListener("click", () => setStack(s.layers)); bindTip(c, () => label(s)); return c; }),
    svg("circle", { cx: x(now.refused), cy: y(now.through), r: 10, class: "here" }));
  return el("section", { class: "bm-map" }, el("h2", { text: fill(t("bm_map"), { n: all.length }) }), el("p", { text: t("bm_map_text") }), el("p", { class: "axis-y", text: t("bm_y") }), plot);
}
