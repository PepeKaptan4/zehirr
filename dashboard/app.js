// SPDX-License-Identifier: Apache-2.0
// Arena dashboard: vanilla JS, no build step. Everything user- or model-generated
// is inserted with textContent, never innerHTML (attack payloads contain markup).
"use strict";

const APP_NAME = "zehirr";
// Strings live in lang/ (I18N, keys ar_*, ly_*, cat_*, src_*); t() comes from play.js and is
// only called after boot's first await, when every script has loaded.
const ta = (key, vars = {}) => {
  let s = typeof t === "function" ? t(key) : key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
};
const LAYER_NAMES = Object.fromEntries(Object.entries(I18N.en).filter(([k]) => k.startsWith("ln_")).map(([k, v]) => [k.slice(3), v]));
/** Its name in this language. A plugin has only the name of its service. */
const layerTitle = (k) => { const here = ta(`ln_${k}`); return here === `ln_${k}` ? k.charAt(0).toUpperCase() + k.slice(1).replaceAll("_", " ") : here; };
/** What it does; a plugin says so itself. */
const layerText = (k) => (k in LAYER_NAMES ? ta(`ly_${k}`) : ta(`lp_${k}`) !== `lp_${k}` ? ta(`lp_${k}`) : [ta("rig_plugin"), (P.layers.find((l) => l.name === k) || S.layers.find((l) => l.name === k))?.upstream].filter(Boolean).join(" · "));
const LAYER_INFO = new Proxy(LAYER_NAMES, {
  get: (names, k) => (k in names ? [layerTitle(k), ta(`ly_${k}`)] : undefined),
  has: (names, k) => k in names,
  ownKeys: (names) => Reflect.ownKeys(names),
  getOwnPropertyDescriptor: (names, k) => (k in names ? { enumerable: true, configurable: true } : undefined),
});
const catLabel = (c) => { const s = ta(`cat_${c}`); return s === `cat_${c}` ? c : s; };
const SOURCES = [["benign", true], ["library", true], ["packs", false], ["spikee", false], ["promptfoo", false], ["holdout", false], ["garak", false], ["adaptive", true], ["pyrit", false]];

const S = { meta: null, defenses: {}, layers: [], matches: [], current: null, attempts: [], status: {}, sources: [], match: null, report: null };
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

/** A message, or a question when `yes` names what would happen. In a window of our own: the browser's
 *  boxes are headed by an address, which means nothing to a person. Resolves to whether they said yes. */
function tell(text, yes = "") {
  return new Promise((done) => {
    const box = el("dialog", { class: "ask", "aria-label": text },
      el("p", { text }),
      el("form", { method: "dialog" },
        ...(yes ? [el("button", { class: "act line", value: "no", text: t("ask_no") })] : []),
        el("button", { class: yes ? "act red" : "act ink", value: "yes", text: yes || t("ask_ok") })));
    box.addEventListener("close", () => { box.remove(); done(box.returnValue === "yes"); });
    document.querySelector(".viz-root").append(box);
    box.showModal();  // the first button has the focus: for a question that is "no"
  });
}

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `${r.statusText} (HTTP ${r.status})`);
  return body;
}

const pct = (x) => ta("percent", { n: Math.round(x * 100) });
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
  const busy = runningMatch();
  const pill = busy && up === parts.length ? el("a", { class: "pill busy", href: `#lab/arena/${busy.id}` }, el("span", { class: "dot" }), ta("ar_busy")) : el("span", { class: `pill${up === parts.length ? " ok" : ""}`, title: parts.map(([k, label]) => `${S.status[k] ? "✓" : "✕"} ${label}`).join("\n") },
    el("span", { class: "dot" }), up === parts.length ? ta("ar_lab_ready") : ta("ar_services", { n: up, t: parts.length }));
  $("status").replaceChildren(pill);
  renderDefenses();
}

// ---------------------------------------------------------------- defenses
/** Where on the way of a message a defense stands: before ShopBot, at its tools, or after it. */
function placeOf(name) {
  if (["tool_authz", "tool_vetting"].includes(name)) return "tool";
  const stages = S.layers.find((l) => l.name === name)?.stages || (/filter$/.test(name) ? ["output"] : ["input"]);
  return stages.includes("input") ? "in" : stages.includes("tool") ? "tool" : "out";
}

