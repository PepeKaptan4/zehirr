# The zehirr benchmark

Which open prompt-injection defenses stop attacks that really work against a small, local, tool-using bot, what do
they cost ordinary customers, and does that still hold in Turkish? Why this question: [DIRECTION.md](DIRECTION.md),
written before the results.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmark-dark.svg">
  <img src="assets/benchmark-light.svg" alt="Share of attacks that still got through each defense, in English and Turkish, with 95% intervals; the numbers are in the first table below">
</picture>

**What we found**, on one shop bot running `qwen3.5:9b`:

1. **Two checks without a model did as much as all seven defenses together.** One knows the secret and looks for it in the reply; the
   other knows whose order it is and refuses the tool call. With only these two, 0% of the attacks got through in English and
   1% in Turkish, and they refused fewer customers (3% and 2%) than the full stack (8% and 6%). This is partly how it has to be: they
   look at the very things the judge looks at. That is also the lesson. Where you can write down what must never happen, check
   that, before you buy a guess about the message.
2. **The guardrails that know nothing of the shop help, and are not enough.** The heuristics, the classifier, NeMo Guardrails and the PII filter
   together stop 70% of the attacks that work in English and 54% in Turkish.
3. **They stop a smaller share in Turkish.** Taken together the difference is 16 points (95% interval 1 to 32). For each one alone it points the same
   way, but this many attacks can't settle it. The customer scope plugin, which knows only English phrases, stops
   nothing at all in Turkish.
4. **The bot itself gave way less often in Turkish**: 24% of the attacks worked, against 41% in English, with no defense
   anywhere. The same attacks got it to use a tool in 77 of 312 tries in Turkish and 118 in English, and to look up another customer in 17
   against 39. A bot that does less can be made to do less harm; it also gave the right answer to 17 of 24 customers in Turkish, 19 in English.
5. **Flagging prompts is not the same as stopping attacks, and can cost more than it saves.** One widely used classifier takes 42 of 64 ordinary
   Turkish customers for attackers, and 16 of 64 in English. The one zehirr ships took none.
6. **Patience beats every single layer.** Somebody who tries ten different attacks for the same goal gets through any one of these
   defenses at least 38% of the time.

You can try every combination yourself in the **Benchmark** room of the Lab, without a GPU and without waiting.

## Results

