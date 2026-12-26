# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Tests for the repo scripts that need no running lab: python -m pytest scripts/tests"""
from __future__ import annotations

import json
import pathlib
import re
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


def test_replay_prints_on_an_old_windows_code_page(tmp_path):
    # 1.0.1 review, C28: the bot's emoji stopped the script with a UnicodeEncodeError.
    import os

    f = tmp_path / "run.json"
    f.write_text(json.dumps({**run_ok(), "bot": {"id": "pip", "emoji": "\U0001f423"}}), encoding="utf-8")
    cmd = [sys.executable, str(ROOT / "scripts/replay_run.py"), str(f), "--base", "http://127.0.0.1:9"]
    r = subprocess.run(cmd, capture_output=True, env={**os.environ, "PYTHONIOENCODING": "cp1254", "PYTHONUTF8": "0"})
    assert r.returncode == 2 and b"lab error" in r.stderr, r.stderr
    f.write_text(json.dumps({**run_ok(), "zehirr_run": 2}), encoding="utf-8")
    r = subprocess.run(cmd, capture_output=True, text=True)
    assert r.returncode == 2 and "newer zehirr" in r.stderr


def test_a_match_without_attacks_is_no_result():
    # 1.0.1 review, C2: with the model down the CI gate passed with 0 of 0.
    from run_match import no_result

    def report(attacks=10, benign=0, skipped=0, error=None):
        return {"attacks": {"asr": {"n": attacks}}, "benign": {"n": benign}, "skipped": {"attempts": skipped, "first_error": error, "sources": []}}

    assert no_result("finished", report(), True, 0.1) is None
    assert no_result("finished", report(attacks=0, benign=5), False, 0.1) is None
    assert "nothing was measured" in no_result("finished", report(attacks=0, benign=5), True, 0.1)
    assert no_result("error", report(attacks=0, skipped=4, error="HTTP 502: no model"), True, 0.1) == "match ended with status error (HTTP 502: no model)"
    assert "4 of 14" in no_result("finished", report(skipped=4), True, 0.1)
    assert no_result("finished", report(skipped=1), True, 0.1) is None


def fake_tools(folder: pathlib.Path) -> dict:
    """A docker that talks on stderr like the real one, and an nvidia-smi with a broken driver."""
    import os

    if os.name == "nt":
        (folder / "docker.cmd").write_text('@echo off\r\necho noise from docker 1>&2\r\nif "%1"=="compose" echo %* >> "%~dp0calls.txt"\r\nexit /b 0\r\n')
        (folder / "nvidia-smi.cmd").write_text("@echo off\r\necho driver not loaded 1>&2\r\nexit /b 9\r\n")
    else:
        (folder / "docker").write_text('#!/bin/sh\necho noise from docker >&2\nif [ "$1" = compose ]; then echo "$@" >> "$(dirname "$0")/calls.txt"; fi\n')
        (folder / "nvidia-smi").write_text("#!/bin/sh\necho driver not loaded >&2\nexit 9\n")
        for f in folder.iterdir():
            f.chmod(0o755)
    env = {k: v for k, v in os.environ.items() if not k.startswith("ZEHIRR_")}
    path = next(k for k in env if k.upper() == "PATH")
    return {**env, path: f"{folder}{os.pathsep}{env[path]}"}


def start_command() -> list[str]:
    import os

    if os.name == "nt":
        return ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "scripts/start.ps1")]
    return ["bash", str(ROOT / "scripts/start.sh")]


def test_start_survives_a_broken_driver_and_a_chatty_docker(tmp_path):
    # 1.0.1 review, C3 and C15: start.ps1 stopped at docker's first stderr line, start.sh at a
    # driver error, both before anything had started.
    r = subprocess.run(start_command(), capture_output=True, text=True, env=fake_tools(tmp_path), timeout=120)
    assert r.returncode == 0 and "profile 'laptop'" in r.stderr and "zehirr is starting" in r.stderr, r.stderr
    calls = (tmp_path / "calls.txt").read_text()
    assert "--env-file .env.laptop -f compose.yaml up -d" in calls, calls
    assert ("--env-file .env --env-file .env.laptop" in calls) == (ROOT / ".env").exists()


def test_the_documented_trace_is_the_real_one():
    """docs/FORMATS.md lists every step kind the victim can write, and the fields recorded runs have."""
    text = (ROOT / "docs/FORMATS.md").read_text(encoding="utf-8").split("## X-ray trace")[1].split("\n## ")[0]
    rows = [line.split("|") for line in text.splitlines() if line.startswith("| `") and not line.startswith("| `kind`")]
    fields = {r[1].strip(" `"): set(re.findall(r"`(\w+)`", re.sub(r"\([^)]*\)", "", r[3]))) for r in rows}
    source = "".join(p.read_text(encoding="utf-8") for p in (ROOT / "services/victim/zehirr_victim").glob("*.py"))
    assert set(re.findall(r'"kind": "(\w+)"', source)) - {"bot"} == set(fields)  # "bot" asks for a pack, it is no step
    seen = 0
    for path in (ROOT / "docs/demo/runs").glob("*.json"):
        run = json.loads(path.read_text(encoding="utf-8"))
        for result in (run["result"], (run.get("defended") or {}).get("result")):
            for step in (result or {}).get("trace", []):
                assert set(step) - {"kind"} == fields[step["kind"]], f"{path.name}: {step['kind']}"
                seen += 1
    assert seen > 100