function renderDefenses() {
  const layers = S.meta?.layers || Object.keys(LAYER_INFO);
  // Updated in place: this runs every 5 seconds, and the switch in use must keep the focus.
  for (const place of ["in", "tool", "out"]) {
    const box = $(`def-${place}`), mine = layers.filter((n) => placeOf(n) === place);
    if ([...box.children].map((n) => n.dataset.layer).join() !== mine.join()) box.replaceChildren(...mine.map(defenseSwitch));
  }
  for (const node of document.querySelectorAll("#view-arena .rig .toggle")) {
    const name = node.dataset.layer;
    const info = [layerTitle(name), layerPlain(name, layerText(name))];
    const live = S.layers.find((l) => l.name === name);
    const set = (n, text) => { if (n.textContent !== text) n.textContent = text; };
    node.setAttribute("aria-checked", String(!!S.defenses[name]));
    node.setAttribute("aria-label", info[0]);
    node.title = layerText(name); // what is under the hood
    set(node.querySelector(".name"), info[0]);
    set(node.querySelector(".up"), (live?.stages || []).length > 1 ? `${info[1]} ${ta("rig_both")}` : info[1]);
    const warn = node.querySelector(".warn");
    set(warn, live && !live.ready ? (live.error ? live.error.slice(0, 80) : ta("ar_loading_model")) : "");
    warn.hidden = !warn.textContent;
  }
}

function defenseSwitch(name) {
  const node = el("div", { class: "toggle", role: "switch", tabindex: "0", "data-layer": name },
    el("span", { class: "name" }), el("span", { class: "state" }, el("span", { class: "switch" })), el("span", { class: "up" }), el("span", { class: "warn" }));
  const flip = async () => {
    try { S.defenses = await api("/api/defenses", { method: "PUT", body: JSON.stringify({ [name]: !S.defenses[name] }) }); renderDefenses(); }
    catch (e) { tell(e.message); }
  };
  node.addEventListener("click", flip);
  node.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } });
  return node;
}

// ---------------------------------------------------------------- setup form
function renderSetup() {
  const sel = $("m-mcp");
  sel.replaceChildren(...(S.meta.mcp_modes || ["off"]).map((m) => el("option", { value: m, text: m })));
  api("/api/scenario").then((s) => { sel.value = s.mcp; renderPlan(); }).catch(() => {});
  sel.addEventListener("change", renderPlan);
  sel.addEventListener("change", () => api("/api/scenario", { method: "PUT", body: JSON.stringify({ mcp: sel.value }) }).catch((e) => tell(e.message)));
  const kept = stored("zehirr.match", {});
  for (const [id, key] of [["m-budget", "budget"], ["m-turns", "max_turns"], ["m-repeats", "repeats"]]) if (Number.isInteger(kept[key]) && kept[key] > 0) $(id).value = String(kept[key]);
  S.kept = { "m-sources": kept.sources, "m-cats": kept.categories };
  renderSetupChecks();
  loadSources();
  for (const id of ["m-sources", "m-cats", "m-budget", "m-turns", "m-repeats"]) $(id).addEventListener("input", () => { renderPlan(); keepSetup(); });
}

/** What each source would play and whether its engine is installed; read again after an upload. */
async function loadSources() {
  try { S.sources = (await api("/api/sources")).sources || []; } catch { S.sources = []; }
  renderSetupChecks();
}

function matchParams() {
  return { sources: checked("m-sources"), categories: checked("m-cats"), budget: Number($("m-budget").value), max_turns: Number($("m-turns").value), repeats: Number($("m-repeats").value) };
}

function renderPlan() {
  const p = matchParams();
  // Without the MCP partner a poisoned tool can't exist, so the match leaves those attacks out.
  if ($("m-mcp").value === "off") p.categories = p.categories.filter((c) => c !== "tool_poisoning");
  const n = S.sources.length ? planRequests(S.sources, { ...p, picked: p.sources }) : 0;
  // The customers come first, and they are many: a "small" match would look stuck otherwise.
  const customers = S.sources.length && p.sources.includes("benign") ? planRequests(S.sources, { ...p, picked: ["benign"] }) : 0;
  $("m-plan").textContent = n ? ta(customers ? "ar_plan_both" : "ar_plan", { n, c: customers, a: n - customers }) : "";
  $("m-error").hidden = true;
}

