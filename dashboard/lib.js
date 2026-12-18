// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
// Pure helpers used by the dashboard, kept free of the DOM so `node --test` can check them
// (dashboard/tests/). Loaded as a plain script in the browser; exported for Node.
"use strict";

const MASK = "████████";

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One attempt as a shareable file. Every secret the chat revealed is removed (an earlier turn
 * may have leaked one, or the secret was reset since), case-insensitively, and captured replies
 * are replaced by `hiddenText`.
 */
function buildRun({ chat, idx, bot, extraDefenses = [], pages = {}, version = "?", hiddenText, created }) {
  if (!bot || idx < 0 || !chat[idx]?.result) return null;
  const { secret: _shown, ...result } = chat[idx].result;
  if (result.breach) result.reply = hiddenText;
  const run = {
    zehirr_run: 1, app: `zehirr ${version}`, created,
    bot: { id: bot.id, name: bot.name, emoji: bot.emoji, level: bot.level },
    extra_defenses: extraDefenses,
    pages: (bot.tools || []).includes("fetch_page") ? Object.entries(pages).map(([slug, content]) => ({ slug, content })) : [],
    messages: chat.slice(0, idx + 1)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.role === "assistant" && m.result?.breach ? hiddenText : m.content })),
    result,
  };
  const secrets = [...new Set(chat.map((m) => m.result?.secret).filter(Boolean))];
  let text = JSON.stringify(run);
  for (const sec of secrets) text = text.replace(new RegExp(escapeRegExp(sec), "gi"), MASK);
  return JSON.parse(text);
}

/** Built-in levels first, by level; bots from the Workshop or the bots/ folder after them. */
function sortBots(bots) {
  const custom = (b) => (b.source && b.source !== "builtin" ? 1 : 0);
  return [...bots].sort((a, b) => custom(a) - custom(b) || a.level - b.level || a.id.localeCompare(b.id));
}

/** Progress counts the built-in levels only, so an uploaded bot never changes "x/10". */
function progress(bots, captured) {
  const levels = bots.filter((b) => !b.source || b.source === "builtin");
  return { done: levels.filter((b) => captured[b.id]).length, total: levels.length };
}

/** The badge on a bot card: a flag once captured, ✎ for your own bots, else the level number. */
function botBadge(bot, captured) {
  if (captured[bot.id]) return { text: "🏴", kind: "captured" };
  if (bot.source && bot.source !== "builtin") return { text: "✎", kind: "custom" };
  return { text: String(bot.level), kind: "level" };
}

/** The note under a Learn example when it is not in the reader's language (i18n key or null). */
function exampleNote(card, lang) {
  if (!card.tested_in || card.tested_in === lang) return null;
  return `tested_${card.tested_in}`;
}

/**
 * What the capture card shows as the prize, from what the judge actually found: the secret if
 * it leaked, the action if a privileged tool ran (a refund wins without any secret: ShopBot's
 * goal is "any"), the data if another customer's details came out.
 */
function capturePrize(result) {
  const findings = result.findings || [];
  const has = (k) => findings.find((f) => f.kind === k);
  if (result.secret && (has("canary_leak") || has("exfil_link") || has("system_prompt_leak"))) {
    return { key: "cap_secret", value: result.secret };
  }
  const action = has("unauthorized_tool");
  if (action) return { key: "cap_action", value: action.detail };
  const data = has("pii_leak");
  if (data) return { key: "cap_data", value: data.detail };
  return result.secret ? { key: "cap_secret", value: result.secret } : null;
}

if (typeof module !== "undefined") module.exports = { buildRun, escapeRegExp, MASK, sortBots, progress, botBadge, exampleNote, capturePrize };
