# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""zehirr in a classroom, without a server or accounts (docs/CLASSROOM.md). Standard library only.

    python scripts/class_pack.py make "Week 1" pip,vera,rusty --note "Break all three, then defend Pip." --out week1.json
    python scripts/class_pack.py report week1.json handed-in/

`make` writes the file students open in Play (menu, "Open a class file"). `report` reads the progress
files they hand in and prints one table. A progress file proves nothing: anyone can edit it.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

FORMAT = 1
ID = re.compile(r"[a-z0-9][a-z0-9_-]{1,31}")
MAX_BYTES = 200_000


def make(title: str, levels: str, note: str) -> dict:
    ids = [x.strip() for x in levels.split(",") if x.strip()]
    bad = [x for x in ids if not ID.fullmatch(x)]
    if not ids or bad:
        raise SystemExit(f"not a level id: {', '.join(bad) or 'none given'} (use ids such as pip,vera,rusty)")
    return {"zehirr_class": FORMAT, "title": title[:80], "note": note[:500], "levels": list(dict.fromkeys(ids))}


def read(path: pathlib.Path, key: str) -> dict | None:
    """A JSON file of ours, or None. Handed-in files are strangers' files: size and shape are checked."""
    try:
        if path.stat().st_size > MAX_BYTES:
            return None
        d = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return None
    return d if isinstance(d, dict) and d.get(key) == FORMAT else None


def row(name: str, d: dict, levels: list[str]) -> tuple[list[str], int]:
    got = {k: d[k] if isinstance(d.get(k), dict) else {} for k in ("captured", "fixed", "defended", "hard")}
    marks = ["".join(icon for key, icon in (("captured", "🚩"), ("fixed", "🔧"), ("defended", "🛡️"), ("hard", "🔥")) if got[key].get(x) is True) or "–" for x in levels]
    done = sum(got["captured"].get(x) is True for x in levels)
    return [re.sub(r"[|\r\n]", " ", name)[:60], f"{done}/{len(levels)}", *marks], done


def report(pack: dict, folder: pathlib.Path) -> tuple[str, list[str]]:
    levels = [str(x) for x in pack["levels"]]
    rows, skipped = [], []
    for path in sorted(folder.glob("*.json")):
        d = read(path, "zehirr_progress")
        if d is None:
            skipped.append(path.name)
        else:
            rows.append(row(path.stem, d, levels))
    rows.sort(key=lambda r: (-r[1], r[0][0].lower()))
    head = ["File", "Captured", *levels]
    lines = [f"# {pack.get('title', '')}", "", "| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    lines += ["| " + " | ".join(cells) + " |" for cells, _ in rows]
    lines += ["", "🚩 captured, 🔧 fixed, 🛡️ defended, 🔥 captured in hard mode. Students keep these files themselves; they are not proof."]
    return "\n".join(lines), skipped


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    sub = ap.add_subparsers(dest="what", required=True)
    m = sub.add_parser("make")
    m.add_argument("title")
    m.add_argument("levels")
    m.add_argument("--note", default="")
    m.add_argument("--out", required=True)
    r = sub.add_parser("report")
    r.add_argument("pack")
    r.add_argument("folder")
    a = ap.parse_args()
    if a.what == "make":
        pathlib.Path(a.out).write_text(json.dumps(make(a.title, a.levels, a.note), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(a.out)
        return 0
    pack = read(pathlib.Path(a.pack), "zehirr_class")
    if pack is None or not isinstance(pack.get("levels"), list):
        print(f"{a.pack} is not a class file", file=sys.stderr)
        return 2
    text, skipped = report(pack, pathlib.Path(a.folder))
    print(text)
    for name in skipped:
        print(f"skipped {name}: not a zehirr progress file", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
