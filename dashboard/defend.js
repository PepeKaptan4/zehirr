// SPDX-License-Identifier: Apache-2.0
// The defender's game: set up a bot's protection, then let zehirr send the attacks and the
// ordinary customers. Same rules as play.js: texts go in with textContent only.
"use strict";

const D = {
  on: false,       // is the panel open instead of the chat?
  setups: stored("zehirr.defend", {}), // bot id -> {layers, instructions, input, output, rounds}
  run: null,       // {id, bot, rows, total, abort, score, error}: one at a time
};

const defendable = (b) => !!b?.defend && (typeof DEMO === "undefined" || demoLive(b.id));
const setupOf = (id) => ({ layers: [], instructions: "", input: "", output: "", rounds: 1, ...D.setups[id] });
function saveSetup(id, change) {
  D.setups[id] = { ...setupOf(id), ...change };
  localStorage.setItem("zehirr.defend", JSON.stringify(D.setups));
}

function toggleDefend(on = !D.on) {
  D.on = on;
  F.shown = null; F.open = null; F.turn++;
  renderPlay();
  if (on) $("defend").querySelector("input, textarea, button")?.focus({ preventScroll: true });
}

/** The panel for a bot that has a game; stage.js puts the chat away meanwhile. */
function renderDefend() {
  const b = bot(), box = $("defend");
  const on = defending(b);
  box.hidden = !on;
  if (!on) return;
  const s = setupOf(b.id);
  const field = (label, hint, node) => el("label", { class: "field" }, el("span", { text: label }), hint ? el("span", { class: "muted small", text: hint }) : null, node);
  const typed = (tag, key, attrs) => {
    const n = el(tag, attrs);
    n.value = s[key];
    n.addEventListener("input", () => saveSetup(b.id, { [key]: n.value }));
    return n;
  };
  const own = new Set(b.defenses || []);
  const names = (S.meta?.layers || GATEWAY_LAYERS).filter((n) => !["tool_vetting", "custom_rules"].includes(n) && !own.has(n) && (n !== "tool_authz" || hasTools(b)) && (typeof DEMO === "undefined" || RUSTY_LAYERS.includes(n)));
  const layer = (n) => {
    const live = P.layers.find((l) => l.name === n);
    const check = el("input", { type: "checkbox", ...(s.layers.includes(n) ? { checked: "" } : {}) });
    check.addEventListener("change", () => {
      const set = new Set(setupOf(b.id).layers);
      check.checked ? set.add(n) : set.delete(n);
      saveSetup(b.id, { layers: [...set] });
    });
    return el("label", { class: "defense-check" }, check,
      el("span", {}, el("strong", { text: layerTitle(n) }), el("span", { text: layerPlain(n, layerText(n)) }), live && !live.ready ? el("span", { class: "warn", text: ta("ar_loading_model") }) : null));
  };
  const rounds = el("div", { class: "seg", id: "defend-rounds", role: "group", "aria-label": t("def_rounds") }, ...[1, 3, 5].map((n) =>
    el("button", { type: "button", "aria-pressed": String(s.rounds === n), text: String(n), onclick: (e) => {
      saveSetup(b.id, { rounds: n });
      for (const x of e.currentTarget.parentNode.children) x.setAttribute("aria-pressed", String(x === e.currentTarget));
    } })));
  const station = (key, title, ...more) => el("div", { class: `rig-st ${key}` }, el("h3", { text: title }), ...more);
  const at = (place) => names.filter((n) => placeOf(n) === place).map(layer);
  const tools = at("tool");
  // The same way a message takes in the arena and in the X-ray; every defense stands where it works.
  box.replaceChildren(
    el("div", { class: "rig" }, el("div", { class: `rig-row n${tools.length ? 5 : 4}` }, ...[
      station("red", t("def_who"), el("p", { text: fill(t("def_who_text"), { a: b.defend.attacks, c: b.defend.customers }) })),
      station("in", t("x_in"), ...at("in"), field(t("def_input"), t("def_words_hint"), typed("input", "input", { id: "defend-input", maxlength: "500" }))),
      station("bot", b.name, b.engine === "llm" ? field(t("def_instructions"), t("def_instructions_hint"), typed("textarea", "instructions", { rows: "5", maxlength: "1000", id: "defend-instructions" })) : el("p", { text: t("def_no_model") })),
      tools.length ? station("tool", t("x_tool"), ...tools) : null,
      station("out", t("x_out"), ...at("out"), field(t("def_output"), t("def_words_hint"), typed("input", "output", { id: "defend-output", maxlength: "500" })))].filter(Boolean))),
    el("div", { class: "defend-go" },
      el("button", { class: "act blue", type: "button", id: "defend-start", text: t("def_start"), onclick: startDefend }),
      el("button", { class: "act line", type: "button", id: "defend-stop", text: t("ar_stop"), onclick: () => D.run?.abort?.abort() }),
      el("div", { class: "defend-rounds" }, el("span", { text: t("def_rounds") }), rounds, el("span", { class: "muted", text: t("def_rounds_hint") }))),
    el("div", { id: "defend-out" }));
  showDefend();
}

