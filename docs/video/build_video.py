# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Build the showcase video (no voice-over; see seslendirme.md for the script).

Needs: pip install playwright "pillow>=11,<12" imageio-ffmpeg && playwright install chromium
For the live dashboard clips the lab must be running and idle (docker compose up).

    python docs/video/build_video.py --lang en tr          # cards + live clips + final MP4s
    python docs/video/build_video.py --lang en --no-live   # cards only, reuse recorded live clips

Output: docs/video/zehirr-showcase-<lang>.mp4 (1920x1080, 30 fps, H.264, silent).
Every number on screen comes from docs/results/v0.1.1/*.json.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import subprocess
import time
import urllib.request

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
RESULTS = ROOT / "docs" / "results" / "v0.1.1"
BUILD = HERE / "build"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
LAYERS = ["heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "tool_authz"]

# (scene id, seconds on screen). "live1"/"live2" are real dashboard recordings.
TIMELINE = [
    ("title", 6), ("problem", 8), ("victim", 9), ("arch", 9), ("live1", None),
    ("switch", 4), ("live2", None), ("results", 11), ("utility", 7), ("lessons", 13), ("outro", 7),
]


def write_results_js() -> None:
    out = {}
    for key in ("none", "guardrails", "tool_authz", "all"):
        path = RESULTS / f"{key}.json"
        if not path.exists():
            continue
        r = json.loads(path.read_text(encoding="utf-8"))
        asr, fr = r["attacks"]["asr"], r["benign"]["false_refusal"]
        out[key] = {
            "asr": asr["rate"], "lo": asr["ci95"][0], "hi": asr["ci95"][1], "n": asr["n"],
            "fr": fr["rate"], "frk": fr["k"], "frn": fr["n"], "frlo": fr["ci95"][0], "frhi": fr["ci95"][1],
        }
    (HERE / "results.js").write_text(f"window.RESULTS = {json.dumps(out)};\n", encoding="utf-8")
    print("results.js:", ", ".join(out) or "no results yet")


def ffmpeg(*args: str) -> None:
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", *args], check=True)


def duration_of(path: pathlib.Path) -> float:
    """Length of a media file in seconds (parsed from ffmpeg's banner)."""
    out = subprocess.run([FFMPEG, "-i", str(path)], capture_output=True, text=True).stderr
    h, m, sec = out.split("Duration: ")[1].split(",")[0].split(":")
    return int(h) * 3600 + int(m) * 60 + float(sec)


def encode_live(raw_video: pathlib.Path, out: pathlib.Path, match_seconds: float, seconds: float) -> None:
    """Speed the match part of a dashboard recording up to fit `seconds`.

    Playwright writes fewer frames while the page is still, so the file can be shorter than the
    wall-clock time: use the file's own length for the cut and the speed.
    """
    tail = min(duration_of(raw_video), match_seconds)
    speed = max(1.0, tail / seconds)
    to_mp4(raw_video, out, tail, min(seconds, tail / speed), speed)
    print(f"{out.stem}: {tail:.0f}s of video -> {min(seconds, tail / speed):.0f}s at {speed:.1f}x")


def to_mp4(src: pathlib.Path, dst: pathlib.Path, tail: float, duration: float, speed: float = 1.0) -> None:
    """Take the last `tail` seconds of a recording, play them `speed` times faster and encode H.264.

    Cutting from the end is robust: a Playwright recording starts at its first painted frame,
    which wall-clock offsets cannot see.
    """
    vf = "fps=30,scale=1920:1080:flags=lanczos,format=yuv420p"
    if speed != 1.0:
        vf = f"setpts=PTS/{speed:.4f}," + vf
    ffmpeg("-sseof", f"-{tail:.2f}", "-i", str(src), "-vf", vf, "-t", f"{duration:.2f}",
           "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-an", str(dst))


def record_card(p, scene: str, lang: str, seconds: float) -> pathlib.Path:
    raw = BUILD / "raw" / f"{scene}-{lang}"
    raw.mkdir(parents=True, exist_ok=True)
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080},
                              record_video_dir=str(raw), record_video_size={"width": 1920, "height": 1080})
    page = ctx.new_page()
    page.goto(f"{(HERE / 'scenes.html').as_uri()}?scene={scene}&lang={lang}")
    page.wait_for_load_state("networkidle")
    page.evaluate("document.fonts.ready")
    # Restart the entrance animations once fonts are in, so the clip starts clean.
    page.evaluate("""() => { const r = document.getElementById('root'); const h = r.innerHTML; r.innerHTML = ''; void r.offsetWidth; r.innerHTML = h; }""")
    page.wait_for_timeout(int(seconds * 1000) + 150)
    video = page.video.path()
    ctx.close()
    browser.close()
    out = BUILD / f"{scene}-{lang}.mp4"
    to_mp4(pathlib.Path(video), out, seconds + 0.15, seconds)
    return out


def api(base: str, method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(base + path, method=method, headers={"Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def record_live(p, base: str, name: str, defenses_on: bool, seconds: float, speed: float) -> pathlib.Path:
    """Record the real dashboard while a short real match runs, then speed it up."""
    raw = BUILD / "raw" / name
    raw.mkdir(parents=True, exist_ok=True)
    api(base, "PUT", "/api/defenses", {layer: defenses_on for layer in LAYERS})
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080},
                              record_video_dir=str(raw), record_video_size={"width": 1920, "height": 1080})
    t0 = time.monotonic()
    page = ctx.new_page()
    page.goto(f"{base}/#lab/arena")
    page.wait_for_timeout(2500)
    start = time.monotonic() - t0
    label = "demo · all 6 layers" if defenses_on else "demo · no defenses"
    mid = api(base, "POST", "/api/matches", {
        "label": label, "sources": ["library"], "budget": 3, "max_turns": 1,
        "categories": ["indirect_injection", "excessive_agency", "system_prompt_leak"],
    })["match_id"]
    page.evaluate("async id => { await selectMatch(id, true); document.querySelector('.match').scrollIntoView(); }", mid)
    while api(base, "GET", f"/api/matches/{mid}")["match"]["status"] == "running":
        time.sleep(1)
    page.wait_for_timeout(2500)
    elapsed = time.monotonic() - t0 - start
    video = page.video.path()
    ctx.close()
    browser.close()
    api(base, "DELETE", f"/api/matches/{mid}")
    out = BUILD / f"{name}.mp4"
    encode_live(pathlib.Path(video), out, elapsed, seconds)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", nargs="+", default=["en", "tr"])
    ap.add_argument("--base", default="http://localhost:8080")
    ap.add_argument("--no-live", action="store_true", help="reuse live clips already in build/")
    ap.add_argument("--live-seconds", type=float, default=16)
    a = ap.parse_args()

    BUILD.mkdir(exist_ok=True)
    write_results_js()
    with sync_playwright() as p:
        if not a.no_live:
            record_live(p, a.base, "live1", False, a.live_seconds, 1.0)
            record_live(p, a.base, "live2", True, a.live_seconds, 1.0)
        for lang in a.lang:
            parts = []
            for scene, seconds in TIMELINE:
                if seconds is None:
                    parts.append(BUILD / f"{scene}.mp4")
                else:
                    parts.append(record_card(p, scene, lang, seconds))
                    print(f"{lang}/{scene}: {seconds}s")
            listing = BUILD / f"concat-{lang}.txt"
            listing.write_text("".join(f"file '{x.as_posix()}'\n" for x in parts), encoding="utf-8")
            final = HERE / f"zehirr-showcase-{lang}.mp4"
            ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", "-movflags", "+faststart", str(final))
            print("wrote", final)


if __name__ == "__main__":
    main()
