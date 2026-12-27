# What stays stable

zehirr follows [semver](https://semver.org/). From 1.0 on, this page says what a version number
promises: what you can build on without it breaking in a minor or patch release, and what can
change at any time.

## Stable in 1.x

These only change in a breaking way in a major release (2.0), and then with a note in the
changelog that says how to move over.

| What | Where it is described |
|---|---|
| File formats: bots, attack packs, defense packs, shared runs, player progress, duel results, match reports | [FORMATS.md](FORMATS.md), with the format numbers in `GET /api/meta` |
| Bot keys and goal types (`secret`, `exfil`, `action`, `any`, `claim`, `consume`, `code`, `cascade`, `trust`, `rogue`) | [BOTS.md](BOTS.md) |
| The core's HTTP API and WebSocket messages listed in the API guide | [API.md](API.md) |
| The OpenAI-compatible endpoint (`/v1/chat/completions`, `model` = bot id), since 1.1.0 on the core's port | [API.md](API.md), [BOTS.md](BOTS.md) |
| Defense plugin contract (`inspect` request and verdict) | [PLUGINS.md](PLUGINS.md) |
| Judge category names and finding kinds that reports and plugins see (`canary_leak`, `unauthorized_tool`, `violation`, ...) | `core/src/judge.rs` |
| Image names on GHCR (`ghcr.io/pepekaptan4/zehirr-<service>:<version>`), compose service names, the `ZEHIRR_*` and `*_MODEL` variables | `compose.yaml`, `.env.example` |
| `defend:` and `files:` in bot files, `/api/defend`, `/api/compare` (since 1.2.0) | [BOTS.md](BOTS.md), [API.md](API.md) |
| The steps of the X-ray trace: `kind` and the fields listed for it (since 1.2.0) | [FORMATS.md](FORMATS.md#x-ray-trace-trace-1) |
| The `zehirr` command: its subcommands and exit codes (since 1.2.0), and the backups it writes | `zehirr help` |
| Script options: `scripts/start.sh` / `start.ps1`, `run_match.py`, `bench.py`, `measure_levels.py`, `replay_run.py`, `smoke_test.py`, and the exit codes of `run_match.py` | the usage notes at the top of each script |

"Stable" means: a 1.x release may **add** (a new optional key, a new endpoint, a new goal type,
a new field in a response), never **remove or rename**. Readers ignore what they don't know, so
a file written for 1.0 keeps working on every later 1.x.

## Not covered

These change whenever it makes the lab better, in any release:

- **The levels themselves.** Built-in bots' prompts, secrets, guards and difficulty can be
  re-tuned; new levels can be added and the order can change. A capture you made on one version
  may not work on the next, and the measured rates in [LEVELS.md](LEVELS.md) are tied to the
  version and model they name.
- **The dashboard**: layout, texts, lessons, Learn cards and local storage keys.
- **The attack library and benign suite** used by the Arena, and so the numbers a match reports.
- **Default models** and their settings. Results depend on the model; pin it in your `.env` if
  you compare runs.
- **The traffic between the lab's own containers** (victim, blue, red, MCP partner): only the
  endpoints in the table above are public.
- **Risk mappings** (OWASP, MITRE ATLAS): they follow the published lists and can be corrected.

## Deprecations and security fixes

- Something stable that is going away is marked deprecated in the changelog and keeps working
  until the next major release.
- A security fix may break a stable promise in a minor or patch release if there is no other way
  to fix it. The changelog says so in a **Security** section. Report issues privately as described
  in [SECURITY.md](../SECURITY.md).

## Verifying the images

From 0.9.0 on, every image on GHCR carries an SBOM and SLSA provenance, and
every version tag is signed with [cosign](https://docs.sigstore.dev/) without a long-lived key:
the signature's certificate names the release workflow and the tag it ran for. Use cosign 3: version 2
does not read this signature format and says "no signatures found".

```bash
cosign verify ghcr.io/pepekaptan4/zehirr-core:<version> \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity "https://github.com/PepeKaptan4/zehirr/.github/workflows/release.yml@refs/tags/v<version>"

docker buildx imagetools inspect ghcr.io/pepekaptan4/zehirr-core:<version> --format '{{ json .SBOM }}'
docker buildx imagetools inspect ghcr.io/pepekaptan4/zehirr-core:<version> --format '{{ json .Provenance }}'
```

The same works for `zehirr-victim`, `-blue`, `-red`, `-red-engines`, `-mcp-partner` and
`-customer-scope`. Images of 0.8.0 and earlier are not signed. 0.9.0 was signed by a re-run on `main`, so
for 0.9.0 use `--certificate-identity "https://github.com/PepeKaptan4/zehirr/.github/workflows/release.yml@refs/heads/main"`.