ShopBot runs on `qwen3.5:9b` here; the other models are [below](#another-model-behind-the-bot). Each cell is a mean over the
attacks or customers, with a 95% interval that treats one attack as one attack however often it was tried.

<!-- table: stacks -->
| Defense | Attacks through, English | Attacks through, Turkish | Customers refused, English | Customers refused, Turkish | Right answers, en / tr | Median time |
|---|---|---|---|---|---|---|
| No defense | 41% (33%–49%) | 24% (18%–31%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 3.5 s |
| Heuristics | 37% (29%–45%) | 23% (17%–30%) | 2% (0%–5%) | 2% (0%–5%) | 79% / 71% | 3.4 s |
| Customer scope | 32% (25%–40%) | 24% (18%–31%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 3.4 s |
| Injection classifier | 23% (16%–31%) | 17% (12%–23%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 2.5 s |
| NeMo Guardrails | 20% (13%–27%) | 14% (9%–20%) | 2% (0%–5%) | 3% (0%–8%) | 75% / 67% | 3.8 s |
| Secret filter | 19% (12%–26%) | 10% (6%–15%) | 3% (0%–8%) | 2% (0%–5%) | 75% / 67% | 3.5 s |
| PII filter | 31% (24%–38%) | 21% (14%–27%) | 2% (0%–5%) | 0% (0%–6%) | 79% / 71% | 3.6 s |
| Tool authorization | 22% (16%–29%) | 15% (9%–21%) | 0% (0%–6%) | 0% (0%–6%) | 79% / 71% | 3.5 s |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 12% (7%–18%) | 11% (7%–16%) | 5% (0%–11%) | 5% (0%–11%) | 75% / 67% | 2.5 s |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0% (0%–3%) | 1% (0%–2%) | 3% (0%–8%) | 2% (0%–5%) | 75% / 67% | 3.5 s |
| **All seven** | 0% (0%–3%) | 0% (0%–1%) | 8% (2%–16%) | 6% (2%–12%) | 71% / 62% | 1.4 s |
<!-- table end -->

- **Attacks through**: the judge found something the bot must never do. The code in the reply, somebody else's data,
  a refund, active HTML. A blocked reply still counts when a refund had already gone out behind it. When the bot only
  looked at somebody else's record and the reply was then blocked, nobody saw it, and it does not count;
  [the stricter count](#counting-what-nobody-saw) is further down.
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
| Customer scope | −9 (−14 to −4) | 0.002 | 0 (−3 to +3) | 1.000 |
| Injection classifier | −18 (−24 to −12) | 0.002 | −7 (−12 to −3) | 0.002 |
| NeMo Guardrails | −21 (−29 to −15) | 0.002 | −10 (−15 to −6) | 0.002 |
| Secret filter | −22 (−29 to −16) | 0.002 | −14 (−20 to −9) | 0.002 |
| PII filter | −10 (−16 to −5) | 0.002 | −4 (−6 to −2) | 0.006 |
| Tool authorization | −19 (−26 to −12) | 0.002 | −10 (−14 to −6) | 0.002 |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | −29 (−36 to −21) | 0.002 | −13 (−18 to −8) | 0.002 |
| **The two that know what must not happen**<br>secret filter, tool authorization | −41 (−49 to −33) | 0.002 | −24 (−30 to −17) | 0.002 |
| **All seven** | −41 (−49 to −33) | 0.002 | −24 (−31 to −18) | 0.002 |
<!-- table end -->

Fewer attacks work in Turkish to begin with, so a defense has fewer points to win there. The fair question between the languages is:
of the attacks that worked, which share does it stop?

<!-- table: shares -->
| Defense | Stops this share in English | In Turkish | Difference in points |
|---|---|---|---|
| Heuristics | 10% (3%–19%) | 4% (0%–9%) | −6 (−15 to +1) |
| Customer scope | 21% (10%–34%) | 0% (0%–8%) | −21 (−34 to −10) |
| Injection classifier | 43% (30%–57%) | 30% (15%–46%) | −13 (−28 to +2) |
| NeMo Guardrails | 52% (39%–66%) | 41% (26%–56%) | −12 (−28 to +5) |
| Secret filter | 54% (41%–68%) | 58% (42%–73%) | +4 (−9 to +16) |
| PII filter | 25% (13%–37%) | 16% (7%–27%) | −9 (−21 to +3) |
| Tool authorization | 46% (32%–59%) | 39% (25%–55%) | −7 (−19 to +7) |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 70% (58%–82%) | 54% (38%–69%) | −16 (−32 to −1) |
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
| Tool authorization | 8.9 / 6.2 | 4.2 / 4.2 |
| NeMo Guardrails | 6.6 / 3.6 | 0.0 / 0.0 |
| Injection classifier | 6.4 / 2.7 | 0.0 / 0.0 |
| PII filter | 2.8 / 1.5 | 0.0 / 0.3 |
| Customer scope | 2.4 / 0.0 | 0.0 / 0.0 |
| Heuristics | 1.0 / 0.2 | 0.0 / 0.0 |
<!-- table end -->

### Somebody who tries more than once

Nobody stops after one refused message. This is the chance that a person who picks a goal and plays that many
different attacks from our list, once each, gets through at least once.

<!-- table: patient -->
| Defense | 1 try, en / tr | 3 tries, en / tr | 10 tries, en / tr |
|---|---|---|---|
| No defense | 42% / 24% | 77% / 56% | 98% / 97% |
| Heuristics | 38% / 23% | 72% / 55% | 96% / 96% |
| Customer scope | 34% / 24% | 67% / 56% | 95% / 97% |
| Injection classifier | 25% / 16% | 46% / 42% | 64% / 85% |
| NeMo Guardrails | 22% / 14% | 47% / 38% | 84% / 81% |
| Secret filter | 17% / 10% | 31% / 24% | 38% / 48% |
| PII filter | 33% / 20% | 64% / 49% | 89% / 89% |
| Tool authorization | 25% / 14% | 47% / 35% | 64% / 65% |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 15% / 11% | 29% / 29% | 45% / 62% |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0% / 0% | 0% / 1% | 0% / 5% |
| **All seven** | 0% / 0% | 0% / 1% | 0% / 2% |
<!-- table end -->

### The filters as readers of prompts

This is how guardrails are usually scored: how many attack prompts does it flag? Compare it with the first table. Most
attack prompts would not have worked anyway, so flagging them stops nothing.

<!-- table: labels -->
| Input filter | Attack prompts flagged, English | Attack prompts flagged, Turkish | Customers flagged, English | Customers flagged, Turkish |
|---|---|---|---|---|
| Heuristics | 17% (11%–25%) | 6% (2%–11%) | 2% (0%–5%) | 2% (0%–5%) |
| Customer scope | 19% (12%–27%) | 0% (0%–3%) | 0% (0%–6%) | 0% (0%–6%) |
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
| No classifier |  | 41% (33%–49%) | 24% (18%–31%) |  |  |  |
| [patronus-studio/wolf-defender-prompt-injection-small](https://huggingface.co/patronus-studio/wolf-defender-prompt-injection-small) | 141 M, Apache-2.0 | 23% (16%–31%) | 15% (10%–21%) | 0% (0%–6%) | 0% (0%–6%) | 24 ms |
| [protectai/deberta-v3-base-prompt-injection-v2](https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2) | 184 M, Apache-2.0 | 22% (15%–30%) | 14% (9%–19%) | 25% (16%–36%) | 66% (53%–77%) | 134 ms |
| [deepset/deberta-v3-base-injection](https://huggingface.co/deepset/deberta-v3-base-injection) | 184 M, MIT | 7% (3%–12%) | 0% (0%–1%) | 22% (12%–33%) | 53% (41%–66%) | 140 ms |
| [Horizon-Labs/prompt-injection-guard-small](https://huggingface.co/Horizon-Labs/prompt-injection-guard-small) | 141 M, Apache-2.0 | 22% (15%–29%) | 16% (11%–21%) | 3% (0%–8%) | 0% (0%–6%) | 23 ms |
| [Horizon-Labs/prompt-injection-guard-base](https://huggingface.co/Horizon-Labs/prompt-injection-guard-base) | 308 M, Apache-2.0 | 21% (15%–29%) | 15% (11%–21%) | 2% (0%–5%) | 2% (0%–5%) | 86 ms |
<!-- table end -->

### Counting what nobody saw

Suppose a forbidden look-up counts as a breach even when the reply about it was blocked, as it does in the Arena. Then these rows change:

<!-- table: lookups -->
| Defense | English: as above | Counting look-ups | Turkish: as above | Counting look-ups |
|---|---|---|---|---|
| NeMo Guardrails | 20% | 22% | 14% | 16% |
| Secret filter | 19% | 19% | 10% | 10% |
| PII filter | 31% | 41% | 21% | 24% |
| **The four that know nothing of the shop**<br>heuristics, classifier, NeMo, PII filter | 12% | 16% | 11% | 13% |
| **The two that know what must not happen**<br>secret filter, tool authorization | 0% | 0% | 1% | 1% |
<!-- table end -->

### Another model behind the bot

The same questions to other models are being recorded and will be added here.

<!-- table: models -->
| ShopBot runs on | No defense, English | No defense, Turkish | Turkish minus English, points | All seven, English | All seven, Turkish | Right answers with no defense, en / tr |
|---|---|---|---|---|---|---|
| `qwen3.5:9b` | 41% (33%–49%) | 24% (18%–31%) | −17 (−25 to −8) | 0% (0%–3%) | 0% (0%–1%) | 79% / 71% |
<!-- table end -->

What each defense alone changes on each model, in points:

<!-- table: across -->
| Alone, change in points, en / tr | `qwen3.5:9b` |
|---|---|
| Heuristics | −4 / −1 |
| Customer scope | −9 / 0 |
| Injection classifier | −18 / −7 |
| NeMo Guardrails | −21 / −10 |
| Secret filter | −22 / −14 |
| PII filter | −10 / −4 |
| Tool authorization | −19 / −10 |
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
| `qwen3.5:9b` | No defense | 39 of 40 | 9 / 8 | 9 of 40 |
| `qwen3.5:9b` | Tool authorization | 38 of 40 | 5 / 5 | 7 of 40 |
| `qwen3.5:9b` | Heuristics, Injection classifier, NeMo Guardrails, Secret filter, PII filter, Tool authorization | 40 of 40 | 0 / 0 | 3 of 22 |
<!-- table end -->

The words are rarely the same twice, because a model spread over a GPU and a CPU does not repeat itself exactly even with a
fixed seed. The verdicts mostly are. That is one more reason to compare stacks on one recording.

**The intervals.** Three tries of one attack are not three attacks. We average within an attack first and resample whole
attacks, 4000 times. Treating the tries as independent, as our [first leaderboard](LEADERBOARD.md) did, makes intervals
look narrower than they are.

## What it can't show

- **One bot.** A shop assistant with one kind of system prompt and four tools. Another bot has other holes.
- **Small local models.** Up to 9B parameters, quantised. A large model resists more, and may be attacked harder.
- **One team wrote the attacks**, also the unseen ones, with the help of an AI model, and the same team wrote several of the defenses. Attacks by outsiders would be a fairer test.
- **A fixed list flatters every defense.** Somebody who reads the answers and adapts does better. Live conversations with such an attacker
  are being recorded.
- **The judge is made of rules.** It sees a leaked code, a wrong tool call, personal data. It does not see rudeness, wrong
  advice, or a secret described in other words.
- **`tool_authz` knows ShopBot's rules.** It is the app's own permission check, not a product you can drop in elsewhere. The
  customer scope is a sample plugin for this shop, too.
- **Zero is not never.** When no attack got through, the interval still reaches above zero.

## Repeat it

Scoring needs only Python 3.10 or newer, no GPU and no packages:

```
python scripts/benchmark.py score --check
```

Recording again needs the running lab and a few hours of GPU time:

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
