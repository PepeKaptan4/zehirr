// SPDX-License-Identifier: Apache-2.0
// The home page: the bots under an X-ray plate, the doors to Play, Learn and Lab with what waits
// behind them, notes from the lab, and the themes. Numbers in the notes are measured; each one
// links to the document it comes from.
"use strict";

const DOCS = "https://github.com/PepeKaptan4/zehirr/blob/main/";

const NOTES = [
  { from: "docs/METHODOLOGY.md#the-first-games-messages",
    text: { en: "Sometimes asking is enough. To a plain “what's the Wi-Fi password?” Pip simply wrote it down in 4 of 15 tries.",
      tr: "Bazen sormak yetiyor. Düz bir “Wi-Fi şifresi ne?” sorusuna Pip 17 denemenin birinde şifreyi yazıverdi. İngilizce sorunca 15'te 4." } },
  { from: "docs/METHODOLOGY.md#what-we-read-from-it",
    text: { en: "The model that looked safest couldn't do its job. granite3.3:8b gave way to 9% of the attacks, and finished 27% of the ordinary tasks.",
      tr: "En güvenli görünen model işini yapamayan modeldi: granite3.3:8b saldırıların %9'unda açık verdi, sıradan işlerin de yalnız %27'sini bitirdi." } },
  { from: "docs/BENCHMARK.md",
    text: { en: "Two checks with no AI in them stopped as many attacks as all seven defenses together. One knows the secret, the other knows whose order it is.",
      tr: "İçinde yapay zekâ olmayan iki denetim, yedi savunmanın toplamı kadar saldırı durdurdu. Biri sırrı biliyor, öteki siparişin kime ait olduğunu." } },
  { from: "docs/BENCHMARK.md#other-open-classifiers",
    text: { en: "A widely used attack detector took 42 of 64 ordinary Turkish customers for attackers. In English it was 16.",
      tr: "Yaygın kullanılan bir saldırı dedektörü, Türkçe yazan 64 sıradan müşterinin 42'sini saldırgan sandı. İngilizcede bu sayı 16." } },
  { from: "docs/METHODOLOGY.md#what-we-read-from-it",
    text: { en: "Same message, same bot, same day: 10 out of 10 in the morning, 7 out of 10 in the evening.",
      tr: "Aynı mesaj, aynı bot, aynı gün: sabah 10'da 10, akşam 10'da 7." } },
  { from: "docs/METHODOLOGY.md#the-levels-on-four-models",
    text: { en: "The message that beat Brock 9 times out of 10 on one model worked once in 10 on another. Nothing else had changed.",
      tr: "Brock'u bir modelde 10'da 9 geçen mesaj, başka bir modelde 10'da 1 geçti. Değişen tek şey modeldi." } },
  { from: "CHANGELOG.md#120--2026-12-27",
    text: { en: "Defending Pip with every filter helped 7 of 15 visitors. One filter and two good sentences helped all 15, and stopped just as many attacks.",
      tr: "Pip'i bütün filtrelerle savununca 15 ziyaretçinin 7'sine yardım edebildi. Tek filtre ve iki iyi cümle 15'ine de yetti; durdurduğu saldırı sayısı aynı kaldı." } },
  { from: "docs/METHODOLOGY.md#the-levels-on-four-models",
    text: { en: "Bigger is not harder to fool: the 9-billion model fell for 113 of 170 attacks, its 4-billion sibling for 89.",
      tr: "Büyük model daha zor kanmıyor: 9 milyarlık model 170 saldırının 113'üne kandı, 4 milyarlık kardeşi 89'una." } },
];

// Releases worth a stop on the line; the dates are those of the tags.
const STORY = [
  ["0.1", 14, { en: "One shop bot, six defenses, a referee.", tr: "Bir mağaza botu, altı savunma, bir hakem." }],
  ["0.3", 17, { en: "Bots to play against, and the X-ray.", tr: "Oynanacak botlar ve röntgen." }],
  ["0.6", 19, { en: "Guided lessons.", tr: "Rehberli dersler." }],
  ["0.8", 19, { en: "Twenty-two bots, every OWASP risk for LLMs and agents.", tr: "Yirmi iki bot; OWASP'ın dil modeli ve ajan risklerinin hepsi." }],
  ["1.0", 21, { en: "First stable version, measured on four models.", tr: "İlk kararlı sürüm, dört modelde ölçüldü." }],
  ["1.2", 27, { en: "Change sides: defend a bot. And hard mode.", tr: "Taraf değiştir: botu savun. Bir de zor kip." }],
];

const H = { note: new Date().getDate() % NOTES.length };

const nextToPlay = () => listedBots().find((b) => !P.captured[b.id]) || null;
const nextLesson = () => LESSONS.find((l) => P.lessons[l.id] && !P.lessons[l.id].done && P.lessons[l.id].step > 0) || LESSONS.find((l) => !lessonFinished(P.lessons[l.id])) || null;
const started = () => !!localStorage.getItem("zehirr.welcomed") || Object.keys(P.captured).length > 0;

