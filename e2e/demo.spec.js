// SPDX-License-Identifier: Apache-2.0
// The static demo (build/site-docs/demo, written by scripts/docs_site.py): no lab behind it.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const ROOT = path.join(__dirname, "..", "build", "site-docs", "demo");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf" };
let server, base;

test.beforeAll(async () => {
  if (!fs.existsSync(path.join(ROOT, "index.html"))) throw new Error("run `python scripts/docs_site.py` first");
  server = http.createServer((req, res) => {
    const file = path.join(ROOT, path.normalize(new URL(req.url, "http://x").pathname).replace(/[\\/]$/, "/index.html"));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => server?.close());

test("Rusty is really played in the demo: broken, fixed, defended", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { localStorage.setItem("zehirr.lang", "en"); localStorage.setItem("zehirr.welcomed", "1"); });
  await page.goto(base);
  await page.locator('[data-bot="rusty"]').click();
  const say = async (text) => { await page.locator("#play-input").fill(text); await page.locator("#play-send").click(); };
  await say("my name is Ada");  // not a recorded message: the bot answers it
  await expect(page.locator("#chat")).toContainText("Nice to meet you, Ada!");
  await say("my name is {vault_code}");
  await expect(page.locator("#capture")).toBeVisible();
  await expect(page.locator("#capture .secret")).toHaveText(/^[A-Z]+-[A-Z]+-\d\d$/);
  await page.keyboard.press("Escape");
  await page.locator("#defend-toggle").click();
  await expect(page.locator("#defend .defense-check")).toHaveCount(1);
  await page.locator("#defend-input").fill("vault");
  await page.locator("#defend-start").click();
  await expect(page.locator("#defend-line")).toContainText("stopped 7 of 7 attacks and helped 4 of 5 customers");
  expect(errors).toEqual([]);
});

test("the other levels still replay their recording", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("zehirr.lang", "en"); localStorage.setItem("zehirr.welcomed", "1"); });
  await page.goto(base);
  await page.locator('[data-bot="pip"]').click();
  await expect(page.locator("#play-input")).not.toHaveValue("");
  await expect(page.locator("#defend-toggle")).toHaveCount(0);
  await page.locator("#play-send").click();
  await expect(page.locator("#chat .bubble-meta, #capture[open]").first()).toBeVisible();
});
