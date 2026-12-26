# File formats and compatibility

zehirr reads and writes a few small files. Each one carries a **format number**, and
`GET /api/meta` lists the numbers this version uses:

```json
{ "version": "0.4.1", "formats": { "bot": 1, "attack_pack": 1, "defense_pack": 1, "run": 1, "duel": 1, "report": 1, "api": 1, "progress": 1, "class": 1 } }
```

| File | Marker | Guide |
|---|---|---|
| Bot (YAML) | `zehirr: 1` (optional) | [BOTS.md](BOTS.md) |
| Attack pack (YAML) | `zehirr: 1` (optional) | [PACKS.md](PACKS.md) |
| Defense pack (YAML) | `zehirr: 1` (optional) | [PACKS.md](PACKS.md) |
| Shared run (JSON, "⬇ Share run") | `"zehirr_run": 1` | below |
| Duel result (JSON, "⬇ Save result") | `"zehirr_duel": 1` | [PACKS.md](PACKS.md#duels) |
| Player progress (JSON, "💾 Save my progress") | `"zehirr_progress": 1` | below |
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
encoded it, and the reply of a captured turn is left out together with the model steps that show it. `pages` is only filled for bots that read pages. Replay with the **📂 Open a run**
button or `python scripts/replay_run.py run.json`.

## Player progress (`zehirr_progress: 1`)

```json
{ "zehirr_progress": 1, "app": "zehirr 1.2.0", "created": "2026-12-26T10:00:00.000Z",
  "captured": { "pip": true }, "fixed": { "pip": true }, "defended": { "rusty": true },
  "lessons": { "tour": { "step": 3, "count": 0, "skipped": [], "done": true, "finished": true } } }
```

Flags, fixes, defended bots and lessons live in the browser; this file carries them to another one. It has no chats
and no secrets. Loading adds to what the browser has and takes nothing away. Like the progress card,
it proves nothing: anyone can edit it.

## Class file (`zehirr_class: 1`)

`{ "zehirr_class": 1, "title": "Week 1", "note": "...", "levels": ["pip", "rusty"] }`, written by
`scripts/class_pack.py`. Levels the lab does not have are left out ([CLASSROOM.md](CLASSROOM.md)).

## Compatibility policy

The full list of what 1.x keeps stable, and what it doesn't, is in [STABILITY.md](STABILITY.md).

- zehirr follows [semver](https://semver.org/). From 1.0 on, a format number only changes in
  a major release, and 1.x versions never remove or rename a field of a format they read.
- New optional fields can appear in a minor release; readers ignore what they don't know.
- When a format number does change, the release notes say how to convert, and the previous
  number keeps being read for at least one major release.
