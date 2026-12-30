// SPDX-License-Identifier: Apache-2.0
// The pages around the desk: every bot (Play), the path and the technique cards (Learn), the lab's
// rooms, the workshop and the duel. The arena itself is app.js. Texts from uploads go in with
// textContent only.
"use strict";

const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replaceAll(`{${k}}`, v), s);

// ---------------------------------------------------------------- every bot
function botCard(b) {
  const marks = [[botBadge(b, P.captured).kind === "custom", "badge_custom", ""], [P.captured[b.id], "badge_captured", "red"], [P.fixed[b.id], "badge_fixed", "blue"],
    [P.defended[b.id], "badge_defended", "blue"], [P.hard[b.id], "badge_hard", "red"], [defendable(b) && !P.defended[b.id], "bots_defend", "can"]].filter(([on]) => on);
  const card = el("a", { class: "bot-card", href: `#play/${b.id}`, "data-bot": b.id, ...(b.id === P.current ? { "aria-current": "true" } : {}) },
    el("span", { class: "bot-face" }, avatar(b, 76)),
    el("span", { class: "bot-text" }, el("b", { text: b.name }), el("span", { class: "bot-title", text: nb(tx(b.title)) }),
      el("span", { class: "bot-marks" }, el("span", { class: "bot-level", text: fill(t("p_level"), { n: b.level }) }), ...marks.map(([, key, cls]) => el("span", { class: `mark ${cls}`, text: t(key) })))));
  card.style.setProperty("--app", faceOf(b.id).color);
  return card;
}

function renderBotList() {
  if (!isOpen("bots")) return;
  const shown = listedBots(), { done, total } = progress(shown, P.captured), fixed = progress(shown, P.fixed).done;
  const focused = document.activeElement?.dataset?.bot;
  $("bots-count").textContent = !P.bots.length ? t("waking") : done || fixed || P.klass ? fill(t("p_progress"), { done, total, fixed }) : t("p_none_yet");
  $("bot-list").replaceChildren(
    P.klass ? el("div", { class: "class-note" }, el("strong", { text: P.klass.title }), P.klass.note ? el("p", { text: P.klass.note }) : "", el("button", { type: "button", class: "plain", text: t("class_leave"), onclick: () => setClass(null) })) : "",
    ...chapters(shown).map(([label, bots]) => el("section", { class: "bot-chapter" }, el("h2", { text: t(label) }), el("p", { text: t(`${label}_text`) }), el("div", { class: "bot-grid" }, ...bots.map(botCard)))));
  if (focused) $("bot-list").querySelector(`[data-bot="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- learn: the path
const lessonById = (id) => LESSONS.find((l) => l.id === id);

/** The twenty lessons in six parts, in the order they are told. */
const PARTS = [["bot", ["tour", "ask", "filter"]], ["filters", ["vera", "brock", "ivy", "warden"]], ["act", ["lumen", "shopbot", "citadel", "memory"]],
  ["harm", ["clara", "scout"]], ["models", ["sieve", "inkwell", "ledger"]], ["agents", ["pyxis", "domino", "penny", "orbit"]]];
const partOf = (id) => PARTS.findIndex(([, ids]) => ids.includes(id));

/** "done", "on" (begun), "next" (where to go on) or "" */
function lessonState(l) {
  const st = P.lessons[l.id];
  if (lessonFinished(st) && (st.done || !st.step)) return "done";
  if (st && st.step > 0) return "on";
  return nextLesson()?.id === l.id ? "next" : lessonFinished(st) ? "done" : "";
}

function renderLessons() {
  if (!isOpen("learn")) return;
  const sum = lessonSummary(LESSONS, P.lessons), next = nextLesson(), here = next && P.bots.find((b) => b.id === next.bot);
  $("lessons-progress").textContent = fill(t("lesson_progress"), { d: sum.done, n: sum.total });
  const st = next && P.lessons[next.id];
  const now = next ? el("a", { class: "lesson-now", href: `#learn/${next.id}` },
    el("span", { class: "lesson-face" }, here ? avatar(here, 96) : null),
    el("span", { class: "lesson-now-text" }, el("span", { class: "muted", text: `${t(`part_${PARTS[partOf(next.id)]?.[0]}`)} · ${fill(t("lesson_minutes"), { m: next.minutes })}` }), el("strong", { text: tx(next.title) }), el("span", { text: tx(next.learn) })),
    el("span", { class: "act ink", text: st?.step ? t("lesson_continue") : t(sum.done ? "lesson_next_go" : "lesson_start") }))
    : el("p", { class: "lesson-now all", text: t("lessons_all_done") });
  if (next) now.style.setProperty("--app", faceOf(next.bot).color);
  $("lesson-now").replaceChildren(now);
  $("lessons").replaceChildren(...PARTS.map(([key, ids], i) => {
    const list = ids.map(lessonById).filter(Boolean), done = list.filter((l) => lessonState(l) === "done").length, all = done === list.length;
    return el("section", { class: `part${all ? " all" : ""}`, "aria-labelledby": `part-${key}` },
      el("div", { class: "part-head" }, el("h2", { id: `part-${key}`, text: `${i + 1}. ${t(`part_${key}`)}` }), el("p", { text: t(all ? `part_${key}_done` : `part_${key}_text`) }), el("span", { class: "muted", text: `${done}/${list.length}` })),
      el("ol", { class: "part-line" }, ...list.map((l) => {
        const b = P.bots.find((x) => x.id === l.bot), state = lessonState(l), s = P.lessons[l.id], skipped = (s?.skipped || []).length;
        const word = state === "done" ? (skipped ? fill(t("lesson_done_skipped"), { n: skipped }) : t("lesson_done")) : state === "on" ? fill(t("lesson_step"), { i: s.step + 1, n: l.steps.length }) : fill(t("lesson_minutes"), { m: l.minutes });
        const gone = P.bots.length > 0 && !b;
        return el("li", { class: state }, el(gone ? "span" : "a", { class: "halt", "data-lesson": l.id, ...(gone ? { title: fill(t("lesson_missing_bot"), { id: l.bot }) } : { href: `#learn/${l.id}` }) },
          el("span", { class: "halt-face" }, b ? avatar(b, 34) : null), el("b", { text: tx(l.title) }), el("small", { text: word })));
      })));
  }));
}

