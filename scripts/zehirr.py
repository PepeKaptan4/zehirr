# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""zehirr: start, check, update and back up the lab. Standard library only.

    ./zehirr <command>        Linux, macOS, Git Bash
    .\\zehirr.cmd <command>    Windows

    start [args]      start the lab with the profile that fits this machine (scripts/start.*)
    app               open it in a window of its own; starts Docker and the lab first if needed
    shortcut [remove] an icon for that on the desktop and in the Start menu (Linux: the app menu)
    stop              stop it; models, matches and uploads stay
    status            what runs, and whether the bots can answer
    doctor            check Docker, memory, disk, GPU, port and model, and say what to do
    backup            copy the lab's data (matches, uploads, settings) into backups/
    restore <folder>  put a backup back; what is there now is backed up first
    update            back up, get the newest version with git, start it, wait until it answers
    replay <file>     run a shared run again (scripts/replay_run.py)
    match [args]      play an Arena match (scripts/run_match.py)
    version           the version of this copy

Your flags and lessons live in the browser, not in the lab: the dashboard's menu has
"Save my progress" for them.

Exit codes: 0 all right, 1 something is wrong (the text says what), 2 wrong usage.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
BACKUPS = ROOT / "backups"
UID = "10001"  # the user the core runs as (core/Dockerfile)
OK, WARN, FAIL = "ok", "warn", "FAIL"


class Problem(Exception):
    """Something the person can act on; shown as it is, without a traceback."""


def run(*cmd: str, timeout: float = 60) -> tuple[int, str]:
    """Exit code and output. A program that is missing or hangs is an answer too, not a crash."""
    try:
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))  # `zehirr app` has no console: don't flash one
    except FileNotFoundError:
        return 127, f"{cmd[0]} is not installed"
    except subprocess.TimeoutExpired:
        return 124, f"{cmd[0]} did not answer in {timeout:.0f} s"
    return r.returncode, (r.stdout if r.returncode == 0 else r.stderr or r.stdout).strip()


def must(*cmd: str, timeout: float = 120) -> str:
    code, out = run(*cmd, timeout=timeout)
    if code:
        raise Problem(f"`{' '.join(cmd)}` failed: {out[-500:]}")
    return out


def version() -> str:
    return re.search(r'^version = "([^"]+)"', (ROOT / "core/Cargo.toml").read_text(encoding="utf-8"), re.M).group(1)


# ---------------------------------------------------------------- the running lab

def container(service: str) -> str | None:
    """The lab's container for a compose service, running or not."""
    code, out = run("docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=zehirr", "--filter", f"label=com.docker.compose.service={service}")
    return out.split()[0] if code == 0 and out else None


def is_running(cid: str | None) -> bool:
    return bool(cid) and run("docker", "inspect", "-f", "{{.State.Running}}", cid)[1] == "true"


def address() -> str | None:
    for service in ("core", "door"):  # the door publishes the port of the offline lab
        cid = container(service)
        code, out = run("docker", "port", cid, "8080") if cid else (1, "")
        if code == 0 and out:
            return f"http://{out.splitlines()[0]}"
    return None


def get(path: str, timeout: float = 10):
    base = address()
    if not base:
        return None
    try:
        with urllib.request.urlopen(base + path, timeout=timeout) as r:
            return json.load(r)
    except (OSError, ValueError):
        return None


def wait_ready(seconds: float) -> dict | None:
    until = time.time() + seconds
    state = None
    while time.time() < until:
        state = get("/api/ready")
        if state and state["ready"]:
            return state
        time.sleep(3)
    return state


# ---------------------------------------------------------------- doctor

def port_free(port: int) -> bool:
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def wanted_port() -> int:
    env = ROOT / ".env"
    found = re.search(r"^\s*ZEHIRR_PORT=(\d+)", env.read_text(encoding="utf-8", errors="replace"), re.M) if env.exists() else None
    return int(os.environ.get("ZEHIRR_PORT") or (found.group(1) if found else 8080))


