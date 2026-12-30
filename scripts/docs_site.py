# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Assemble the docs site's sources from the repo's own Markdown, then build it with MkDocs.

The site has almost no text of its own: every page is a file that already lives in the repo, so
the README and the site never drift apart. The one exception is the landing page
(docs/site/home.md), which only points into the other pages. Links between pages that are on the site stay on the
site; images are copied next to them; every other repo link points at GitHub.

    python scripts/docs_site.py                 # writes build/site-docs/
    uv run --with "mkdocs-material>=9.5,<10" mkdocs build --strict   # writes build/site/
"""

from __future__ import annotations

import posixpath
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build" / "site-docs"
REPO = "https://github.com/PepeKaptan4/zehirr"
# Repo file -> page on the site. The nav in mkdocs.yml uses the right-hand names.
PAGES = {
    "docs/site/home.md": "index.md",   # the landing page, the site's only page of its own
    "README.md": "overview.md",
    "README.tr.md": "tr.md",
    "docs/TROUBLESHOOTING.md": "troubleshooting.md",
    "docs/LEVELS.md": "levels.md",
    "docs/METHODOLOGY.md": "methodology.md",
    "docs/BENCHMARK.md": "benchmark.md",
    "docs/LEADERBOARD.md": "leaderboard.md",
    "docs/OWASP.md": "risks.md",
    "docs/BOTS.md": "bots.md",
    "docs/PACKS.md": "packs.md",
    "docs/PLUGINS.md": "plugins.md",
    "docs/FORMATS.md": "formats.md",
    "docs/API.md": "api.md",
    "docs/STABILITY.md": "stability.md",
    "docs/MAINTENANCE.md": "maintenance.md",
    "docs/CLASSROOM.md": "classroom.md",
    "docs/TRANSLATING.md": "translating.md",
    "docs/DIRECTION.md": "direction.md",
    "ROADMAP.md": "roadmap.md",
    "CHANGELOG.md": "changelog.md",
    "CONTRIBUTING.md": "contributing.md",
    "docs/RELEASING.md": "releasing.md",
    "SECURITY.md": "security.md",
    "THIRD_PARTY_NOTICES.md": "third-party.md",
}
IMAGE = re.compile(r"\.(png|gif|svg|jpe?g|webp)$", re.I)
MD_LINK = re.compile(r"(!?\[[^\]]*\]\()([^)\s]+)(\))")
HTML_ATTR = re.compile(r"""\b(src|srcset|href)=(["'])([^"']+)\2""")


def target(src: str, ref: str, copied: set[str]) -> str:
    """Where a link in repo file `src` should point on the site."""
    if re.match(r"^[a-z]+:|^#|^/|^demo/", ref):  # demo/ is the dashboard copy this script builds
        return ref
    path, _, anchor = ref.partition("#")
    resolved = posixpath.normpath(posixpath.join(posixpath.dirname(src), path)) if path else src
    frag = f"#{anchor}" if anchor else ""
    if resolved in PAGES:
        return PAGES[resolved] + frag
    file = ROOT / resolved
    if IMAGE.search(resolved) and file.is_file():
        copied.add(resolved)
        return resolved
    kind = "tree" if file.is_dir() else "blob"
    return f"{REPO}/{kind}/main/{resolved}{frag}"


def convert(src: str, text: str, copied: set[str]) -> str:
    text = MD_LINK.sub(lambda m: m.group(1) + target(src, m.group(2), copied) + m.group(3), text)
    return HTML_ATTR.sub(lambda m: f"{m.group(1)}={m.group(2)}{target(src, m.group(3), copied)}{m.group(2)}", text)


def main() -> int:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    copied: set[str] = {"docs/brand/logo/zehirr-mark.svg"}  # the site's logo and favicon (mkdocs.yml)
    for src, dest in PAGES.items():
        text = (ROOT / src).read_text(encoding="utf-8")
        (OUT / dest).write_text(convert(src, text, copied), encoding="utf-8")
    for rel in sorted(copied):
        (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, OUT / rel)
    (OUT / "stylesheets").mkdir()
    shutil.copy2(ROOT / "docs" / "site" / "extra.css", OUT / "stylesheets" / "extra.css")
    (OUT / "fonts").mkdir()
    shutil.copy2(ROOT / "dashboard" / "fonts" / "BricolageGrotesque.ttf", OUT / "fonts" / "BricolageGrotesque.ttf")
    demo = build_demo()
    print(f"{OUT.relative_to(ROOT)}: {len(PAGES)} pages, {len(copied)} images, demo: {demo}")
    return 0


def build_demo() -> str:
    """The dashboard itself in demo mode at demo/: its files, the recordings, demo.js first."""
    data = ROOT / "docs" / "demo"
    if not (data / "index.json").exists():
        return "no recordings (node scripts/demo_record.js)"
    dest = OUT / "demo"
    dest.mkdir()
    for f in sorted((ROOT / "dashboard").glob("*.*")):
        shutil.copy2(f, dest / f.name)
    shutil.copytree(ROOT / "dashboard" / "fonts", dest / "fonts")
    shutil.copytree(ROOT / "dashboard" / "lang", dest / "lang")
    shutil.copytree(data, dest / "data")
    page = (dest / "index.html").read_text(encoding="utf-8")
    first = '<script src="lib.js'
    if first not in page:
        raise SystemExit("dashboard/index.html: no lib.js script tag to put demo.js before")
    page = page.replace(first, '<script src="demo_rusty.js"></script>\n<script src="demo_ml.js"></script>\n<script src="demo.js"></script>\n' + first, 1)
    page = page.replace("<title>zehirr · hack the bot</title>", "<title>zehirr · demo</title>", 1)
    (dest / "index.html").write_text(page, encoding="utf-8")
    return f"{len(list((data / 'runs').glob('*.json')))} recorded levels"


if __name__ == "__main__":
    sys.exit(main())
