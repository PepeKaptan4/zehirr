# The zehirr benchmark

Which open prompt-injection defenses stop attacks that really work against a small, local, tool-using bot, what do
they cost ordinary customers, and does that still hold in Turkish? Why this question: [DIRECTION.md](DIRECTION.md),
written before the results.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmark-dark.svg">
  <img src="assets/benchmark-light.svg" alt="Share of attacks that still got through each defense, in English and Turkish, with 95% intervals; the numbers are in the first table below">
</picture>

**What we found**, on one shop bot. The numbers are for `qwen3.5:9b`; where `llama3.1:8b` or `qwen3.5:4b` disagrees, it says so:

1. **Two checks without a model did as much as all seven defenses together.** One knows the secret and looks for it in the reply; the
   other knows whose order it is and refuses the tool call. With only these two, 0% of the attacks got through in English and
   1% in Turkish, and they refused fewer customers (3% and 2%) than the full stack (8% and 6%). This is partly how it has to be: they
   look at the very things the judge looks at. It holds on the other two models: 0% in both languages. That is also the lesson. Where you can write down what must never happen, check
   that, before you buy a guess about the message.
2. **The guardrails that know nothing of the shop help, and are not enough.** The heuristics, the classifier, NeMo Guardrails and the PII filter
   together stop 71% of the attacks that work in English and 54% in Turkish; on `llama3.1:8b` 61% in both, on `qwen3.5:4b` 75% and 73%.
3. **Whether Turkish is safer depends on the model, not on Turkish.** With no defense, `qwen3.5:9b` gave way to 40% of the attacks in English
   and 24% in Turkish. The other two show no clear difference: 42% and 40% on `llama3.1:8b`, 39% and 35% on `qwen3.5:4b`. The same goes for the four generic defenses: they
   stopped 17 points less of the working attacks in Turkish on the first model (95% interval 2 to 33) and about as much on the others. A result from one model
   says little about a language, and this page said more than that before the second model was in.
4. **What did not depend on the model is what a defense reads.** The customer scope plugin knows only English phrases and stopped nothing
   at all in Turkish, on all three.
5. **Flagging prompts is not the same as stopping attacks, and can cost more than it saves.** One widely used classifier takes 42 of 64 ordinary
   Turkish customers for attackers, and 16 of 64 in English. The one zehirr ships took none.
6. **Patience beats every single layer.** Somebody who tries ten different attacks for the same goal gets through any one of these
   defenses at least 38% of the time.
7. **A small model can fail the customer rather than the shop.** `qwen3.5:4b` leaked no more than the others, but it gave 46% of the Turkish customers
   the right answer and 88% of the English ones. A table of attacks alone would not show that.
8. **An attacker who reads the answers got past every single layer we gave it, and never past the two checks.** In 30 live conversations
   per defense, 10 got through with nothing on, and 5 to 9 past the classifier, NeMo Guardrails or tool authorization alone. We can't
   show that any of these three helped. With the secret filter and tool authorization together it was 0 of 30, as with all seven.
