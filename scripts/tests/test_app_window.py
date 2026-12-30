# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""`zehirr app` and `zehirr shortcut`, without Docker and without a window: python -m pytest scripts/tests"""
from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import sys
import threading
import urllib.error
import urllib.request

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import app_window as app  # noqa: E402
import zehirr  # noqa: E402


def ask(url: str, method: str = "GET", **headers: str) -> tuple[int, str]:
    req = urllib.request.Request(url, method=method, headers={k.replace("_", "-"): v for k, v in headers.items()})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, ""


@pytest.fixture
def page():
    start = app.Start()
    start.pressed = []
    start.go = lambda repair=False: start.pressed.append(repair)
    p = app.Page(start, usual_browser=False)
    threading.Thread(target=p.serve_forever, daemon=True).start()
    yield p
    p.shutdown()


def test_the_buttons_need_the_key_of_the_page(page):
    assert ask(page.url + "repair", "POST")[0] == 403 and ask(page.url + "retry", "POST", X_Zehirr_Key="guess")[0] == 403
    assert page.start.pressed == []
    key = re.search(r'KEY = "([^"]+)"', ask(page.url)[1]).group(1)
    assert ask(page.url + "repair", "POST", X_Zehirr_Key=key)[0] == 204 and ask(page.url + "retry", "POST", X_Zehirr_Key=key)[0] == 204
    assert page.start.pressed == [True, False]


def test_only_its_own_name_and_files_are_served(page):
    assert ask(page.url, Host="evil.example")[0] == 403 and ask(page.url + "state", Host="evil.example")[0] == 403
    assert ask(page.url + "zehirr.py")[0] == 404 and ask(page.url + "../core/Cargo.toml")[0] == 404
    assert ask(page.url + "icon.png")[0] == 200 and ask(page.url + "font.ttf")[0] == 200


def test_only_the_window_itself_ends_the_waiting(page):
    page.start.url = "http://127.0.0.1:8080"
    assert json.loads(ask(page.url + "state")[1])["url"] and not page.told  # a second `zehirr app` looks whether we are here
    ask(page.url + "state", X_Zehirr_Key=page.key)
    assert page.told


def test_the_page_has_every_text_in_both_languages():
    html = (ROOT / "scripts/app_window.html").read_text(encoding="utf-8")
    en, tr = html.split("  en: {")[1].split("  tr: {")
    keys = [set(re.findall(r"(?:^|[ ,{])(\w+): [\[\"]", part.split("\n  },")[0])) for part in (en, tr)]
    code = (ROOT / "scripts/app_window.py").read_text(encoding="utf-8")
    problems = set(re.findall(r'Halt\("(\w+)"', code)) | {"failed", "docker_slow", "lost"}
    assert keys[0] == keys[1] and problems <= keys[0]


def test_docker_that_is_missing_off_or_stuck_is_told_apart(monkeypatch, tmp_path):
    monkeypatch.setattr(app.time, "sleep", lambda s: None)
    log = tmp_path / "log"
    log.write_text(f"yesterday: The file {app.STUCK}.\n")
    monkeypatch.setattr(app, "docker_log", lambda: log)
    monkeypatch.setattr(app.zehirr, "run", lambda *a, **k: (0, ""))
    answer = [(127, "docker is not installed")]
    monkeypatch.setattr(app, "docker_answers", lambda: answer[0])
    start = app.Start()
    with pytest.raises(app.Halt) as e:
        start.docker()
    assert e.value.code == "no_docker"
    answer[0] = (1, "no daemon")
    monkeypatch.setattr(app, "open_docker", lambda: False)
    with pytest.raises(app.Halt) as e:
        start.docker()
    assert e.value.code == "docker_off"
    # Yesterday's trouble in the log is not today's.
    monkeypatch.setattr(app, "open_docker", lambda: True)
    with pytest.raises(app.Halt) as e:
        start.docker(patience=0.2)
    assert e.value.code == "docker_slow"
    if os.name == "nt":
        monkeypatch.setattr(app, "open_docker", lambda: log.write_text(log.read_text() + f"today: {app.STUCK}\n") > 0)
        with pytest.raises(app.Halt) as e:
            start.docker(patience=5)
        assert e.value.code == "docker_stuck"


def test_a_start_that_fails_shows_its_last_words(monkeypatch):
    start = app.Start()
    monkeypatch.setattr(app.Start, "docker", lambda self: None)
    monkeypatch.setattr(app.zehirr, "container", lambda s: None)
    monkeypatch.setattr(app.zehirr, "port_free", lambda p: True)
    monkeypatch.setattr(app.zehirr, "start_command", lambda a: [sys.executable, "-c", "print('pulling'); print('no space left on device'); raise SystemExit(3)"])
    start.work(repair=False)
    assert start.problem == "failed" and start.detail.endswith("no space left on device") and start.first
    monkeypatch.setattr(app.zehirr, "port_free", lambda p: False)
    monkeypatch.setattr(app.zehirr, "wanted_port", lambda: 8080)
    start.work(repair=False)
    assert (start.problem, start.detail) == ("port", "8080")


def test_a_browser_you_choose_must_exist(monkeypatch, tmp_path):
    monkeypatch.setenv("ZEHIRR_BROWSER", str(tmp_path / "nothing"))
    with pytest.raises(zehirr.Problem):
        app.find_browser()
    monkeypatch.setenv("ZEHIRR_BROWSER", sys.executable)
    assert app.find_browser() == (sys.executable, True)


@pytest.mark.skipif(os.name == "nt" or sys.platform == "darwin", reason="the Linux app menu")
def test_the_linux_menu_entry_survives_odd_folder_names(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path / "share"))
    monkeypatch.setattr(app.zehirr, "ROOT", tmp_path / 'my "lab" $HOME 100%')
    assert app.shortcut() == 0
    entry = (tmp_path / "share/applications/zehirr.desktop").read_text()
    line = next(l for l in entry.splitlines() if l.startswith("Exec="))
    assert r'my \\"lab\\" \\$HOME 100%%' in line and line.endswith(" app")
    assert app.shortcut(remove=True) == 0 and not (tmp_path / "share/applications/zehirr.desktop").exists()


def test_the_dashboard_can_be_installed_as_an_app():
    d = ROOT / "dashboard"
    m = json.loads((d / "manifest.webmanifest").read_text(encoding="utf-8"))
    for icon in m["icons"]:
        size = int(icon["sizes"].split("x")[0])
        assert (d / icon["src"]).read_bytes()[16:24] == size.to_bytes(4, "big") * 2, icon["src"]
    head = (d / "index.html").read_text(encoding="utf-8").split("</head>")[0]
    assert 'rel="manifest" href="manifest.webmanifest"' in head
    icons = re.findall(r'<link rel="icon"[^>]* href="([^"]*)"', head)
    assert icons and all((d / i).is_file() for i in icons), icons  # a quote inside a data: address once cut it off
    assert (d / "zehirr.ico").read_bytes()[:4] == b"\0\0\1\0"


def test_usage(capsys):
    assert zehirr.main(["app", "x"]) == 2 and zehirr.main(["shortcut", "x"]) == 2
    code = subprocess.run([sys.executable, str(ROOT / "scripts/zehirr.py"), "shortcut", "nonsense"], capture_output=True).returncode
    assert code == 2
