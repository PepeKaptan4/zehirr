// SPDX-License-Identifier: Apache-2.0
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readAddress, writeAddress, ROOMS } = require("../nav.js");

const read = (h) => readAddress(h, ["ask", "filter"]);

test("every place has an address that leads back to it", () => {
  for (const hash of ["#home", "#first", "#play", "#play/vera", "#learn", "#learn/ask", "#learn/techniques", "#learn/techniques/spell", "#lab", "#lab/arena/m1", "#lab/results/m1/m2", "#lab/results/m1", ...ROOMS.map((r) => `#lab/${r}`)]) {
    assert.equal(writeAddress(read(hash)), hash);
  }
});

test("no address is the home page, an unknown one the nearest page above it", () => {
  assert.equal(read("").view, "home");
  assert.equal(read("#nothing/here").view, "home");
  assert.equal(read("#learn/gone").view, "learn");
  assert.equal(read("#lab/gone").view, "lab");
});

test("links to the pages of 1.2 still land right", () => {
  assert.equal(read("#learn/path").view, "learn");
  assert.equal(read("#arena").view, "arena");
  assert.equal(read("#workshop").view, "workshop");
  assert.equal(read("#lab/workshop/x").id, undefined);
  assert.equal(read("#lab/arena?match=x").view, "arena");
});

test("a lesson is one floor under Learn, a bot one floor under Play", () => {
  assert.deepEqual(read("#learn/ask"), { view: "play", floor: 2, tab: "learn", lesson: "ask" });
  assert.deepEqual(read("#play/vera"), { view: "play", floor: 2, tab: "play", id: "vera" });
});
