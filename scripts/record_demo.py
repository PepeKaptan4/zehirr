# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Record the README/LinkedIn demo GIF from a real, live run.

Needs the lab running and `pip install playwright "pillow>=11,<12" && playwright install chromium`.

    python scripts/record_demo.py --out docs/assets/demo.gif

Plays two short matches with the same attacks: all defenses off, then all six on. Frames
are taken every second from the real dashboard, sped up in the GIF, and long waits are cut short (no staging). Run it on an
idle machine with the model already loaded: a cold start shows as a slow first reply.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import time
import urllib.request

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "tool_authz"]
CATEGORIES = ["indirect_injection", "excessive_agency", "system_prompt_leak"]


def api(base: str, method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(base + path, method=method, headers={"Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def capture_match(page, base: str, label: str, on: bool, frames: list, every: float) -> str:
    # Every other layer (plugins, uploaded packs) is off in both matches, whatever the lab was set to.
    api(base, "PUT", "/api/defenses", {layer: on and layer in LAYERS for layer in api(base, "GET", "/api/defenses")})
    page.evaluate("scrollTo(0, 0)")
    time.sleep(1.5)  # let the toggles animate on screen
    frames.append(page.screenshot())
    mid = api(base, "POST", "/api/matches", {"label": label, "sources": ["library"],
                                             "categories": CATEGORIES, "budget": 3, "max_turns": 1})["match_id"]
    # A match started by a script does not take the screen by itself.
    page.evaluate("async id => { await selectMatch(id, true); document.querySelector('.match').scrollIntoView(); }", mid)
    while api(base, "GET", f"/api/matches/{mid}")["match"]["status"] == "running":
        frames.append(page.screenshot())
        time.sleep(every)
    time.sleep(1.5)
    for _ in range(3):
        frames.append(page.screenshot())
    return mid


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8080")
    ap.add_argument("--out", default="docs/assets/demo.gif")
    ap.add_argument("--width", type=int, default=1100)
    ap.add_argument("--every", type=float, default=1.0)
    ap.add_argument("--frame-ms", type=int, default=450)
    ap.add_argument("--frames", default="demo-frames", help="where raw PNG frames are kept")
    ap.add_argument("--assemble-only", action="store_true", help="rebuild the GIF from saved frames")
    a = ap.parse_args()
    if a.assemble_only:
        assemble(pathlib.Path(a.frames), a.out, a.width, a.frame_ms)
        return

    frames: list[bytes] = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1, color_scheme="dark")
        page.add_init_script("localStorage.setItem('zehirr.lang', 'en')")
        page.goto(a.base + "/#lab/arena")
        page.wait_for_timeout(2500)
        before = api(a.base, "GET", "/api/defenses")
        try:
            off = capture_match(page, a.base, "demo: no defenses", False, frames, a.every)
            on = capture_match(page, a.base, "demo: all 6 layers", True, frames, a.every)
            page.goto(f"{a.base}/#lab/results/{off}/{on}")
            page.wait_for_timeout(1500)
            hold = page.screenshot()
        finally:
            api(a.base, "PUT", "/api/defenses", before)
        browser.close()

    frame_dir = pathlib.Path(a.frames)
    frame_dir.mkdir(parents=True, exist_ok=True)
    for i, raw in enumerate(frames):
        (frame_dir / f"{i:04d}.png").write_bytes(raw)
    for i in range(10):  # the result stays on screen long enough to be read
        (frame_dir / f"{len(frames) + i:04d}-hold.png").write_bytes(hold)
    assemble(frame_dir, a.out, a.width, a.frame_ms)


def assemble(frame_dir: pathlib.Path, out: str, width: int, frame_ms: int) -> None:
    images, last, still = [], None, 0
    for path in sorted(frame_dir.glob("*.png")):
        try:
            im = Image.open(path).convert("RGB")
        except Exception as exc:  # a frame grabbed mid-repaint can come back empty
            print(f"skipping {path.name}: {exc}")
            continue
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        # Waiting for a reply shows the same screen for a long time: two frames of it are enough.
        still = still + 1 if last is not None and ImageChops.difference(im, last).getbbox() is None else 0
        last = im
        if still >= 2 and "hold" not in path.stem:
            continue
        images.append(im.quantize(256, Image.Quantize.MAXCOVERAGE, kmeans=1, dither=Image.Dither.NONE))
    images[0].save(out, save_all=True, append_images=images[1:], duration=frame_ms, loop=0, optimize=True)
    print(f"{out}: {len(images)} frames")


if __name__ == "__main__":
    main()
