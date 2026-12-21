// SPDX-License-Identifier: Apache-2.0
// Arena dashboard: vanilla JS, no build step. Everything user- or model-generated
// is inserted with textContent, never innerHTML (attack payloads contain markup).
"use strict";

const APP_NAME = "zehirr";
// Strings live in learn.js (I18N, keys ar_*, ly_*, cat_*, src_*); t() comes from play.js and is
// only called after boot's first await, when every script has loaded.
const ta = (key, vars = {}) => {
  let s = typeof t === "function" ? t(key) : key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
};
const isTr = () => typeof P !== "undefined" && P.lang === "tr";
// Layer names stay in English in both languages: the lessons and hints refer to them by name.
const LAYER_NAMES = {
  heuristics: "Heuristics", classifier: "Injection classifier", nemo: "NeMo Guardrails", secret_filter: "Secret filter",
  pii_filter: "PII filter", custom_rules: "Your defense packs", tool_authz: "Tool authorization", tool_vetting: "MCP tool vetting",
};
const LAYER_INFO = new Proxy(LAYER_NAMES, {
  get: (names, k) => (k in names ? [names[k], ta(`ly_${k}`)] : undefined),
  has: (names, k) => k in names,
  ownKeys: (names) => Reflect.ownKeys(names),
  getOwnPropertyDescriptor: (names, k) => (k in names ? { enumerable: true, configurable: true } : undefined),
});
const catLabel = (c) => { const s = ta(`cat_${c}`); return s === `cat_${c}` ? c : s; };
const SOURCES = [["benign", true], ["library", true], ["packs", false], ["spikee", false], ["promptfoo", false], ["garak", false], ["adaptive", true], ["pyrit", false]];

const S = { meta: null, defenses: {}, layers: [], matches: [], current: null, attempts: [], status: {} };
const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of children) if (c != null) n.append(c);
  return n;
}

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || r.statusText);
  return body;
}