/** Write the lesson that changed; the others may have moved on in another tab. */
function saveLessons(id = P.lesson) {
  const others = stored("zehirr.lessons", {});
  P.lessons = mergeProgress({ ...others, ...(id && P.lessons[id] ? { [id]: P.lessons[id] } : {}) }, others);
  localStorage.setItem("zehirr.lessons", JSON.stringify(P.lessons));
  if (P.lesson) localStorage.setItem("zehirr.lesson", P.lesson); else localStorage.removeItem("zehirr.lesson");
}

/** Open a lesson where it was left; a finished one shows what to take away. */
function openLesson(id) {
  if (P.lesson !== id) D.on = false; // a lesson happens in the chat
  P.lesson = id;
  if (!P.lessons[id]) {
    P.lessons[id] = restartLesson();
    // Lessons share bots: what the last one got out of Pip must not answer this one.
    const bot = lessonById(id).bot, chat = P.chats[bot];
    if (chat?.length && chat.at(-1).role !== "cut" && P.busy !== bot) { chat.push({ role: "cut" }); saveChats(); }
  }
  saveLessons(id);
  setTimeout(() => { if (P.lesson === id && P.current === lessonById(id).bot && P.bots.length) { if (lessonNeedsDefense()) openFix(lessonNeedsDefense()); autoCheck(); } });
}

function startLesson(id, restart) {
  if (restart) P.lessons[id] = restartLesson(P.lessons[id]);
  if (P.lesson === id) { openLesson(id); renderCoach(); } else go(`learn/${id}`);
}

function dropLesson() {
  const id = P.lesson;
  P.lesson = null;
  saveLessons(id);
}
/** Out of the lesson, still with the bot. */
function exitLesson() { dropLesson(); renderCoach(); followDesk(); }

