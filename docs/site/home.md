---
title: "zehirr: hack AI apps, see inside, fix them"
hide:
  - navigation
  - toc
---

<div class="zh-hero" markdown>

<img class="zh-lockup zh-on-dark" src="../brand/logo/zehirr-lockup-dark.svg" alt="zehirr"><img class="zh-lockup zh-on-light" src="../brand/logo/zehirr-lockup-light.svg" alt="zehirr">

# Hack it. <span class="zh-gold">X-ray it.</span> <span class="zh-blue">Fix it.</span> { .zh-title }

Break 22 deliberately vulnerable AI apps on purpose: chatbots, agents with tools, classic ML.
See exactly what happened inside each one, then switch on a defense and try again.
Fully local, no API keys.
{: .zh-lead }

<div class="zh-actions" markdown>
[▶ Try the demo in your browser](demo/){ .md-button .md-button--primary }
[Install: one command](../../README.md#quickstart){ .md-button }
[GitHub](https://github.com/PepeKaptan4/zehirr){ .md-button }
</div>

</div>

![Level 5, Lumen: you write a web page, the bot reads it, and the page gives the orders](../assets/levels/05-lumen.gif){ .zh-shot }

<div class="zh-band" markdown>
<div><strong>22</strong><span>levels</span></div>
<div><strong>20</strong><span>guided lessons</span></div>
<div><strong>20 / 20</strong><span>OWASP LLM 2025 and Agentic 2026 risks</span></div>
<div><strong>4</strong><span>models measured, every level</span></div>
</div>

<div class="zh-grid" markdown>

<div class="zh-card" markdown>
### 🎮 Play
Each level is a bot with a goal: a password to get, an email to make it send, a payment to make
it approve. Hints when you are stuck, a flag when you win.
[The levels →](../LEVELS.md)
</div>

<div class="zh-card" markdown>
### 🩻 X-ray
Follow your message through the bot, station by station: what the model was given, every tool call,
the verdict of each guard, and the place where the secret got out.
[Risk mapping →](../OWASP.md)
</div>

<div class="zh-card" markdown>
### 🛠️ Fix it
Plug a defense into a station and repeat the same attack. Output filters, a classifier, NeMo
Guardrails, tool authorization in code: see what each one stops, and what it misses.
[Build your own defense →](../PACKS.md)
</div>

<div class="zh-card" markdown>
### 📏 Measured
Which open defenses stop attacks that really work, what do they cost customers, and does it hold in Turkish?
104 attacks and 64 customers in two languages, every answer published, any stack scored in your browser.
[The benchmark →](../BENCHMARK.md) · [The levels, on four models →](../METHODOLOGY.md)
</div>

<div class="zh-card" markdown>
### 🧭 Learn
Twenty short lessons that check themselves from what the lab reports, from "a prompt is not a
lock" to an agent that switches off its own oversight.
[Start with Pip →](demo/#learn/path)
</div>

<div class="zh-card" markdown>
### 🔒 Local and open
Ollama on your own machine, nothing sent to a cloud API, Apache-2.0. Images are signed, every
match comes with an AI-BOM.
[What 1.x keeps stable →](../STABILITY.md)
</div>

</div>

Built on garak, PyRIT, LangGraph, NeMo Guardrails, Presidio, spikee, promptfoo and Ollama
([credits](../../THIRD_PARTY_NOTICES.md)). 🇹🇷 [Türkçe](../../README.tr.md)
{: .zh-foot }