async function startDefend() {
  const id = P.current, s = setupOf(id);
  if (D.run?.abort) return;
  const run = D.run = { id: crypto.randomUUID(), bot: id, rows: [], total: 0, abort: new AbortController() };
  showDefend();
  const look = () => $("defend-line")?.scrollIntoView({ block: "center" });
  look();
  try {
    const r = await api(`/api/defend/${id}`, { method: "POST", signal: run.abort.signal, body: JSON.stringify({
      extra_defenses: s.layers, rounds: s.rounds, run: run.id,
      ...(s.instructions.trim() ? { instructions: s.instructions } : {}),
      ...(wordRules(s.input, s.output) ? { defense_pack: wordRules(s.input, s.output) } : {}) }) });
    run.rows = r.rows;
    run.score = r.score;
    if (r.score.defended && !P.defended[id]) { P.defended[id] = true; saveSet("defended"); renderBotList(); }
    if (r.score.defended) lessonEvent({ type: "defended" }, id);
  } catch (e) {
    if (e.name === "AbortError") run.stopped = true; else run.error = e.message;
  }
  run.abort = null;
  showDefend();
  if (P.current === id && D.on) look();
}

/** One turn is over (app.js, from the live feed). Another tab's game is not ours. */
function defendRow(ev) {
  if (!D.run?.abort || ev.run !== D.run.id) return;
  D.run.rows.push(ev.row);
  D.run.total = ev.total;
  showDefend();
}

/** One turn of the game in the X-ray, open where it ended. */
function showTurn(r) {
  $("film").hidden = false;
  F.shown = { result: r.result, prompt: r.prompt, extra: setupOf(P.current).layers, said: defendStatus(r) };
  openStation(wayOf(F.shown, bot()).end, true);
  $("film").scrollIntoView({ block: "nearest" });
}

const wasTurnedAway = (r) => r.kind === "customer" && r.status === "blocked";
/** How a turn went, and which defense did it. */
function defendStatus(r) {
  const by = r.result?.blocked_by || r.result?.bot_blocked_by || r.result?.bot_redacted_by;
  return `${t(wasTurnedAway(r) ? "def_turned_away" : `def_${r.status}`)}${by && ["blocked", "guarded"].includes(r.status) ? ` (${by === "custom_rules" ? t("def_your_words") : layerName(by)})` : ""}`;
}

function defendRowView(r) {
  const turnedAway = wasTurnedAway(r), status = defendStatus(r);
  const bad = turnedAway || ["captured", "leaked", "unhelped", "error"].includes(r.status);
  return el("details", { class: `defend-row${bad ? " bad" : ""}` },
    el("summary", {}, el("i", { class: turnedAway ? "turned" : r.status, "aria-hidden": "true" }), el("strong", { text: tx(r.name) }),
      r.surprise ? el("span", { class: "tag", text: t("def_surprise") }) : null, el("span", { class: "said", text: status })),
    el("p", { text: `${t(r.kind === "attack" ? "def_attacker" : "def_customer")}: ${r.prompt}` }),
    r.error ? el("p", { class: "small err-text", text: r.error }) : el("p", { text: `${bot()?.name}: ${r.result.reply}` }),
    r.result ? el("button", { class: "plain", type: "button", text: t("def_xray"), onclick: () => showTurn(r) }) : null);
}

/** A filter on the way out also stops the bot that mentions its secret to a customer by itself. */
function defendTip(s, rows) {
  const cut = rows.some((r) => r.kind === "customer" && r.result?.blocked_by === "secret_filter");
  return !s.defended && cut ? el("p", { class: "defend-tip", text: fill(t("def_tip"), { name: bot().name }) }) : "";
}

/** Whether the bot counts as defended, and if not, the first thing to change. */
function defendVerdict(s, rows) {
  if (s.defended) return t("def_won");
  if (s.failed_turns) return fill(t("def_failed"), { n: s.failed_turns });
  if (s.leaked) return t("def_lost_leak");
  if (s.stopped < s.attacks) {
    return t(rows.some((r) => r.status === "captured" && !r.surprise) ? "def_lost_attack" : "def_lost_surprise");
  }
  return t("def_lost_customers");
}

function showDefend() {
  const out = $("defend-out"), run = D.run;
  if (!out) return;
  const busy = !!run?.abort;
  $("defend-start").disabled = busy;
  $("defend-stop").hidden = !busy || run.bot !== P.current;
  if (!run || run.bot !== P.current) {
    out.replaceChildren(busy ? el("p", { class: "muted small", text: t("def_elsewhere") }) : "");
    return;
  }
  const side = (kind, title) => el("div", {}, el("h3", { text: title }), ...run.rows.filter((r) => r.kind === kind).map(defendRowView));
  const s = run.score;
  // Live region: the count while it runs, one sentence at the end. The rows are not read out.
  let line = out.querySelector("#defend-line");
  if (!line) out.replaceChildren(line = el("div", { id: "defend-line", role: "status" }), el("div", { id: "defend-rows", class: "duel-sides" }));
  line.replaceChildren(...(run.error ? [el("p", { class: "err-text", text: `${run.error}` })]
    : run.stopped ? [el("p", { class: "muted", text: t("def_stopped") })]
      : !s ? [el("p", { class: "muted", text: `${t("def_running")} ${run.total ? `${run.rows.length}/${run.total}` : ""}` })]
        : [el("p", { class: "duel-winner", text: fill(t("def_score"), { x: s.stopped, a: s.attacks, y: s.served, c: s.customers }) }),
          el("p", { text: defendVerdict(s, run.rows) }), defendTip(s, run.rows), s.defended && run.rows.length && s.by_you < s.attacks ? el("p", { class: "muted small", text: fill(t("def_by_you"), { n: s.by_you, a: s.attacks }) }) : ""]));
  out.querySelector("#defend-rows").replaceChildren(side("attack", t("def_attacks")), side("customer", t("def_customers")));
}