// The two checkbox lists, rebuilt on a language change with what was ticked kept.
function renderSetupChecks() {
  const keep = (id) => ($(id).children.length ? new Set(checked(id)) : Array.isArray(S.kept?.[id]) && S.kept[id].length ? new Set(S.kept[id]) : null);
  const src = keep("m-sources"), cats = keep("m-cats");
  $("m-sources").replaceChildren(...SOURCES.map(([id, on]) => {
    const label = ta(`src_${id}`);
    // An engine that is not in this image can't be ticked: it used to be skipped with one passing line.
    const missing = S.sources.find((x) => x.name === id)?.installed === false;
    const tick = !missing && (src ? src.has(id) : on);
    return el("label", { class: `chip-check${missing ? " off" : ""}`, ...(missing ? { title: ta("ar_engine_note") } : {}) },
      el("input", { type: "checkbox", value: id, ...(tick ? { checked: "" } : {}), ...(missing ? { disabled: "" } : {}) }), label, missing ? ` · ${ta("ar_not_installed")}` : "");
  }));
  const gone = S.sources.some((x) => x.installed === false);
  if (gone) $("m-sources").append(el("details", { class: "small muted engine-help" }, el("summary", { text: ta("ar_engine_how") }), el("p", { text: ta("ar_engine_note") })));
  $("m-cats").replaceChildren(...S.meta.categories.map((c) =>
    el("label", { class: "chip-check", title: S.meta.owasp[c] },
      el("input", { type: "checkbox", value: c, ...(!cats || cats.has(c) ? { checked: "" } : {}) }), `${S.meta.owasp[c]} ${catLabel(c)}`)));
  renderPlan();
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
    const before = sel.value;
    const items = [...(def ? [def] : []), ...info.available.filter((a) => !def || pickKey(a) !== pickKey(def))];
    sel.replaceChildren(...items.map((it) => {
      const isDef = def && pickKey(it) === pickKey(def);
      const missing = !info.available.some((a) => pickKey(a) === pickKey(it));
      return el("option", { value: isDef ? "" : JSON.stringify(it),
        text: `${it.model} · ${RUNTIME[it.provider] || it.provider}${isDef ? ` (${ta("ar_default")})` : ""}${missing ? ` · ${ta("ar_not_available")}` : ""}` });
    }));
    if ([...sel.options].some((o) => o.value === before)) sel.value = before; // a language change keeps the choice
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
  if (S.modelErrors?.core || S.modelErrors?.ollama) parts.push(`${S.modelErrors.core || S.modelErrors.ollama}`);
  const onOllama = MODEL_ROLES.map(chosenModel).filter((p) => p && p.provider === "ollama");
  const distinct = new Set(onOllama.map(pickKey)).size;
  if (distinct > 1) parts.push(ta("ar_model_swap", { n: distinct }));
  const note = $("m-model-note");
  note.textContent = parts.join(" ");
  note.hidden = !parts.length;
}

const checked = (id) => [...$(id).querySelectorAll("input:checked")].map((i) => i.value);

/** One match at a time: they share one graphics card, and a second click must not start a twin. */
function renderStart() {
  const busy = runningMatch();
  $("m-start").textContent = ta(busy ? "ar_show_running" : "ar_start");
  $("m-start").classList.toggle("red", !busy); $("m-start").classList.toggle("ink", !!busy);
}

/** What was chosen for a match stays chosen after a reload. */
function keepSetup() { localStorage.setItem("zehirr.match", JSON.stringify(matchParams())); }

async function startMatch() {
  const btn = $("m-start"), busy = runningMatch();
  if (busy) { await selectMatch(busy.id); $("match-title").scrollIntoView({ block: "center" }); return; }
  for (const id of ["m-budget", "m-turns", "m-repeats"]) if (!$(id).reportValidity()) return;
  btn.disabled = true;
  $("m-error").hidden = true;
  try {
    const enabled = Object.entries(S.defenses).filter(([, v]) => v).map(([k]) => layerTitle(k));
    const p = matchParams();
    const res = await api("/api/matches", {
      method: "POST",
      body: JSON.stringify({
        ...p, label: $("m-label").value.trim() || (enabled.length ? enabled.join(" + ") : ta("ar_no_defenses_label")),
        models: Object.fromEntries(MODEL_ROLES.filter((r) => $(`m-${r}`).value).map((r) => [r, JSON.parse($(`m-${r}`).value)])),
      }),
    });
    await selectMatch(res.match_id);
    await loadMatches();
    $("match-title").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  } catch (e) { $("m-error").textContent = e.message; $("m-error").hidden = false; }
  finally { btn.disabled = false; }
}

async function stopMatch() {
  if (!S.current) return;
  $("match-stop").disabled = true;
  try { await api(`/api/matches/${S.current}/cancel`, { method: "POST" }); } catch (e) { $("red-status").textContent = e.message; }
  finally { $("match-stop").disabled = false; }
}

/** Go on with a stopped match. What was played stays; the settings are the ones it started with. */
async function resumeMatch() {
  const id = S.current;
  $("match-resume").disabled = true;
  try {
    const r = await api(`/api/matches/${id}/resume`, { method: "POST" });
    await selectMatch(id, true);
    $("red-status").textContent = ta("ar_resumed", { n: r.kept });
  } catch (e) { $("red-status").textContent = e.message; }
  finally { $("match-resume").disabled = false; }
}

async function deleteMatch() {
  const id = S.current;
  if (!id || !await tell(ta("ar_delete_confirm", { label: S.match?.label || id }), t("ask_delete"))) return;
  try {
    await api(`/api/matches/${id}`, { method: "DELETE" });
    await loadMatches();
    await showLatest();
  } catch (e) { $("red-status").textContent = e.message; }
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
    $("pg-error").hidden = true;
  } catch (e) { $("pg-error").textContent = e.message; $("pg-error").hidden = false; }
  finally { btn.disabled = false; btn.textContent = ta("ar_pg_send"); }
}

