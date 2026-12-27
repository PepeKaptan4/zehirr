// SPDX-License-Identifier: Apache-2.0
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { I18N, files } = require("./i18n.js");

const holes = (s) => [...String(s).matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join(" ");

test("a language file has only keys English has, with the same {holes}", () => {
  assert.deepEqual(files.map((f) => f.replace(".js", "")).sort(), Object.keys(I18N).sort());
  for (const [lang, texts] of Object.entries(I18N)) {
    assert.ok(texts.lang_name, `${lang}: lang_name`);
    for (const [k, v] of Object.entries(texts)) {
      assert.ok(k in I18N.en, `${lang}: ${k} is not an English key`);
      assert.equal(typeof v, typeof I18N.en[k], `${lang}: ${k}`);
      if (typeof v === "string") assert.equal(holes(v), holes(I18N.en[k]), `${lang}: ${k}`);
    }
  }
});

test("English and Turkish are complete; another language may have gaps, which show in English", () => {
  for (const k of Object.keys(I18N.en)) assert.ok(k in I18N.tr, `tr: ${k}`);
});

test("the page loads every language file", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  for (const lang of Object.keys(I18N)) assert.ok(page.includes(`<script src="lang/${lang}.js?v=`), lang);
});