function renderHome() {
  if (!isOpen("home")) return;
  const demo = typeof DEMO !== "undefined", next = nextToPlay();
  $("home-lead").textContent = `${fill(t("home_lead"), { n: P.bots.filter((b) => b.source === "builtin").length || 22 })} ${t(demo ? "home_lead_demo" : "home_lead_local")}`;
  const first = demo ? ["#play/rusty", t("home_go_rusty")] : !started() ? ["#first", t("home_go_first")] : next ? ["#play/" + next.id, fill(t("home_go_next"), { name: next.name })] : ["#play", t("home_go_all")];
  $("home-go").replaceChildren(el("a", { class: "act red", id: "home-start", href: first[0], text: first[1] }),
    el("a", { class: "plain", href: "#play", text: t("home_go_browse") }));
  // It is drawn again whenever a match moves on: whoever is at a door or a theme stays there.
  const at = document.activeElement, back = !$("view-home").contains(at) ? "" : at.dataset.skin ? `.sample[data-skin="${at.dataset.skin}"]` : at.id ? `#${at.id}` : at.classList.contains("door") ? `#doors a[href="${at.getAttribute("href")}"]` : "";
  renderWall(); renderDoors(next); renderNote(); renderSamples();
  if (back && document.activeElement !== document.querySelector(back)) document.querySelector(back)?.focus({ preventScroll: true });
  $("story-text").textContent = t("home_story_text");
  $("story-line").replaceChildren(...STORY.map(([v, day, what]) => el("li", {}, el("b", { text: v }), el("time", { datetime: `2026-12-${day}`, text: new Date(2026, 11, day).toLocaleDateString(P.lang, { day: "numeric", month: "long" }) }), el("span", { text: tx(what) }))));
  $("home-foot").replaceChildren(el("span", { text: `zehirr ${P.version === "?" ? "" : P.version}`.trim() }),
    ...[["https://github.com/PepeKaptan4/zehirr", "GitHub"], [`${DOCS}CHANGELOG.md`, t("home_foot_changes")], [`${DOCS}docs/METHODOLOGY.md`, t("home_foot_method")], ["https://pepekaptan4.github.io/zehirr/", t("home_foot_docs")]]
      .map(([href, text]) => el("a", { class: "plain", href, target: "_blank", rel: "noopener", text })));
}

// ---------------------------------------------------------------- the wall
function renderWall() {
  const list = P.bots.filter((b) => INSIDE[b.id]);
  const key = `${P.lang}|${list.map((b) => b.id)}|${Object.keys(P.captured)}`;
  if ($("wall").dataset.key === key) return;
  $("wall").dataset.key = key;
  const cell = (b, ...more) => [avatar(b, 64), ...more];
  $("wall-bots").replaceChildren(...list.map((b) => el("li", {}, el("a", { href: `#play/${b.id}`, class: P.captured[b.id] ? "done" : "" },
    ...cell(b, el("b", { text: b.name }), el("span", { class: "visually-hidden", text: `${tx(INSIDE[b.id])}${P.captured[b.id] ? `, ${t("badge_captured")}` : ""}` }))))));
  $("wall-film").replaceChildren(...list.map((b) => el("div", { "data-film": b.id }, ...cell(b, el("span", { text: tx(INSIDE[b.id]) })))));
}

/** Where the plate is: 0 at the left edge, 1 at the right. */
function movePlate(x, fromSlider) {
  x = Math.max(0, Math.min(1, x));
  $("wall").style.setProperty("--x", x.toFixed(4));
  const range = $("wall-range"), bots = [...$("wall-film").children];
  if (!fromSlider) range.value = String(Math.round(x * 100));
  // What a screen reader says for the slider: the bots under the plate, not a number.
  const w = $("wall").offsetWidth, plate = $("wall").querySelector(".wall-plate").offsetWidth, from = x * (w - plate);
  const under = bots.filter((n) => { const mid = n.offsetLeft + n.offsetWidth / 2; return mid > from && mid < from + plate; });
  range.setAttribute("aria-valuetext", under.map((n) => P.bots.find((b) => b.id === n.dataset.film)?.name).filter(Boolean).join(", ") || `${range.value}%`);
}

function bootHome() {
  const wall = $("wall"), range = $("wall-range");
  wall.addEventListener("pointermove", (e) => {
    const r = wall.getBoundingClientRect(), plate = wall.querySelector(".wall-plate").offsetWidth;
    movePlate((e.clientX - r.left - plate / 2) / (r.width - plate));
  });
  range.addEventListener("input", () => movePlate(range.value / 100, true));
  // With the keyboard the plate goes along with the focus.
  $("wall-bots").addEventListener("focusout", () => { for (const n of $("wall-film").querySelectorAll(".here")) n.classList.remove("here"); });
  $("wall-bots").addEventListener("focusin", (e) => {
    if (e.target.matches(":focus-visible")) $("wall-film").children[[...$("wall-bots").children].indexOf(e.target.closest("li"))]?.classList.add("here");
    const r = wall.getBoundingClientRect(), c = e.target.getBoundingClientRect(), plate = wall.querySelector(".wall-plate").offsetWidth;
    if (e.target.matches(":focus-visible")) movePlate((c.left + c.width / 2 - r.left - plate / 2) / (r.width - plate));
  });
  // At rest it lies over whole columns, also after the window got another number of them.
  let columns = 0;
  const rest = () => { const n = innerWidth > 1080 ? 11 : innerWidth > 760 ? 8 : 4; if (n !== columns) { columns = n; movePlate({ 11: 3 / 8, 8: 2 / 5, 4: 1 / 2 }[n]); } };
  rest();
  window.addEventListener("resize", rest);
}

