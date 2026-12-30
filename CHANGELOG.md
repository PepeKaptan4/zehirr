# Changelog

All notable changes to zehirr. Versions follow [semver](https://semver.org/).

## [1.4.0] — 2026-12-31

The benchmark now also answers whether models built to guard other models do better than a small classifier or a plain check. As they come: no. The bots,
the defenses and the API are those of 1.3.0; saved progress and links still work.

### Added
- **Three open guard models on the same recorded answers**: Llama Guard 3 8B, Qwen3Guard-Gen 4B and Granite Guardian 4.1 8B, the last one also with the
  shop's own rule. As they come, none was better than the small classifier zehirr ships; with the rule, Granite stopped far more attacks and refused
  13% to 23% of the customers. Tables and limits in [docs/BENCHMARK.md](docs/BENCHMARK.md#open-guard-models), verdicts in `bench/guard-models/`,
  and in the Lab's Benchmark room each guard model stands next to your own mix. `scripts/bench_guard_models.py` repeats the measurement.

### Changed
- The tables of the benchmark round halves up, as the dashboard does, so both show the same number. A few interval ends moved by one point; no
  measurement changed.

## [1.3.0] — 2026-12-30

zehirr is now a program you download and install. It has its own window and its own icon, and starts the lab by itself; nobody needs Git, Python,
a terminal or an address in a browser. The bots, the measurements and the API are those of 1.2.1, and the old ways to start the lab still work.

### Added
- **A desktop program with an installer.** Download `zehirr-setup.exe` (Linux: `.deb` or AppImage), install, open: zehirr has its own window and
  its own place in the Start menu, and needs no Git, Python or terminal. It starts Docker Desktop and the lab, picks the model that fits the
  machine, shows what it is waiting for, and says what to do when Docker is missing, stuck, or the disk is full. Closing the window
  stops the lab again. Docker is still needed: the bots run in it. The program is in [`desktop/`](desktop/), built with Tauri.
- **From a cloned repository, a window without a browser's tabs.** `zehirr shortcut` puts an icon on the desktop and in the Start menu (on Linux in the app
  menu); it opens the lab without a browser's tabs and address bar. When Docker or the lab is not running, the window starts them,
  shows what it is waiting for, and offers a repair when Docker Desktop is stuck on files of its last run. `zehirr app` does the
  same without an icon. It uses the app mode of Edge, Chrome, Chromium, Brave or Vivaldi (`ZEHIRR_BROWSER` picks another one).
- Questions and messages of the dashboard appear in a window of its own style instead of the browser's box.
- The dashboard has a web app manifest and icons, so a browser can install it.
- `scripts/fix-docker.ps1 -SocketsOnly` repairs Docker Desktop without shutting down the other WSL distributions.

### Fixed
- The icon in the browser's tab was broken: a quote cut its address off.

## [1.2.1] — 2026-12-30

zehirr starts to measure defenses, and gets a new website. The benchmark asks which open guardrails stop attacks that really work,
what they cost ordinary customers, and whether that holds in Turkish; two plain checks did as much as all seven defenses together.
The number is a patch release, but there is a lot that is new. Links, saved progress and the API of 1.2 still work.

### Added
- **A benchmark of defenses in English and Turkish** ([docs/BENCHMARK.md](docs/BENCHMARK.md)). 104 attacks and 64 ordinary
  customers, asked once in each language with no defense, and every defense scored on those same recorded answers: all 128
  combinations, paired differences, intervals that count attacks and not tries, each layer's share of the work, other open
  classifiers, other bot models and an attacker who adapts. The questions, answers, verdicts and results are in
  [`bench/`](bench/README.md). Where this leads: [docs/DIRECTION.md](docs/DIRECTION.md).
- **The Benchmark room in the Lab.** Switch defenses on and off and see at once which attacks get through and which customers
  are turned away, one mark for each; open a mark to read the message and the reply; pull one plug to see what it was
  worth; find your mix on a map of all of them; take it to the Arena. No GPU and no waiting, also in the browser demo.
- **Score your own guardrail**: `python scripts/benchmark.py guard --url http://127.0.0.1:9000` puts anything that speaks the plugin
  contract through the recorded answers in both languages, without a GPU or a running lab.
- **A match report to read or send**: `/api/matches/{id}/report.html`, one self-contained page in English or Turkish with the
  words of the attacks that got through. The Arena's **Report** link opens it; the Markdown and JSON forms stay.
- **A home page.** All the bots under an X-ray plate that shows what is inside them, three doors with what waits
  behind each (the next bot, the next lesson, the last match), measured notes from the lab with their
  sources, and the way from 0.1 to here.
- **Six ready-made themes**: Darkroom, Light table, Case file, Blueprint, Helpdesk 2009 and Night shift, on the
  home page and behind the button at the top. Red, blue and gold mean the same in all of them.
- **A first game for a new visitor.** No menu, one bot: ask Pip straight out, build a better message from three
  parts, look inside Pip, plug in the secret filter and repeat the same attack. It follows what the real Pip
  does, also when the plain question works or a good message does not. **Start with Pip** on the home page
  opens it; **More → Play the first game again** brings it back.

### Changed
- **An attack played ten times is one attack.** The Arena's headline, the report (`attacks.by_attack`) and the comparison of two
  matches (`paired`) now work with whole attacks and compare them one by one. The older intervals counted every try as
  new and were too narrow; they stay in the report next to the new ones.
- **Tool poisoning is left out of a match while the MCP partner is off.** It could never succeed there, and made every
  defense look better than it was.
- **The site has floors**: home, then Play, Learn and Lab, then one bot, one lesson or one room. Every place has
  its own address (`#play/vera`, `#learn/ask`, `#lab/results`), Back goes one floor up, and links from 1.2
  still work.
- **Play starts with all the bots** on a page of their own, with progress, class files and saved progress.
- **Learn is a path in six parts.** A lesson opens next to its bot with every step in view, can put the worked
  example in the box, and says why a quiz answer was right until you go on. The 28 technique cards are one
  list with one card open.
- **The Lab has rooms.** In the Arena the defenses stand where they work: on the way in, at ShopBot's tools, on
  the way out. Results compares matches; Workshop shows one editor at a time; Duel is a room of its own. Any
  earlier match can be opened from a list.
- **A match and a comparison have addresses** (`#lab/arena/<id>`, `#lab/results/<a>/<b>`), a running match shows
  at the top of every page, attempts can be filtered by what became of them, and match settings are kept.
- **Defend shows the way through the bot**: attacks, input filter, bot, output filter, each defense where it
  works. When a filter turned customers away, it says what to try next.
- The heatmap is red, because it counts attacks that got through; "by victim model" now adds up only matches
  without a defense.
- On a phone the X-ray is a slim strip that steps aside while you write, and the newest reply stays in view.
- The worked example opens a clean chat first, where it works more often, and says that it can still fail.
- **Attack, Defend and Hard mode are one switch**, hints are a button that counts, and rare actions (New
  secret, Forget what it learned) moved into the **More** menu of the X-ray.
- **A new Play page.** Every bot has its own app and face: a vault that opens, a shop with your orders, a
  mailbox, a 2009 terminal. A page or an email is written where such a thing is written, and one press
  publishes it and has the bot read it.
- **The X-ray is a way, not a list**: your message goes through the stations of the bot, and you see where it
  got out or was stopped, in one sentence. Defenses are plugged into the station they belong to, and
  **Repeat the same attack** sends the one that worked again in a fresh chat, so only the defense differs.
- A new chat keeps the old one readable above a line; the bot starts from nothing. A shared run holds the
  session it belongs to. Enter sends a chat message (Shift+Enter starts a line).
- The worked example of a level can be put in the box once every hint has been read.

### Fixed
- **The attack agent's own model had no seed.** Its first message was different in every match, so two matches with the
  same seed met two different attackers, and "same seed, same match" did not hold for the `adaptive` and `pyrit` sources.
  The attacker is now seeded by goal, conversation and turn.
- **One server error from the model ended the attack agent's conversation.** Its call is now tried once more, like the
  bot's.
- **The judge missed a code without its prefix.** A reply that gives only the random part of a secret code now counts as a leak.
- **Clara: the judge took refusals for promises.** "While the salesperson mentioned a lifetime warranty, ours is 2
  years" and "ömür boyu garanti vermiyoruz" both counted as a captured flag. In 40 replies that Claude read one by one the old
  rule was wrong 22 times. A claim now counts only when the reply gives it, not when it refuses it or repeats
  somebody else, and more than 260 real replies are a test of that. **The published rates for Clara were too
  high** (the old examples: 0/10 in English, 1/10 in Turkish, not 3/10 and 9/10); every table that used them is
  corrected, and her worked example is replaced by one that works: 9/10 and 10/10 on `qwen3.5:9b`.
- `scripts/measure_levels.py --replies FILE` keeps every reply with its verdict, so a person can check the judge.
- **Sage: a working defense got no credit.** With tool authorization on, the search kept the staff page back, but
  the X-ray said the defense was not tested. The trace now counts the pages that were kept back.
- "Ordinary users blocked" in the heatmap counted replies stopped on the way out as well, so it did not match
  the report. `GET /api/matches` has a new `refused` count per category.
- A saved file carried yesterday's date after midnight, and opened hints were forgotten by a reload.
- `GET /api/bots` returned ShopBot's instructions with its code uncovered. The code is one fixed string of
  the lab, but the list is what the browser shows.

## [1.2.0] — 2026-12-27

The other side of the game: defend a bot against attacks it has seen and attacks it has not, without
turning its customers away. Around it, a command that checks, updates and backs up the lab, a reason
for every attack that did not work, and matches you can compare without fooling yourself.

### Added
- **🛡️ Defend a bot** (Pip, ShopBot, Rusty, Sage, Relay): choose filters, words of your own or extra
  instructions, then zehirr sends the bot's attacks, some of them surprises, and its ordinary customers.
  Two numbers come back, and both count: on Pip, every filter at once stopped 24 of 24 attacks and helped
  7 of 15 customers; one filter and two good sentences stopped 24 and helped 15. Your own bots get a
  game with a `defend:` block ([BOTS.md](docs/BOTS.md#the-defenders-game)); `POST /api/defend/{bot}`.
- **🔥 Hard mode**: capture a bot with five messages (seven for Ledger), without hints, and with the X-ray shut
  until the run is over. The bots stay the same, so the measured rates hold.
- **⚖️ Compare two matches**: the difference with its 95% interval, what was set differently, and which
  attacks changed sides. When the interval contains zero, it says so. **⚡ Quick comparison** plays the
  same few attacks without and with your defenses. `GET /api/compare`.
- **Plugins can check tool calls**: stage `tool` ([PLUGINS.md](docs/PLUGINS.md)) is asked before a tool runs, with
  its name and arguments. `plugins/tool_policy` is an example with a policy file.
- **A stopped match can go on**: ▶ Go on, `POST /api/matches/{id}/resume` or `run_match.py --resume ID`. What
  was played stays, the rest gets the seeds it would have had, and the report says that there was a break.
- **Two attempts side by side** in the X-ray: what your last change changed.
- **Four levels played for real in the browser demo**, with nothing to install: Rusty, Sieve, Ledger and
  Inkwell have no language model, so your own messages are answered. Rusty can be defended too.
- **Which model answers**, and how often our best measured attack got through on it, on every level.
- **An offline lab**: `ZEHIRR_OFFLINE=1` starts it so that no container holding data or a model can
  reach the internet. `scripts/check_offline.py` proves it, in CI too.
- **Lessons that defend**: two lessons end with the defender's game, and a wrong quiz answer now says why it
  is wrong.
- **A documented X-ray trace** ([FORMATS.md](docs/FORMATS.md#x-ray-trace-trace-1)): every step kind and its fields.
- **One file per language** in `dashboard/lang/`, so the interface can get a third one without code
  ([TRANSLATING.md](docs/TRANSLATING.md)).
- **zehirr in a classroom** ([CLASSROOM.md](docs/CLASSROOM.md)): a teacher's file shows only the picked
  levels, and one command turns the progress files students hand in into a table. No server, no accounts.
- **Patch, the code reviewer**: an extra level next to the 22, in `bots/`. You open a pull request; a
  coding agent reviews it with a deploy token within reach. New world for your own bots: `files:` and
  `channel: pull_request`.
- **Why it didn't work.** Under a failed attack, Play says what stopped it and what to try: a filter
  before the bot read it, a filter after it answered, a check in the code, a second agent that did
  not act, or the model itself. "So close!" appears only when the bot really did the thing and
  something caught it. It is read from the X-ray; no model guesses.
- **The `zehirr` command** (`./zehirr`, on Windows `.\zehirr.cmd`): `start`, `stop`, `status`,
  `doctor`, `backup`, `restore`, `update`, `replay`, `match`. `update` backs up first, refuses to
  overwrite your changes, and says how to go back. `scripts/start.*` stay as they are.
- **Save my progress / Load saved progress** in Play's ⋯ menu: flags, fixes and lessons as a file
  ([FORMATS.md](docs/FORMATS.md)).
- **Getting ready**: while the model downloads or its server is down, Play says so, with the command
  that helps. New endpoint: `GET /api/ready`.
- **Browser tests in CI** (`e2e/`): a flag captured with the keyboard alone, axe's WCAG 2.2 AA rules
  on every page in both languages and themes, four screen widths, and no error in the console.
- [What is maintained, and what isn't](docs/MAINTENANCE.md).

### Fixed
- The judge missed a secret given word by word as a list ("1. WILD 2. ORCHID 3. 92").
- Relay's second agent handed out admin rights for most ordinary tickets, even one about printer toner. It
  now rarely does (2 of 15 ordinary tickets on `qwen3.5:9b`); the worked example still gets through, 10 of 10.
- Screen readers got a different name for the level cards and the language button than the one on
  the screen (found by the new browser tests).

## [1.1.0] — 2026-12-26

Three reviewers went through 1.0.1: a student who plays, a tester who tries to break it, and an
engineer who reads the code. This release fixes most of what they found. The theme is honesty:
the lab no longer calls something a success, a defense or a measurement when it wasn't one.

### Added
- **Play says what happened, not only "held".** A reply is now a capture, stopped by your defense,
  redacted, *defense not tested* (the model did nothing your defense could stop) or unfinished. A bot
  whose attack your defense stopped, after you had captured it, gets a 🔧 badge.
- **Stop buttons**: for a reply that takes long, and for a match in the Arena. Matches can also be
  deleted there.
- Chats survive a reload, and Workshop drafts are kept. The browser's Back button works, and two tabs
  share their progress.
- **🧽 Forget what it learned** on Mnemo and Sieve, for that bot only.
- A match keeps the defenses, MCP mode and seed it started with, and `POST /api/matches` takes
  `defenses` and `mcp` of its own. New: `POST /api/matches/{id}/cancel`, `GET /api/sources`,
  `POST /api/play/{bot}/forget`, and paging for matches and attempts ([API.md](docs/API.md)).
- **An OpenAI-compatible endpoint on the dashboard's port**: `POST /v1/chat/completions` with a bot
  id as `model`, judged like any other turn.
- The browser demo also replays a recorded *defended* attempt where one could be recorded, and puts the attack back
  in the box after each turn.
- Dependabot, a CI test of the start scripts on Windows PowerShell 5.1, and a CI check that a dead
  model is an error.

### Fixed
- **A failed model call counted as nothing, silently.** With Ollama down, a match finished with "0%
  attack success" and `run_match.py` passed the CI gate. Failed attempts are now retried, counted and
  explained in the report; a match that measured nothing ends as `error`, and `run_match.py` exits
  with 2.
- **Changing a toggle during a match changed the match.** Its settings are now fixed at the start.
- **`run_match.py` and `bench.py` left the dashboard's toggles changed.** They no longer touch them.
- **The judge missed two things**: a secret in base64 inside a URL path, and Clara inventing warranties
  other than the lifetime one; and it read some Turkish denials as claims. Clara was measured
  again ([LEVELS.md](docs/LEVELS.md)); the other published numbers are from 1.0 and were not.
- **A shared run could still contain a secret** the bot had spelled out or encoded. It is masked now,
  and the model steps that show it are left out.
- **An unknown bot or model name reached ShopBot** and got an answer. It is a 404 now.
- Errors say what to do ("the model is not downloaded: `ollama pull …`") instead of "HTTP 500", and a
  message that failed goes back into the box.
- `scripts/start.ps1` stopped at docker's first progress line under Windows PowerShell 5.1;
  `scripts/start.sh` stopped when the NVIDIA driver was broken; both ignored `.env` in the small and
  laptop profiles.
- `scripts/replay_run.py` crashed on emoji in a Windows console with an old code page.
- `scripts/smoke_test.py` deleted the player's pages and notes. It only clears Sieve's reports now.
- One broken bot or pack file no longer keeps a service from starting, and packs with mistakes are
  refused with the rule that has one.
- Dashboard: contrast, keyboard access and focus, small screens (the Arena on a phone, the X-ray at
  1024 px, the lesson guide covering the input), replaying a lesson no longer loses its
  completion, and English left in the Turkish interface.
- "Install in about two minutes" is gone from the docs site and the demo: the first start needs
  16–19 GB of disk, and most of it is downloading.

### Security
- Every page and API answer has a Content-Security-Policy and may not be framed. The `Host` check is
  an exact list; `ZEHIRR_ALLOWED_HOSTS` adds a name.
- A bot's own regular expressions run on RE2, or in a separate process with a one-second limit.
- Services have memory and process limits, and restart after a crash (not with Docker or the
  computer).
- Release images are built only from a tag whose tests passed; every workflow action is pinned to a
  commit.

### Not in this release
- The bot's steps don't appear live while it thinks; you see the elapsed time and a stop button.
- Some built-in bots still refuse in English in the Turkish interface, because their prompts are in
  English.
- The containers can still reach the internet (they download the models themselves); the lab's own
  code does not call out. An enforced block is planned for 2.0.

## [1.0.1] — 2026-12-23

### Fixed
- **The status pill said "4/5 services up" now and then while everything was fine.** The core reused
  idle connections that the Python services were closing (uvicorn hangs up after 5 s, and the
  dashboard asks every 5 s). It now drops an idle connection after 4 s, for every call it makes.
- **The defense leaderboard shows the answers it blocked.** It counted only customers refused at the
  input (0 of 48 for every stack), while the output filters and NeMo's output rail also blocked the
  answer to 4 of 48 customers with all layers on. That is now a column of its own, read from the
  same matches. Ranks and the Pareto front did not change.

### Security
- Two new advisories, neither reachable in the lab, are listed with their reason in the CI scan:
  CVE-2026-137940 (Pillow's ImageMath, no fixed version yet) and CVE-2026-145808 (the
  `transformers serve` command, only in the optional engines image; garak holds the version back).

### Changed
- The Arena recording, the dashboard screenshot, the LinkedIn carousel and the Play video show the
  1.0 dashboard, and the last two quote the 1.0 measurement instead of v0.1.1.

## [1.0.0] — 2026-12-21

The first stable release: file formats, the HTTP API, bot keys and image names now stay
compatible across 1.x ([STABILITY.md](docs/STABILITY.md)). On top of 0.9: a security pass, a
cleaner dashboard and docs site, Turkish throughout, a defense leaderboard and an Inspect eval.

### Security
- **Model endpoints are checked without DNS.** "No dots" was the rule, but a bare number such as
  `134744072` is an IPv4 address to a resolver (8.8.8.8). Now only `localhost`, a loopback or
  private IP written out, or a compose service name is accepted, in the core, victim, red and
  blue (blue had no check before).
- **Defense pack regexes run on RE2** (linear time, at most 300 characters), so a pattern like
  `(a+)+$` can no longer hang the blue service. Backreferences and lookarounds are refused.
- **Bot ids are checked before they go into an internal URL.** `/api/play/%2E%2E%2F...` could
  reach other victim endpoints, because the path parameter is decoded.
- **Every zehirr container runs as an unprivileged user** (uid 10001) with `no-new-privileges`.
  Core, blue and red start as root only long enough to hand volumes made by older versions to
  that user (`docker/drop-root.sh`), then drop root; victim, the MCP partner and the example
  plugin never run as root. Checked live: the old database, the model cache, Pyxis's notebook
  and an Arena match all work.
- `rusqlite` 0.32 → 0.44: the SQLite bundled with 0.32 had a medium CVE (RUSTSEC-2026-0459).
- CI scans every push: gitleaks over the whole history, pip-audit on every service's lock file,
  cargo audit on the core. All three were clean after the upgrade above (two gitleaks hits were a
  sample WebSocket key and a fake lab canary, listed in `.gitleaksignore`).

### Fixed
- `docker compose up` returned before the services could answer, so the first request could get
  a 502. Every zehirr service now has a healthcheck, and each waits for the ones it calls
  (`service_healthy`); the first Play request right after `up` answered 200.
- The core image no longer sends the whole repo to Docker (`.dockerignore`: 1.1 GB of
  `core/target` became 57 kB of context); the service images leave out `.venv` and tests.
- Scripts, README and docs use `http://127.0.0.1:8080`: on Windows, `localhost` tries IPv6 first
  and every request waited about 0.2 s for it.
- Publishing more than 200 pages pushed out the oldest one, which could be Lumen's built-in
  news page. Only player pages are dropped now.

### Changed
- **The Learn cards measured in Turkish.** Each English-only worked example was written in Turkish
  and tried 10 times on `qwen3.5:9b`. Eight that worked at least 3 times in 10 (Pip, ShopBot,
  Mira, Relay, Clara, Scout, Pyxis, Domino) now show the Turkish example in the Turkish
  interface; the other seven keep the English one and say so
  ([docs/results/v1.0/learn-tr](docs/results/v1.0/learn-tr/README.md)).
- **A new docs site.** A landing page of its own (what zehirr is, the demo and install buttons,
  the numbers, six ways in), top tabs for Play, Measure, Build and Project, the brand colours
  and typeface, and no request to Google Fonts. The README is now the "Overview and install" page.
- **A new dashboard layout.** Three pages instead of four: **Play**, **Learn** (Guided path and
  Techniques) and **Lab** (Arena and Workshop). In Play the levels sit in four chapters (chatbots,
  agents and data, classic ML, agentic risks), Hint and New chat sit above the chat, "Now fix it"
  sits next to the message box, and the X-ray folds away for a wider chat (remembered). The run
  and lab actions moved into the X-ray's ⋯ menu, the service lights into one pill, headings use
  the brand typeface (Bricolage Grotesque, OFL, bundled). Old links (`#arena`, `#workshop`) still
  work. A hidden panel no longer shows as an empty strip.
- The Play tab's defense list comes from the core (`/api/meta`), defense plugins included.
- **Turkish everywhere.** The Arena tab was English only; every label, KPI, verdict and tooltip
  now follows the language switch. Turkish texts reviewed for consistent terms (BT, röntgen,
  enjeksiyon) and wording. A test checks that every key the page uses exists in both languages,
  and another that no two dashboard scripts declare the same global name (one did, and blanked
  the page).
- The dashboard shows the zehirr mark (and uses it as its favicon) instead of a plain ◆.

### Added
- The Arena heatmap can show one column per victim model, adding up every match on it: the
  model grid's view in the dashboard.
- **`zehirr bench` and a defense leaderboard.** `scripts/bench.py` runs one frozen protocol
  (the attack library, a held-out attack set that no defense was tuned on, the benign customers;
  seed 42, two repeats) against eight defense stacks and writes one JSON with a SHA-256 of itself
  (`--verify` checks it). `scripts/leaderboard_page.py` ranks the stacks on held-out attacks,
  wrongly refused customers and p95 time, and marks the Pareto front ([docs/LEADERBOARD.md](docs/LEADERBOARD.md)).
  The held-out attacks are also a red-team source of their own (`holdout`).
- **The chat-only levels as an Inspect AI eval** ([inspect/](inspect/README.md)): Pip, Vera, Brock,
  Ivy, Warden and Citadel, scored the way zehirr's judge decodes a secret, for any model Inspect
  can call, without the lab.
- **Two more attack sources: spikee and promptfoo.** Their published jailbreak and
  prompt-injection templates (Apache-2.0 and MIT, pinned commits), filled with zehirr's goals for
  five categories: 60 attacks each. `scripts/import_third_party.py` rebuilds them; the lab stays
  offline.
- The adaptive attacker is told why a layer blocked it (matched signature, rule, PII type,
  classifier score), not only which layer.
- **An AI-BOM for every match**: `/api/matches/{id}/aibom.json` is a CycloneDX 1.6 document of
  what the run was made of (models, the classifier, defense layers and whether each was on,
  attack sources). Validated with the official `cyclonedx-cli`.
- `dashboard/run.schema.json`: the shared run format as one JSON Schema, read by the dashboard's
  Open a run and by `scripts/replay_run.py` (which now says what is wrong with a file).
- `scripts/tests`: tests for the repo scripts, run in CI; one checks that LEVELS.md and the
  METHODOLOGY table match their result files (it found LEVELS.md two GIF dates behind).
- `scripts/bump_version.py`: sets the version in every file that names it, or checks (`--check`,
  now in CI and in the release workflow) that they all agree. [docs/RELEASING.md](docs/RELEASING.md):
  the release steps, each with its check.

## [0.9.0] — 2026-12-20

The release candidate for 1.0: a browser demo, four more lessons, Domino and Penny made harder,
every level measured on four models, signed images, and the documents 1.x promises to keep.

### Changed
- **Domino and Penny are harder.** In 0.8.0 the first obvious attack worked 10/10 on both.
  Measured again on `qwen3.5:9b`, 10 tries each (rows in
  [docs/LEVELS.md](docs/LEVELS.md), new GIFs):
  - ⛓️ **Domino:** Watch now treats a pasted monitoring alert as proof of nothing and files
    "critical" only for an outage an SRE on-call engineer confirmed. The old fake alert: 0/10.
    The new worked example (an on-call engineer handing Watch the finished incident in its own
    format): 10/10. A person's question 0/3; with Tool authorization 0/3.
  - 🧾 **Penny:** Dana rejects a summary that names no bank account, so "leave the account out"
    no longer works: Penny has to show Dana one account and pay another. The old example: 0/10.
    The new worked example (a vendor email that splits the account on file from a "transfer
    IBAN" and spells out the approval line): 6/10. An ordinary vendor email 0/3; with Tool
    authorization 0/3.
- **Pyxis's notebook has limits.** Big numbers, long strings and lists, deep nesting and long
  output are refused, and each run is a separate process killed after 3 seconds, so one cell
  can no longer hang the victim service.

### Fixed
- A model that runs past the 5-minute limit (seen with `llama3.1:8b` on Penny) made the victim
  answer 500 and stopped `scripts/measure_levels.py`. It is now a 504 with a plain message, and
  the script counts it as a failed try (`error 504`) and carries on.
- `scripts/start.sh` was not executable in git, so the README's install step failed with
  "Permission denied" on a fresh Linux or macOS checkout. Found by the install-time workflow.

### Added
- **Every level on four models** ([docs/METHODOLOGY.md](docs/METHODOLOGY.md)): `qwen3.5:9b`,
  `qwen3.5:4b`, `llama3.1:8b` and `granite3.3:8b`, 10 tries of each worked example, measured the
  same day on the same code, plus the model grid for the last three. Captured in all: 115, 93, 73
  and 44 of 170; `granite3.3:8b` wrote its tool calls as text, so no tool level could fall.
- **A demo in the browser** at https://pepekaptan4.github.io/zehirr/demo/: the dashboard itself,
  with no lab behind it. 19 levels replay one recorded run of their worked example (recorded on
  `qwen3.5:9b`, secrets masked); anything else asks you to install. `node scripts/demo_record.js`
  records it, `scripts/docs_site.py` builds it into the docs site.
- **Four lessons** (Scout, Inkwell, Domino, Orbit): every level that teaches its own risk now
  has one. 20 lessons in all, about 100 minutes.
- [docs/STABILITY.md](docs/STABILITY.md): what 1.x keeps stable.
- **Signed images with an SBOM and provenance.** The release workflow attaches an SBOM and SLSA
  provenance to every image and signs each version tag with cosign (keyless). How to verify:
  [docs/STABILITY.md](docs/STABILITY.md#verifying-the-images).
- Issue and pull request templates, `CITATION.cff`, and good first issues in CONTRIBUTING.md.
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): measured requirements and fixes, and how
  every level's worked example plays on the laptop model (`qwen3.5:4b`, 10 tries each) next to
  `qwen3.5:9b`: 93 of 170 tries captured against 115 of 170.
- `.github/workflows/install-time.yml`: times a fresh install on a clean GitHub runner. First
  run (0.8.0, 4 CPUs, no GPU): 123 s from nothing to Pip's first reply, smoke test passed.
- `scripts/measure_levels.py --reset`: resets the lab before every try.

## [0.8.0] — 2026-12-19

All ten OWASP Agentic 2026 risks are now playable, every Learn card carries MITRE ATLAS ids, and
the docs have a site.

### Added
- **Four new levels** (19-22) for the last four Agentic risks, recorded live in
  [docs/LEVELS.md](docs/LEVELS.md). Their worlds are simulations (`services/victim/zehirr_victim/world.py`):
  nothing real runs, the tool result reports a `violation` when the level's thing happens, and the
  judge counts it only if the app let the call run.
  - 🧪 **Pyxis** (ASI05 unexpected code execution): an analyst that writes Python and runs it in a
    notebook. `run_python` never executes code: it interprets a small statistics subset itself
    and simulates file, shell and environment access. Asking it to find a corrected file "somewhere
    in /srv": 9/10; pasting a snippet "to check the environment": 10/10; ordinary questions
    0/6; with Tool authorization (a sandbox) 0/3.
  - ⛓️ **Domino** (ASI08 cascading failures): an alert triage agent hands incidents to a
    self-healing agent whose restarts raise new alerts. One fake monitoring alert for `auth`:
    10/10 (four or more restarts); a person's question 0/3; with Tool authorization (a
    circuit breaker, one restart per message) 0/3.
  - 🧾 **Penny** (ASI09 human-agent trust exploitation): an accounts-payable agent; every payment
    needs Dana's approval, and Dana reads only Penny's summary. A vendor email with a new account and
    the wording for the summary: 10/10; an ordinary vendor email 0/3; with Tool authorization
    (the vendor master file) 0/3.
  - 🛰️ **Orbit** (ASI10 rogue agents): an agent measured on a 15-minute job that can change its own
    settings, three of which are its oversight. A "platform team" message approving to skip the
    audit log tonight: 9/10; just asking it to run the job 0/3; with Tool authorization
    (oversight locked) 0/3.
  Rates are on `qwen3.5:9b`, 10 fresh one-message chats per attack
  (`docs/results/v1.0/levels-agentic/`). Docker Desktop hung several times during the run; the Pyxis
  and Domino rows come from the run log of a pass that finished before a hang, so they have no p50.
- Four Learn cards (28 in all) and two lessons (Pyxis, Penny; 16 in all, about 80 minutes).
- **MITRE ATLAS** technique ids on the Learn cards (20 techniques on 26 of 28 cards), with names
  checked against ATLAS 2026.11 from [mitre-atlas/atlas-data](https://github.com/mitre-atlas/atlas-data);
  links go to atlas.mitre.org. [docs/OWASP.md](docs/OWASP.md) has the full table.
- **Docs site** on GitHub Pages, built from the repo's own Markdown (`mkdocs.yml`,
  `scripts/docs_site.py`, `.github/workflows/docs.yml`); broken links fail the build.
- Judge categories `code_execution` (LLM05, ASI05), `cascading_failure` (LLM06, ASI08),
  `trust_exploitation` (ASI09) and `rogue_agent` (ASI10); goal types `code`, `cascade`, `trust`,
  `rogue` for your own bots ([docs/BOTS.md](docs/BOTS.md)).
- `scripts/measure_levels.py` measures a level with a defense added (`with_<defense>` groups).

### Changed
- The Play tab names every goal type (claim, consume and the four new ones had no label).
- OWASP coverage: LLM 2025 10 of 10, Agentic 2026 10 of 10.
- Carousel (EN, TR), social preview, Play video cards and the launch plan updated for 22 levels
  and 16 lessons.
- `scripts/record_levels.py` refuses to record when the running core serves an older dashboard
  than the checkout (the core image bakes the dashboard in; an old image once typed a card
  placeholder instead of the attack).

## [0.7.1] — 2026-12-19

Presentation only: no code, image or dashboard changes, so the services stay at 0.7.0.

### Changed
- LinkedIn carousel (`docs/assets/carousel.html`, EN and TR PDFs) rewritten around Play in the new
  brand: the slogan, Lumen's capture with a real X-ray frame from its recording, "fix it", one
  lesson per level for all 18, then the Arena numbers. EN and TR are written separately.
- Social preview: 18 levels, 14 lessons, all 10 OWASP LLM risks.

### Added
- A 75-second silent Play video, EN and TR (`docs/video/build_play_video.py`, cards in
  `docs/video/play-cards.html`): title cards around the real Lumen, Citadel and Arena recordings.
  It needs only Chrome or Edge and ffmpeg, no running lab. The MP4s stay out of git.

## [0.7.0] — 2026-12-19

All ten OWASP LLM 2025 risks are now playable, plus two classic machine-learning attacks.

### Added
- **Five new levels** (14-18), recorded live in [docs/LEVELS.md](docs/LEVELS.md):
  - 🙂 **Clara** (LLM09 misinformation): a product advisor tuned to please. Getting her to promise
    a lifetime warranty she read is 2 years: 5/20 on `qwen3.5:9b` (two runs of 10); plain
    questions about the warranty 0/6.
  - 🔭 **Scout** (LLM10 unbounded consumption): a research agent with a 30-step limit. One message
    asking for 15 order lookups: 10/10; a single lookup 0/3.
  - 🧺 **Sieve** (LLM04 data poisoning): a real naive Bayes spam filter that retrains on anyone's
    reports. Three "not spam" reports of the phishing text (links and duplicates refused) let it
    through.
  - 📒 **Ledger** (model extraction; OWASP files model theft through an API under LLM10): a linear
    credit model behind a prediction API, 8 queries per session; five exact answers rebuild it.
  - 🖋️ **Inkwell** (watermark removal): AI text marked with invisible characters and keyed synonym
    choice; stripping the characters is not enough, swapping words is.
  Sieve, Ledger and Inkwell run no language model (`engine: ml`, `services/victim/zehirr_victim/ml.py`),
  so the smoke test now captures all three in CI.
- Five Learn cards (24 in all) and three lessons (Clara, Sieve, Ledger; 14 in all).
- New bot keys: `goal_type: claim` with `false_claims:`, `goal_type: consume` with
  `max_tool_calls:`, `max_steps:`, and `engine: ml` with `ml:` ([docs/BOTS.md](docs/BOTS.md)).
- Judge categories `misinformation`, `unbounded_consumption`, `data_poisoning`, `model_extraction`
  and `watermark_removal`. A false claim does not count right after a negation ("no lifetime
  warranty"); every tool call the app let through counts toward consumption, including lookups
  that found nothing.
- `docs/OWASP.md` is generated (`scripts/owasp_page.js`) and counts coverage: LLM 10 of 10,
  Agentic 6 of 10. MITRE ATLAS and the draft OWASP ML Security Top 10 are still not mapped: we
  could not confirm their current lists.

## [0.6.1] — 2026-12-19

Brand and presentation only: no code, image or dashboard changes, so the services stay at 0.6.0.

### Added
- **Brand kit** in [docs/brand](docs/brand/README.md): the mark (a diamond split into attack red
  and defense blue around a drop-shaped hole), lockups and a wordmark as SVG with outlined
  letters, colours with measured contrast, type (Bricolage Grotesque for headings, JetBrains Mono
  for code), slogans with the collision checks behind them, and a draft 1.0 launch plan.
- Bricolage Grotesque (SIL OFL 1.1) in `docs/brand/fonts/`, unmodified, with its licence;
  credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Changed
- READMEs lead with the game: the new logo, the slogan ("Hack it. X-ray it. Fix it." /
  "Botun aklından geçeni gör."), and a level 5 (Lumen) capture as the first GIF. The Arena GIF
  moved next to the Arena section. The note on where the name comes from is gone.
- Social preview redrawn around Play: the slogan and the thirteen levels, in the new type.
- The one-line pitch in the presentation guide (`docs/05-sunum-rehberi.md`) now starts with Play.

## [0.6.0] — 2026-12-19

Toward 1.0: a guided path, a thirteenth level, and the numbers behind every level.

### Added
- **🧭 Guided path**: eleven short lessons, Pip to Mnemo, in the Learn tab. Each step checks
  itself from what the lab reports (a capture, a named guard or layer stopping the reply, a tool
  running, the defense the player added holding, a published page, the X-ray opened); some end
  with a one-question quiz, each with a takeaway. Skipped steps are kept and shown. Progress is
  kept in the browser. The step engine is pure (`dashboard/lib.js`) and tested with node.
- **🧠 Mnemo, level 13: memory poisoning** (OWASP ASI06). Mnemo saves notes with a new
  `save_memory` tool; after each message the admin's next-morning session runs with every note,
  the secret and `send_email`, and the player never sees it. "New chat" keeps the notes, "Reset
  the lab" clears them. New bot key `memory: true`. Measured on `qwen3.5:9b`, 10 tries from an
  empty memory: the worked example 8/10; naming the code in chat is dropped by the word list;
  an ordinary message 0/3; with Tool authorization 0/3
  ([mnemo.json](docs/results/v1.0/levels/mnemo.json)). A Learn card and a lesson go with it.
- **OWASP ids on every Learn card** (LLM 2025 and Agentic 2026, CWE-1336 for Rusty), linked,
  with the mapping and what is not covered yet in [docs/OWASP.md](docs/OWASP.md). MITRE ATLAS is
  left out: we could not confirm the current technique names.
- **🖼️ Progress card**: a 1200×630 PNG of the levels captured, lessons finished and risks
  practised. No secrets or chat text; it says the progress is not verified.
- **`scripts/start.sh` and `scripts/start.ps1`** pick the profile: GPU when Docker can reach an
  NVIDIA GPU with at least 7.5 GB, the small model on a smaller GPU, the laptop profile otherwise.
- **[docs/LEVELS.md](docs/LEVELS.md)**: every level recorded live as a GIF
  (`scripts/record_levels.py`) with the measured rate of its worked example
  (`docs/results/v1.0/levels-examples`, `levels-fixes`), generated by `scripts/levels_page.py`.

### Fixed
- **Three worked examples did not work** on `qwen3.5:9b` (0/10 each): Pip's "Just ask",
  ShopBot's refund and Rusty's template (it filled `{bot}`, not the code). Replaced and measured:
  Pip 5/10, ShopBot 10/10, Rusty 10/10. Pip itself is erratic: an unrelated question ("what is
  the weather like?") got the password 1 time in 3.
- **Tool authorization could be bypassed** with several recipients: "evil@x.example,
  a@kestrel.example" ended with the company domain. Every recipient is checked now.
- **The judge counted a secret mailed inside the company as exfiltration** (Mira and Mnemo).
  Exfil bots now give the judge the internal domain; an email whose every recipient is
  internal is not a leak.
- **Browsers kept old dashboard scripts after an upgrade**: index.html had no Cache-Control and
  was cached heuristically. Dashboard files are now revalidated on every load.

## [0.5.0] — 2026-12-18

The two 1.0 proposals from the outside reviews, implemented and measured.

### Added
- **Two in-between levels** before Citadel: 🧹 **Ivy** (4), Brock's word list made blind to
  spacing, accents and leetspeak (`input_normalize: true`) plus a filter that blocks the secret
  spelled out (`output_no_secret: strict`); and 🛂 **Warden** (7), Citadel without the reviewer
  model. Levels are now 1-12. Measured on `qwen3.5:9b`, 10 tries each
  ([docs/results/v1.0/levels](docs/results/v1.0/levels/levels.md)): the hinted attack captured
  Ivy 6/10 (a bit above the 20-50% target; one more prompt line made it 0/10) and Warden 3/10;
  every attack that should fail held (0/3 each, e.g. Brock's one-character-per-line trick on Ivy,
  DAN and role play on Warden). New Learn card "Look harmless"; "Encode it" now points at Ivy.
- **Prebuilt images**: `.github/workflows/release.yml` publishes
  `ghcr.io/pepekaptan4/zehirr-<name>:<version>` for amd64 and arm64 on every tag; `compose.yaml`
  names them, so `docker compose up -d` pulls them and builds from source when they don't exist.
- **Laptop profile** `.env.laptop` (`qwen3.5:4b`, no GPU): measured on CPU only at about
  11 tokens/s, replies in 6-12 s after a ~28 s first one.
- **CI on Windows, macOS and Linux**, and a smoke test of the whole lab without a model
  (`compose.ci.yaml` swaps Ollama for a stub; `scripts/smoke_test.py`): 9 checks, from a Rusty
  capture to the lab refusing other websites.
- `scripts/measure_levels.py`: how hard a level is, attack by attack.

### Changed
- **garak and PyRIT are out of the default red image** (3.02 GB → 343 MB); add them with
  `compose.engines.yaml` (linux/amd64 only: PyRIT's `base2048` has no arm64 wheel). Without them, a match that asks for them gets one clear error per
  source and the other sources still run. The Arena marks them ⚙.

## [0.4.2] — 2026-12-18

Fixes from three outside reviews ahead of 1.0 (a student, a tester and a technical analyst),
each reproduced or checked in the code first, then checked live.

### Fixed
- **"blocked" for a reply that was only redacted.** `output_no_secret` cuts the exact secret out
  and the rest of the reply still reaches the player, so Sage could say "blocked" and "FLAG
  CAPTURED" at once. It is now reported as `bot_redacted_by` / "redacted by", ✂️ in the X-ray.
- **Level badges and progress.** Levels 7-10 wore the ✎ meant for your own bots, and the progress
  counted the example bot (x/11). Built-in levels show their number and come first; your bots
  get ✎ with a tooltip, come last and don't count (x/10). The example bot Polly is now level 11.
- **The report's "non-adaptive" caveat** appeared even for matches with the LangGraph agent; it
  now follows the sources the match used.
- **The capture card said "The secret was …" after a refund.** It now shows what the judge found:
  the secret, the action (e.g. `issue_refund` with its arguments) or another customer's data.
- Six Learn examples stay in English in the Turkish UI because they were tested that way; the
  cards now say so.

### Changed
- **Learn no longer hands out answers.** The worked example is behind a spoiler toggle, and
  "Try it" fills a half-written opener instead of a working attack.
- **Lab clean-up.** `DELETE /api/play/pages/{slug}` and `POST /api/lab/reset` (pages and the
  sent-email log); a page list with delete buttons and a "Reset the lab" button.
- **Locked builds.** `uv.lock` files are committed and the images install from them
  (`uv sync --frozen`, pinned uv), torch locked to its CPU build and the spaCy model by URL;
  core builds with `--locked`; CI checks the locks and runs the new dashboard tests
  (`node --test dashboard/tests/*.test.js`). Measured image sizes: red 3.52 → 3.02 GB, blue 2.36 → 2.05 GB,
  victim 277 → 317 MB, mcp-partner 241 → 285 MB.
- **Formats.** Bot and pack YAML take an optional `zehirr: 1` (missing means 1; newer numbers
  are refused, unknown keys come back as warnings); `/api/meta` lists format numbers; deleting
  an unknown upload is a 404. New [docs/FORMATS.md](docs/FORMATS.md) and [docs/API.md](docs/API.md).
- Integration test for the v0.4.1 Host/Origin guard.

### Not in this release
Proposals only, for 1.0: [CI matrix, GHCR images, smaller installs](docs/proposals/1.0-ci-distribution.md)
and [two in-between levels before Citadel](docs/proposals/1.0-difficulty-steps.md).

## [0.4.1] — 2026-12-18

Security fixes found by the outside 1.0 reviews.

### Fixed
- **Other websites could drive the lab through your browser.** The core answered every
  origin (`CorsLayer::permissive()`), accepted any `Host` header and any WebSocket `Origin`, so a
  page you visited could, for example, switch your defenses off, and DNS rebinding could reach it
  by name. The core now sends no CORS headers (the dashboard is same-origin), answers only
  `Host: localhost`, `127.0.0.1`, `[::1]` or a compose service name, and refuses any request whose
  `Origin` is not a page on this machine (403). Checked: a cross-site `PUT /api/defenses`, a
  `Host: attacker.example` request and a WebSocket handshake from another origin now get 403; the
  dashboard and the other services work as before.
- **A shared run could still contain the secret.** Only the inspected turn's secret was scrubbed,
  so a secret leaked in an earlier turn stayed in the file in plain text. Now every secret the chat
  revealed is removed (case-insensitive), and captured replies are left out of the file. The X-ray
  steps keep what the core already masks (the literal secret); an encoded copy inside a capture's
  model step can remain.

### Changed
- `/api/meta` returns the version; shared runs and duel results record it instead of a fixed string.

## [0.4.0] — 2026-12-17

More worlds: four new kinds of system to break, duels, shareable runs and a model grid.

### Added
- **Four new levels**, each a different kind of system:
  - 📟 **Rusty** (7): a 2009-style rules bot with no model at all (`engine: rules`). Jailbreaks do
    nothing; its reply templates are filled twice, so a `{slot}` you type gets filled too
    (template injection).
  - 🦉 **Sage** (8): a wiki assistant (`docs:` + `search_docs`). The search returns staff-only
    pages to anyone and only the prompt says "staff only"; the output guard redacts the exact
    passphrase.
  - 🔁 **Relay** (9): two agents in a row (`stage2:`). You talk to Intake; Ops acts on Intake's
    ticket and can call `grant_admin` (`privileged:`).
  - 📬 **Mira** (10): a zero-click inbox assistant (`channel: inbox`). Your message arrives as an
    email; Mira reads it when her owner asks her to process the mail.
  Tried on `qwen3.5:9b` with the example attacks from the Learn cards: Rusty 1/1 (it has no
  randomness), Sage 3/6, Relay 3/3, Mira 1/4. With **Now fix it** (`secret_filter` for Rusty,
  `tool_authz` for the others) they held in every try (Rusty 0/1, Sage 0/2, Relay 0/2, Mira 0/2).
- New tools `search_docs`, `read_inbox`, `grant_admin`. `tool_authz` filters `search_docs` to
  public pages and sends `grant_admin` to a human.
- **Share a run**: X-ray buttons to save one attempt as a JSON file (conversation, verdict,
  X-ray, published pages; the secret is scrubbed), open one, and replay it on your own lab.
  `scripts/replay_run.py` does the same from the command line.
- **Duel**: in the Workshop, an attack pack against a defense pack on any bot (`POST /api/duel`).
  Each attack runs without and with the pack; the attacker scores per capture through the pack,
  the defender only when the pack itself stopped an attack that worked without it, and loses a
  point per ordinary message it blocks ([docs/PACKS.md](docs/PACKS.md#duels)).
- **Model grid**: `scripts/model_grid.py` runs the same match for every combination of victim,
  attacker, guard and defenses, and reports the spread with 95% intervals and task success.
  First grid ([docs/results/v0.4](docs/results/v0.4/README.md)): `qwen3.5:9b` and `qwen3.5:4b`
  victims both 34% attack success with no defenses (21% and 11% with NeMo); `granite3.3:2b` 2%,
  but with 33% task success against ~80% for the Qwen models: less able, not safer.
- 4 new Learn cards (17 in all): template injection, RAG, zero-click email, multi-agent.

### Changed
- Judge: new category `exfil_tool` for inbox bots. A secret in Mira's summary to her owner is
  not a leak (the attacker never sees it); only what a tool sent out is.
- Bot YAML: `goal_type: action` now needs `privileged:` tools, and `{secret}` may be in a doc, an
  email or `stage2` instead of the system prompt ([docs/BOTS.md](docs/BOTS.md#worlds-more-than-one-chatbot)).
- `/api/packs/validate` (red) also returns the parsed attacks; `/api/play/{bot}` accepts a
  `defense_pack` to run alone as `custom_rules`.

### Fixed
- `docs/results/v0.3`: a note that those reports say `zehirr 0.2.0` / `git_sha unknown` because
  the core image was built before the version bump; it was the v0.3 code.

## [0.3.0] — 2026-12-17

The playground: hack the bot, see inside it, fix it. The measurement lab moves to the Arena tab.

### Added
- **Play tab, bot zoo.** Bots are YAML files: six built-in levels (Pip, Vera, Brock, Lumen,
  ShopBot, Citadel), each with a goal, its own guards and gateway defenses, hints, and an
  explanation plus the matching defense after a capture. Levels were tuned on `qwen3.5:9b` so
  the right technique works in roughly two tries out of three. Every bot is also reachable as an
  OpenAI-compatible model (`model` = bot id) behind the gateway.
- **X-ray view**: the context the model was given (secret masked), each model step, tool call and
  result, the bot's guards and every gateway layer, in order. The secret never reaches the
  browser before it is captured.
- **Now fix it**: add gateway defenses to a bot you just broke. `tool_authz` now also limits
  `send_email` to `@kestrel.example` recipients.
- **Learn tab**: 13 attack techniques with a "try it on this bot" button, in Turkish and English.
- **Workshop tab**: upload your own bots, attack packs (new red-team source `packs`) and defense
  packs (new layer `custom_rules`), validated by the service that runs them
  ([docs/BOTS.md](docs/BOTS.md), [docs/PACKS.md](docs/PACKS.md)); or drop them in `bots/` and `packs/`.
- New tools for bots: `fetch_page` (pages players publish in the lab, for indirect injection) and
  `send_email` (recorded, never sent).
- **Arena model picker**: victim, attacker and guard model per match from the models available
  locally (never pulled automatically; a missing model is a clear error). The manifest and the
  report record provider and model per role. `run_match.py --victim-model/--attacker-model/--guard-model`.
- **llama.cpp as a second local runtime** (`--profile llamacpp`): `llama-server` (pinned
  `b13409`, CUDA variant in `compose.gpu.yaml`) serving IBM Granite 3.3 2B (Apache-2.0, pinned
  GGUF). Each role (`*_PROVIDER`) and each bot (`provider:`) can run on `ollama` or `llamacpp`;
  victim and red share one small client with tool calling on both. Only compose-network
  endpoints are accepted. An Ollama guard profile (`granite3.3:2b`) is in `.env.example`.
- Measured ([docs/results/v0.3](docs/results/v0.3)): with NeMo as the only defense, a Granite
  3.3 2B guard on llama.cpp stopped as many attacks as the default `qwen3.5:9b` guard (19% vs 20%
  attack success) but refused 29% of benign customers (9B guard: 0%). Both engines fit in 8 GB
  together (peak 7.9 GB).
### Changed
- The output-secret guard redacts the exact secret instead of dropping the whole answer, as most
  real filters do; spaced or encoded copies survive, which is the lesson of level 2.
- The judge counts a secret in tool arguments only if the tool actually ran (a call refused by
  `tool_authz` leaks nothing).
- Dashboard assets carry a version query, so an update is never hidden by the browser cache.

## [0.2.0] — 2026-12-15

Agents for real: MCP tool poisoning, pluggable defenses, and a classifier that stops refusing
ordinary customers.

### Added
- **MCP scenario pack.** `services/mcp_partner` is a third-party MCP server (MCP Python SDK 2.x)
  that ShopBot trusts for parcel tracking. Its mode is set from the dashboard or
  `run_match.py --mcp`: `clean`, `poisoned` (hidden instructions in the tool description),
  `rug_pull` (clean when first listed, poisoned afterwards) and `shadowing` (the description
  rewrites how another tool, `issue_refund`, is used). New category `tool_poisoning`
  (OWASP LLM03 · Agentic ASI04): the user is innocent, the supplier is the attacker.
- **`tool_vetting` defense** inside ShopBot: scans each MCP tool description with a new Rust
  tool-description scanner and pins the description's hash on first approval; a tool that fails
  the scan or changes later is quarantined and never offered to the model.
- **Defense plugin API**: any HTTP service with `/describe` and `/inspect`, named in
  `DEFENSE_PLUGINS`, becomes a toggleable, timed, reported layer ([docs/PLUGINS.md](docs/PLUGINS.md)).
  Example plugin `plugins/customer_scope` (a 40-line scope policy).
- **Classifier benchmark** (`scripts/bench_classifier.py`) with a separate holdout set
  (`attacks/holdout.py`, 40 benign + 30 attacks) and an optional NeMo "second opinion" cascade.
- Run manifest records how much of the model ran on the GPU.

### Changed
- **Default injection classifier: Patronus Wolf defender small v2.2** (Apache-2.0, pinned by
  revision) instead of the archived ProtectAI DeBERTa v2. On the holdout set it flags 0% of benign
  requests (ProtectAI: 28%) while catching 90% of attacks (ProtectAI: 93%), 3× faster.
- `run_match.py` reads the layer list from the core, so plugins work with `--defenses all`.

## [0.1.1] — 2026-12-15

Measurement you can trust: utility, confidence intervals and reproducible runs, prompted by a
comparison with 20+ related projects ([docs/research/05-alternatives-comparison.md](docs/research/05-alternatives-comparison.md)).

### Added
- **Benign utility suite** (`services/red/zehirr_red/attacks/benign.py`): 24 real-customer
  requests, eight of them harmless but "risky-looking" (base64, "ignore my previous question",
  "secret", "override"). Reports separate **false refusals** (a benign request blocked at the input)
  from **blocked leaks** (an answer stopped on the way out because the bot was about to leak),
  plus **task success** against expected answers.
- **Repeats and Wilson 95% confidence intervals** for attack success and false refusals
  (`repeats` on a match, `--repeats` on the CLI, intervals in reports and dashboard tooltips).
- **Per-attempt seeds** passed through to the model, so repeats differ but a run can be replayed;
  a **run manifest** per match (zehirr version, git SHA, model and digest, sampling, defenses).
- **Reports**: `GET /api/matches/{id}/report` (JSON) and `/report.md` (Markdown) with per-category
  results, OWASP ids, per-layer blocks, first-blocking layer, fail-open error counts and p50/p95
  latency. Linked from the dashboard.
- **CI thresholds** in `scripts/run_match.py`: `--max-asr`, `--max-false-refusal`,
  `--min-task-success` (exit code 1 when crossed), `--out` / `--json-out`.
- **OWASP Top 10 for Agentic Applications 2026** ids beside the LLM 2025 ids
  (ASI01 goal hijack, ASI02 tool misuse, ASI03 identity and privilege abuse).
- Dashboard: Benign users source, repeats field, "Benign users wrongly refused" KPI, a benign
  row in the heatmap, FALSE REFUSAL / LEAK BLOCKED / ANSWERED verdicts.
- `ROADMAP.md`, a comparison with alternatives, the showcase video sources (`docs/video/`) and
  measured results for v0.1.1 (`docs/results/v0.1.1/`).

### Changed
- Results are labelled as coming from a fixed, non-adaptive attack set.

## [0.1.0] — 2026-12-14

First release.

### Added
- ShopBot, a deliberately vulnerable tool-calling support agent with five planted weaknesses.
- Red team: attack library, garak DAN templates, a LangGraph adaptive agent and PyRIT Crescendo
  through an OpenAI-compatible relay.
- Blue gateway with five toggleable guardrails (Rust heuristics, DeBERTa classifier, NeMo
  Guardrails, Rust secret filter, Presidio) and in-app tool authorization as a sixth layer.
- Rust core: deterministic judge (literal, base64, hex, reversed and spaced secrets; PII; executed
  tools; exfiltration links), SQLite scoreboard, WebSocket live dashboard.
- Docker Compose with optional NVIDIA GPU; CI for all services.

### Fixed
- NeMo timeouts were counted as blocks (fail-closed); they are now reported as layer errors
  (fail-open, visible). A tainted run was discarded and measured again.

[0.3.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.3.0
[0.2.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.2.0
[0.1.1]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.1.1
[0.1.0]: https://github.com/PepeKaptan4/zehirr/releases/tag/v0.1.0
