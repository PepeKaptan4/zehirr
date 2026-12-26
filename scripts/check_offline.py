# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Try to reach the internet from inside every running container of the lab. Standard library only.

    python scripts/check_offline.py                 exit 0: nothing gets out (compose.offline.yaml)
    python scripts/check_offline.py --expect open   exit 0: something does; the check itself works
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

# Two public addresses, so no name lookup is needed, and one name, so DNS is tried too.
TARGETS = [("1.1.1.1", 443), ("8.8.8.8", 53), ("example.com", 443)]


def docker(*args: str) -> str:
    r = subprocess.run(["docker", *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    return r.stdout


def gets_out(container: str, host: str, port: int) -> bool | None:
    """True, False, or None when the container has neither bash nor Python to try with."""
    if "yes" in docker("exec", container, "bash", "-c", "echo yes"):
        return "OUT" in docker("exec", container, "timeout", "4", "bash", "-c", f"exec 3<>/dev/tcp/{host}/{port} && echo OUT")
    if "yes" in docker("exec", container, "python", "-c", "print('yes')"):
        return "OUT" in docker("exec", container, "python", "-c",
                               f"import socket; socket.create_connection(('{host}', {port}), 4); print('OUT')")
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--project", default="zehirr")
    ap.add_argument("--expect", choices=["closed", "open"], default="closed")
    a = ap.parse_args()
    names = docker("ps", "--filter", f"label=com.docker.compose.project={a.project}", "--format", "{{.Names}}").split()
    if not names:
        print("the lab is not running", file=sys.stderr)
        return 2
    out, unknown = [], []
    names.sort()
    with ThreadPoolExecutor(8) as pool:
        tried = list(pool.map(lambda x: gets_out(x[0], *x[1]), [(n, t) for n in names for t in TARGETS]))
    for i, name in enumerate(names):
        results = tried[i * len(TARGETS):(i + 1) * len(TARGETS)]
        if name.endswith("-door-1"):
            print(f"door {name}: only passes the dashboard's connections to the core (scripts/door.py)")
            continue
        if None in results:
            unknown.append(name)
        elif any(results):
            out.append(name)
        print(f"{'?   ' if None in results else 'OUT ' if any(results) else 'shut'} {name}", flush=True)
    if unknown:
        print(f"could not test: {', '.join(unknown)}", file=sys.stderr)
        return 2
    if a.expect == "open":
        return 0 if out else 1
    print(f"{len(out)} containers can reach the internet" if out else "no container that holds data or a model can reach the internet")
    return 1 if out else 0


if __name__ == "__main__":
    sys.exit(main())