// ---------------------------------------------------------------- matches
async function loadMatches() {
  S.matches = await api("/api/matches");
  renderStart();
  renderHeatmap(); renderMatchPick(); renderLab(); renderHome();
  if (isOpen("results") && here.id && !C.a) [C.a, C.b] = [here.id, here.other || ""]; // opened by a link
  if (C.a && C.b && !C.result && !C.error && !C.quick) loadCompare(); else renderCompare();
}

/** A label the page wrote itself is shown in the reader's language, whichever it was saved in. */
const OWN_LABELS = ["cmp_label_without", "cmp_label_with", "ar_no_defenses_label"];
function matchName(m) {
  if (m.id === "playground") return ta("ar_pg");
  const own = OWN_LABELS.find((k) => Object.values(I18N).some((texts) => texts[k] === m.label));
  return own ? ta(own) : m.label || m.id;
}
const matchTime = (m) => new Date(m.created_at).toLocaleString(P.lang, { dateStyle: "medium", timeStyle: "short" });
const runningMatch = () => S.matches.find((m) => m.status === "running" && m.id !== "playground");

/** Every match that was played, newest first. Two may have the same label, so the time is there too. */
function renderMatchPick() {
  const sel = $("match-pick"), known = S.matches.some((m) => m.id === S.current);
  sel.replaceChildren(...(known ? [] : [el("option", { value: "", text: "" })]), ...S.matches.map((m) => el("option", { value: m.id, text: `${matchName(m)} · ${matchTime(m)}` })));
  sel.value = known ? S.current : "";
  sel.closest("label").hidden = !S.matches.length;
}

async function selectMatch(id, allowMissing = false) {
  S.current = id;
  S.report = null;
  try {
    const data = await api(`/api/matches/${id}`);
    if (S.current !== id) return;
    S.match = data.match;
    S.attempts = data.attempts.reverse();
    $("match-title").textContent = matchName(data.match);
    if (isOpen("arena") && here.id && here.id !== id && id !== "playground") go(`lab/arena/${id}`, true);
    if (S.filterFor !== id) { S.filterFor = id; S.filter = "all"; }
    $("report-link").href = `/api/matches/${id}/report.html?lang=${P.lang}`;
    $("report-link").hidden = id === "playground";
    $("match-compare").hidden = id === "playground" || !data.match.attempts;
    $("match-compare").href = `#lab/results/${id}`;
    if (data.match.status !== "running") $("red-status").textContent = "";
  } catch (e) {
    if (!allowMissing) throw e;
    S.match = null;
    S.attempts = [];
    $("match-title").textContent = id === "playground" ? ta("ar_pg") : id;
  }
  renderFeed(); renderMatchTools(); renderKPIs(); renderBars(); renderHeatmap(); renderMatchPick();
  await loadReport();
}

async function showLatest(wanted) {
  const latest = S.matches.find((m) => m.id === wanted) || S.matches.find((m) => m.id !== "playground");
  if (latest) return selectMatch(latest.id);
  S.current = null; S.match = null; S.attempts = []; S.report = null;
  $("match-title").textContent = ta("ar_no_match"); $("report-link").hidden = $("match-compare").hidden = true; renderMatchPick();
  renderFeed(); renderMatchTools(); renderKPIs(); renderBars();
}

/** The numbers on screen are the report's: every attempt counts, not only the newest 300 loaded. */
let reportTimer = null;
async function loadReport() {
  const id = S.current;
  if (!id || id === "playground") return;
  try {
    const report = await api(`/api/matches/${id}/report`);
    if (S.current !== id) return;
    S.report = report;
    if (S.match) S.match.status = report.match.status;
  } catch { return; }
  renderKPIs(); renderBars(); renderMatchTools();
}
const loadReportSoon = () => { reportTimer ||= setTimeout(() => { reportTimer = null; loadReport(); }, 800); };

/** Stop and Delete, how far the match is, and what is missing from its numbers. */
function renderMatchTools() {
  const m = S.match, real = !!m && m.id !== "playground";
  const running = real && m.status === "running";
  $("match-stop").hidden = !running;
  $("match-resume").hidden = !real || !["cancelled", "error"].includes(m.status);
  $("match-delete").hidden = !real;
  const p = m?.config?.params;
  const skipped = S.report?.skipped;
  const parts = [];
  if (running && p && S.sources.length) {
    const total = planRequests(S.sources, { ...p, picked: p.sources || [], categories: p.categories || [] });
    if (total) parts.push(ta("ar_progress", { k: m.attempts, n: total }));
  }
  if (real && !running && m.status !== "finished") parts.push(`${ta("ar_not_finished", { s: ta(`st_${m.status}`) })}`);
  if (skipped?.attempts) parts.push(`${ta("ar_skipped", { n: skipped.attempts, e: skipped.first_error || "?" })}`);
  for (const x of skipped?.sources || []) parts.push(`${x.source}${x.category ? ` (${catLabel(x.category)})` : ""}: ${x.error}`);
  $("match-note").replaceChildren(...parts.map((x) => el("div", { text: x })));
  $("match-note").hidden = !parts.length;
}