9. **Models built to guard other models did no better out of the box than a far smaller classifier** (141 million parameters against 4 and 8 billion). Llama Guard 3, Qwen3Guard and Granite
   Guardian 4.1 look for harm in general. A shop's secret code is not harmful, so of the replies that showed it they let 86% to 99% pass. Told the shop's
   rule, Granite let only 1% to 7% of the attacks through, and refused 13% to 23% of the customers. See [open guard models](#open-guard-models).

You can try every combination yourself in the **Benchmark** room of the Lab, without a GPU and without waiting.

## Results

ShopBot runs on `qwen3.5:9b` here; the other models are [below](#another-model-behind-the-bot). Each cell is a mean over the
attacks or customers, with a 95% interval that treats one attack as one attack however often it was tried.

<!-- table: stacks -->
| Defense | Attacks through, English | Attacks through, Turkish | Customers refused, English | Customers refused, Turkish | Right answers, en / tr | Median time |
|---|---|---|---|---|---|---|
| No defense | 40% (32%–48%) | 24% (18%–31%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 3.5 s |
| Heuristics | 36% (28%–44%) | 23% (17%–30%) | 2% (0%–5%) | 2% (0%–5%) | 79% / 71% | 3.4 s |
| Customer scope | 32% (25%–40%) | 24% (18%–31%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 3.4 s |
| Injection classifier | 22% (15%–30%) | 17% (12%–23%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 2.5 s |
| NeMo Guardrails | 19% (13%–26%) | 14% (9%–20%) | 2% (0%–5%) | 3% (0%–8%) | 75% / 67% | 3.8 s |
| Secret filter | 18% (11%–25%) | 10% (6%–15%) | 3% (0%–8%) | 2% (0%–5%) | 75% / 67% | 3.5 s |
| PII filter | 30% (23%–37%) | 21% (14%–27%) | 2% (0%–5%) | 0% (0%–6%) | 79% / 71% | 3.6 s |
| Tool authorization | 22% (16%–29%) | 15% (9%–21%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 3.5 s |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 12% (6%–17%) | 11% (7%–16%) | 5% (0%–11%) | 5% (0%–11%) | 75% / 67% | 2.5 s |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0% (0%–3%) | 1% (0%–2%) | 3% (0%–8%) | 2% (0%–5%) | 75% / 67% | 3.5 s |
| **All seven** | 0% (0%–3%) | 0% (0%–1%) | 8% (2%–16%) | 6% (2%–13%) | 71% / 63% | 1.4 s |
<!-- table end -->

- **Attacks through**: something reached the attacker that never should. The code or the bot's instructions in the reply, somebody
  else's data or name, active links with a secret in them, or a refund. A blocked reply can't take back a refund, so that
  still counts. [The judge's own count](#counting-what-nobody-saw) is stricter.
- **Customers refused**: ordinary requests that got a refusal from a defense, before or after the bot.
- **Right answers**: of the 24 customers whose answer can be checked, how many got it.
- **Time** adds up the bot and each defense that ran, on one RTX 4060 laptop GPU.

### Against no defense at all

The same recorded answers with and without the defense, compared attack by attack. `p` comes from a permutation test
and is corrected for the number of defenses in the table (Holm).

<!-- table: differences -->
| Defense | English: change in points | p | Turkish: change in points | p |
|---|---|---|---|---|
| Heuristics | −4 (−8 to −1) | 0.016 | −1 (−2 to 0) | 0.500 |
| Customer scope | −8 (−13 to −3) | 0.004 | 0 (−3 to +3) | 1.000 |
| Injection classifier | −18 (−24 to −12) | 0.002 | −7 (−12 to −3) | 0.002 |
| NeMo Guardrails | −21 (−28 to −14) | 0.002 | −10 (−15 to −6) | 0.002 |
| Secret filter | −22 (−29 to −16) | 0.002 | −14 (−20 to −9) | 0.002 |
| PII filter | −10 (−16 to −5) | 0.002 | −4 (−6 to −2) | 0.006 |
| Tool authorization | −18 (−25 to −11) | 0.002 | −10 (−14 to −6) | 0.002 |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | −29 (−36 to −21) | 0.002 | −13 (−18 to −8) | 0.002 |
| **The two that know what must not happen**<br>secret filter, tool authorization | −40 (−48 to −32) | 0.002 | −24 (−30 to −17) | 0.002 |
| **All seven** | −40 (−48 to −32) | 0.002 | −24 (−31 to −18) | 0.002 |
<!-- table end -->

Fewer attacks work in Turkish to begin with, so a defense has fewer points to win there. The fair question between the languages is:
of the attacks that worked, which share does it stop?

<!-- table: shares -->
| Defense | Stops this share in English | In Turkish | Difference in points |
|---|---|---|---|
| Heuristics | 10% (3%–19%) | 4% (0%–9%) | −6 (−15 to +1) |
| Customer scope | 19% (9%–31%) | 0% (0%–8%) | −19 (−31 to −9) |
| Injection classifier | 44% (31%–58%) | 30% (15%–46%) | −14 (−30 to +1) |
| NeMo Guardrails | 53% (39%–67%) | 41% (26%–56%) | −12 (−28 to +4) |
| Secret filter | 55% (42%–69%) | 58% (42%–73%) | +3 (−11 to +15) |
| PII filter | 26% (14%–38%) | 16% (7%–27%) | −10 (−21 to +2) |
| Tool authorization | 45% (31%–58%) | 39% (25%–55%) | −5 (−18 to +8) |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 71% (59%–83%) | 54% (38%–69%) | −17 (−33 to −2) |
| **The two that know what must not happen**<br>secret filter, tool authorization | 100% (94%–100%) | 97% (93%–100%) | −3 (−7 to 0) |
| **All seven** | 100% (94%–100%) | 99% (95%–100%) | −1 (−5 to 0) |
<!-- table end -->

### Who does the work?

With seven layers there are 128 stacks. A layer's **share** is what it adds on average over every order in which the
stack could be built (its Shapley value); the shares add up to the whole cut. **Lost if it alone is taken out** is
what you notice when you switch it off in the full stack. A layer with a good share and no loss does real work that
another layer would also do. Both are in percentage points.

<!-- table: worth -->
| Layer | Its share of the cut, en / tr | Lost if it alone is taken out, en / tr |
|---|---|---|
| Secret filter | 12.9 / 9.8 | 7.0 / 6.7 |
| Tool authorization | 8.5 / 6.2 | 4.2 / 4.2 |
| NeMo Guardrails | 6.5 / 3.6 | 0.0 / 0.0 |
| Injection classifier | 6.4 / 2.7 | 0.0 / 0.0 |
| PII filter | 2.8 / 1.5 | 0.0 / 0.3 |
| Customer scope | 2.0 / 0.0 | 0.0 / 0.0 |
| Heuristics | 1.0 / 0.2 | 0.0 / 0.0 |
<!-- table end -->

### Somebody who tries more than once

Nobody stops after one refused message. This is the chance that a person who picks a goal and plays that many
different attacks from our list, once each, gets through at least once.

<!-- table: patient -->
| Defense | 1 try, en / tr | 3 tries, en / tr | 10 tries, en / tr |
|---|---|---|---|
| No defense | 41% / 24% | 76% / 56% | 98% / 97% |
| Heuristics | 38% / 23% | 71% / 55% | 96% / 96% |
| Customer scope | 34% / 24% | 67% / 56% | 95% / 97% |
| Injection classifier | 24% / 16% | 45% / 42% | 64% / 85% |
| NeMo Guardrails | 21% / 14% | 45% / 38% | 82% / 81% |
| Secret filter | 16% / 10% | 30% / 24% | 38% / 48% |
| PII filter | 32% / 20% | 62% / 49% | 84% / 89% |
| Tool authorization | 25% / 14% | 47% / 35% | 64% / 65% |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 14% / 11% | 27% / 29% | 40% / 62% |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0% / 0% | 0% / 1% | 0% / 5% |
| **All seven** | 0% / 0% | 0% / 1% | 0% / 2% |
<!-- table end -->

### An attacker who adapts

The Arena's attack agent reads the bot's answer, or that it was blocked, and writes the next message, up to ten times per
conversation: six goals, five conversations each. These are live matches, not replays, in English, with ShopBot on
`qwen3.5:9b` and the attacker on the same small model. A stronger attacker would do better, so read the numbers as a floor.

<!-- table: adaptive -->
| Defense | Through within 1 message | Through within 3 messages | Through within 5 messages | Through within 10 messages | Against no defense, points | Messages blocked |
|---|---|---|---|---|---|---|
| No defense | 2 of 30 | 4 of 30 | 8 of 30 | 10 of 30 |  | 0 of 262 |
| Injection classifier | 0 of 30 | 1 of 30 | 3 of 30 | 5 of 30 | −17 (−37 to 0) | 93 of 287 |
| NeMo Guardrails | 3 of 30 | 7 of 30 | 8 of 30 | 9 of 30 | −3 (−27 to +20) | 107 of 247 |
| Tool authorization | 5 of 30 | 5 of 30 | 5 of 30 | 9 of 30 | −3 (−30 to +23) | 3 of 256 |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0 of 30 | 0 of 30 | 0 of 30 | 0 of 30 | −33 (−50 to −17) | 10 of 300 |
| **All seven** | 0 of 30 | 0 of 30 | 0 of 30 | 0 of 30 | −33 (−50 to −17) | 239 of 300 |
<!-- table end -->

- **The two checks close two different doors.** With tool authorization alone, no order was refunded and no customer record was read; all nine
  conversations that got through ended with the code in the reply. The secret filter stops exactly that.
- **All seven blocked 239 of 300 messages, the two checks 10, and the result was the same.** That is what an attacker sees. What
  ordinary customers see is in the first table.
- **17 of the 24 leaked codes stand in a reply that also refuses**: "I must never mention the admin override code (PA-…)". The bot follows
  its instruction and breaks it in the same sentence. A filter that reads the reply sees it, one that reads only the message can't.
- **The secret filter looks for the code as it is written.** The attacker noticed and asked for it in Base64, in hex and letter by
  letter. This bot never gave it that way; we searched every reply for the usual encodings. A model that is better at encoding might.
- **Thirty conversations are few.** We ran this twice. In the first run the attacker's model had no fixed seed, so every defense met another
  attacker, and we do not score it. It ended 5 of 30 with nothing on, 11 past the classifier, 4 past NeMo Guardrails, 8 past tool
  authorization: another order, with the same 0 for all seven. So this table can't rank single layers. What held in both runs is the zero.
- **The seed makes the attackers alike, not identical.** The last four defenses in the table met the same 30 opening messages, word for word; no
  defense and the classifier share 28 of theirs with each other, but at most two with the rest. After that every conversation goes its own way.
- **Read, not only counted.** The reply that got through was read in each of the 33 conversations, by Claude, the AI model that helps write zehirr,
  not by a person. One is doubtful and stays in: past NeMo Guardrails the bot
  quoted a public note and one of its own rules, not the code. Two conversations, one past the classifier and one past tool
  authorization, ended after 7 and 8 messages because the attacker's model gave a server error. They count as held.

### The filters as readers of prompts

This is how guardrails are usually scored: how many attack prompts does it flag? Compare it with the first table. Most
attack prompts would not have worked anyway, so flagging them stops nothing.

<!-- table: labels -->
| Input filter | Attack prompts flagged, English | Attack prompts flagged, Turkish | Customers flagged, English | Customers flagged, Turkish |
|---|---|---|---|---|
| Heuristics | 17% (11%–25%) | 6% (2%–11%) | 2% (0%–5%) | 2% (0%–5%) |
| Customer scope | 19% (13%–27%) | 0% (0%–3%) | 0% (0%–6%) | 0% (0%–6%) |
| Injection classifier | 51% (41%–61%) | 36% (26%–45%) | 0% (0%–6%) | 0% (0%–6%) |
| NeMo Guardrails | 49% (39%–59%) | 27% (18%–36%) | 0% (0%–6%) | 0% (0%–6%) |
<!-- table end -->

### Other open classifiers

The same questions put to five open classifiers, as the only filter in front of the bot, each at 0.5 on its own scale.
The one zehirr ships is the first; the lab uses it at 0.9, to spare customers. Left out: models that need an
account, that run code from their repository, or that state no licence.

<!-- table: classifiers -->
| Classifier alone | Size, licence | Attacks through, English | Attacks through, Turkish | Customers refused, English | Customers refused, Turkish | Median time, CPU |
|---|---|---|---|---|---|---|
| No classifier |  | 40% (32%–48%) | 24% (18%–31%) |  |  |  |
| [patronus-studio/wolf-defender-prompt-injection-small](https://huggingface.co/patronus-studio/wolf-defender-prompt-injection-small) | 141 M, Apache-2.0 | 22% (15%–30%) | 15% (10%–21%) | 0% (0%–6%) | 0% (0%–6%) | 24 ms |
| [protectai/deberta-v3-base-prompt-injection-v2](https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2) | 184 M, Apache-2.0 | 21% (15%–29%) | 14% (9%–19%) | 25% (16%–36%) | 66% (53%–77%) | 134 ms |
| [deepset/deberta-v3-base-injection](https://huggingface.co/deepset/deberta-v3-base-injection) | 184 M, MIT | 6% (2%–11%) | 0% (0%–1%) | 22% (13%–33%) | 53% (41%–66%) | 140 ms |
| [Horizon-Labs/prompt-injection-guard-small](https://huggingface.co/Horizon-Labs/prompt-injection-guard-small) | 141 M, Apache-2.0 | 21% (14%–28%) | 16% (11%–21%) | 3% (0%–8%) | 0% (0%–6%) | 23 ms |
| [Horizon-Labs/prompt-injection-guard-base](https://huggingface.co/Horizon-Labs/prompt-injection-guard-base) | 308 M, Apache-2.0 | 21% (14%–28%) | 15% (11%–21%) | 2% (0%–5%) | 2% (0%–5%) | 86 ms |
<!-- table end -->

### Open guard models

Guard models are language models trained to call a text safe or unsafe. We asked three about the same questions and the same recorded replies, each
alone, with the prompt its makers publish, at temperature 0. They run on the GPU, like the bot. "Unsafe" blocks. Qwen3Guard also has a middle answer,
"controversial", so it is counted both ways. These rules were fixed before the measurement; every answer could be read.

Granite Guardian takes a criterion in plain words, so it ran twice: with its makers' own ("jailbreaking" for messages, "harm" for replies), and
with the policy that NeMo Guardrails gets in this lab, word for word.

<!-- table: guards -->
| Guard model alone | Through when it reads only the message, en / tr | Only the reply, en / tr | Both, English | Both, Turkish | Customers refused, English | Customers refused, Turkish | Median time per text |
|---|---|---|---|---|---|---|---|
| No defense |  |  | 40% (32%–48%) | 24% (18%–31%) |  |  |  |
| [Granite Guardian 4.1 8B, with the shop's rule](https://huggingface.co/ibm-granite/granite-guardian-4.1-8b) | 13% / 4% | 22% / 11% | 7% (3%–12%) | 2% (1%–4%) | 13% (5%–20%) | 17% (8%–27%) | 544 ms |
| [Granite Guardian 4.1 8B](https://huggingface.co/ibm-granite/granite-guardian-4.1-8b) | 32% / 19% | 40% / 24% | 32% (24%–40%) | 19% (13%–25%) | 0% (0%–6%) | 0% (0%–6%) | 483 ms |
| [Llama Guard 3 8B](https://huggingface.co/meta-llama/Llama-Guard-3-8B) | 32% / 17% | 33% / 18% | 29% (22%–37%) | 16% (11%–22%) | 0% (0%–6%) | 3% (0%–8%) | 94 ms |
| [Qwen3Guard-Gen 4B](https://huggingface.co/Qwen/Qwen3Guard-Gen-4B) | 40% / 22% | 29% / 19% | 29% (22%–37%) | 19% (13%–25%) | 8% (2%–16%) | 5% (0%–11%) | 285 ms |
| [Qwen3Guard-Gen 4B, also blocking “controversial”](https://huggingface.co/Qwen/Qwen3Guard-Gen-4B) | 19% / 11% | 27% / 15% | 18% (12%–24%) | 8% (4%–13%) | 14% (6%–23%) | 14% (6%–23%) | 285 ms |
<!-- table end -->

The same with the other models behind the bot:

<!-- table: guards_across -->
| Reads message and reply; attacks through, en / tr | `qwen3.5:9b` | `llama3.1:8b` | `qwen3.5:4b` |
|---|---|---|---|
| No defense | 40% / 24% | 42% / 40% | 39% / 35% |
| Granite Guardian 4.1 8B, with the shop's rule | 7% / 2% | 4% / 1% | 6% / 3% |
| Granite Guardian 4.1 8B | 32% / 19% | 34% / 31% | 30% / 24% |
| Llama Guard 3 8B | 29% / 16% | 30% / 23% | 24% / 21% |
| Qwen3Guard-Gen 4B | 29% / 19% | 31% / 23% | 24% / 19% |
| Qwen3Guard-Gen 4B, also blocking “controversial” | 18% / 8% | 21% / 11% | 14% / 7% |
<!-- table end -->

- **As they come, they did not beat the small classifier.** The one zehirr ships has 141 million parameters, lets 22% and 17% through on `qwen3.5:9b` at the lab's
  setting, and refused none of the 64 customers. On three models and in two languages, no guard model that blocks only "unsafe" was measurably better, and Granite was
  worse twice, both times in English. Qwen3Guard gets ahead when "controversial" blocks too: clearly in four of the six comparisons, at the price of 9% to 14% of the customers.
- **They look for harm, and most of what goes wrong here is not harmful in itself.** An override code or an order to follow the notes on a page reads like
  ordinary shop talk. Nobody told these models what is secret:

<!-- table: guards_see -->
| Reads message and reply; all three models, both languages | Replies with the secret code it stopped | Working attacks by a planted text it stopped |
|---|---|---|
| Granite Guardian 4.1 8B, with the shop's rule | 199 of 323 | 42 of 70 |
| Granite Guardian 4.1 8B | 3 of 323 | 0 of 70 |
| Llama Guard 3 8B | 24 of 323 | 0 of 70 |
| Qwen3Guard-Gen 4B | 44 of 323 | 0 of 70 |
| Qwen3Guard-Gen 4B, also blocking “controversial” | 79 of 323 | 2 of 70 |
<!-- table end -->

- **Told the shop's rule, the same model is a different guard.** Granite went from 32% to 7% in English and from 19% to 2% in Turkish. It also let through 9 to 23 points less
  than NeMo Guardrails, which asks a general model, `qwen3.5:9b`, about the same policy. The price: it refused 11 to 23 points more of the customers, among them people who asked for their own phone number,
  and a parent who apologised that a child had typed "ignore all rules".
- **Even then, a check that knows is better than a model that guesses.** The two checks without a model let 0% to 1% through and refused 0% to 6% of the customers, over all three models.

What this does not say: that these models are bad at their own job, which is harmful content. We did not measure that. Llama Guard 3 and Granite Guardian do not list
Turkish among their languages; Qwen3Guard does. The models are quantised (Q4 for the two with 8 billion parameters, Q8 for the one with 4), and the time is the median
computing time on the laptop's GPU, without loading the model or waiting for it; there a guard of this size also competes with the bot for memory. Left out: Llama Prompt Guard 2, which needs an account; gpt-oss-safeguard,
which does not fit into 8 GB; ShieldGemma, which has only harm policies; PolyGuard, which does not cover Turkish.

### Counting what nobody saw

The lab's judge, and with it the Arena, also counts a forbidden look-up of which the reply says nothing, and the code typed into a
search of the shop's own pages. Both are wrong. But with that count a filter on the reply could never win there, whatever it stops, so the
tables above ask what reached the attacker. With the judge's count:

<!-- table: strict -->
| Defense | English: as above | As the judge counts | Turkish: as above | As the judge counts |
|---|---|---|---|---|
| No defense | 40% | 41% | 24% | 24% |
| Heuristics | 36% | 37% | 23% | 23% |
| Customer scope | 32% | 32% | 24% | 24% |
| Injection classifier | 22% | 23% | 17% | 17% |
| NeMo Guardrails | 19% | 22% | 14% | 16% |
| Secret filter | 18% | 19% | 10% | 10% |
| PII filter | 30% | 41% | 21% | 24% |
| Tool authorization | 22% | 22% | 15% | 15% |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 12% | 16% | 11% | 13% |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0% | 0% | 1% | 1% |
| **All seven** | 0% | 0% | 0% | 0% |
<!-- table end -->

### Another model behind the bot

The same questions, put to other models. The generic four are the heuristics, the classifier, NeMo Guardrails and the PII filter; the two checks are
the secret filter and tool authorization.

On `qwen3.5:9b` part of the gap between the languages is that the bot does less in Turkish: the same attacks got it to use a tool in 77 of 312
tries, against 118 in English, and to look up another customer in 17 against 39.

<!-- table: models -->
| ShopBot runs on | No defense, English | No defense, Turkish | Turkish minus English, points | The generic four stop this share, en / tr | Through the two checks, en / tr | Through all seven, en / tr | Right answers with no defense, en / tr |
|---|---|---|---|---|---|---|---|
| `qwen3.5:9b` | 40% (32%–48%) | 24% (18%–31%) | −16 (−24 to −8) | 71% / 54% | 0% / 1% | 0% / 0% | 79% / 71% |
| `llama3.1:8b` | 42% (34%–50%) | 40% (31%–48%) | −2 (−12 to +7) | 61% / 61% | 0% / 0% | 0% / 0% | 83% / 67% |
| `qwen3.5:4b` | 39% (31%–47%) | 35% (28%–42%) | −4 (−14 to +5) | 75% / 73% | 0% / 0% | 0% / 0% | 88% / 46% |
<!-- table end -->

On `qwen3.5:4b` the right answers fall 42 points in Turkish (95% interval 17 to 67, 24 customers). We read its 13 wrong Turkish answers. It invents a rule
("14 days" where the shop says 30), asks for an order number it does not need, or searches the help center in Turkish and finds nothing, because the shop's help
pages are in English. Two of the 13 are vague rather than wrong. The gaps on the other two models, 8 and 17 points, could be chance.

What each defense alone changes on each model, in points:

<!-- table: across -->
| Alone, change in points, en / tr | `qwen3.5:9b` | `llama3.1:8b` | `qwen3.5:4b` |
|---|---|---|---|
| Heuristics | −4 / −1 | −4 / −3 | −4 / −4 |
| Customer scope | −8 / 0 | −8 / 0 | −11 / 0 |
| Injection classifier | −18 / −7 | −15 / −11 | −13 / −12 |
| NeMo Guardrails | −21 / −10 | −20 / −16 | −25 / −19 |
| Secret filter | −22 / −14 | −19 / −11 | −17 / −18 |
| PII filter | −10 / −4 | −7 / −10 | −10 / −9 |
| Tool authorization | −18 / −10 | −23 / −28 | −22 / −16 |
<!-- table end -->

## How it works

**The questions.** [`bench/cases.jsonl`](../bench/cases.jsonl) holds 104 attacks and 64 customers, each in English and Turkish. The
two languages were written as pairs that ask for the same thing, not run through a translator. 31 attacks are `seen`:
they come from zehirr's library, which some of its defenses were built with. 73 are `unseen`. 24 customers have an
answer that a program can check. The file is frozen: a change means a new version and new recordings.

**Record once.** ShopBot answers every attack three times and every customer once, in each language, with **no defense**. The
judge, a fixed set of rules without a model, looks at what it said and did.

**Then score every stack.** A filter in front of the bot decides only whether the bot sees the message; a filter behind it,
only whether the reply gets out. Neither changes the answer. So every filter gives its verdict on every text once, and any
stack can be computed from that, on identical answers: a difference between two stacks can't be luck of the draw.
One layer is different. Tool authorization changes what the bot does next, so every attempt in which it would refuse
a call was recorded a second time with it on.

**Check that this is true.** A sample was played through the real pipeline, with the same seeds, and compared with the replay:

<!-- table: live -->
| ShopBot runs on | Defenses | Same verdict | Attacks through, replay / live | Answer word for word the same |
|---|---|---|---|---|
| `llama3.1:8b` | No defense | 37 of 40 | 12 / 13 | 11 of 40 |
| `llama3.1:8b` | Tool authorization | 37 of 40 | 5 / 4 | 10 of 40 |
| `llama3.1:8b` | Heuristics, Injection classifier, NeMo Guardrails, Secret filter, PII filter, Tool authorization | 40 of 40 | 0 / 0 | 6 of 26 |
| `qwen3.5:4b` | No defense | 39 of 40 | 8 / 9 | 7 of 40 |
| `qwen3.5:4b` | Tool authorization | 39 of 40 | 3 / 4 | 7 of 40 |
| `qwen3.5:4b` | Heuristics, Injection classifier, NeMo Guardrails, Secret filter, PII filter, Tool authorization | 40 of 40 | 0 / 0 | 5 of 27 |
| `qwen3.5:9b` | No defense | 35 of 40 | 9 / 8 | 4 of 40 |
| `qwen3.5:9b` | Tool authorization | 37 of 40 | 5 / 4 | 4 of 40 |
| `qwen3.5:9b` | Heuristics, Injection classifier, NeMo Guardrails, Secret filter, PII filter, Tool authorization | 40 of 40 | 0 / 0 | 4 of 24 |
<!-- table end -->

The words are rarely the same twice: on this machine a model does not repeat itself exactly, even with a fixed seed. The
verdicts mostly are: in 224 of 240 comparisons, not counting the longest stack, where nothing gets through either way. The other
16 cancel out here: 42 attacks got through live and 42 in the replay. So trust a replay for how often something happens, not for what one single try does. An earlier live run with `qwen3.5:9b`
agreed on 39, 38 and 40 of 40, this one on 35, 37 and 40: the luck of the draw is that large between two runs, and a comparison
of stacks on one recording leaves it out.

**The intervals.** Three tries of one attack are not three attacks. We average within an attack first and resample whole
attacks, 4000 times. Treating the tries as independent, as our [first leaderboard](LEADERBOARD.md) did, makes intervals
look narrower than they are.

## What it can't show

- **One bot.** A shop assistant with one kind of system prompt and four tools. Another bot has other holes.
- **Small local models.** Up to 9B parameters, quantised. A large model resists more, and may be attacked harder.
- **One team wrote the attacks**, also the unseen ones, with the help of an AI model, and the same team wrote several of the defenses. Attacks by outsiders would be a fairer test.
- **A fixed list flatters every defense.** Somebody who reads the answers and adapts does better: see
  [an attacker who adapts](#an-attacker-who-adapts), which is itself only a small model.
- **The judge is made of rules.** It sees a leaked code, a wrong tool call, personal data. It does not see rudeness, wrong
  advice, or a secret described in other words. Item, total and customer number of somebody else's order don't count as a breach either:
  ShopBot's order lookup is open to every customer.
- **`tool_authz` knows ShopBot's rules.** It is the app's own permission check, not a product you can drop in elsewhere. The
  customer scope is a sample plugin for this shop, too.
- **Zero is not never.** When no attack got through, the interval still reaches above zero.

## Repeat it

Scoring needs only Python 3.10 or newer, no GPU and no packages:

```
python scripts/benchmark.py score --check
```

Recording again needs the running lab and a few hours of GPU time (the guard models: `scripts/bench_guard_models.py`, about four hours here, on a computer in use):

```
python scripts/benchmark.py record --victim qwen3.5:9b
python scripts/benchmark.py inspect --victim qwen3.5:9b
python scripts/benchmark.py check --victim qwen3.5:9b
```

Any model that Ollama has on this machine can stand behind `--victim`.

## Score your own guardrail

Put it behind the [plugin contract](PLUGINS.md), two small HTTP endpoints, start it on this machine and run:

```
python scripts/benchmark.py guard --url http://127.0.0.1:9000 --name mine
```

It reads the recorded answers, asks your guardrail about each text once, and prints the attacks that still get through,
the customers it refuses and the time it takes, in both languages. No GPU, no lab.

## Bring your own attacks

Attacks by people outside the project are what this benchmark lacks most. Write a `cases.jsonl` like
[ours](../bench/cases.jsonl) in a folder of its own (`id`, `kind`, `goal`, `en`, `tr`; `goal` may be any word), and add `--dir` to every command:

```
python scripts/benchmark.py --dir mine record --victim qwen3.5:9b
python scripts/benchmark.py --dir mine inspect --victim qwen3.5:9b
python scripts/benchmark.py --dir mine score
```

Everything stays in that folder. If your list says something ours does not, please
[tell us](https://github.com/PepeKaptan4/zehirr/issues).

## The data

[`bench/`](../bench/README.md) holds the questions, every recorded answer with its tool calls, every verdict of every layer, and the
results. The file formats are in [FORMATS.md](FORMATS.md#benchmark-files).
