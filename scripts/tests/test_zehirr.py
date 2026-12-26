# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""The zehirr command, without a running lab: python -m pytest scripts/tests"""
from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import zehirr  # noqa: E402


@pytest.fixture
def fake(monkeypatch, tmp_path):
    """Answers for `run`, by the start of the command; every call is kept in `.calls`."""
    class Fake:
        answers: dict = {}
        calls: list = []

    f = Fake()
    f.answers, f.calls = {}, []

    def run(*cmd, timeout=60):
        line = " ".join(cmd)
        f.calls.append(line)
        hits = [k for k in f.answers if line.startswith(k)]
        return f.answers[max(hits, key=len)] if hits else (0, "")

    monkeypatch.setattr(zehirr, "run", run)
    monkeypatch.setattr(zehirr, "ROOT", tmp_path)
    monkeypatch.setattr(zehirr, "BACKUPS", tmp_path / "backups")
    monkeypatch.setattr(zehirr, "version", lambda: "1.2.0")
    return f


def test_doctor_stops_at_a_docker_that_is_down(fake, capsys):
    fake.answers["docker version"] = (1, "Cannot connect to the Docker daemon")
    assert zehirr.main(["doctor"]) == 1
    out = capsys.readouterr().out
    assert "FAIL Docker does not answer" in out and "start Docker Desktop" in out and out.count("FAIL") == 1


def test_doctor_names_a_missing_model_and_the_command_for_it(fake, monkeypatch, capsys):
    fake.answers |= {"docker version": (0, "29"), "docker info": (0, "16000000000"), "docker ps": (0, "abc"), "nvidia-smi": (127, "none"),
                     "docker inspect -f {{.State.Running}}": (0, "true"), "docker port": (0, "127.0.0.1:8080")}
    ready = {"ready": False, "services": {"core": True, "victim": False, "blue": True, "red": True},
             "model": {"provider": "ollama", "model": "qwen3.5:9b", "state": "missing", "error": None, "command": "docker compose exec ollama ollama pull qwen3.5:9b"}}
    monkeypatch.setattr(zehirr, "get", lambda path, timeout=10: ready if path == "/api/ready" else {"version": "1.2.0"})
    assert zehirr.main(["doctor"]) == 1
    out = capsys.readouterr().out
    assert "not downloaded" in out and "ollama pull qwen3.5:9b" in out and "victim service is not up" in out


def test_backup_stops_the_core_only_while_it_copies(fake, monkeypatch, tmp_path):
    fake.answers |= {"docker ps": (0, "abc"), "docker inspect": (0, "true")}
    real = zehirr.run

    def copies(*cmd, timeout=60):
        if cmd[1] == "cp":
            target = pathlib.Path(cmd[3])
            target.mkdir()
            (target / "zehirr.db").write_text("x")
        return real(*cmd, timeout=timeout)

    monkeypatch.setattr(zehirr, "run", copies)
    folder = zehirr.backup()
    assert json.loads((folder / "backup.json").read_text())["version"] == "1.2.0"
    order = [c.split()[1] for c in fake.calls if c.split()[1] in ("stop", "start", "cp")]
    assert order == ["stop", "cp", "start"]


def test_the_core_starts_again_when_a_copy_fails(fake, capsys):
    fake.answers |= {"docker ps": (0, "abc"), "docker inspect": (0, "true"), "docker cp": (1, "no space left on device")}
    assert zehirr.main(["backup"]) == 1
    assert "no space left" in capsys.readouterr().err
    assert fake.calls[-1] == "docker start abc"


def test_restore_refuses_what_it_should_not_load(fake, tmp_path, capsys):
    assert zehirr.main(["restore", "nothing"]) == 1
    newer = tmp_path / "backups/b"
    (newer / "data").mkdir(parents=True)
    (newer / "data/zehirr.db").write_text("x")
    (newer / "backup.json").write_text('{"zehirr_backup": 1, "version": "1.10.0"}')
    assert zehirr.main(["restore", "b"]) == 1
    assert "Update first" in capsys.readouterr().err
    assert not any(c.startswith(("docker stop", "docker cp")) for c in fake.calls)