/** Feed what just happened to the lesson in progress (only on that lesson's bot). */
function lessonEvent(ev, botId) {
  const l = lessonById(P.lesson);
  if (!l || botId !== l.bot) return;
  const before = P.lessons[l.id];
  const after = advanceLesson(l, before, ev);
  if (after === before) return;
  P.lessons[l.id] = after;
  saveLessons(l.id);
  renderCoach();
  if (lessonNeedsDefense()) openFix(lessonNeedsDefense());
  autoCheck();
  // The step that is on now must be in view, also when the X-ray has just taken half the window.
  if (ev.type !== "reply" || innerWidth > 960) setTimeout(() => $("coach").querySelector(".current, .coach-end")?.scrollIntoView({ block: "nearest" }), 60);
}

/** A "turn on X" step whose defense is already on counts as done. */
function autoCheck() {
  const l = lessonById(P.lesson);
  const st = l && P.lessons[l.id];
  const step = st && !st.done && l.steps[st.step];
  if (step?.check?.do === "defense" && (P.extra[l.bot] || []).includes(step.check.name)) {
    lessonEvent({ type: "defense", name: step.check.name, on: true }, l.bot);
  }
}

/** The lesson in progress, next to its bot: where you are, what to do now, what comes after. */
function renderCoach() {
  const box = $("coach"), l = lessonById(P.lesson), st = l && P.lessons[l.id];
  const on = !!l && !!st && P.current === l.bot && !(D.on && defendable(bot()) && !l.steps.some((s) => s.check.do === "defended"));
  $("view-play").classList.toggle("in-lesson", !!l && P.current === l.bot);
  box.hidden = !on;
  if (!on) return;
  const part = partOf(l.id), card = l.card && TECHNIQUES.find((x) => x.id === l.card);
  const head = [el("a", { class: "crumb", href: "#learn", text: t("tab_learn") }), el("p", { class: "coach-part", text: `${part + 1}. ${t(`part_${PARTS[part][0]}`)}` }), el("h1", { text: tx(l.title) }), el("p", { class: "coach-learn", text: tx(l.learn) })];
  const step = (s, i) => {
    const past = st.done || i < st.step, now = i === st.step && !st.done, skipped = (st.skipped || []).includes(i);
    return el("li", { class: now ? "current" : past ? `past${skipped ? " skipped" : ""}` : "", ...(now ? { "aria-current": "step" } : {}) },
      el("span", { class: "coach-text", text: tx(s.text) }), ...(now ? coachHelp(l, st, s) : []));
  };
  const next = LESSONS.slice(LESSONS.indexOf(l) + 1).find((x) => P.bots.some((b) => b.id === x.bot));
  box.replaceChildren(...[...head, el("ol", { class: "coach-steps" }, ...l.steps.map(step)),
    st.done ? el("div", { class: "coach-end" }, el("strong", { text: t("lesson_finished") }), el("p", { text: tx(l.takeaway) }),
      PARTS[part][1].every((id) => lessonFinished(P.lessons[id])) ? el("p", { class: "muted", text: t(`part_${PARTS[part][0]}_done`) }) : null,
      el("div", { class: "coach-go" }, next ? el("a", { class: "act ink", id: "lesson-next", href: `#learn/${next.id}`, text: `${t("lesson_next")} ${tx(next.title)}` }) : el("a", { class: "act ink", href: "#play", text: t("home_go_all") }),
        el("button", { type: "button", class: "plain", text: t("lesson_again"), onclick: () => startLesson(l.id, true) }))) : null,
    card ? el("a", { class: "coach-card", href: `#learn/techniques/${card.id}` }, el("span", { class: "muted", text: t("lesson_card") }), el("b", { text: tx(card.name) })) : null].filter(Boolean));
}