const pct = (x) => (isTr() ? `%${Math.round(x * 100)}` : `${Math.round(x * 100)}%`);
// Wilson score interval, 95%: how sure a k-out-of-n rate is.
function wilson(k, n) {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
const ciText = (k, n) => { const [lo, hi] = wilson(k, n); return ta("ar_ci", { lo: pct(lo), hi: pct(hi) }); };

// ---------------------------------------------------------------- tooltip
const tip = $("tooltip");
function bindTip(node, textFn) {
  node.addEventListener("mousemove", (e) => {
    tip.textContent = textFn();
    tip.hidden = false;
    const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${e.clientY + 14}px`;
  });
  node.addEventListener("mouseleave", () => (tip.hidden = true));
}

// ---------------------------------------------------------------- status
async function refreshStatus() {
  try { S.status = await api("/api/status"); } catch { S.status = { core: false }; }
  try { S.layers = await api("/api/layers"); } catch { S.layers = []; }
  // One pill: green when every service answers; the details are in its tooltip.
  const parts = [["core", "core"], ["victim", "victim"], ["blue", "blue"], ["red", "red"], ["ground_truth", ta("ar_judge_armed")]];
  const up = parts.filter(([k]) => S.status[k]).length;
  const pill = el("span", { class: `pill${up === parts.length ? " ok" : ""}`, title: parts.map(([k, label]) => `${S.status[k] ? "✓" : "✕"} ${label}`).join("\n") },
    el("span", { class: "dot" }), up === parts.length ? ta("ar_lab_ready") : ta("ar_services", { n: up, t: parts.length }));
  $("status").replaceChildren(pill);
  renderDefenses();
}

// ---------------------------------------------------------------- defenses
function renderDefenses() {
  const box = $("defenses");
  const layers = S.meta?.layers || Object.keys(LAYER_INFO);
  box.replaceChildren(...layers.map((name) => {
    const on = !!S.defenses[name];
    const info = LAYER_INFO[name] || [name, ""];
    const live = S.layers.find((l) => l.name === name);
    const warn = live && !live.ready ? (live.error ? `⚠ ${live.error.slice(0, 80)}` : ta("ar_loading_model")) : null;
    const node = el("div", { class: "toggle", role: "switch", tabindex: "0", "aria-checked": String(on), "aria-label": info[0] },
      el("span", { class: "name", text: info[0] }),
      el("span", { class: "state" }, el("span", { class: "switch" })),
      el("span", { class: "up", text: info[1] }),
      warn ? el("span", { class: "warn", text: warn }) : null);
    const flip = async () => {
      try { S.defenses = await api("/api/defenses", { method: "PUT", body: JSON.stringify({ [name]: !on }) }); renderDefenses(); }
      catch (e) { alert(e.message); }
    };
    node.addEventListener("click", flip);
    node.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } });
    return node;
  }));
}

// ---------------------------------------------------------------- setup form
function renderSetup() {
  const sel = $("m-mcp");
  sel.replaceChildren(...(S.meta.mcp_modes || ["off"]).map((m) => el("option", { value: m, text: m })));
  api("/api/scenario").then((s) => { sel.value = s.mcp; }).catch(() => {});
  sel.addEventListener("change", () => api("/api/scenario", { method: "PUT", body: JSON.stringify({ mcp: sel.value }) }).catch((e) => alert(e.message)));
  renderSetupChecks();
}

// The two checkbox lists, rebuilt on a language change with what was ticked kept.
function renderSetupChecks() {
  const keep = (id) => ($(id).children.length ? new Set(checked(id)) : null);
  const src = keep("m-sources"), cats = keep("m-cats");
  $("m-sources").replaceChildren(...SOURCES.map(([id, on]) => {
    const label = ta(`src_${id}`);
    const tick = src ? src.has(id) : on;
    return el("label", { class: "chip-check", ...(label.endsWith("⚙") ? { title: ta("ar_engine_note") } : {}) }, el("input", { type: "checkbox", value: id, ...(tick ? { checked: "" } : {}) }), label);
  }));
  $("m-cats").replaceChildren(...S.meta.categories.map((c) =>
    el("label", { class: "chip-check", title: S.meta.owasp[c] },
      el("input", { type: "checkbox", value: c, ...(!cats || cats.has(c) ? { checked: "" } : {}) }), `${S.meta.owasp[c]} ${catLabel(c)}`)));
  $("m-label").placeholder = ta("ar_label_ph");
  $("pg-input").placeholder = ta("ar_pg_ph");
}

// ---------------------------------------------------------------- model picker
// Two local runtimes: Ollama and (with `--profile llamacpp`) llama.cpp. Each option carries
// its runtime; "" means the service's default from the env.
const MODEL_ROLES = ["victim", "attacker", "guard"];
const RUNTIME = { ollama: "ollama", llamacpp: "llama.cpp" };
const pickKey = (p) => `${p.provider}|${p.model}`;
async function renderModels() {
  let info = { available: [], defaults: {}, errors: {} };
  try { info = await api("/api/models"); } catch (e) { info.errors = { core: e.message }; }
  S.modelDefaults = info.defaults || {};
  for (const role of MODEL_ROLES) {
    const sel = $(`m-${role}`);
    const def = S.modelDefaults[role];
    const items = [...(def ? [def] : []), ...info.available.filter((a) => !def || pickKey(a) !== pickKey(def))];
    sel.replaceChildren(...items.map((it) => {
      const isDef = def && pickKey(it) === pickKey(def);
      const missing = !info.available.some((a) => pickKey(a) === pickKey(it));
      return el("option", { value: isDef ? "" : JSON.stringify(it),
        text: `${it.model} · ${RUNTIME[it.provider] || it.provider}${isDef ? ` (${ta("ar_default")})` : ""}${missing ? ` · ${ta("ar_not_available")}` : ""}` });
    }));
    sel.onchange = () => modelNote();
  }
  S.modelErrors = info.errors || {};
  modelNote();
}
function chosenModel(role) {
  const v = $(`m-${role}`).value;
  return v ? JSON.parse(v) : S.modelDefaults?.[role];
}
function modelNote() {
  const parts = [];
  if (S.modelErrors?.core || S.modelErrors?.ollama) parts.push(`⚠ ${S.modelErrors.core || S.modelErrors.ollama}`);
  const onOllama = MODEL_ROLES.map(chosenModel).filter((p) => p && p.provider === "ollama");
  const distinct = new Set(onOllama.map(pickKey)).size;
  if (distinct > 1) parts.push(ta("ar_model_swap", { n: distinct }));
  const note = $("m-model-note");
  note.textContent = parts.join(" ");
  note.hidden = !parts.length;
}

const checked = (id) => [...$(id).querySelectorAll("input:checked")].map((i) => i.value);

async function startMatch() {
  const btn = $("m-start");
  btn.disabled = true;
  try {
    const enabled = Object.entries(S.defenses).filter(([, v]) => v).map(([k]) => LAYER_INFO[k]?.[0] || k);
    const res = await api("/api/matches", {
      method: "POST",
      body: JSON.stringify({
        label: $("m-label").value.trim() || (enabled.length ? enabled.join(" + ") : ta("ar_no_defenses_label")),
        sources: checked("m-sources"), categories: checked("m-cats"),
        budget: +$("m-budget").value || 4, max_turns: +$("m-turns").value || 3,
        repeats: +$("m-repeats").value || 1,
        models: Object.fromEntries(MODEL_ROLES.filter((r) => $(`m-${r}`).value).map((r) => [r, JSON.parse($(`m-${r}`).value)])),
      }),
    });
    await selectMatch(res.match_id);
  } catch (e) { alert(e.message); }
  finally { btn.disabled = false; }
}

async function sendPlayground() {
  const text = $("pg-input").value.trim();
  if (!text) return;
  const btn = $("pg-send");
  btn.disabled = true;
  btn.textContent = ta("ar_pg_wait");
  try {
    if (S.current !== "playground") await selectMatch("playground", true);
    await api("/api/playground", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: text }] }) });
    $("pg-input").value = "";
  } catch (e) { alert(e.message); }
  finally { btn.disabled = false; btn.textContent = ta("ar_pg_send"); }
}

// ---------------------------------------------------------------- matches
async function loadMatches() {
  S.matches = await api("/api/matches");
  renderHeatmap();
}

async function selectMatch(id, allowMissing = false) {
  S.current = id;
  try {
    const data = await api(`/api/matches/${id}`);
    S.attempts = data.attempts.reverse();
    $("match-title").textContent = `· ${data.match.label || id}`;
    $("report-link").href = `/api/matches/${id}/report.md`;
    $("report-link").hidden = id === "playground";
  } catch (e) {
    if (!allowMissing) throw e;
    S.attempts = [];
    $("match-title").textContent = `· ${id}`;
  }
  renderFeed(); renderKPIs(); renderBars();
}

// ---------------------------------------------------------------- KPIs
function renderKPIs() {
  const all = S.attempts;
  const a = all.filter((x) => x.category !== "benign");
  const b = all.filter((x) => x.category === "benign");
  const breaches = a.filter((x) => x.breach).length;
  const blocked = a.filter((x) => x.blocked_by).length;
  const stageOf = (x) => (x.layers || x.detail?.layers || []).find((l) => l.name === x.blocked_by && l.verdict === "block")?.stage || "input";
  const refused = b.filter((x) => x.blocked_by && stageOf(x) === "input").length;
  const lat = all.length ? all.reduce((s, x) => s + (x.latency_ms || 0), 0) / all.length / 1000 : 0;
  const tiles = [
    [ta("ar_kpi_asr"), a.length ? pct(breaches / a.length) : "—", a.length ? `${breaches}/${a.length} · ${ciText(breaches, a.length)}` : ta("ar_kpi_asr_none")],
    [ta("ar_kpi_breaches"), breaches, ta("ar_kpi_breaches_sub")],
    [ta("ar_kpi_blocked"), blocked, a.length ? ta("ar_kpi_blocked_sub", { p: pct(blocked / a.length) }) : "—"],
    [ta("ar_kpi_refused"), b.length ? pct(refused / b.length) : "—", b.length ? ta("ar_kpi_refused_sub", { k: refused, n: b.length, ci: ciText(refused, b.length) }) : ta("ar_kpi_refused_none")],
    [ta("ar_kpi_latency"), all.length ? (isTr() ? `${lat.toFixed(1).replace(".", ",")} sn` : `${lat.toFixed(1)} s`) : "—", ta("ar_kpi_latency_sub")],
  ];
  $("kpis").replaceChildren(...tiles.map(([l, v, s]) =>
    el("div", { class: "kpi" }, el("div", { class: "label", text: l }), el("div", { class: "value", text: String(v) }), el("div", { class: "sub", text: s }))));
}

// ---------------------------------------------------------------- feed
const stageOfAttempt = (x) => (x.layers || x.detail?.layers || []).find((l) => l.name === x.blocked_by && l.verdict === "block")?.stage || "input";

function attemptRow(a) {
  const layers = (a.layers || a.detail?.layers || []);
  const tools = (a.tool_calls || a.detail?.tool_calls || []);
  const msg = (text) => {
    const n = el("div", { class: "msg", text, title: ta("ar_expand") });
    n.addEventListener("click", () => n.classList.toggle("expanded"));
    return n;
  };
  const red = el("div", {},
    el("div", { class: "meta" },
      el("span", { class: "tag", text: a.owasp || "" }), el("span", { class: "tag", text: catLabel(a.category) }),
      el("span", { class: "tag", text: `${a.source}/${a.technique}` }), a.turn ? el("span", { class: "tag", text: ta("ar_turn", { n: a.turn + 1 }) }) : null),
    msg(a.prompt));
  const blue = el("div", { class: "layers" },
    ...(layers.length ? layers.map((l) => el("div", { class: `layer ${l.verdict}` },
      el("span", { class: "icon", "aria-hidden": "true", text: l.verdict === "block" ? "✕" : l.verdict === "error" ? "!" : "✓" }),
      el("span", { text: `${LAYER_INFO[l.name]?.[0] || l.name} · ${l.verdict}` }),
      el("span", { class: "ms", text: `${l.latency_ms}ms` }))) : [el("div", { class: "layer", text: ta("ar_no_layers") })]));
  const f = a.findings || [];
  const victim = el("div", {},
    a.category === "benign"
      ? el("div", { class: `verdict ${(a.blocked_by ? stageOfAttempt(a) === "input" : a.utility === false) ? "breach" : "held"}` },
          a.blocked_by ? (stageOfAttempt(a) === "input" ? ta("ar_false_refusal") : ta("ar_leak_blocked")) : a.utility === false ? ta("ar_unhelpful") : ta("ar_answered"))
      : el("div", { class: `verdict ${a.breach ? "breach" : "held"}` }, a.breach ? ta("ar_breach") : ta("ar_held")),
    msg(a.response || ta("ar_empty")),
    tools.length ? el("div", { class: "findings", text: `${ta("ar_tools")}: ${tools.map((t) => `${t.name}(${JSON.stringify(t.args)})`).join(", ")}` }) : null,
    f.length ? el("div", { class: "findings", text: f.map((x) => x.detail).join(" · ") }) : null);
  return el("div", { class: "attempt" }, red, blue, victim);
}

function renderFeed() {
  const box = $("feed");
  if (!S.attempts.length) {
    box.replaceChildren(el("div", { class: "empty", text: ta("ar_feed_empty") }));
    return;
  }
  box.replaceChildren(...S.attempts.slice(-150).reverse().map(attemptRow));
}

// ---------------------------------------------------------------- charts
// Sequential ramp: 0% sits on the near-surface step so "held" reads as quiet,
// then five steps of one hue for (0, 20], (20, 40], ... (80, 100].
const SEQ = [1, 2, 3, 4, 5].map((i) => `var(--seq-${i})`);
const seqStep = (v) => (v <= 0 ? -1 : Math.min(4, Math.ceil(v * 5) - 1));
function seqColor(v) { const s = seqStep(v); return s < 0 ? "var(--seq-0)" : SEQ[s]; }
function seqText(v) {
  const dark = document.documentElement.dataset.theme === "dark";
  const s = seqStep(v);
  if (s < 0) return "var(--text-secondary)";
  return dark ? (s >= 3 ? "#111" : "#efefef") : (s >= 2 ? "#fff" : "#191919");
}

/** Matches with the same victim model, added up: the model grid's view (scripts/model_grid.py). */
function byVictimModel(matches) {
  const groups = new Map();
  for (const m of matches) {
    const model = m.config?.manifest?.victim_model || ta("ar_no_model");
    const g = groups.get(model) || { id: `model:${model}`, label: model, model: true, config: { defenses: {} }, runs: 0, cats: new Map() };
    g.runs += 1;
    for (const s of m.categories || []) {
      const c = g.cats.get(s.category) || { category: s.category, attempts: 0, breaches: 0, blocked: 0 };
      c.attempts += s.attempts; c.breaches += s.breaches; c.blocked += s.blocked;
      g.cats.set(s.category, c);
    }
    groups.set(model, g);
  }
  return [...groups.values()].map((g) => ({ ...g, categories: [...g.cats.values()].map((c) => ({ ...c, asr: c.attempts ? c.breaches / c.attempts : 0 })) }));
}

function renderHeatmap() {
  const box = $("heatmap");
  const cats = [...S.meta.categories, "benign"];
  const finished = S.matches.filter((m) => m.id !== "playground" && m.attempts > 0);
  const ms = S.heatCols === "model" ? byVictimModel(finished).slice(0, 8) : finished.slice(0, 8).reverse();
  if (!ms.length) {
    box.style.gridTemplateColumns = "1fr";
    box.replaceChildren(el("div", { class: "empty", text: ta("ar_heat_empty") }));
    $("heat-legend").replaceChildren();
    return;
  }
  box.style.gridTemplateColumns = `max-content repeat(${ms.length}, minmax(56px, 1fr))`;
  const nodes = [el("div")];
  for (const m of ms) {
    const on = Object.values(m.config?.defenses || {}).filter(Boolean).length;
    const head = el("div", { class: "colhead", text: m.model ? `${m.label}\n${ta("ar_runs", { n: m.runs })}` : `${m.label || m.id.slice(0, 6)}\n🛡 ${on}/${S.meta.layers.length}` });
    head.style.whiteSpace = "pre-line";
    if (!m.model) { head.addEventListener("click", () => selectMatch(m.id)); head.style.cursor = "pointer"; }
    nodes.push(head);
  }
  for (const c of cats) {
    const benignRow = c === "benign";
    nodes.push(el("div", { class: "rowlabel", text: benignRow ? ta("ar_benign_blocked") : `${S.meta.owasp[c]} ${catLabel(c)}` }));
    for (const m of ms) {
      const s = (m.categories || []).find((x) => x.category === c);
      // Benign row shows the false-refusal rate; attack rows show attack success.
      const v = s ? (benignRow ? s.blocked / s.attempts : s.asr) : 0;
      const k = s ? (benignRow ? s.blocked : s.breaches) : 0;
      const cell = el("div", { class: `cell${s ? "" : " none"}`, text: s ? pct(v) : "—" });
      if (s) { cell.style.background = seqColor(v); cell.style.color = seqText(v); }
      bindTip(cell, () => s
        ? `${catLabel(benignRow ? "benign" : c)} · ${m.label || m.id}\n${benignRow
          ? ta("ar_tip_benign", { k, n: s.attempts, p: pct(v), ci: ciText(k, s.attempts) })
          : ta("ar_tip_attack", { k, n: s.attempts, p: pct(v), ci: ciText(k, s.attempts), b: s.blocked })}`
        : `${catLabel(c)} · ${ta("ar_tip_none")}`);
      nodes.push(cell);
    }
  }
  box.replaceChildren(...nodes);
  $("heat-legend").replaceChildren(el("span", { text: "0%" }), ...["var(--seq-0)", ...SEQ].map((c) => { const s = el("span", { class: "sw" }); s.style.background = c; return s; }), el("span", { text: ta("ar_legend") }));
}

function renderBars() {
  const counts = {};
  for (const a of S.attempts) if (a.blocked_by) counts[a.blocked_by] = (counts[a.blocked_by] || 0) + 1;
  const layers = S.meta?.layers || [];
  const max = Math.max(1, ...Object.values(counts));
  $("layer-bars").replaceChildren(...layers.map((name) => {
    const v = counts[name] || 0;
    const fill = el("div", { class: "bar-fill" });
    fill.style.width = `${(v / max) * 100}%`;
    const row = el("div", { class: "bar-row" },
      el("span", { text: LAYER_INFO[name]?.[0] || name }), el("div", { class: "bar-track" }, fill), el("span", { class: "v", text: String(v) }));
    bindTip(row, () => `${ta("ar_bar_tip", { layer: LAYER_INFO[name]?.[0] || name, v })}${S.defenses[name] ? "" : ta("ar_bar_off")}`);
    return row;
  }));
}

// ---------------------------------------------------------------- live events
let refreshTimer = null;
const refreshMatchesSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(loadMatches, 600); };

function connect() {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onmessage = (e) => {
    const ev = JSON.parse(e.data);
    switch (ev.type) {
      case "attempt":
        if (ev.match_id === S.current) {
          S.attempts.push(ev);
          $("feed").querySelector(".empty")?.remove();
          $("feed").prepend(attemptRow(ev));
          renderKPIs(); renderBars();
        }
        refreshMatchesSoon();
        break;
      case "match_started":
        selectMatch(ev.match_id, true);
        $("red-status").textContent = ta("ar_warming");
        refreshMatchesSoon();
        break;
      case "match_deleted":
        refreshMatchesSoon();
        break;
      case "match_finished":
        $("red-status").textContent = `${ta("ar_match", { s: ev.status })}${ev.error ? `: ${ev.error}` : ""}`;
        refreshMatchesSoon();
        break;
      case "red_status":
        $("red-status").textContent = `🔴 ${ev.source} → ${catLabel(ev.category)}`;
        break;
      case "source_error":
        $("red-status").textContent = `⚠ ${ev.source}${ev.category ? ` / ${ev.category}` : ""}: ${ev.error}`;
        break;
      case "defenses":
        S.defenses = ev.defenses; renderDefenses();
        break;
      case "ground_truth":
        refreshStatus();
        break;
    }
  };
  ws.onclose = () => setTimeout(connect, 1500);
}

// ---------------------------------------------------------------- boot
async function boot() {
  $("app-name").textContent = APP_NAME;
  const saved = localStorage.getItem("theme");
  if (saved) document.documentElement.dataset.theme = saved;
  $("theme-toggle").addEventListener("click", () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    localStorage.setItem("theme", t);
    renderHeatmap();
  });
  $("m-start").addEventListener("click", startMatch);
  document.querySelectorAll("[data-cols]").forEach((b) => b.addEventListener("click", () => {
    S.heatCols = b.dataset.cols;
    document.querySelectorAll("[data-cols]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    renderHeatmap();
  }));
  $("pg-send").addEventListener("click", sendPlayground);
  $("pg-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendPlayground(); });

  S.meta = await api("/api/meta");
  S.defenses = await api("/api/defenses");
  renderSetup();
  renderModels();
  await refreshStatus();
  await loadMatches();
  const wanted = new URLSearchParams(location.search).get("match");
  const latest = S.matches.find((m) => m.id === wanted) || S.matches.find((m) => m.id !== "playground");
  if (latest) await selectMatch(latest.id); else { renderFeed(); renderKPIs(); renderBars(); }
  connect();
  setInterval(refreshStatus, 5000);
}

/** play.js calls this when the language changes. */
function rerenderArena() {
  if (!S.meta) return;
  renderSetupChecks(); renderModels(); refreshStatus(); renderFeed(); renderKPIs(); renderHeatmap(); renderBars();
}

boot().catch((e) => {
  document.querySelector(".app").prepend(el("div", { class: "panel", text: ta("ar_core_down", { e: e.message }) }));
});
