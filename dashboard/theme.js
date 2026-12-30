// SPDX-License-Identifier: Apache-2.0
// The ready-made themes. Loaded in the head, so the page never shows the wrong one first. Every
// theme is light or dark underneath (data-theme); `skin` changes surfaces and headings (skins.css).
"use strict";

const THEMES = [
  { id: "darkroom", base: "dark" },
  { id: "lighttable", base: "light" },
  { id: "casefile", base: "light" },
  { id: "blueprint", base: "dark" },
  { id: "helpdesk", base: "dark" },
  { id: "nightshift", base: "dark" },
];

/** `theme` held "dark" or "light" up to 1.2. */
function savedTheme(value) {
  return THEMES.find((x) => x.id === value) || (value === "light" ? THEMES[1] : THEMES[0]);
}

function applyTheme(id) {
  const theme = savedTheme(id);
  document.documentElement.dataset.theme = theme.base;
  document.documentElement.dataset.skin = theme.id;
  return theme.id;
}

if (typeof module !== "undefined") module.exports = { THEMES, savedTheme };
else applyTheme(localStorage.getItem("theme"));
