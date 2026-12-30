// SPDX-License-Identifier: Apache-2.0
// Where a visitor is. The site has floors: the home page, then Play, Learn and Lab, then one bot,
// one lesson or one room of the lab. Every place has an address, so Back, a bookmark and a pasted
// link work. readAddress and writeAddress are pure (tests/nav.test.js); go() shows the place.
"use strict";

const ROOMS = ["arena", "benchmark", "results", "workshop", "duel"];
/** Addresses of 1.x before the floors. */
const OLD_ADDRESS = { "learn/path": "learn", arena: "lab/arena", results: "lab/results", workshop: "lab/workshop", duel: "lab/duel" };

/** "#play/vera" -> {view, floor, tab, id?}. Anything unknown is the nearest page that exists. */
function readAddress(hash, lessons = []) {
  let address = String(hash || "").replace(/^#/, "").split("?")[0];
  address = OLD_ADDRESS[address] || address;
  const [top, id, card, other] = address.split("/");
  if (top === "first") return { view: "first", floor: 1, tab: null };
  if (top === "play") return id ? { view: "play", floor: 2, tab: "play", id } : { view: "bots", floor: 1, tab: "play" };
  if (top === "learn") {
    if (id === "techniques") return { view: "cards", floor: 2, tab: "learn", ...(card ? { id: card } : {}) };
    // A lesson happens next to its bot: the Play page, reached through Learn.
    return lessons.includes(id) ? { view: "play", floor: 2, tab: "learn", lesson: id } : { view: "learn", floor: 1, tab: "learn" };
  }
  if (top === "lab") return ROOMS.includes(id) ? { view: id, floor: 2, tab: "lab", ...(card && ["arena", "results"].includes(id) ? { id: card } : {}), ...(other && id === "results" ? { other } : {}) } : { view: "lab", floor: 1, tab: "lab" };
  return { view: "home", floor: 0, tab: "home" };
}

function writeAddress({ view, id, lesson, other }) {
  if (view === "bots") return "#play";
  if (view === "play") return lesson ? `#learn/${lesson}` : `#play/${id}`;
  if (view === "cards") return `#learn/techniques${id ? `/${id}` : ""}`;
  return ROOMS.includes(view) ? `#lab/${[view, id, other].filter(Boolean).join("/")}` : `#${view}`;
}

if (typeof module !== "undefined") module.exports = { readAddress, writeAddress, ROOMS };

let here = { view: null, floor: 0 };
const isOpen = (view) => here.view === view;

/** Go to a place: "home", "play", "play/vera", "learn", "learn/ask", "lab/arena"... */
function go(address, replace = false) {
  const demo = typeof DEMO !== "undefined"; // the first game needs a Pip who answers
  let place = readAddress(address, LESSONS.map((l) => l.id));
  if (place.view === "first" && demo) place = readAddress("play");
  if (place.view === "play") {
    const id = place.lesson ? lessonById(place.lesson).bot : place.id;
    if (P.bots.length && !P.bots.some((b) => b.id === id)) place = readAddress(place.lesson ? "learn" : "play");
    else {
      if (place.lesson) openLesson(place.lesson); else if (P.lesson) dropLesson();
      if (P.bots.length) selectBot(id); else P.current = id; // not awake yet: loadBots() draws it
    }
  }
  show(place, replace);
}

function show(place, replace) {
  const from = here, moved = from.view !== place.view;
  here = place;
  document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== `view-${place.view}`; });
  document.querySelectorAll(".tabs a").forEach((a) => { if (a.dataset.tab === place.tab) a.setAttribute("aria-current", place.floor === 1 || place.tab === "home" ? "page" : "true"); else a.removeAttribute("aria-current"); });
  document.querySelector("header .brand")?.toggleAttribute("data-here", place.view === "home");
  $("first-skip").hidden = place.view !== "first";
  const hash = writeAddress(place);
  if (location.hash !== hash && !(place.view === "home" && !location.hash)) history[replace ? "replaceState" : "pushState"](null, "", `${location.pathname}${location.search}${hash}`);
  // Another bot or lesson at the same desk starts at its top as well.
  if (!moved && place.view === "play" && (from.id !== place.id || from.lesson !== place.lesson)) { window.scrollTo(0, 0); document.querySelector(".task").scrollTop = 0; }
  if (moved) {
    // Deeper comes closer, back steps away; only for those who like motion (pages.css).
    const view = $(`view-${place.view}`);
    view.classList.remove("deeper", "higher");
    if (from.view) view.classList.add(place.floor < from.floor ? "higher" : "deeper");
    window.scrollTo(0, 0);
    const box = view.querySelector(".notices");
    if (box) box.prepend($("setup")); // what the lab still waits for
  }
  ({ home: renderHome, first: renderFirst, bots: renderBotList, play: renderPlay, learn: renderLessons, cards: renderCards, lab: renderLab, benchmark: renderBenchmark, results: renderHeatmap }[place.view])?.();
  // A pasted link to a match or a comparison (app.js, compare.js).
  if (place.view === "arena") { if (place.id && S.meta && place.id !== S.current) selectMatch(place.id).catch(() => go("lab/arena", true)); }
  if (place.view === "results" && place.id && S.matches.length) showPair(place.id, place.other);
  if (ROOMS.includes(place.view)) renderRooms(place.view);
  if (moved && from.view) arrive($(`view-${place.view}`), from, place);
  titlePage();
}

/** Keyboard and screen reader go along. One floor up, they are back on the thing they came from. */
function arrive(view, from, place) {
  const last = place.floor < from.floor && { bots: `[data-bot="${from.id || P.current}"]`, learn: from.view === "cards" ? ".shelf" : `[data-lesson="${from.lesson}"]`, lab: `a[href="#lab/${from.view}"]` }[place.view];
  const spot = last && view.querySelector(last);
  (spot || view).focus({ preventScroll: true });
  // Behind the browser's own scrolling, which happens after this.
  if (spot) requestAnimationFrame(() => { const r = spot.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight) spot.scrollIntoView({ block: "center" }); });
}

/** The tab of the browser says where you are. */
function titlePage() {
  const name = { home: null, first: "Pip", play: here.lesson ? tx(lessonById(here.lesson).title) : bot()?.name, bots: t("tab_play"), learn: t("tab_learn"), cards: t("sub_techniques"), lab: t("tab_lab") }[here.view] ?? (ROOMS.includes(here.view) ? t(`tab_${here.view}`) : null);
  document.title = name ? `${name} · zehirr` : typeof DEMO === "undefined" ? "zehirr" : "zehirr · demo";
}

/** The desk shows another bot, or leaves its lesson, without a click on a link: keep the address right. */
function followDesk() {
  if (!isOpen("play")) return;
  const lesson = lessonById(P.lesson)?.bot === P.current ? P.lesson : null;
  if (here.lesson === (lesson || undefined) && (lesson || here.id === P.current)) return;
  show(readAddress(lesson ? `learn/${lesson}` : `play/${P.current}`, LESSONS.map((l) => l.id)));
}

const followHash = () => go(location.hash, true);
