// SPDX-License-Identifier: Apache-2.0
// Every language file, loaded for the tests the way index.html loads them for the page.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const dir = path.join(__dirname, "..", "lang");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
for (const f of files) require(path.join(dir, f));
module.exports = { I18N: globalThis.I18N, files };
