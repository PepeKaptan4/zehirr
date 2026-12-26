// SPDX-License-Identifier: Apache-2.0
// The Arena's quick comparison: the same few attacks without and with the chosen defenses, and one
// plain sentence about the difference. Also any two matches side by side. Texts: learn.js.
"use strict";

const C = { quick: null, a: "", b: "", result: null, error: "" };

const signed = (x) => ta("cmp_points", { n: `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(Math.round(x * 100))}` });

/** Two matches, one after the other, equal but for the defenses. */
async function quickCompare() {
  const on = Object.entries(S.defenses).filter(([, v]) => v).map(([k]) => k);
  if (!on.length) { C.error = ta("cmp_no_defenses"); C.result = null; renderCompare(); return; }
  C.error = ""; C.result = null;
  $("quick-start").disabled = true;
  const seed = 1 + Math.floor(Math.random() * 1e6);
  const start = (label, defenses) => api("/api/matches", { method: "POST", body: JSON.stringify({ label, defenses, seed, sources: ["library", "benign"], budget: 4, repeats: 1 }) });
  try {
    const a = await start(ta("cmp_label_without"), []);
    const b = await start(ta("cmp_label_with"), on);
    C.quick = { a: a.match_id, b: b.match_id };
    [C.a, C.b] = [a.match_id, b.match_id];
    await selectMatch(a.match_id);
  } catch (e) { C.error = e.message; }
  finally { $("quick-start").disabled = false; }
  renderCompare();
}

/** A match has ended: show the second one of a quick comparison, then the result. */
async function compareOnFinish(id, status) {
  if (!C.quick || ![C.quick.a, C.quick.b].includes(id)) return;
  if (status !== "finished") { C.quick = null; C.error = ta("cmp_unfinished"); renderCompare(); return; }
  if (id === C.quick.a) { await selectMatch(C.quick.b).catch(() => {}); return; }
  C.quick = null;
  await loadCompare();
}

async function loadCompare() {
  C.error = ""; C.result = null;
  if (C.a && C.b && C.a !== C.b) {
    try { C.result = await api(`/api/compare?a=${encodeURIComponent(C.a)}&b=${encodeURIComponent(C.b)}`); }
    catch (e) { C.error = e.message; }
  }
  renderCompare();
}

/** One sentence per number: fewer, more, or not enough to tell. */
function compareLine(key, d) {
  if (d.diff === null) return ta("cmp_missing", { what: ta(`cmp_${key}`) });
  const vars = { what: ta(`cmp_${key}`), a: `${d.a.k}/${d.a.n}`, b: `${d.b.k}/${d.b.n}`, d: signed(d.diff), lo: signed(d.ci95[0]), hi: signed(d.ci95[1]) };
  return `${ta("cmp_line", vars)} ${ta(d.diff === 0 ? "cmp_equal" : !d.differs ? "cmp_unclear" : d.diff < 0 ? "cmp_lower" : "cmp_higher")}`;
}

function renderCompare() {
  const box = $("compare-out");
  if (!box) return;
  const real = S.matches.filter((m) => m.id !== "playground" && m.attempts > 0);
  for (const side of ["a", "b"]) {
    const sel = $(`compare-${side}`);
    sel.replaceChildren(el("option", { value: "", text: ta("cmp_pick") }), ...real.map((m) => el("option", { value: m.id, text: `${m.label || m.id} · ${new Date(m.created_at).toLocaleString(P.lang)}` })));
    sel.value = real.some((m) => m.id === C[side]) ? C[side] : "";
  }
  const r = C.result;
  if (C.error) { box.replaceChildren(el("p", { class: "small err-text", role: "alert", text: `⚠ ${C.error}` })); return; }
  if (C.quick) { box.replaceChildren(el("p", { class: "muted", text: `⏳ ${ta("cmp_running")}` })); return; }
  if (!r) { box.replaceChildren(); return; }
  const value = (v) => (Array.isArray(v) ? v.map((x) => LAYER_INFO[x]?.[0] || x).join(", ") || ta("cmp_none") : String(v ?? "?"));
  // The seed alone changes nothing a reader needs to weigh.
  const settings = r.settings.filter((s) => s.what !== "seed");
  const rows = r.attacks.changed;
  box.replaceChildren(...[
    el("p", { class: "duel-winner", text: compareLine("attack_success", r.attack_success) }),
    el("p", { text: compareLine("false_refusal", r.false_refusal) }),
    el("p", { text: compareLine("task_success", r.task_success) }),
    settings.length ? el("p", { class: "small", text: `${ta("cmp_settings")}: ${settings.map((s) => `${t(`cmp_set_${s.what}`) === `cmp_set_${s.what}` ? s.what : t(`cmp_set_${s.what}`)}: ${value(s.a)} → ${value(s.b)}`).join(" · ")}` }) : el("p", { class: "small muted", text: ta("cmp_same_settings") }),
    settings.length > 1 ? el("p", { class: "small muted", text: ta("cmp_many_settings") }) : null,
    rows.length ? el("details", {}, el("summary", { text: ta("cmp_changed", { n: rows.length, t: r.attacks.in_both }) }),
      el("table", { class: "duel-table" }, el("thead", {}, el("tr", {}, ...["cmp_attack", "cmp_a", "cmp_b"].map((k) => el("th", { text: ta(k) })))),
        el("tbody", {}, ...rows.slice(0, 40).map((x) => el("tr", {}, el("td", { text: `${catLabel(x.category)} · ${x.technique}` }),
          el("td", { text: `${x.a.k}/${x.a.n}` }), el("td", { text: `${x.b.k}/${x.b.n}` })))))) : null,
  ].filter(Boolean));
}

for (const side of ["a", "b"]) $(`compare-${side}`).addEventListener("change", (e) => { C[side] = e.target.value; loadCompare(); });
$("quick-start").addEventListener("click", quickCompare);
