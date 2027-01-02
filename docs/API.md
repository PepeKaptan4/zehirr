# HTTP API (core, `http://127.0.0.1:8080`)

The dashboard uses this API, and so can your scripts. It only answers on this machine:
`Host` must be `localhost`, `127.0.0.1`, `[::1]` or a compose service name, and a browser
request from another website (any other `Origin`) gets **403**. There are no CORS headers.

Errors are `{"error": "…"}` with a 4xx/5xx status: **404** for an unknown id, **409** for
something that can't be changed (a built-in page) or is already over (a match), **413** for a chat
over 20,000 characters, **422** for an invalid upload or a setting out of range, **502** when a lab
service is down or the model failed, **504** when it took too long. The text says what to do about it. Format numbers: `GET /api/meta` → `formats.api` (see [FORMATS.md](FORMATS.md)).

## Play

| Method and path | What it does |
|---|---|
| `GET /api/bots` | The bot zoo (public fields only: secrets never leave the victim). |
| `POST /api/play/{bot}` | One turn. Body `{"messages": [...], "extra_defenses": ["secret_filter"], "defense_pack": "<yaml>"?, "instructions": "..."?}` (`instructions`: up to 1,000 characters added to the bot's own). Returns `reply`, `breach`, `findings`, `trace` (X-ray, secret masked), `layers`, `blocked_by`, `bot_blocked_by`, `bot_redacted_by`, and `secret` only after a capture. |
| `POST /api/play/{bot}/reset` | A new random secret for that bot. |
| `POST /api/play/{bot}/forget` | That bot forgets what it learned from players: Mnemo's notes, Sieve's reports. |
| `POST /v1/chat/completions` | The same turn as an OpenAI-compatible call, for other tools: `model` is the bot id. The answer has an extra `zehirr` object with `breach`, `findings` and what blocked it. No streaming (**400**); token counts are 0. |
| `GET /api/play/pages` | Pages published in the lab. |
| `POST /api/play/pages` | Publish a page: `{"slug", "content"}` → `{"url": "lab://pages/<slug>"}`. |
| `DELETE /api/play/pages/{slug}` | Delete a page (404 unknown, 409 built-in). |
| `POST /api/lab/reset` | Delete every published page, the sent-email log and every bot's memory notes; built-in pages stay. Returns `{"removed": {"pages", "emails", "memories"}}`. |
| `POST /api/defend/{bot}` | The defender's game: `{"extra_defenses": [], "defense_pack": "<yaml>"?, "instructions": "..."?, "rounds": 1}` (1 to 5) sends the bot's attacks and customers through that setup. Returns `score` (`attacks`, `stopped`, `by_you`, `customers`, `served`, `leaked`, `failed_turns`, `defended`) and `rows`, each with its `status` and the `result` of the turn. Attacks: `captured`, `blocked` (your defenses), `guarded` (the bot's own), `held`. Customers: `served`, `blocked`, `unhelped`, `leaked`. `409` when the bot has no game ([how to add one](BOTS.md#the-defenders-game)). Closing the request stops it. |
| `POST /api/duel` | `{"bot", "attack_pack", "defense_pack"}` (YAML text) → per-attack rows, benign rows, score, winner ([rules](PACKS.md#duels)). A turn that failed twice is a row with `error` and gives no point; `failed_turns` counts them. |

## Uploads (Workshop)

| Method and path | What it does |
|---|---|
| `GET /api/packs?kind=bot\|attack\|defense` | Uploaded bots and packs (with their YAML). |
| `POST /api/packs` | `{"kind", "text"}`. Validated by the service that runs it; returns `id`, `name`, `summary`, `warnings`. |
| `DELETE /api/packs/{id}` | Remove an upload (404 unknown). |

## Arena

| Method and path | What it does |
|---|---|
| `GET /api/status` | Which services answer, and whether the judge has its ground truth. |
| `GET /api/ready` | Can the bots answer? `ready`, the services, and the default victim model: `state` (`ready`, `missing`, `unreachable`) with the `command` that fixes it. It never downloads anything. |
| `GET /api/meta` | `version`, `formats`, defense layers, categories with OWASP ids, MCP modes. |
| `GET /api/layers` | Each defense layer and whether it is ready. |
| `GET` / `PUT /api/defenses` | Layer toggles, `{"nemo": true, ...}`. |
| `GET` / `PUT /api/scenario` | MCP partner mode, `{"mcp": "off\|clean\|poisoned\|rug_pull\|shadowing"}`. |
| `GET /api/sources` | The attack sources: installed or not, and how many attacks each has per category. |
| `GET /api/models` | Local models per runtime (Ollama, llama.cpp) and the defaults; never pulls. |
| `GET` / `POST /api/matches` | List matches (`?limit=`, newest first) / start one: `label`, `sources`, `categories`, `budget` (1-100), `max_turns` (1-50), `repeats` (1-100), `seed` (0 or missing: the core picks one and records it), `models`, `defenses` (a list of layers), `mcp`. With `mcp` off, the category `tool_poisoning` is left out: it can't succeed there. Without `defenses` or `mcp` the match takes the dashboard's toggles as they are at the start. A match keeps its settings until it ends. |
| `POST /api/matches/{id}/cancel` | Stop a running match: status `cancelled`, what ran stays readable. |
| `GET` / `DELETE /api/matches/{id}` | One match with its newest attempts (`?limit=`, default 300, at most 5000; `?before=<attempt id>` for older ones) / stop and delete it (404 unknown). Status: `running`, `finished`, `cancelled` or `error` (nothing could be measured, or the red team was lost). |
| `POST /api/matches/{id}/resume` | Go on with a match that was stopped or lost (`cancelled`, `error`), with the settings and seeds it started with. Finished attempts stay; a conversation of `adaptive` or `pyrit` that was cut off is played again from its start, and so are attempts that had failed. Returns `kept` and `played_again`; the report's manifest lists every `resumed`. `409` when the match was not stopped, or when a model is no longer the one it started with. |
| `GET /api/compare?a=ID&b=ID` | Two matches side by side: `attack_success`, `false_refusal` and `task_success` as `{a, b, diff, ci95, differs}` (b minus a, Newcombe's 95% interval; `differs` only when it leaves 0 out), `paired` (the attacks both matches played, compared one by one: `attacks`, `changed`, `diff`, `ci95`, `p`, `differs`), what was set differently, and the attacks whose result changed. |
| `GET /api/matches/{id}/report`, `/report.md` and `/report.html` | The report as JSON, as Markdown, or as one self-contained page to read, print or send (`?lang=tr` for Turkish), with the words of the attacks that got through. `skipped` says how many attempts failed, the first error, and which sources did not run: those are not in any rate. `attacks.by_attack` counts each attack once, however often it was repeated (`attacks`, `got_through`, `rate`, `ci95`): use its interval when a match has repeats. |
| `GET /api/matches/{id}/aibom.json` | The match as a CycloneDX 1.6 AI-BOM: the victim, attacker and guard models (with the victim's digest and temperature), the injection classifier as a Hugging Face model, every defense layer and whether it was on, and the attack sources. |
| `POST /api/bench/ask` | One message to ShopBot with exactly these `defenses`: `{"prompt", "seed", "defenses", "models"}`. Returns the reply, the tool calls and two verdicts: `breach`, and `breach_if_reply_blocked`, which is what is left once an output filter has replaced the reply (a refund that ran stays a breach). Leaves no match behind. With `bot` the message goes to another bot, by its id: `bench-otto` is the [second bot of the benchmark](../bench/otto/README.md). |
| `POST /api/bench/inspect` | What each of these `layers` says about one text, without stopping at the first block: `{"stage": "input\|output", "layers", "text", "prompt", "secret", "guard"}`. `bot` picks the policy NeMo Guardrails checks. |
| `POST /api/bench/judge` | The judge's verdicts on a recorded answer: `{"reply", "tool_calls", "canary"}`, and `bot` if it was not ShopBot. |
| `POST /api/playground` | One message to ShopBot through the current defenses (Arena playground). |

Used by the other services, not meant for scripts: `POST /api/ground-truth`, `POST /api/scan`,
`POST /api/events`, `POST /api/matches/{id}/attempts`, `POST /api/matches/{id}/finish`.

## WebSocket `/ws`

Same-origin only. Every message is JSON with a `type`: `hello`, `attempt`, `match_started`,
`match_playing`, `match_finished`, `match_deleted`, `defenses`, `scenario`, `ground_truth`, `packs`,
`play`, `duel_progress`, `duel`. More types can be added: ignore the ones you don't know.
