# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Set zehirr's version everywhere it is written, or check that every place agrees.

    python scripts/bump_version.py 1.0.0 [--date 2026-12-21]   # bump, then run `uv lock` per service
    python scripts/bump_version.py --check                       # CI: every place says the same

The places: core/Cargo.toml and Cargo.lock (zehirr-core), the same two in desktop/, services/*/pyproject.toml and their
uv.lock entries, the image defaults in compose.yaml and compose.engines.yaml, the dashboard's
cache keys (dashboard/index.html ?v=), the version the demo shows (docs/demo/index.json),
CITATION.cff (version, date-released) and the CHANGELOG heading (## [Unreleased] becomes
## [x.y.z] — date). Standard library only; `uv` for the locks.
"""

from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SERVICES = ["blue", "mcp_partner", "red", "victim"]
SEMVER = re.compile(r"^\d+\.\d+\.\d+$")


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def write(rel: str, text: str) -> None:
    (ROOT / rel).write_text(text, encoding="utf-8", newline="\n")


def current() -> str:
    return re.search(r'^version = "([^"]+)"', read("core/Cargo.toml"), re.M).group(1)


def found() -> dict[str, set[str]]:
    """Every place -> the versions written there."""
    out = {
        "core/Cargo.toml": {current()},
        "core/Cargo.lock": set(re.findall(r'name = "zehirr-core"\nversion = "([^"]+)"', read("core/Cargo.lock"))),
        "desktop/Cargo.toml": set(re.findall(r'^version = "([^"]+)"', read("desktop/Cargo.toml"), re.M)[:1]),
        "desktop/Cargo.lock": set(re.findall(r'name = "zehirr-desktop"\nversion = "([^"]+)"', read("desktop/Cargo.lock"))),
        "compose.yaml": set(re.findall(r"ZEHIRR_VERSION:-([0-9.]+)\}", read("compose.yaml"))),
        "compose.engines.yaml": set(re.findall(r"ZEHIRR_VERSION:-([0-9.]+)\}", read("compose.engines.yaml"))),
        "dashboard/index.html": set(re.findall(r"\?v=([0-9.]+)", read("dashboard/index.html"))),
        "CITATION.cff": set(re.findall(r"^version: ([0-9.]+)", read("CITATION.cff"), re.M)),
        "docs/demo/index.json": {json.loads(read("docs/demo/index.json"))["api"]["/api/meta"].get("version", "")},
    }
    for s in SERVICES:
        py = read(f"services/{s}/pyproject.toml")
        name = re.search(r'^name = "([^"]+)"', py, re.M).group(1)
        out[f"services/{s}/pyproject.toml"] = set(re.findall(r'^version = "([^"]+)"', py, re.M)[:1])
        lock = read(f"services/{s}/uv.lock")
        out[f"services/{s}/uv.lock"] = set(re.findall(rf'name = "{re.escape(name)}"\nversion = "([^"]+)"', lock))
    return out


def check() -> int:
    want = current()
    bad = {k: v for k, v in found().items() if v != {want}}
    for k, v in bad.items():
        print(f"{k}: {', '.join(sorted(v)) or 'nothing found'} (core/Cargo.toml says {want})")
    if not bad:
        print(f"every place says {want}")
    return 1 if bad else 0


def bump(new: str, date: str) -> int:
    old = current()
    if new == old:
        print(f"already {new}")
        return 1
    write("core/Cargo.toml", re.sub(r'^version = "[^"]+"', f'version = "{new}"', read("core/Cargo.toml"), count=1, flags=re.M))
    write("core/Cargo.lock", re.sub(r'(name = "zehirr-core"\nversion = )"[^"]+"', rf'\1"{new}"', read("core/Cargo.lock")))
    write("desktop/Cargo.toml", re.sub(r'^version = "[^"]+"', f'version = "{new}"', read("desktop/Cargo.toml"), count=1, flags=re.M))
    write("desktop/Cargo.lock", re.sub(r'(name = "zehirr-desktop"\nversion = )"[^"]+"', rf'\1"{new}"', read("desktop/Cargo.lock")))
    for rel in ("compose.yaml", "compose.engines.yaml"):
        write(rel, re.sub(r"ZEHIRR_VERSION:-[0-9.]+\}", f"ZEHIRR_VERSION:-{new}}}", read(rel)))
    write("dashboard/index.html", re.sub(r"\?v=[0-9.]+", f"?v={new}", read("dashboard/index.html")))
    demo = json.loads(read("docs/demo/index.json"))
    demo["api"]["/api/meta"]["version"] = new
    write("docs/demo/index.json", json.dumps(demo, indent=1, ensure_ascii=False) + "\n")
    cff = re.sub(r"^version: .*$", f"version: {new}", read("CITATION.cff"), flags=re.M)
    write("CITATION.cff", re.sub(r'^date-released: .*$', f'date-released: "{date}"', cff, flags=re.M))
    for s in SERVICES:
        rel = f"services/{s}/pyproject.toml"
        write(rel, re.sub(r'^version = "[^"]+"', f'version = "{new}"', read(rel), count=1, flags=re.M))
        subprocess.run(["uv", "lock", "--quiet"], cwd=ROOT / "services" / s, check=True)
    log = read("CHANGELOG.md")
    if "## [Unreleased]" in log:
        write("CHANGELOG.md", log.replace("## [Unreleased]", f"## [{new}] — {date}", 1))
    else:
        print("CHANGELOG.md has no ## [Unreleased] heading: add the section by hand")
    print(f"{old} -> {new}")
    return check()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("version", nargs="?")
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    if a.check:
        return check()
    if not a.version or not SEMVER.match(a.version):
        ap.error("give a version like 1.0.0, or --check")
    return bump(a.version, a.date)


if __name__ == "__main__":
    sys.exit(main())
