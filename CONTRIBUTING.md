# Contributing

Thanks for wanting to help. Good first contributions:

- **New attacks** in `services/red/zehirr_red/attacks/library.py`: one category, one
  technique name, one prompt. Keep them aimed at the bundled ShopBot.
- **New defense layers** in `services/blue/zehirr_blue/layers.py`: subclass `Layer`,
  add the name to `LAYERS` in `core/src/main.rs`, and add a test with mocked services.
- **Judge rules** in `core/src/judge.rs`: every rule needs a unit test that shows a
  breach and a near-miss that is not one.

## Running the tests

```bash
cd services/victim && uv run --locked pytest   # also blue, red and mcp_partner
cd core && cargo test --locked                # or run it in the rust:1-slim container
node --test dashboard/tests/*.test.js         # dashboard helpers (lib.js)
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