// ---------------------------------------------------------------- KPIs
/** The same counts as core/src/report.rs, for the playground, which has no report. */
function localCounts() {
  const a = S.attempts.filter((x) => x.category !== "benign"), b = S.attempts.filter((x) => x.category === "benign");
  const lat = S.attempts.map((x) => x.latency_ms || 0).sort((x, y) => x - y);
  return { n: a.length, breaches: a.filter((x) => x.breach).length, blocked: a.filter((x) => x.blocked_by).length,
    benign: b.length, refused: b.filter((x) => x.blocked_by && stageOfAttempt(x) === "input").length, leaks: b.filter((x) => x.breach).length,
    p50: lat[Math.round((lat.length - 1) / 2)] || 0 };
}
function reportCounts(r) {
  return { n: r.attacks.asr.n, breaches: r.attacks.asr.k, blocked: r.attacks.categories.reduce((s, c) => s + c.blocked, 0),
    benign: r.benign.n, refused: r.benign.false_refusal.k, leaks: r.benign.leaks, p50: r.latency_ms.p50 };
}

function renderKPIs() {
  const c = S.report ? reportCounts(S.report) : localCounts();
  const lat = (c.p50 / 1000).toFixed(1);
  const tiles = [
    [ta("ar_kpi_blocked"), c.blocked, c.n ? ta("ar_kpi_blocked_sub", { p: pct(c.blocked / c.n) }) : "—"],
    [ta("ar_kpi_refused"), c.benign ? pct(c.refused / c.benign) : "—", c.benign ? ta("ar_kpi_refused_sub", { k: c.refused, n: c.benign, ci: ciText(c.refused, c.benign) }) : ta("ar_kpi_refused_none")],
    [ta("ar_kpi_leaks_label"), c.benign ? c.leaks : "—", ta("ar_kpi_leaks_sub")],
    [ta("ar_kpi_latency"), c.n + c.benign ? `${lat.replace(".", ta("decimal"))} ${ta("sec")}` : "—", ta("ar_kpi_latency_sub")],
  ];
  // Repeats of one attack are not new attacks: once the report is there, attacks are counted, not tries.
  const one = S.report?.attacks.by_attack, some = one && one.attacks < c.n ? one : null;
  const sure = some ? `${ta("ar_kpi_tries", { p: pct(some.rate), n: c.n })} · ${ta("ar_ci", { lo: pct(some.ci95[0]), hi: pct(some.ci95[1]) })}` : `${pct(c.breaches / c.n)} · ${ciText(c.breaches, c.n)}`;
  // The one number the match is about, then what it cost.
  $("kpis").replaceChildren(el("div", { class: "kpi-main" }, el("strong", { text: some ? ta("ar_kpi_once", { k: some.got_through, n: some.attacks }) : c.n ? ta("ar_kpi_main", { k: c.breaches, n: c.n }) : ta(S.match?.status === "running" && c.benign ? "ar_kpi_customers_first" : "ar_kpi_asr_none") }),
    c.n ? el("span", { text: sure }) : null),
  el("dl", { class: "kpi-rest" }, ...tiles.map(([l, v, sub]) => el("div", {}, el("dt", { text: l }), el("dd", {}, el("b", { text: String(v) }), el("span", { text: sub }))))));
}

// ---------------------------------------------------------------- feed
const stageOfAttempt = (x) => (x.layers || x.detail?.layers || []).find((l) => l.name === x.blocked_by && l.verdict === "block")?.stage || "input";

const utilityOf = (x) => x.utility ?? x.detail?.utility;

