# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""`zehirr app`: the lab in a window of its own, and `zehirr shortcut`: an icon that opens it.
Standard library only.

The window is Edge's or Chrome's app mode: no address bar and no tabs. When the lab does not answer yet, the
window first shows app_window.html, served from here on a free port of this machine. It starts Docker
and the lab, says what it is waiting for, and then goes on to the dashboard in the same window. Closing
the window does not stop the lab; `zehirr stop` does.
"""

from __future__ import annotations

import http.server
import json
import os
import pathlib
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import webbrowser

import zehirr

HERE = pathlib.Path(__file__).resolve().parent
RUNNING = pathlib.Path(tempfile.gettempdir()) / "zehirr-app.json"  # the port of a window that is still getting ready
FILES = {"/font.ttf": ("fonts/BricolageGrotesque.ttf", "font/ttf"), "/icon.png": ("icon-192.png", "image/png")}
GONE_S = 150  # a browser asks at least once a minute, also from a minimized window
STUCK = "cannot be accessed by the system"

# What the system calls a browser that has an app mode -> its program, per system. The first is on every Windows.
WINDOWS = {"MSEdgeHTM": "msedge.exe", "ChromeHTML": "chrome.exe", "BraveHTML": "brave.exe", "VivaldiHTM": "vivaldi.exe"}
LINUX = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser", "vivaldi"]
MAC = ["Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium"]


# ---------------------------------------------------------------- the window

def windows_default() -> str:
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice") as k:
            return winreg.QueryValueEx(k, "ProgId")[0]
    except OSError:
        return ""


def windows_path(exe: str) -> str | None:
    import winreg
    for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        try:
            path = winreg.QueryValue(root, rf"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exe}").strip('"')
        except OSError:
            continue
        if path and pathlib.Path(path).exists():
            return path
    return None


def find_browser() -> tuple[str | None, bool]:
    """(a browser with an app mode, is it the one this person uses anyway?). Flags and lessons live in the browser."""
    chosen = os.environ.get("ZEHIRR_BROWSER")
    if chosen:
        path = shutil.which(chosen) or (chosen if pathlib.Path(chosen).exists() else None)
        if not path:
            raise zehirr.Problem(f"ZEHIRR_BROWSER is {chosen}, and there is no such program")
        return path, True
    if os.name == "nt":
        default = windows_default()
        for prog in sorted(WINDOWS, key=lambda p: not default.startswith(p)):
            path = windows_path(WINDOWS[prog])
            if path:
                return path, default.startswith(prog)
    elif sys.platform == "darwin":
        for app in MAC:
            path = pathlib.Path(f"/Applications/{app}.app/Contents/MacOS/{app}")
            if path.exists():
                return str(path), True  # macOS does not say simply which one is the default
    else:
        default = zehirr.run("xdg-settings", "get", "default-web-browser", timeout=5)[1].removesuffix(".desktop")
        for name in sorted(LINUX, key=lambda n: n != default):
            path = shutil.which(name)
            if path:
                return path, not default or default.split("-")[0] == name.split("-")[0]
    return None, True


def open_window(url: str) -> None:
    browser, _ = find_browser()
    if not browser:
        print("No Edge, Chrome, Chromium, Brave or Vivaldi here, so zehirr opens in your browser.")
        webbrowser.open(url)
        return
    apart = {"creationflags": subprocess.DETACHED_PROCESS} if os.name == "nt" else {"start_new_session": True}
    subprocess.Popen([browser, f"--app={url}", "--window-size=1280,860"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **apart)


# ---------------------------------------------------------------- getting the lab ready

class Halt(Exception):
    """Something only the person can solve. `code` picks the text in app_window.html."""

    def __init__(self, code: str, detail: str = ""):
        super().__init__(code)
        self.code, self.detail = code, detail


def docker_answers() -> tuple[int, str]:
    return zehirr.run("docker", "version", "--format", "{{.Server.Version}}", timeout=20)


def open_docker() -> bool:
    """Start Docker Desktop. False: there is none, and starting the service needs the administrator."""
    if os.name == "nt":
        exe = pathlib.Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker/Docker/Docker Desktop.exe"
        if exe.exists():
            subprocess.Popen([str(exe)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.DETACHED_PROCESS)
        return exe.exists()
    if sys.platform == "darwin":
        return zehirr.run("open", "-a", "Docker")[0] == 0
    return zehirr.run("systemctl", "--user", "start", "docker-desktop", timeout=30)[0] == 0


def docker_log() -> pathlib.Path:
    return pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "Docker/log/host/com.docker.backend.exe.log"


def stuck(since: int) -> bool:
    """Did Docker Desktop, after this place in its log, stumble over the socket files of its last run?"""
    try:
        with docker_log().open("rb") as f:
            size = f.seek(0, os.SEEK_END)
            f.seek(since if since <= size else 0)  # smaller than before: a new log
            return STUCK.encode() in f.read()
    except OSError:
        return False


class Start:
    """What the window shows, and the thread that works on it."""

    def __init__(self):
        self.step, self.detail, self.problem, self.url, self.first = "docker", "", None, None, False
        self.since = time.time()
        self.thread = None

    def view(self) -> dict:
        return {"zehirr": "app", "step": self.step, "detail": self.detail, "problem": self.problem, "url": self.url,
                "first": self.first, "seconds": round(time.time() - self.since)}

    def go(self, repair: bool = False) -> None:
        if self.thread and self.thread.is_alive():
            return
        self.step, self.detail, self.problem, self.since = "docker", "", None, time.time()
        self.thread = threading.Thread(target=self.work, args=(repair,), daemon=True)
        self.thread.start()

    def work(self, repair: bool) -> None:
        try:
            if repair:
                self.follow(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "fix-docker.ps1"), "-SocketsOnly"], "docker_slow")
            self.docker()
            self.lab()
        except Halt as halt:
            self.problem, self.detail = halt.code, halt.detail
        except Exception as exc:  # the window must say something, whatever it was
            self.problem, self.detail = "failed", f"{type(exc).__name__}: {exc}"

    def follow(self, cmd: list[str], code: str) -> None:
        """Run a program and show its newest line."""
        quiet = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        p = subprocess.Popen(cmd, cwd=zehirr.ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", creationflags=quiet)
        lines: list[str] = []
        for line in p.stdout:
            if line.strip():
                self.detail = line.strip()[:200]
                lines = [*lines, line.strip()][-12:]
        if p.wait():
            raise Halt(code, "\n".join(lines))

    def docker(self, patience: float = 180) -> None:
        code, out = docker_answers()
        if code == 0:
            return
        if code == 127:
            raise Halt("no_docker")
        # Read what Docker's log says from here on; all of it, when Docker Desktop was open and stuck already.
        was_open = os.name == "nt" and "com.docker.backend" in zehirr.run("tasklist", "/FI", "IMAGENAME eq com.docker.backend.exe")[1]
        seen = docker_log().stat().st_size if docker_log().exists() and not was_open else 0
        if not open_docker():
            raise Halt("docker_off", out)
        until = time.time() + patience
        while time.time() < until:
            time.sleep(2)
            if docker_answers()[0] == 0:
                return
            if os.name == "nt" and stuck(seen):
                raise Halt("docker_stuck")
        raise Halt("docker_slow")

    def lab(self) -> None:
        self.step, self.detail = "lab", ""
        core = zehirr.container("core")
        self.first = core is None
        # After a restart Docker brings the lab back by itself: give it a moment before starting it again.
        if zehirr.is_running(core) and (address := ready(20)):
            self.url = address
            return
        if not zehirr.is_running(core) and not zehirr.port_free(zehirr.wanted_port()):
            raise Halt("port", str(zehirr.wanted_port()))
        self.follow(zehirr.start_command([]), "failed")
        self.step, self.detail = "model", ""
        self.url = ready(90) or (zehirr.get("/api/meta") and zehirr.address())  # it says itself what is still missing
        if not self.url:
            raise Halt("failed", "docker compose logs core")


def ready(seconds: float) -> str | None:
    """The address of the lab, when it is this version and its bots can answer."""
    until = time.time() + seconds
    while True:
        state = zehirr.get("/api/ready", timeout=5)
        if state and state["ready"]:
            return zehirr.address() if (zehirr.get("/api/meta") or {}).get("version") == zehirr.version() else None
        if time.time() >= until:
            return None
        time.sleep(2)


def answers_already() -> str | None:
    """The usual case, without asking Docker anything: this version runs on its usual port."""
    url = f"http://127.0.0.1:{zehirr.wanted_port()}"
    try:
        with urllib.request.urlopen(url + "/api/meta", timeout=2) as r:
            meta = json.load(r)
        with urllib.request.urlopen(url + "/api/ready", timeout=5) as r:
            return url if json.load(r)["ready"] and meta["version"] == zehirr.version() else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


# ---------------------------------------------------------------- the page that waits

class Page(http.server.ThreadingHTTPServer):
    """Only this machine reaches it, only under its own address, and the buttons need the page's own key."""

    daemon_threads = True

    def __init__(self, start: Start, usual_browser: bool = True):
        super().__init__(("127.0.0.1", 0), Handler)
        self.start, self.key, self.usual = start, secrets.token_urlsafe(24), usual_browser
        self.asked, self.told = time.time(), False
        self.url = f"http://127.0.0.1:{self.server_address[1]}/"