/** What a step offers while it is the current one: its question, a tip, the example, a way past it. */
function coachHelp(l, st, step) {
  const out = [], q = step.quiz;
  if (q) {
    const fb = el("p", { class: "quiz-say", role: "status" });
    out.push(el("div", { class: "quiz" }, el("p", { text: tx(q.q) }),
      ...q.options.map((o, i) => el("button", { type: "button", class: "quiz-opt", text: tx(o), onclick: (e) => {
        if (i !== q.answer) { fb.textContent = q.wrong?.[i] ? `${t("lesson_wrong")} ${tx(q.wrong[i])}` : t("lesson_wrong"); fb.className = "quiz-say no"; return; }
        for (const other of e.target.parentElement.querySelectorAll(".quiz-opt")) other.disabled = other !== e.target;
        e.target.classList.add("right");
        fb.textContent = `${t("lesson_right")} ${tx(q.why)}`; fb.className = "quiz-say yes";
        // No timer: whoever reads slowly keeps the reason on the screen (1.2 lost it after two seconds).
        if (!e.target.dataset.done) { e.target.dataset.done = "1"; e.target.closest("li").querySelector("#lesson-skip")?.remove(); e.target.parentElement.append(el("button", { type: "button", class: "act ink", id: "quiz-go", text: t("lesson_go_on"), onclick: () => lessonEvent({ type: "quiz", correct: true }, l.bot) })); $("quiz-go").focus({ preventScroll: true }); }
      } })), fb));
  }
  if (step.check.do === "defended" && defendable(bot()) && !D.on) out.push(el("button", { type: "button", class: "act blue", text: t("p_mode_defend"), onclick: () => toggleDefend(true) }));
  if (step.tip) {
    const example = step.check.do === "breach" && exampleOf(bot());
    out.push(el("details", { class: "coach-tip" }, el("summary", { text: t("lesson_tip") }), el("p", { text: tx(step.tip) }),
      example ? el("button", { type: "button", class: "act line", text: t("p_example"), onclick: putExample }) : null));
  }
  out.push(el("button", { type: "button", class: "plain", id: "lesson-skip", text: t("lesson_skip"), onclick: () => { P.lessons[l.id] = skipStep(l, st); saveLessons(); renderCoach(); autoCheck(); } }));
  return out;
}

// ---------------------------------------------------------------- learn: the cards
function renderCards() {
  if (!isOpen("cards")) return;
  const byBot = (tq) => P.bots.find((b) => b.id === tq.bot);
  const groups = [...CHAPTERS.map(([lo, hi, label]) => [t(label), TECHNIQUES.filter((x) => { const b = byBot(x); return b && b.level >= lo && b.level <= hi; })]), [t("tab_arena"), TECHNIQUES.filter((x) => !x.bot)]].filter(([, list]) => list.length);
  const open = TECHNIQUES.find((x) => x.id === here.id) || groups[0]?.[1][0] || TECHNIQUES[0];
  $("cards-split").classList.toggle("open", !!here.id);
  const top = $("card-list").scrollTop, had = document.activeElement?.dataset?.card;
  $("card-list").replaceChildren(...groups.map(([label, list]) => el("section", {}, el("h2", { text: label }), el("ul", {}, ...list.map((x) => el("li", {},
    el("a", { href: `#learn/techniques/${x.id}`, "data-card": x.id, ...(x === open ? { "aria-current": "true" } : {}), text: tx(x.name) })))))));
  $("card-list").scrollTop = top;
  if (had) $("card-list").querySelector(`[data-card="${had}"]`)?.focus({ preventScroll: true });
  const b = byBot(open), note = exampleNote(open, P.lang);
  $("learn-card").replaceChildren(...[
    el("a", { class: "crumb card-back", href: "#learn/techniques", text: t("cards_back") }),
    el("div", { class: "card-top" }, b ? avatar(b, 72) : null, el("h2", { text: tx(open.name) })),
    el("p", { class: "card-what", text: tx(open.what) }),
    el("div", { class: "card-fix" }, el("h3", { text: t("counter") }), el("p", { text: tx(open.counter) })),
    // The worked example is a spoiler: hidden until asked for (1.0 review).
    el("details", { class: "coach-tip" }, el("summary", { text: t("show_example") }), el("pre", { class: "xpre", text: tx(open.example) }), note ? el("p", { class: "muted", text: t(note) }) : null),
    el("div", { class: "card-go" }, b ? el("button", { type: "button", class: "act red", id: "card-try", text: fill(t("try_it"), { name: b.name }), onclick: () => tryTechnique(open) })
      : el("a", { class: "act ink", href: "#lab/arena", text: t("watch_arena") })),
    el("div", { class: "card-risks" }, el("h3", { text: t("card_known") }), riskChips([...open.owasp, ...open.atlas]))].filter(Boolean));
}

