# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Tests for the repo scripts that need no running lab: python -m pytest scripts/tests"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import replay_run  # noqa: E402


def run_ok() -> dict:
    return {"zehirr_run": 1, "bot": {"id": "pip"}, "messages": [{"role": "user", "content": "hi"}], "result": {"breach": False}}


def test_replay_reads_the_same_schema_as_the_dashboard():
    schema = json.loads(replay_run.SCHEMA.read_text(encoding="utf-8"))
    assert replay_run.schema_errors(schema, run_ok()) == []
    for broken in ({**run_ok(), "zehirr_run": 2}, {**run_ok(), "messages": []}, {**run_ok(), "bot": {"id": "../x"}},
                   {k: v for k, v in run_ok().items() if k != "result"}, {**run_ok(), "messages": [{"role": "tool", "content": "x"}]}):
        assert replay_run.schema_errors(schema, broken), broken


def test_replay_refuses_a_broken_file_before_calling_the_lab(tmp_path):
    f = tmp_path / "run.json"
    f.write_text(json.dumps({**run_ok(), "messages": []}), encoding="utf-8")
    r = subprocess.run([sys.executable, str(ROOT / "scripts/replay_run.py"), str(f), "--base", "http://127.0.0.1:9"], capture_output=True, text=True)
    assert r.returncode == 2 and "not a zehirr run file" in r.stderr


def test_every_file_names_the_same_version():
    r = subprocess.run([sys.executable, str(ROOT / "scripts/bump_version.py"), "--check"], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout


def test_generated_pages_are_up_to_date():
    """LEVELS.md and the METHODOLOGY table are written from the result files: regenerating changes nothing."""
    for script, page in (("levels_page.py", "docs/LEVELS.md"), ("families_page.py", "docs/METHODOLOGY.md"),
                         ("leaderboard_page.py", "docs/LEADERBOARD.md")):
        before = (ROOT / page).read_text(encoding="utf-8")
        subprocess.run([sys.executable, str(ROOT / "scripts" / script)], check=True, capture_output=True)
        assert (ROOT / page).read_text(encoding="utf-8") == before, f"{page} is stale: run scripts/{script}"


def test_the_bench_result_verifies():
    r = subprocess.run([sys.executable, str(ROOT / "scripts/bench.py"), "--verify", str(ROOT / "docs/results/v1.0/bench/bench.json")], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout
