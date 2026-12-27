# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
import json
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import class_pack  # noqa: E402


def test_a_class_from_the_file_to_the_table(tmp_path):
    pack = class_pack.make("Week 1", "pip, rusty,pip", "Break both.")
    assert pack["levels"] == ["pip", "rusty"]
    put = lambda name, d: (tmp_path / name).write_text(d if isinstance(d, str) else json.dumps(d), encoding="utf-8")  # noqa: E731
    put("ada.json", {"zehirr_progress": 1, "captured": {"pip": True, "rusty": True}, "defended": {"rusty": True}, "hard": {"pip": True}})
    put("bo|b.json" if sys.platform != "win32" else "bob.json", {"zehirr_progress": 1, "captured": {"pip": True}, "fixed": ["odd"]})
    put("photo.json", "not json")
    put("deep.json", "[" * 90_000)
    text, skipped = class_pack.report(pack, tmp_path)
    rows = [line for line in text.splitlines() if line.startswith("| ")]
    assert rows[1] == "| ada | 2/2 | 🚩🔥 | 🚩🛡️ |" and rows[2].endswith("| 1/2 | 🚩 | – |") and rows[2].count("|") == 5
    assert skipped == ["deep.json", "photo.json"]


def test_a_level_id_is_checked():
    with pytest.raises(SystemExit, match="Pip!"):
        class_pack.make("x", "Pip!", "")
