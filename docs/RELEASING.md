# Releasing zehirr

The steps for a release, in order. Each one says how to check that it worked. Releases come from
`main`; a tag `vX.Y.Z` builds, signs and publishes the images.

## 1. Before the bump

- [ ] `main` is green: `ci` and `docs` workflows on the last commit.
- [ ] Every change a player or user would notice is in `CHANGELOG.md` under `## [Unreleased]`,
      with an opening sentence that says what the release is about.
- [ ] Any number in the README, the docs or the release notes was measured, and the file it came
      from is in `docs/results/`. Re-measure if a level, a bot or the judge changed since.

## 2. Bump

```bash
python scripts/bump_version.py X.Y.Z --date YYYY-MM-DD
```

It writes the version into `core/Cargo.toml` and `Cargo.lock`, the same two in `desktop/`, every service's `pyproject.toml`
and `uv.lock`, the image defaults in `compose.yaml` and `compose.engines.yaml`, the dashboard's
cache keys, the version the demo shows, `CITATION.cff`, and turns `## [Unreleased]` into
`## [X.Y.Z] — date`. It ends with the same check CI runs (`--check`): every file names the same
version.

- [ ] Rebuild and smoke-test locally:
      `docker compose -f compose.yaml -f compose.gpu.yaml up -d --build` then
      `python scripts/smoke_test.py --version X.Y.Z`.
- [ ] Commit (`vX.Y.Z: <one line>`), push, wait for `ci` and `docs` to pass.

## 3. Tag

```bash
git tag -a vX.Y.Z -m "zehirr vX.Y.Z" && git push origin vX.Y.Z
```

The `release images` workflow checks the tag against the files, builds every image for amd64 and
arm64 (`red-engines`: amd64 only), adds an SBOM and provenance, tags `X.Y.Z` and `latest`, and
signs each tag with cosign.

It first waits until `ci` has passed on the tagged commit, and it only runs on a tag: a run on
`main` could replace released images with other code.

- [ ] The workflow passed. If a job failed for a passing reason (network, a busy runner), use
      **Re-run failed jobs**. If the workflow itself is broken, fix it on `main` and release the
      next patch version. Do not move the tag.
- [ ] Anyone can pull: `docker pull ghcr.io/pepekaptan4/zehirr-core:X.Y.Z` while logged out.
- [ ] The signature verifies (command in [STABILITY.md](STABILITY.md#verifying-the-images)).

The same tag starts the `desktop` workflow. It builds the Windows installer, the `.deb` and the AppImage, installs and opens each of them on
a clean runner, and puts them with `SHA256SUMS` into a **draft** release.

- [ ] The draft has `zehirr-setup.exe`, `zehirr.deb`, `zehirr.AppImage` and `SHA256SUMS`. Their names carry no version: the README links to
      `releases/latest/download/...`, which only works while every release has them.
- [ ] Install the draft's `zehirr-setup.exe` on a real Windows with Docker Desktop and open it once. The runners have no Docker
      Desktop, so they only see the window that asks for it.

## 4. Publish the release

- [ ] Publish the draft that the workflow made (`gh release edit vX.Y.Z --draft=false --latest --notes-file ...`), not a new one: the files are in it.
- [ ] Release notes: the CHANGELOG section, with links to `blob/vX.Y.Z/...`, the demo link at
      the top, and the install and verify commands at the bottom. Mark it as the latest release.
- [ ] Publishing starts the `install time` workflow (a fresh install on a clean runner). When it
      passes, put its table from the `install-time` artifact into
      [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
- [ ] The docs site and the demo show the new version
      (https://pepekaptan4.github.io/zehirr/demo/ → the version in `/api/meta`).

## 5. If the dashboard or the bots changed

- [ ] Re-record the demo on the default model: `node scripts/demo_record.js` (needs the lab
      running), then rebuild the site.
- [ ] Re-record the level GIFs that changed: `scripts/record_levels.py --only <ids>`, then
      `python scripts/levels_page.py`.
- [ ] Social preview and carousel, if their counts changed: `scripts/render_assets.ps1`, then
      upload `docs/assets/social-preview.png` under Settings → General → Social preview.