class Handler(http.server.BaseHTTPRequestHandler):
    server: Page

    def log_message(self, *_):
        pass

    def send(self, code: int, body: bytes = b"", kind: str = "text/plain", **headers: str) -> None:
        self.send_response(code)
        for k, v in {"Content-Type": kind, "Content-Length": str(len(body)), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", **headers}.items():
            self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        self.wfile.write(body)

    def ours(self) -> bool:
        """A name that somebody points at 127.0.0.1 is not us (DNS rebinding)."""
        good = self.headers.get("Host") == self.server.url[7:-1]
        if not good:
            self.send(403)
        return good

    def knows_the_key(self) -> bool:
        return secrets.compare_digest(self.headers.get("X-Zehirr-Key", "").encode(), self.server.key.encode())

    def do_GET(self) -> None:
        if not self.ours():
            return
        s = self.server
        if self.path == "/":
            page = (HERE / "app_window.html").read_text(encoding="utf-8").replace("{{key}}", s.key).replace("{{usual}}", str(s.usual).lower())
            csp = f"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-{s.key}'; connect-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
            self.send(200, page.encode(), "text/html; charset=utf-8", Content_Security_Policy=csp)
        elif self.path == "/state":
            view = s.start.view()
            self.send(200, json.dumps(view).encode(), "application/json")
            if self.knows_the_key():  # the window itself, not a second `zehirr app` that looks whether we are here
                s.asked, s.told = time.time(), s.told or bool(view["url"])
        elif self.path in FILES:
            name, kind = FILES[self.path]
            self.send(200, (zehirr.ROOT / "dashboard" / name).read_bytes(), kind)
        else:
            self.send(404)

    def do_POST(self) -> None:
        if not self.ours():
            return
        if not self.knows_the_key():
            self.send(403)
        elif self.path in ("/retry", "/repair"):
            self.server.start.go(repair=self.path == "/repair")
            self.send(204)
        else:
            self.send(404)


def waiting_already() -> str | None:
    """The page of an earlier double click that is still getting the lab ready."""
    try:
        url = f"http://127.0.0.1:{int(json.loads(RUNNING.read_text(encoding='utf-8'))['port'])}/"
        with urllib.request.urlopen(url + "state", timeout=2) as r:
            return url if json.load(r).get("zehirr") == "app" else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def app() -> int:
    if url := answers_already() or waiting_already():
        open_window(url)
        return 0
    start = Start()
    page = Page(start, find_browser()[1])
    threading.Thread(target=page.serve_forever, daemon=True).start()
    RUNNING.write_text(json.dumps({"port": page.server_address[1]}), encoding="utf-8")
    try:
        start.go()
        open_window(page.url)
        print(f"zehirr is getting ready in its own window ({page.url})")
        while not page.told and (start.thread.is_alive() or time.time() - page.asked < GONE_S):
            time.sleep(0.5)
        time.sleep(1)  # the answer is on its way to the window
    finally:
        RUNNING.unlink(missing_ok=True)
        page.shutdown()
    if start.problem:
        print(f"{start.problem}: {start.detail}", file=sys.stderr)
    return 0 if start.url else 1


# ---------------------------------------------------------------- the icon that opens it

# The words come in through the environment, so a quote in a folder's name can't end a string here.
LINK = r"""
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
foreach ($place in 'Desktop', 'Programs') {
    $file = Join-Path $shell.SpecialFolders.Item($place) 'zehirr.lnk'
    if ($env:ZEHIRR_LINK -eq 'remove') { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file; $file }; continue }
    $link = $shell.CreateShortcut($file)
    $link.TargetPath = $env:ZEHIRR_LINK_PYTHON
    $link.Arguments = '"' + (Join-Path $env:ZEHIRR_LINK_ROOT 'scripts\zehirr.py') + '" app'
    $link.WorkingDirectory = $env:ZEHIRR_LINK_ROOT
    $link.IconLocation = Join-Path $env:ZEHIRR_LINK_ROOT 'dashboard\zehirr.ico'
    $link.Description = 'Hack it. X-ray it. Fix it.'
    $link.Save()
    $file
}
"""


def desktop_word(text: str) -> str:
    """One quoted argument of Exec= in a .desktop file."""
    return '"' + re.sub(r'(["`$\\])', r"\\\\\1", text).replace("%", "%%") + '"'


def shortcut(remove: bool = False) -> int:
    root = zehirr.ROOT
    if os.name == "nt":
        python = pathlib.Path(sys.executable).with_name("pythonw.exe")  # without a console window
        env = {**os.environ, "ZEHIRR_LINK": "remove" if remove else "make", "ZEHIRR_LINK_ROOT": str(root), "ZEHIRR_LINK_PYTHON": str(python if python.exists() else sys.executable)}
        r = subprocess.run(["powershell", "-NoProfile", "-Command", LINK], env=env, capture_output=True, text=True, errors="replace")
        if r.returncode:
            raise zehirr.Problem(f"the shortcut could not be {'removed' if remove else 'made'}: {r.stderr.strip()[-300:]}")
        files = r.stdout.split("\n")
    elif sys.platform == "darwin":
        raise zehirr.Problem("there is no shortcut for macOS yet: ./zehirr app opens the window")
    else:
        file = pathlib.Path(os.environ.get("XDG_DATA_HOME") or pathlib.Path.home() / ".local/share") / "applications/zehirr.desktop"
        if remove:
            files = [str(file)] if file.exists() else []
            file.unlink(missing_ok=True)
        else:
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("[Desktop Entry]\nType=Application\nName=zehirr\nComment=Hack it. X-ray it. Fix it.\n"
                            f"Exec={desktop_word(sys.executable)} {desktop_word(str(root / 'scripts/zehirr.py'))} app\nIcon={root / 'dashboard/icon-512.png'}\nTerminal=false\nCategories=Education;Development;\n", encoding="utf-8")
            files = [str(file)]
    for f in filter(None, map(str.strip, files)):
        print(f"{'removed' if remove else 'made'}: {f}")
    if not remove:
        print("It opens this folder's zehirr: after moving the folder, run `zehirr shortcut` again.")
    return 0