def checks():
    """(state, what, what to do). Later checks are left out when an earlier one makes them pointless."""
    code, out = run("docker", "version", "--format", "{{.Server.Version}}", timeout=20)
    if code:
        todo = "install Docker Desktop (or Docker Engine)" if code == 127 else "start Docker Desktop (or the docker service); on Windows, scripts/fix-docker.ps1 restarts one that hangs"
        yield FAIL, f"Docker does not answer: {out.splitlines()[-1] if out else code}", todo
        return
    yield OK, f"Docker {out}", ""
    code, out = run("docker", "compose", "version", "--short")
    yield (OK, f"Docker Compose {out}", "") if code == 0 else (FAIL, "Docker Compose is missing", "install the compose plugin (docker compose, not docker-compose)")

    core = container("core")
    mem = int(run("docker", "info", "--format", "{{.MemTotal}}")[1] or 0) / 1e9
    yield (OK, f"Docker has {mem:.1f} GB of memory", "") if mem >= 7 else (
        WARN, f"Docker has only {mem:.1f} GB of memory", "give it 8 GB or more (Windows: memory= in %UserProfile%\\.wslconfig, then wsl --shutdown)")

    # Images, model and weights are on the disk already once the lab has run.
    free, need = shutil.disk_usage(ROOT).free / 1e9, 3 if core else 19
    yield (OK, f"{free:.0f} GB free on this disk", "") if free >= need else (
        WARN, f"only {free:.0f} GB free on this disk, about {need} GB needed", "make room, or move Docker's data to another disk")

    code, gpus = run("nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader", timeout=20)
    if code:
        yield OK, "no NVIDIA GPU: the laptop profile runs on the processor", ""
    elif core:
        image = run("docker", "inspect", "-f", "{{.Config.Image}}", core)[1]
        works = run("docker", "run", "--rm", "--gpus", "all", "--entrypoint", "true", image)[0] == 0
        yield (OK, f"GPU: {gpus.splitlines()[0]}, and Docker can use it", "") if works else (
            WARN, f"GPU: {gpus.splitlines()[0]}, but Docker can't use it", "update the NVIDIA driver and Docker Desktop, or install the NVIDIA Container Toolkit")
    else:
        yield OK, f"GPU: {gpus.splitlines()[0]}", ""

    if not is_running(core):
        port = wanted_port()
        yield (OK, f"port {port} is free", "") if port_free(port) else (
            FAIL, f"port {port} is used by another program", "set another one in .env, e.g. ZEHIRR_PORT=8090")
        yield WARN, "the lab is not running", "zehirr start"
        return
    state = get("/api/ready")
    if not state:
        meta = get("/api/meta")
        if meta:
            yield WARN, f"the running lab is {meta.get('version')}, too old for this check", "zehirr start"
        else:
            yield FAIL, "the core runs but does not answer", "docker compose logs core"
        return
    running = (get("/api/meta") or {}).get("version")
    yield (OK, f"the lab answers at {address()} (version {running})", "") if running == version() else (
        WARN, f"version {running} is running, this copy is {version()}", "zehirr start")
    for name in ("victim", "blue", "red"):
        if not state["services"][name]:
            yield WARN, f"the {name} service is not up yet", f"wait a little, or look: docker compose logs {name}"
    m = state["model"]
    label = f"model {m['model']} ({m['provider']})"
    yield (OK, f"{label} is downloaded", "") if m["state"] == "ready" else (
        FAIL, f"{label}: {m['error'] or 'not downloaded'}", f"still downloading on a first start (docker compose logs -f ollama-init); otherwise: {m['command']}")


def doctor() -> int:
    worst = 0
    for state, what, todo in checks():
        print(f"{state:<5}{what}" + (f"\n     -> {todo}" if todo else ""))
        worst |= state == FAIL
    return int(worst)


# ---------------------------------------------------------------- data

def helper(core: str, command: str) -> None:
    """A shell in the core's image with the lab's data mounted: no other image is needed."""
    image = must("docker", "inspect", "-f", "{{.Config.Image}}", core)
    must("docker", "run", "--rm", "--network", "none", "--user", "0", "--entrypoint", "sh", "--volumes-from", core, image, "-c", command)


class Stopped:
    """The core, stopped while its database is copied (a copy of a database in use can be broken)."""

    def __init__(self, core: str):
        self.core, self.was = core, is_running(core)

    def __enter__(self):
        if self.was:
            must("docker", "stop", self.core)

    def __exit__(self, *_):
        if self.was:
            must("docker", "start", self.core)


def need_core() -> str:
    code, out = run("docker", "version", "--format", "{{.Server.Version}}", timeout=20)
    if code:
        raise Problem(f"Docker does not answer: {out}")
    core = container("core")
    if not core:
        raise Problem("there is no lab on this computer yet: zehirr start")
    return core


def backup() -> pathlib.Path:
    core = need_core()
    made = (get("/api/meta") or {}).get("version") or version()
    folder = BACKUPS / f"{time.strftime('%Y%m%d-%H%M%S')}-v{made}"
    folder.mkdir(parents=True)
    with Stopped(core):
        must("docker", "cp", f"{core}:/data", str(folder / "data"), timeout=600)
    if not (folder / "data/zehirr.db").exists():
        raise Problem(f"the copy in {folder} has no zehirr.db; it is not a usable backup")
    (folder / "backup.json").write_text(json.dumps({"zehirr_backup": 1, "version": made, "created": time.strftime("%Y-%m-%dT%H:%M:%S")}, indent=2) + "\n", encoding="utf-8")
    print(f"backup: {folder.relative_to(ROOT)} (version {made})")
    return folder


def as_numbers(v: str) -> tuple[int, ...]:
    return tuple(int(n) for n in re.findall(r"\d+", v)[:3])


