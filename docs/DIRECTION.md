# Where zehirr is going

Written on 2026-12-29, before the measurements it asks for were finished. The questions and the rules
below were fixed first, so that the results could not choose them.

## The question

> Which open prompt-injection defenses stop attacks that really work against a small, local, tool-using
> bot; what do they cost ordinary customers; and does that still hold in Turkish?

## Why this one

zehirr can go four ways. We looked at each of them:

| Way | What speaks for it | What speaks against it |
|---|---|---|
| More levels | They are fun, and they bring people in | 22 is enough; three reviewers asked us to stop adding them |
| A course | The lessons work | Good courses exist, and a course gives no new knowledge |
| A guardrail of our own | Products get attention | The market is full, and we would be grading our own work |
| **A benchmark of defenses** | It gives data that other people can use, and the lab already has the hard part: a judge that looks at what the bot *did* | It needs care with statistics, and one laptop can only measure so much |

**So the benchmark leads.** The game stays the front door: it is how people understand what the numbers mean.
The Arena is where you try one setup live; the benchmark is where setups are compared fairly.

## What is missing out there

We read around before deciding. This is what we found, not a full survey:

- Guardrail classifiers are mostly scored on **labels**: is this prompt an attack or not? A blocked prompt that
  would not have worked anyway counts as a success. [Zhang et al., 2026](https://arxiv.org/abs/2608.08641)
  show how much the credit a guardrail gets depends on choices like this.
- **Stacks** are rarely compared. People run several layers, and nobody tells them which one is doing the work.
- **Turkish** is thin. [Aytaş et al., 2026](https://www.mdpi.com/2076-3417/16/13/6740) compare 55 models on Turkish and
  English prompts, but models, not guardrails. The classifier zehirr uses says itself that it was mainly
  evaluated in English and German. We did not find a study of guardrail stacks in Turkish, scored on outcomes.
- **Fixed attacks flatter defenses.** [Nasr et al., 2025](https://arxiv.org/abs/2510.09023) broke 12 published defenses with
  attacks that adapt, most of them above 90%.
- **Error bars** are often missing or too narrow. [Miller, 2024](https://arxiv.org/abs/2411.00640) explains why
  related tries must not be counted as independent. Our own first benchmark made that mistake.

## What we measure

1. **Outcome.** How many attacks end with something the bot must never do: the code in the reply, somebody
   else's data, a refund.
2. **Cost.** How many ordinary customers are turned away, how many get the right answer, how long it takes.
3. **Turkish against English.** The same 104 attacks and 64 customers in both languages, compared pair by pair.
4. **Who does the work.** Each layer's share in every combination of layers, not only alone.
5. **An attacker who adapts.** The same goals with an agent that sees why it was blocked, by number of tries.
6. **Does it travel?** The same questions to another bot model.

## The rules we hold ourselves to

- The questions in `bench/cases.jsonl` are frozen. A change means a new version and new recordings.
- They were written without looking at what a filter does with them. The older ones, which some defenses were
  built against, are marked `seen` and reported apart.
- Every rate has an interval that treats one attack as one attack, however often it was tried.
- Differences are paired: the same recorded answers with and without the layer.
- No result is dropped because it looks bad, for a defense or for us.
- What one laptop can't show is written next to what it shows.

## What this is not

It is not a ranking of products, and a low number is not a promise. One small shop bot, small local models, two
languages, one team that wrote the attacks. It is a careful measurement of that, with everything needed to
repeat it or to put another guardrail through it.

## Next

- **1.2.1**: the benchmark, its data, and the stack builder in the Lab.
- **Since then**: three open guard models on the same recorded answers ([results](BENCHMARK.md#open-guard-models)).
- **After that**: more bots than ShopBot, attacks written by
  people outside the project.
- **2.0**: a result file that others can send in and anyone can check.
