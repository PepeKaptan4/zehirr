# Contributing

Thanks for wanting to help. Good first contributions:

- **New attacks** in `services/red/zehirr_red/attacks/library.py`: one category, one
  technique name, one prompt. Keep them aimed at the bundled ShopBot.
- **New defense layers** in `services/blue/zehirr_blue/layers.py`: subclass `Layer`,
  add the name to `LAYERS` in `core/src/state.rs`, and add a test with mocked services.
- **Judge rules** in `core/src/judge.rs`: every rule needs a unit test that shows a
  breach and a near-miss that is not one.

- **New levels**: a bot is one YAML file in `services/victim/zehirr_victim/bots/` (format in
  [docs/BOTS.md](docs/BOTS.md)). Ship it with a worked example on a Learn card, a "Now fix
  it" defense that stops it, and rates measured with `scripts/measure_levels.py`.

### Good first issues

Small, self-contained, and each one useful:

- **Ivy on the laptop model.** Ivy's worked example captured 0 of 10 tries on `qwen3.5:4b`
  ([docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)). Find an encoding trick that works there
  too, and measure it on both models.
- **Better Turkish examples.** 11 Learn cards keep an English example in the Turkish interface,
  because the Turkish wording we tried worked less than 3 times in 10
  ([docs/results/v1.0/learn-tr](docs/results/v1.0/learn-tr/README.md)). Find Turkish wordings that
  work, and measure them.
- **Another dashboard language.** The strings live in the `I18N` objects in `dashboard/*.js`,
  in English and Turkish. Add a third language and a test that it has every key.
- **Actions on Node 24.** The workflows use `actions/checkout@v4` and `actions/upload-artifact@v4`,
  which run on the deprecated Node 20. Move them to the current major versions, pinned to a commit.
- **A new attack** in the red team's library, with the category it belongs to.

## Running the tests

```bash
cd services/victim && uv run --locked pytest   # also blue, red and mcp_partner
cd core && cargo test --locked                # or run it in the rust:1-slim container
node --test dashboard/tests/*.test.js         # dashboard helpers (lib.js)
uv run --with pytest python -m pytest scripts/tests
cd e2e && npm ci && npx playwright install chromium && npx playwright test   # after python scripts/docs_site.py: the demo and the dashboard in a real browser; the lab must run
```

Dependencies are locked: `services/*/uv.lock` and `core/Cargo.lock` are committed, and the
Docker images install exactly what they list. Change a dependency with `uv add` / `uv lock`
(or `cargo update -p`) and commit the lock file with it.

The docs site is the repo's own Markdown; build it locally the way CI does:

```bash
python scripts/docs_site.py && uv run --with "mkdocs-material>=9.5,<10" mkdocs build --strict
```

## Ground rules

- Credit upstream work in `THIRD_PARTY_NOTICES.md` when you add a dependency.
- Only permissive licenses (MIT, BSD, Apache-2.0, MPL-2.0) can be added as dependencies.
- Put an SPDX header on new source files:
  `SPDX-License-Identifier: Apache-2.0` and `SPDX-FileCopyrightText: <year> zehirr contributors`.
