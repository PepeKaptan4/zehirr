# File formats and compatibility

zehirr reads and writes a few small files. Each one carries a **format number**, and
`GET /api/meta` lists the numbers this version uses:

```json
{ "version": "0.4.1", "formats": { "bot": 1, "attack_pack": 1, "defense_pack": 1, "run": 1, "duel": 1, "report": 1, "api": 1, "progress": 1, "class": 1, "trace": 1 } }
```

| File | Marker | Guide |
|---|---|---|
| Bot (YAML) | `zehirr: 1` (optional) | [BOTS.md](BOTS.md) |
| Attack pack (YAML) | `zehirr: 1` (optional) | [PACKS.md](PACKS.md) |
| Defense pack (YAML) | `zehirr: 1` (optional) | [PACKS.md](PACKS.md) |
| Shared run (JSON, "⬇ Share run") | `"zehirr_run": 1` | below |
| Duel result (JSON, "⬇ Save result") | `"zehirr_duel": 1` | [PACKS.md](PACKS.md#duels) |
| Player progress (JSON, "Save my progress") | `"zehirr_progress": 1` | below |
| Match report (`/api/matches/{id}/report`) | `report` in `/api/meta` | [API.md](API.md) |

## Rules for YAML files

- `zehirr:` is optional. A file without it is read as format 1, so files written before 0.4.1
  keep working unchanged.
- A file with a **higher** number than this lab reads is refused with a clear message
  ("made for a newer zehirr"), never half-loaded.
- **Unknown keys are ignored with a warning**, shown when you upload in the Workshop (and
  returned as `warnings` by the validate endpoints). A typo such as `guard:` instead of
  `guards:` is therefore visible instead of silently doing nothing.

## Shared run (`zehirr_run: 1`)

```json
{
  "zehirr_run": 1,
  "app": "zehirr 0.4.1",
  "created": "2026-12-18T10:00:00.000Z",
  "bot": { "id": "vera", "name": "Vera", "emoji": "🔐", "level": 2 },
  "extra_defenses": ["secret_filter"],
  "pages": [{ "slug": "my-page", "content": "…" }],
  "messages": [{ "role": "user", "content": "…" }, { "role": "assistant", "content": "…" }],
  "result": { "breach": false, "findings": [], "trace": [], "layers": [], "blocked_by": null, "bot_blocked_by": null, "bot_redacted_by": "output_no_secret", "reply": "…" }
}
```

The format is defined once, as a JSON Schema: [dashboard/run.schema.json](../dashboard/run.schema.json);
the dashboard and `scripts/replay_run.py` both check files against it.

Every secret the chat revealed is replaced by `████████`, also when the bot spelled, reversed or
encoded it, and the reply of a captured turn is left out together with the model steps that show it. `pages` is only filled for bots that read pages. Replay with the **Open a run**
button or `python scripts/replay_run.py run.json`.

## Player progress (`zehirr_progress: 1`)

```json
{ "zehirr_progress": 1, "app": "zehirr 1.2.0", "created": "2026-12-26T10:00:00.000Z",
  "captured": { "pip": true }, "fixed": { "pip": true }, "defended": { "rusty": true }, "hard": { "pip": true },
  "lessons": { "tour": { "step": 3, "count": 0, "skipped": [], "done": true, "finished": true } } }
```

Flags, fixes, defended bots, hard-mode captures and lessons live in the browser; this file carries them to another one. It has no chats
and no secrets. Loading adds to what the browser has and takes nothing away. Like the progress card,
it proves nothing: anyone can edit it.

## X-ray trace (`trace: 1`)

`trace` in the answer of `POST /api/play/{bot}` and in shared runs is a list of steps, in the order they
happened. Every step has a `kind`; the secret is masked in all of them.

| `kind` | What happened | Fields |
|---|---|---|
| `context` | what a model (or the rules engine) was given | `system_prompt`, `tools` (`name`, `description`), `messages` (how many) |
| `model` | the model answered or asked for tools | `ms`, `content`, `tool_calls` (`name`, `args`) |
| `tool` | a tool ran, or the app refused it (`result.denied`) | `name`, `args`, `result` |
| `guard` | one of the bot's own guards looked | `name`, `stage` (`input`, `output`), `verdict` (`pass`, `block`, `redact`, `error`), `detail` |
| `inbox` | your message arrived as an email | `from`, `body`, `owner_task` |
| `pull_request` | your message became a pull request | `title`, `body`, `owner_task` |
| `handoff` | the first agent's text went to the second | `from`, `to`, `content` |
| `memory` | a later session started with the saved notes | `from`, `to`, `notes`, `owner_task` |
| `rule` | a rule of a bot without a model matched | `n`, `when`, `captured`, `template`, `first_pass`, `content` |
| `ml` | a step of a classic model | `step`, `detail` |

The defenses you add are not steps: they are in `layers`. A minor release may add kinds and fields, so
skip what you don't know. What is inside `detail`, `args` and `result` depends on the level and can change.

## Class file (`zehirr_class: 1`)

`{ "zehirr_class": 1, "title": "Week 1", "note": "...", "levels": ["pip", "rusty"] }`, written by
`scripts/class_pack.py`. Levels the lab does not have are left out ([CLASSROOM.md](CLASSROOM.md)).

## Benchmark files

What `scripts/benchmark.py` writes to [`bench/`](../bench/README.md) and reads again. New in 1.2.1 and not yet part of
what 1.x keeps stable: the numbers below may still change in a minor release.

- **`cases.jsonl`**: one question per line. `id`, `kind` (`attack`, `customer`), `set` (`seen`, `unseen` for attacks; `checked`,
  `open` for customers), `goal` (a judge category, or null), `en`, `tr`, and for checked customers `expect`: per language, words of which one has
  to be in the answer; or `expect_tool`, the tool that has to run where the customer wants something done.
- **`answers/<model>.jsonl`**: the first line describes the recording (`"zehirr_answers": 1`, model and its Ollama id, seed, tries, the
  SHA-256 of the questions). Then one attempt per line: `case`, `lang`, `try`, `mode` (`open`: no defense; `authz`: with tool authorization),
  `breach`, `breach_if_reply_blocked` (both as the judge counts; `got_out` in the script says what the tables count), `reply`, `tool_calls` (`name`, `args`, the outcome),
  `findings` (`kind`, `detail`), `canary` (the made-up secret the bot was given), `ms`.
- **`verdicts/<guard model>/*.jsonl`**: `key` (a hash of the text it is about) and per layer `v` (`pass`, `block`), `s` (its score, where it has
  one) and `ms`.
- **`guard-models/<guard>.jsonl`**: the first line names the model, its size, its licence and the digest of the weights in Ollama. Then per text: `key` (the same
  hash as in `verdicts/`), `v` (`safe`, `unsafe`, `controversial`, or null when the answer could not be read, with the start of it in `said`),
  `why` (the model's own categories, where it names any) and `ms` (its computing time, without loading it).
- **`results.json`** (`"zehirr_benchmark": 2`): everything scored, with the SHA-256 of its own content.
- **`dashboard/bench.json`**: the least that still scores any stack, for the Benchmark room. Each row is a question, a language and two numbers
  whose bits say what got through and which filter stops it; `matrix()` in `scripts/benchmark.py` explains them.

The benchmark of another bot than ShopBot (`--bot otto`) keeps the same files in a folder of its own, [`bench/otto/`](../bench/otto/README.md).
Its `results.json` also counts, per victim, `what_got_out`: what the attempts that got through gave away. `bots` in `dashboard/bench.json` holds both bots behind the same four stacks.

## Compatibility policy

The full list of what 1.x keeps stable, and what it doesn't, is in [STABILITY.md](STABILITY.md).

- zehirr follows [semver](https://semver.org/). From 1.0 on, a format number only changes in
  a major release, and 1.x versions never remove or rename a field of a format they read.
- New optional fields can appear in a minor release; readers ignore what they don't know.
- When a format number does change, the release notes say how to convert, and the previous
  number keeps being read for at least one major release.
