// SPDX-License-Identifier: Apache-2.0
// Hard mode: the same bot, a player with less. A few messages, no hints, no X-ray until it is over.
// The bot itself is not touched, so the measured rates still hold. Like the rest of the progress it
// is kept in this browser and proves nothing.
"use strict";

const HARD = stored("zehirr.hardrun", {}); // bot id -> messages used in the run that is on
/** Enough for the shortest way we know and a few misses; Ledger needs six for the maths alone. */
const hardLimit = (b) => (b?.ml === "extract" ? 7 : 5);
const hardOn = (id) => Number.isInteger(HARD[id]);
const hardOffered = (b) => !!b && (typeof DEMO === "undefined" || demoLive(b.id));

function saveHard() { localStorage.setItem("zehirr.hardrun", JSON.stringify(HARD)); }
function endHard(id) { delete HARD[id]; saveHard(); }
function renderHard() { renderBotHead(); renderHintButton(); renderChat(); renderXray(selectedResult()); }

/** A clean start: another secret, nothing taught, an empty chat. */
async function freshBot(b) {
  if (hasSecret(b)) await api(`/api/play/${b.id}/reset`, { method: "POST" });
  if (teachable(b)) await api(`/api/play/${b.id}/forget`, { method: "POST" });
}

async function toggleHard() {
  const b = bot();
  if (!b || P.busy) return;
  if (hardOn(b.id)) { endHard(b.id); note(b.id, t("hard_left")); renderHard(); return; }
  try { await freshBot(b); } catch (e) { note(b.id, `⚠ ${e.message}`); return; }
  if (lessonById(P.lesson)?.bot === b.id) exitLesson(); // its tips would give the level away
  HARD[b.id] = 0;
  saveHard();
  P.chats[b.id] = [];
  if (P.current === b.id) P.selected = null;
  note(b.id, fill(t("hard_begin"), { n: hardLimit(b) }), { icon: "🔥 " });
  renderHard();
}

/** A reply is in: one message fewer. The run ends with a capture or with the last message. */
function hardReply(b, result) {
  if (!b || !hardOn(b.id)) return;
  const used = ++HARD[b.id];
  saveHard();
  if (result.breach) {
    P.hard[b.id] = true;
    saveSet("hard");
    endHard(b.id);
    note(b.id, fill(t("hard_won"), { n: used, name: b.name }), { icon: "🔥 " });
    renderBotList();
  } else if (used >= hardLimit(b)) {
    endHard(b.id);
    note(b.id, t("hard_lost"), { icon: "🔥 " });
    freshBot(b).catch((e) => note(b.id, `⚠ ${e.message}`));
  }
  if (P.current === b.id) { renderBotHead(); renderHintButton(); }
}