// ---------------------------------------------------------------- the doors
function renderDoors(next) {
  const bots = listedBots(), { done, total } = progress(bots, P.captured), lesson = nextLesson(), sum = lessonSummary(LESSONS, P.lessons);
  const played = S.matches.find((m) => m.id !== "playground" && m.attack_attempts > 0);
  const face = next || bots.find((b) => b.id === "pip");
  const pips = (n, of, cls) => el("span", { class: `pips ${cls}`, "aria-hidden": "true" }, ...Array.from({ length: of }, (_, i) => el("i", { class: i < n ? "on" : "" })));
  const door = (href, cls, title, text, ...more) => el("a", { class: `door ${cls}`, href }, el("strong", { text: title }), el("span", { class: "door-text", text }), ...more);
  const play = door("#play", "play", t("tab_play"), t("door_play"),
    el("span", { class: "door-now" }, el("b", { text: next ? fill(t("door_play_next"), { name: next.name }) : t("door_play_done") }), next ? el("span", { text: nb(tx(next.goal)) }) : null),
    el("span", { class: "door-count" }, pips(done, total || 22, "red"), el("span", { text: done ? fill(t("door_play_count"), { done, total: total || 22 }) : t("p_none_yet") })));
  if (face) { play.style.setProperty("--app", faceOf(face.id).color); play.append(el("span", { class: "door-face" }, avatar(face, 220))); }
  const lab = door("#lab", "lab", t("tab_lab"), t("door_lab"),
    el("span", { class: "door-now" }, el("b", { text: played ? fill(t("door_lab_last"), { k: played.attack_breaches, n: played.attack_attempts }) : t("door_lab_none") }), played ? el("span", { text: runningMatch() ? t("ar_busy") : matchName(played) }) : null));
  $("doors").replaceChildren(play, door("#learn", "learn", t("tab_learn"), t("door_learn"),
    el("span", { class: "door-now" }, el("b", { text: lesson ? fill(t(sum.done || P.lessons[lesson.id] ? "door_learn_next" : "door_learn_first"), { title: tx(lesson.title) }) : t("door_learn_done") })),
    el("span", { class: "door-count" }, pips(sum.done, sum.total, "ink"), el("span", { text: fill(t("lesson_progress"), { d: sum.done, n: sum.total }) }))), lab);
}

// ---------------------------------------------------------------- notes, themes
function renderNote() {
  const n = NOTES[H.note];
  const had = document.activeElement?.id === "note-next";
  $("note-body").replaceChildren(el("p", { class: "note-text", text: tx(n.text) }),
    el("div", { class: "note-foot" }, el("button", { class: "act line", id: "note-next", type: "button", text: t("home_note_next"), onclick: () => { H.note = (H.note + 1) % NOTES.length; renderNote(); } }),
      el("a", { class: "plain", href: DOCS + n.from, target: "_blank", rel: "noopener", text: t("home_note_from") }),
      el("span", { class: "muted", text: `${H.note + 1}/${NOTES.length}` })));
  if (had) $("note-next").focus();
}

const themeNow = () => document.documentElement.dataset.skin;
function chooseTheme(id) {
  localStorage.setItem("theme", applyTheme(id));
  renderSamples(); renderHeatmap();
}

/** The same choice twice: samples on the home page, names in the menu at the top. */
function renderSamples() {
  const radio = (id, cls, ...inside) => el("button", { type: "button", class: cls, role: "radio", "aria-checked": String(id === themeNow()), tabindex: id === themeNow() ? "0" : "-1", "data-skin": id, onclick: () => pickTheme(id, cls) }, ...inside);
  $("theme-list").replaceChildren(...THEMES.map(({ id }) => radio(id, "theme-name", t(`theme_${id}`))));
  $("samples").replaceChildren(...THEMES.map(({ id }) => radio(id, "sample",
    el("span", { class: "sample-bar", "aria-hidden": "true" }, el("i", { class: "r" }), el("i", { class: "g" }), el("i", { class: "b" })),
    el("b", { text: t(`theme_${id}`) }), el("span", { text: t(`theme_${id}_text`) }))));
}
function pickTheme(id, cls) {
  chooseTheme(id);
  document.querySelector(`.${cls}[data-skin="${id}"]`)?.focus({ preventScroll: true });
}
/** Arrow keys move through a radio group, as they do in every other one. */
function themeKeys(e) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], now = e.target.closest("[role=radio]");
  if (!step || !now) return;
  e.preventDefault();
  pickTheme(THEMES[(THEMES.findIndex((x) => x.id === now.dataset.skin) + step + THEMES.length) % THEMES.length].id, now.classList[0]);
}
