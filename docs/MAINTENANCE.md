# What is maintained, and what isn't

zehirr is written and looked after by one student, in spare time. This page says what you can count
on, so that nobody has to guess. What stays compatible between versions is in
[STABILITY.md](STABILITY.md).

## Looked after

| What | How |
|---|---|
| The newest 1.x version | Bugs and security problems are fixed here. Older versions get no fixes of their own: `zehirr update` brings you to the newest one, and 1.x keeps your files working. |
| Linux and Windows, amd64 | Every change runs the tests on both; the whole lab starts in CI on Linux. |
| The default model, `qwen3.5:9b`, and the laptop profile's `qwen3.5:4b` | Every level is measured on them ([LEVELS.md](LEVELS.md), [TROUBLESHOOTING.md](TROUBLESHOOTING.md)). |
| English and Turkish | A test checks that both have every text. |
| Dependencies | Dependabot proposes updates once a month, security updates at once; CI scans every push. |

## Works, but with less care

- **macOS and arm64.** The images are built for arm64, but nobody tests the lab on a Mac before a
  release. Reports are welcome.
- **Other models.** You can pick any local one. The levels were not tuned for them, and some can't
  call tools at all.
- **garak and PyRIT** (the optional engines image). They follow their own release rhythm; when one
  breaks, the lab goes on without it.
- **llama.cpp** as a second engine.

## Not planned

- A hosted version, accounts, telemetry or an online ranking.
- Opening the lab to a network. The API has no login and was not written for it.
- Levels for the sake of the number. New ones have to teach something the 22 don't.
- A judge that is itself a language model.

## If you need something

- A bug: open an issue with what `zehirr doctor` prints. There is no promised response time.
- A security problem in the lab itself: [SECURITY.md](../SECURITY.md).
- You want to help: [CONTRIBUTING.md](../CONTRIBUTING.md) has small first tasks. A second maintainer
  would be very welcome.