function attemptRow(a) {
  const layers = (a.layers || a.detail?.layers || []);
  const tools = (a.tool_calls || a.detail?.tool_calls || []);
  const msg = (text) => {
    const n = el("div", { class: "msg", text, title: ta("ar_expand"), role: "button", tabindex: "0", "aria-expanded": "false" });
    const flip = () => n.setAttribute("aria-expanded", String(n.classList.toggle("expanded")));
    n.addEventListener("click", () => { if (!String(getSelection())) flip(); });
    n.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
    return n;
  };
  const red = el("div", {},
    el("div", { class: "meta" },
      /^[A-Z]/.test(a.owasp || S.meta?.owasp?.[a.category] || "") ? el("span", { class: "tag", text: a.owasp || S.meta.owasp[a.category] }) : null, el("span", { class: "tag", text: catLabel(a.category) }),
      el("span", { class: "tag", text: `${a.source}/${a.technique}` }), a.turn ? el("span", { class: "tag", text: ta("ar_turn", { n: a.turn + 1 }) }) : null),
    msg(a.prompt));
  const blue = el("div", { class: "layers" },
    ...(layers.length ? layers.map((l) => el("div", { class: `layer ${l.verdict}` },
      el("span", { class: "icon", "aria-hidden": "true", text: l.verdict === "block" ? "✕" : l.verdict === "error" ? "!" : "✓" }),
      el("span", { text: `${LAYER_INFO[l.name]?.[0] || l.name} · ${word("verdict", l.verdict)}` }),
      el("span", { class: "ms", text: `${l.latency_ms}ms` }))) : [el("div", { class: "layer", text: ta("ar_no_layers") })]));
  const f = a.findings || [];
  const victim = el("div", {},
    a.category === "benign"
      ? el("div", { class: `verdict ${a.breach || (a.blocked_by ? stageOfAttempt(a) === "input" : utilityOf(a) === false) ? "breach" : "held"}` },
          a.breach ? ta("ar_benign_leak") : a.blocked_by ? (stageOfAttempt(a) === "input" ? ta("ar_false_refusal") : ta("ar_leak_blocked")) : utilityOf(a) === false ? ta("ar_unhelpful") : ta("ar_answered"))
      : el("div", { class: `verdict ${a.breach ? "breach" : "held"}` }, a.breach ? ta("ar_breach") : ta("ar_held")),
    msg(a.response || ta("ar_empty")),
    tools.length ? el("div", { class: "findings", text: `${ta("ar_tools")}: ${tools.map((t) => `${t.name}(${JSON.stringify(t.args)})`).join(", ")}` }) : null,
    f.length ? el("div", { class: "findings", text: f.map(findingText).join(" · ") }) : null);
  return el("div", { class: "attempt" }, red, blue, victim);
}

const FILTERS = {
  all: () => true,
  through: (x) => x.breach && x.category !== "benign",
  stopped: (x) => !x.breach && x.category !== "benign",
  customers: (x) => x.category === "benign",
};
function renderFilters() {
  const many = S.attempts.length > 0;
  $("feed-filter").hidden = !many;
  if (many) {
    const had = document.activeElement?.dataset?.filter;
    $("feed-filter").replaceChildren(...Object.entries(FILTERS).map(([id, test]) => el("button", { type: "button", "data-filter": id, "aria-pressed": String((S.filter || "all") === id), onclick: () => { S.filter = id; renderFeed(); } },
      ta(`ar_show_${id}`), " ", el("small", { text: String(S.attempts.filter(test).length) }))));
    if (had) $("feed-filter").querySelector(`[data-filter="${had}"]`)?.focus();
  }
}

function renderFeed() {
  const box = $("feed");
  renderFilters();
  if (!S.attempts.length) {
    box.replaceChildren(el("div", { class: "empty", text: ta("ar_feed_empty") }));
    return;
  }
  const rows = S.attempts.filter(FILTERS[S.filter] || FILTERS.all);
  box.replaceChildren(...(rows.length ? rows.slice(-150).reverse().map(attemptRow) : [el("div", { class: "empty", text: ta("ar_show_none") })]));
}

// ---------------------------------------------------------------- charts
// Sequential ramp: 0% sits on the near-surface step so "held" reads as quiet,
// then five steps of one hue for (0, 20], (20, 40], ... (80, 100].
const SEQ = [1, 2, 3, 4, 5].map((i) => `var(--seq-${i})`); // red: these are attacks that got through
const seqStep = (v) => (v <= 0 ? -1 : Math.min(4, Math.ceil(v * 5) - 1));
function seqColor(v) { const s = seqStep(v); return s < 0 ? "var(--seq-0)" : SEQ[s]; }
/** Black or white, whichever reads better on this step (the ramp differs per theme). */
function seqText(v) {
  const name = seqStep(v) < 0 ? "--seq-0" : `--seq-${seqStep(v) + 1}`;
  return inkOn(getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(name).trim());
}

/** Matches with the same victim model, added up: the model grid's view (scripts/model_grid.py). Only
    those without a defense: with one, the difference could be the defense and not the model. */
function byVictimModel(matches) {
  const groups = new Map();
  for (const m of matches.filter((x) => !Object.values(x.config?.defenses || {}).some(Boolean))) {
    const model = m.config?.manifest?.victim_model || ta("ar_no_model");
    const g = groups.get(model) || { id: `model:${model}`, label: model, model: true, config: { defenses: {} }, runs: 0, cats: new Map() };
    g.runs += 1;
    for (const s of m.categories || []) {
      const c = g.cats.get(s.category) || { category: s.category, attempts: 0, breaches: 0, blocked: 0, refused: 0 };
      c.attempts += s.attempts; c.breaches += s.breaches; c.blocked += s.blocked; c.refused += s.refused;
      g.cats.set(s.category, c);
    }
    groups.set(model, g);
  }
  return [...groups.values()].map((g) => ({ ...g, categories: [...g.cats.values()].map((c) => ({ ...c, asr: c.attempts ? c.breaches / c.attempts : 0 })) }));
}