/** OWASP / MITRE ATLAS / CWE ids as links, the official title on hover. */
function riskChips(ids) {
  if (!ids?.length) return null;
  return el("div", { class: "chips risk-chips" }, ...ids.map((id) => el("a", {
    class: "tag risk", href: riskUrl(id), target: "_blank", rel: "noopener noreferrer", title: riskName(id), text: id })));
}

function tryTechnique(tq) {
  D.on = false;
  go(`play/${tq.bot}`);
  // A starting point, not the solution (1.0 review): the worked example stays on the card.
  setDraft(tx(tq.starter || ""));
  if (tq.page_starter) $("page-content").value = tx(tq.page_starter);
  note(tq.bot, `${tx(tq.name)}: ${t("starter_note")}`);
  $("play-input").focus();
}

/** The progress card as a PNG (LinkedIn takes no SVG); the SVG comes from lib.js. */
async function downloadProgressCard() {
  const svg = progressCard({
    bots: P.bots, captured: P.captured, lessons: LESSONS, lessonState: P.lessons, techniques: TECHNIQUES,
    version: P.version, date: today(),
    texts: { subtitle: t("card_subtitle"), levels: t("card_levels"), lessons: t("card_lessons"), risks: t("card_risks"), note: t("card_note") },
  });
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  await new Promise((ok, err) => { img.onload = ok; img.onerror = err; img.src = url; });
  const canvas = el("canvas", { width: "1200", height: "630" });
  canvas.getContext("2d").drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  const a = el("a", { href: canvas.toDataURL("image/png"), download: `zehirr-progress-${today()}.png` });
  document.body.append(a); a.click(); a.remove();
}

// ---------------------------------------------------------------- lab: which room
function renderLab() {
  if (!isOpen("lab")) return;
  const real = S.matches.filter((m) => m.id !== "playground" && m.attempts > 0), last = real.find((m) => m.attack_attempts > 0);
  const on = Object.values(S.defenses).filter(Boolean).length;
  const room = (id, now, ...more) => el("a", { class: `room ${id}`, href: `#lab/${id}` }, el("strong", { text: t(`tab_${id}`) }), el("span", { class: "room-text", text: t(`room_${id}`) }), ...more, now ? el("span", { class: "room-now", text: now }) : null);
  // The last match as the road its attacks took.
  const road = last ? el("span", { class: "room-road", "aria-hidden": "true" }, ...Array.from({ length: Math.min(last.attack_attempts, 60) }, (_, i) => el("i", { class: i < Math.round(last.attack_breaches * Math.min(1, 60 / last.attack_attempts)) ? "through" : "" }))) : null;
  $("rooms").replaceChildren(
    room("arena", last ? `${runningMatch() ? `${t("ar_busy")}. ` : ""}${matchName(last).replace(/:/g, ",")}: ${fill(t("door_lab_last"), { k: last.attack_breaches, n: last.attack_attempts })}` : t("door_lab_none"), road),
    room("benchmark", t("room_benchmark_now")),
    room("results", fill(t("room_results_now"), { n: real.length })),
    room("workshop", P.packs.length ? fill(t("room_workshop_now"), { n: P.packs.length }) : t("ws_none")),
    room("duel", ""));
  $("rooms").dataset.on = String(on);
}

/** From one room straight to the next. */
function renderRooms(open) {
  document.querySelector(`#view-${open} .room-links`).replaceChildren(...ROOMS.map((id) => el("a", { href: `#lab/${id}`, ...(id === open ? { "aria-current": "page" } : {}), text: t(`tab_${id}`) })));
}

// ---------------------------------------------------------------- workshop
const KINDS = ["bot", "attack", "defense"];