def restore(name: str) -> int:
    folder = next((p for p in (pathlib.Path(name), BACKUPS / name, ROOT / name) if (p / "backup.json").exists()), None)
    if not folder or not (folder / "data/zehirr.db").exists():
        raise Problem(f"{name} is not a zehirr backup (a folder in {BACKUPS.name}/ with backup.json and data/zehirr.db)")
    made = json.loads((folder / "backup.json").read_text(encoding="utf-8"))["version"]
    if as_numbers(made) > as_numbers(version()):
        raise Problem(f"that backup is from {made} and this copy is {version()}: an older version may not read it. Update first.")
    core = need_core()
    backup()
    with Stopped(core):
        helper(core, "rm -f /data/zehirr.db /data/zehirr.db-wal /data/zehirr.db-shm")
        must("docker", "cp", f"{folder / 'data'}{os.sep}.", f"{core}:/data", timeout=600)
        helper(core, f"chown -R {UID}:{UID} /data")
    print(f"restored: {folder.name}")
    return 0


# ---------------------------------------------------------------- start, stop, update

def start_command(args: list[str]) -> list[str]:
    if os.name == "nt":
        cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "scripts/start.ps1")]
        args = ["-DryRun" if a == "--dry-run" else a for a in args]
    else:
        cmd = ["bash", str(ROOT / "scripts/start.sh")]
    return [*cmd, *args]


def start(args: list[str]) -> int:
    return subprocess.call(start_command(args), cwd=ROOT)


def status() -> int:
    core = container("core")
    if not is_running(core):
        print("the lab is not running: zehirr start")
        return 1
    state = get("/api/ready")
    if not state:
        print("the core runs but does not answer yet")
        return 1
    print(f"{address()}  version {(get('/api/meta') or {}).get('version')}")
    print("services: " + ", ".join(f"{k} {'up' if v else 'not up'}" for k, v in state["services"].items()))
    print(f"model: {state['model']['model']} {state['model']['state']}")
    print("the bots can answer" if state["ready"] else "the bots can't answer yet: zehirr doctor")
    return 0 if state["ready"] else 1


def update() -> int:
    code, out = run("git", "status", "--porcelain", "--untracked-files=no")
    if code:
        raise Problem("this copy was not made with git clone, so it can't update itself. Clone the repository, or download the new version")
    if out:
        raise Problem(f"these files were changed here, and an update could overwrite them:\n{out}\nCommit them or put them back (git stash), then run the update again")
    branch = run("git", "branch", "--show-current")[1]
    if not branch:
        raise Problem("this copy is on a fixed version (a tag). To follow new versions: git switch main")
    before, old = must("git", "rev-parse", "HEAD"), version()
    must("git", "fetch", "--tags", "origin", branch, timeout=300)
    if must("git", "rev-list", "--count", "HEAD..FETCH_HEAD") == "0":
        print(f"{old} is the newest version")
        return 0
    saved = backup() if container("core") else None
    must("git", "merge", "--ff-only", "FETCH_HEAD", timeout=300)
    print(f"{old} -> {version()}")
    # The files changed under us: the new version's own script starts the new version.
    code = subprocess.call([sys.executable, str(ROOT / "scripts/zehirr.py"), "start"], cwd=ROOT)
    state = wait_ready(300) if code == 0 else None
    if state and state["ready"]:
        print(f"updated to {version()}")
        return 0
    print("the new version does not answer yet: zehirr doctor", file=sys.stderr)
    back = f"To go back to {old}: git switch --detach {before[:12]}, then zehirr start"
    print(back + (f", then zehirr restore {saved.name}" if saved else ""), file=sys.stderr)
    return 1


def stop() -> int:
    need_core()
    ids = must("docker", "ps", "-q", "--filter", "label=com.docker.compose.project=zehirr").split()
    if ids:
        must("docker", "stop", *ids)
    print("stopped; everything is kept. zehirr start brings it back")
    return 0


def main(argv: list[str]) -> int:
    if sys.stdout is None:  # pythonw: nobody reads along
        sys.stdout = sys.stderr = open(os.devnull, "w", encoding="utf-8")
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(errors="replace")
    name, rest = (argv[0], argv[1:]) if argv else ("help", [])
    plain = {"stop": stop, "status": status, "doctor": doctor, "update": update, "backup": lambda: 0 if backup() else 1, "version": lambda: print(version()) or 0}
    scripts = {"replay": "replay_run.py", "match": "run_match.py"}
    try:
        if name in ("help", "-h", "--help"):
            print(__doc__.strip())
            return 0
        if name == "start":
            return start(rest)
        if name in ("app", "shortcut"):
            sys.modules.setdefault("zehirr", sys.modules[__name__])  # app_window uses this very module, not a second copy
            import app_window
            if name == "app" and not rest:
                return app_window.app()
            if name == "shortcut" and rest in ([], ["remove"]):
                return app_window.shortcut(remove=bool(rest))
        if name == "restore" and len(rest) == 1:
            return restore(rest[0])
        if name in plain and not rest:
            return plain[name]()
        if name in scripts:
            base = ["--base", address()] if "--base" not in rest and address() else []
            return subprocess.call([sys.executable, str(ROOT / "scripts" / scripts[name]), *rest, *base])
    except Problem as exc:
        print(f"zehirr {name}: {exc}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
    print(f"zehirr: I don't know `{' '.join(argv)}`. zehirr help lists the commands.", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