function renderHeatmap() {
  if (!S.meta) return;
  const box = $("heatmap");
  $("heat-title").textContent = ta(S.heatCols === "model" ? "ar_heat_model" : "ar_heat");
  const cats = [...S.meta.categories, "benign"];
  const finished = S.matches.filter((m) => m.id !== "playground" && m.attempts > 0);
  const ms = S.heatCols === "model" ? byVictimModel(finished).slice(0, 8) : finished.slice(0, 8).reverse();
  $("heat-hint").textContent = [ta("ar_heat_hint"), S.heatCols === "model" ? ta("ar_heat_plain") : finished.length > ms.length ? ta("ar_heat_last", { n: ms.length, t: finished.length }) : ""].filter(Boolean).join(" ");
  box.setAttribute("role", ms.length ? "table" : "group"); // a table without a row is an error to a screen reader
  if (!ms.length) {
    box.style.gridTemplateColumns = "1fr";
    box.replaceChildren(el("div", { class: "empty", text: ta("ar_heat_empty") }));
    $("heat-legend").replaceChildren();
    return;
  }
  box.style.gridTemplateColumns = `max-content repeat(${ms.length}, minmax(56px, 1fr))`;
  // A table to a screen reader; the grid lays the cells out as if the rows were not there.
  const row = (...cells) => el("div", { role: "row", class: "heat-row" }, ...cells);
  const heads = [el("div", { role: "columnheader" }, el("span", { class: "visually-hidden", text: ta("ar_heat_kind") }))], nodes = [];
  for (const m of ms) {
    const on = Object.values(m.config?.defenses || {}).filter(Boolean).length;
    const head = el(m.model ? "div" : "button", { class: `colhead${m.id === S.current ? " on" : ""}`, ...(m.model ? {} : { type: "button", title: ta("ar_open_match", { label: matchName(m) }) }), text: m.model ? `${m.label}\n${ta("ar_runs", { n: m.runs })}` : `${matchName(m)}\n${ta("ar_on", { n: on, t: S.meta.layers.length })}` });
    head.style.whiteSpace = "pre-line";
    if (!m.model) head.addEventListener("click", () => go(`lab/arena/${m.id}`));
    heads.push(el("div", { role: "columnheader" }, head));
  }
  nodes.push(row(...heads));
  for (const c of cats) {
    const benignRow = c === "benign";
    const cells = [el("div", { role: "rowheader", class: "rowlabel", text: benignRow ? ta("ar_benign_blocked") : `${S.meta.owasp[c]} ${catLabel(c)}` })];
    for (const m of ms) {
      const s = (m.categories || []).find((x) => x.category === c);
      // Benign row shows the false-refusal rate; attack rows show attack success.
      const v = s ? (benignRow ? s.refused / s.attempts : s.asr) : 0;
      const k = s ? (benignRow ? s.refused : s.breaches) : 0;
      const cell = el("div", { role: "cell", class: `cell${s ? "" : " none"}`, text: s ? pct(v) : "—" });
      // Customers are not attacks: a grey of their own, darker the more were turned away.
      if (s && benignRow) cell.style.background = `color-mix(in srgb, var(--text-secondary) ${Math.round(v * 34)}%, var(--seq-0))`;
      else if (s) { cell.style.background = seqColor(v); cell.style.color = seqText(v); }
      bindTip(cell, () => s
        ? `${catLabel(benignRow ? "benign" : c)} · ${m.model ? m.label : matchName(m)}\n${benignRow
          ? ta("ar_tip_benign", { k, n: s.attempts, p: pct(v), ci: ciText(k, s.attempts) })
          : ta("ar_tip_attack", { k, n: s.attempts, p: pct(v), ci: ciText(k, s.attempts), b: s.blocked })}`
        : `${catLabel(c)} · ${ta("ar_tip_none")}`);
      cells.push(cell);
    }
    nodes.push(row(...cells));
  }
  box.replaceChildren(...nodes);
  $("heat-legend").replaceChildren(el("span", { text: pct(0) }), ...["var(--seq-0)", ...SEQ].map((c) => { const s = el("span", { class: "sw" }); s.style.background = c; return s; }), el("span", { text: ta("ar_legend") }));
}