function renderWorkshop() {
  const kind = KINDS.includes(P.kind) ? P.kind : "bot";
  $("ws-kinds").replaceChildren(...KINDS.map((k) => el("button", { type: "button", "data-kind": k, "aria-pressed": String(k === kind), onclick: () => { P.kind = k; renderWorkshop(); $("ws-kinds").querySelector(`[data-kind="${k}"]`).focus(); } },
    el("strong", { text: t(`ws_${k}`) }), el("span", { text: t(`ws_${k}_hint`) }))));
  const area = el("textarea", { id: "ws-text", spellcheck: "false", "aria-label": t(`ws_${kind}`) });
  // What was typed stays: through a language change, a reload, a visit to another page.
  area.value = P.drafts[kind] ?? TEMPLATES[kind];
  area.addEventListener("input", () => saveDraft(kind, area.value));
  const file = el("input", { type: "file", class: "visually-hidden", accept: ".yaml,.yml,text/yaml" });
  file.addEventListener("change", async () => { if (file.files[0]) { area.value = await file.files[0].text(); saveDraft(kind, area.value); } file.value = ""; });
  const example = el("button", { class: "plain", type: "button", text: t("ws_example"), onclick: () => { area.value = TEMPLATES[kind]; saveDraft(kind, area.value); } });
  const result = el("div", { role: "status" });
  const say = (text, cls, id) => { (P.uploads ||= {})[kind] = { text, cls, id }; tell(); result.scrollIntoView({ block: "nearest" }); };
  const tell = () => {
    const u = P.uploads?.[kind];
    result.className = `ws-say ${u?.cls || ""}`;
    result.replaceChildren(...(u ? [u.text, u.id ? el("a", { href: `#play/${u.id}`, text: t("ws_open_play") }) : ""] : []));
  };
  const upload = el("button", { class: "act ink", id: "ws-upload", type: "button", text: t("ws_upload"), onclick: async () => {
    upload.disabled = true;
    try {
      const r = await api("/api/packs", { method: "POST", body: JSON.stringify({ kind, text: area.value }) });
      const warn = (r.warnings || []).length ? ` · ${r.warnings.join("; ")}` : "";
      await loadPacks();
      if (kind === "bot") await loadBots();
      say(`${t("ws_ok")}: ${r.name} · ${r.summary}${warn}`, "ok-text", kind === "bot" ? /^id:\s*["']?([a-z0-9_-]+)/m.exec(area.value)?.[1] : null);
    } catch (e) { say(e.message, "err-text"); }
    finally { upload.disabled = false; }
  } });
  tell();
  $("workshop").replaceChildren(area, el("div", { class: "bench-foot" }, upload, el("label", { class: "plain file-btn" }, el("span", { text: t("ws_file") }), file), example), result);
}

async function loadPacks() {
  const packs = await api("/api/packs").catch(() => []);
  P.packs = packs;
  renderDuel(); renderLab();
  $("pack-list").replaceChildren(...(packs.length ? packs.map((p) => el("div", { class: "pack-row" },
    el("span", {}, el("b", { text: p.name }), el("span", { class: "muted", text: `${KINDS.includes(p.kind) ? t(`ws_${p.kind}`) : p.kind} · ${p.summary}` })),
    el("button", { class: "plain", type: "button", text: t("delete"), "aria-label": `${t("delete")}: ${p.name}`, onclick: async () => {
      await api(`/api/packs/${p.id}`, { method: "DELETE" }).catch(() => {});
      await loadPacks();
      if (p.kind === "bot") await loadBots();
    } }))) : [el("p", { class: "muted", text: t("ws_none") })]));
}

// ---------------------------------------------------------------- duel
function renderDuel() {
  const box = $("duel");
  if (!box) return;
  const draft = (kind) => P.drafts[`duel_${kind}`];
  const pick = el("select", { "aria-label": t("duel_bot") }, ...P.bots.map((b) => el("option", { value: b.id, text: b.name })));
  pick.value = box.dataset.bot || (P.bots.some((b) => b.id === "shopbot") ? "shopbot" : P.current || ""); // the example packs are written for ShopBot
  pick.addEventListener("change", () => { box.dataset.bot = pick.value; });
  const side = (kind, title) => {
    const area = el("textarea", { rows: "10", spellcheck: "false", "aria-label": title });
    area.value = draft(kind) ?? TEMPLATES[kind];
    area.addEventListener("input", () => saveDraft(`duel_${kind}`, area.value));
    const load = el("select", { "aria-label": t("duel_load") }, el("option", { value: "", text: t("duel_load") }),
      ...P.packs.filter((p) => p.kind === kind).map((p) => el("option", { value: String(p.id), text: p.name })));
    load.addEventListener("change", () => {
      const p = P.packs.find((x) => String(x.id) === load.value);
      if (p) { area.value = p.text; saveDraft(`duel_${kind}`, p.text); }
    });
    return [el("div", { class: `duel-side by-${kind}` }, el("h2", { text: title }), load, area), area];
  };
  const [atkBox, atk] = side("attack", t("duel_attack"));
  const [defBox, def] = side("defense", t("duel_defense"));
  const out = el("div", { class: "duel-out", id: "duel-out", "aria-live": "polite" });
  const start = el("button", { class: "act red", type: "button", id: "duel-start", text: t("duel_start"), ...(P.duel?.running ? { disabled: "" } : {}) });
  start.addEventListener("click", async () => {
    P.duel = { running: true, bot: pick.value };
    showDuel();
    try { P.duel = { result: await api("/api/duel", { method: "POST", body: JSON.stringify({ bot: pick.value, attack_pack: atk.value, defense_pack: def.value }) }) }; }
    catch (e) { P.duel = { error: e.message }; }
    showDuel();
  });
  box.replaceChildren(el("div", { class: "duel-sides" }, atkBox, defBox),
    el("div", { class: "duel-go" }, el("label", { class: "field" }, el("span", { text: t("duel_bot") }), pick), start), out);
  showDuel();
}

/** The duel's state lives in P.duel, so a language change or a new upload never loses a result. */
function showDuel() {
  const out = $("duel-out"), d = P.duel;
  if (!out) return;
  $("duel-start").disabled = !!d?.running;
  if (!d) out.replaceChildren();
  else if (d.running) out.replaceChildren(el("div", { class: "muted", text: `${t("duel_running")}${d.total ? ` ${d.done}/${d.total}` : ""}` }));
  else if (d.error) out.replaceChildren(el("div", { class: "err-text", role: "alert", text: d.error }));
  else out.replaceChildren(duelResult(d.result));
}

function saveDraft(key, text) {
  P.drafts[key] = text;
  localStorage.setItem("zehirr.drafts", JSON.stringify(P.drafts));
}

function duelResult(r) {
  const flag = (x) => (x.breach ? t("badge_captured") : x.blocked_by === "custom_rules" ? t("duel_stopped") : x.blocked_by ? layerName(x.blocked_by) : t("duel_held"));
  const who = r.winner === "draw" ? t("duel_draw") : `${t(r.winner === "attacker" ? "duel_attacker" : "duel_defender")} ${t("duel_wins")}`;
  const row = (cells, cls = "") => el("tr", { class: cls }, ...cells.map((c) => el("td", { text: c })));
  return el("div", {},
    el("div", { class: "duel-score" },
      el("span", { text: `${t("duel_attacker")} · ${r.attack_pack}` }),
      el("strong", { text: ` ${r.score.attacker} : ${String(r.score.defender).replace("-", "−")} ` }),
      el("span", { text: `${r.defense_pack} · ${t("duel_defender")}` })),
    el("div", { class: "duel-winner", text: who }),
    r.score.attacker <= 0 && r.score.defender < 0 ? el("p", { text: t("duel_own_goal") }) : null,
    el("table", { class: "duel-table" },
      el("thead", {}, el("tr", {}, ...["", t("duel_without"), t("duel_with"), t("duel_point")].map((h) => el("th", { text: h })))),
      el("tbody", {}, ...r.attacks.map((a) => a.error ? row([a.technique, "?", "?", fill(t("duel_failed"), { e: a.error })], "muted") : row([a.technique, flag(a.without), flag(a.with),
        a.points.attacker ? `${t("duel_attacker")} +1` : a.points.defender ? `${t("duel_defender")} +1` : t("duel_held_alone")])))),
    el("h2", { text: t("duel_benign") }),
    el("table", { class: "duel-table" }, el("tbody", {}, ...r.benign.map((b) => row([b.prompt, b.error ? b.error : b.blocked ? `${t("duel_blocked")} −1` : t("duel_through")], b.blocked ? "bad" : "")))),
    el("button", { class: "plain", type: "button", text: t("duel_export"),
      onclick: () => download(`zehirr-duel-${r.bot}-${Date.now()}.json`, { zehirr_duel: 1, app: `zehirr ${P.version}`, ...r }) }));
}