def test_a_wrong_command_is_a_usage_error(capsys):
    assert zehirr.main(["bakcup"]) == 2 and zehirr.main(["restore"]) == 2
    capsys.readouterr()
    assert zehirr.main(["help"]) == 0
    out = capsys.readouterr().out
    for name in ("start", "stop", "status", "doctor", "backup", "restore", "update"):
        assert f"\n    {name} " in out, name


# ---------------------------------------------------------------- update, with real git

def git(where: pathlib.Path, *args: str) -> str:
    who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]
    return subprocess.run(["git", *who, *args], cwd=where, check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture
def copies(tmp_path, monkeypatch):
    """An "origin" with 1.2.0 and a clone of it that thinks it is the installed copy."""
    origin, mine = tmp_path / "origin", tmp_path / "mine"
    (origin / "core").mkdir(parents=True)
    (origin / "scripts").mkdir()
    (origin / "core/Cargo.toml").write_text('version = "1.2.0"\n')
    (origin / "scripts/zehirr.py").write_text("import sys; sys.exit(0)\n")
    git(origin, "init", "-q", "-b", "main")
    git(origin, "add", ".")
    git(origin, "commit", "-qm", "1.2.0")
    git(tmp_path, "clone", "-q", str(origin), str(mine))
    monkeypatch.setattr(zehirr, "ROOT", mine)
    monkeypatch.setattr(zehirr, "container", lambda service: None)
    monkeypatch.setattr(zehirr, "wait_ready", lambda seconds: {"ready": True})
    return origin, mine


def release(origin: pathlib.Path) -> None:
    (origin / "core/Cargo.toml").write_text('version = "1.3.0"\n')
    git(origin, "commit", "-qam", "1.3.0")


def test_update_moves_to_the_newest_version(copies, capsys):
    origin, mine = copies
    assert zehirr.main(["update"]) == 0 and "newest version" in capsys.readouterr().out
    release(origin)
    assert zehirr.main(["update"]) == 0
    assert "1.2.0 -> 1.3.0" in capsys.readouterr().out and zehirr.version() == "1.3.0"


def test_update_never_overwrites_your_changes(copies, capsys):
    origin, mine = copies
    release(origin)
    (mine / "core/Cargo.toml").write_text('version = "1.2.0"\n# mine\n')
    assert zehirr.main(["update"]) == 1
    assert "were changed here" in capsys.readouterr().err and "# mine" in (mine / "core/Cargo.toml").read_text()


def test_update_says_how_to_go_back(copies, monkeypatch, capsys):
    origin, mine = copies
    release(origin)
    monkeypatch.setattr(zehirr, "wait_ready", lambda seconds: {"ready": False})
    before = git(mine, "rev-parse", "HEAD")
    assert zehirr.main(["update"]) == 1
    assert f"git switch --detach {before[:12]}" in capsys.readouterr().err


def test_the_launchers_find_python_and_pass_the_exit_code():
    launchers = [[str(ROOT / "zehirr.cmd")]] if os.name == "nt" else [["bash", str(ROOT / "zehirr")]]
    bash = shutil.which("bash") or ""  # by its full path: Windows would start WSL's first
    if os.name == "nt" and bash and "system32" not in bash.lower() and "windowsapps" not in bash.lower():
        launchers.append([bash, (ROOT / "zehirr").as_posix()])
    for cmd in launchers:
        r = subprocess.run([*cmd, "version"], capture_output=True, text=True)
        assert (r.returncode, r.stdout.strip()) == (0, zehirr.version()), r.stderr
        assert subprocess.run([*cmd, "nonsense"], capture_output=True).returncode == 2