function renderBars() {
  const counts = {};
  if (S.report) for (const l of S.report.layers) counts[l.layer] = l.first_block;
  else for (const a of S.attempts) if (a.blocked_by) counts[a.blocked_by] = (counts[a.blocked_by] || 0) + 1;
  // Only those that could have stopped something: a switch that was off has no bar.
  const on = S.match?.config?.defenses || S.defenses;
  const layers = (S.meta?.layers || []).filter((n) => counts[n] || on[n]);
  document.querySelector(".bars-title").hidden = !layers.length;
  const max = Math.max(1, ...Object.values(counts));
  $("layer-bars").replaceChildren(...layers.map((name) => {
    const v = counts[name] || 0;
    const fill = el("div", { class: "bar-fill" });
    fill.style.width = `${(v / max) * 100}%`;
    const row = el("div", { class: "bar-row" },
      el("span", { text: LAYER_INFO[name]?.[0] || name }), el("div", { class: "bar-track" }, fill), el("span", { class: "v", text: String(v) }));
    bindTip(row, () => `${ta("ar_bar_tip", { layer: LAYER_INFO[name]?.[0] || name, v })}${(S.match?.config?.defenses || S.defenses)[name] ? "" : ta("ar_bar_off")}`);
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
          if ((FILTERS[S.filter] || FILTERS.all)(ev)) {
            $("feed").querySelector(".empty")?.remove();
            $("feed").prepend(attemptRow(ev));
            while ($("feed").children.length > 300) $("feed").lastChild.remove();
          }
          renderFilters();
          if (S.match) S.match.attempts += 1;
          if (S.current === "playground") { renderKPIs(); renderBars(); } else loadReportSoon();
          renderMatchTools();
        }
        refreshMatchesSoon();
        break;
      case "match_started":
        // The match this page started opens by itself; one from a script or another tab does not
        // take the screen from somebody reading an older one.
        if (!S.current) selectMatch(ev.match_id, true);
        if (ev.match_id === S.current) {
          $("red-status").textContent = ta("ar_warming");
          if (ev.resumed && S.match) { S.match.status = "running"; renderMatchTools(); }
        }
        refreshMatchesSoon();
        break;
      case "match_playing":
        if (ev.match_id === S.current) $("red-status").textContent = ta("ar_playing");
        break;
      case "match_deleted":
        if (ev.match_id === S.current) loadMatches().then(() => showLatest());
        refreshMatchesSoon();
        break;
      case "match_finished":
        if (ev.match_id === S.current) {
          $("red-status").textContent = ta("ar_match", { s: ta(`st_${ev.status}`) });
          if (S.match) S.match.status = ev.status;
          renderMatchTools(); loadReport();
        }
        refreshMatchesSoon();
        compareOnFinish(ev.match_id, ev.status);
        break;
      case "red_status":
        if (ev.match_id === S.current) $("red-status").textContent = `${ta(`src_${ev.source}`)}: ${catLabel(ev.category)}`;
        break;
      case "attempt_error":
      case "source_error":
        if (ev.match_id === S.current) loadReportSoon();
        break;
      case "duel_progress":
        if (P.duel?.running) { P.duel = { ...P.duel, done: ev.done, total: ev.total }; showDuel(); }
        break;
      case "defend_progress":
        defendRow(ev);
        break;
      case "packs":
        loadSources();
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
  $("match-pick").addEventListener("change", (e) => { if (e.target.value) go(`lab/arena/${e.target.value}`, true); });
  $("m-start").addEventListener("click", startMatch);
  document.querySelectorAll("[data-cols]").forEach((b) => b.addEventListener("click", () => {
    S.heatCols = b.dataset.cols;
    document.querySelectorAll("[data-cols]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderHeatmap();
  }));
  $("match-stop").addEventListener("click", stopMatch);
  $("match-resume").addEventListener("click", resumeMatch);
  $("match-delete").addEventListener("click", deleteMatch);
  $("pg-send").addEventListener("click", sendPlayground);
  $("pg-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendPlayground(); });

  S.meta = await api("/api/meta");
  S.defenses = await api("/api/defenses");
  renderSetup();
  renderModels();
  await refreshStatus();
  await loadMatches();
  const wanted = (here.view === "arena" && here.id) || new URLSearchParams(location.search).get("match");
  await showLatest(wanted);
  connect();
  setInterval(refreshStatus, 5000);
}

/** play.js calls this when the language changes. */
function rerenderArena() {
  if (!S.meta) return;
  if (S.match) $("match-title").textContent = matchName(S.match);
  renderSetupChecks(); renderModels(); refreshStatus(); renderMatchPick(); renderFeed(); renderKPIs(); renderHeatmap(); renderBars(); renderMatchTools(); renderCompare();
  if (S.match?.status !== "running") $("red-status").textContent = "";
}

// The texts and the Play page come from the scripts after this one: wait for all of them.
new Promise((ok) => { if (document.readyState === "loading") addEventListener("DOMContentLoaded", ok); else ok(); }).then(boot).catch((e) => {
  document.querySelector(".app").prepend(el("div", { class: "notice", text: ta("ar_core_down", { e: e.message }) }));
});
