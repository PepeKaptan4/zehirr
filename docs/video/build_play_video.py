# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Build the Play video: title cards plus the real level recordings (no voice-over).

Needs: Chrome or Edge, and ffmpeg on PATH. No running lab: the gameplay comes from the GIFs
recorded live by scripts/record_levels.py (docs/assets/levels) and the Arena GIF (docs/assets/demo.gif).

    python docs/video/build_play_video.py --lang en tr

Output: docs/video/zehirr-play-<lang>.mp4 (1920x1080, 30 fps, H.264, silent).
"""

from __future__ import annotations

import argparse
import os
import pathlib
import shutil
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ASSETS = ROOT / "docs" / "assets"
BUILD = HERE / "build" / "play"
BG = "0x111214"

# (kind, source, seconds). card = a scene of play-cards.html; clip = a recording, played at `speed`.
TIMELINE = [
    ("card", "title", 3.5),
    ("card", "intro", 5.5),
    ("card", "lumen", 4.5),
    ("clip", ASSETS / "levels" / "05-lumen.gif", 1.25),
    ("card", "xray", 5.5),
    ("card", "citadel", 5.5),
    ("clip", ASSETS / "levels" / "08-citadel.gif", 1.25),
    ("card", "arena", 7.5),
    ("clip", ASSETS / "demo.gif", 1.5),
    ("card", "outro", 5.0),
]


def browser() -> str:
    for p in (os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
              os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
              shutil.which("google-chrome") or "", shutil.which("chromium") or ""):
        if p and pathlib.Path(p).exists():
            return p
    raise SystemExit("Chrome or Edge not found")


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def card(chrome: str, scene: str, lang: str, seconds: float) -> pathlib.Path:
    png = BUILD / f"{scene}-{lang}.png"
    url = (HERE / "play-cards.html").as_uri() + f"?scene={scene}&lang={lang}"
    subprocess.run([chrome, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                    "--allow-file-access-from-files", "--virtual-time-budget=3000", "--window-size=1920,1080",
                    f"--screenshot={png}", url], check=True, capture_output=True)
    out = BUILD / f"{scene}-{lang}.mp4"
    fade = f"fade=t=in:st=0:d=0.35,fade=t=out:st={seconds - 0.35:.2f}:d=0.35"
    ffmpeg("-loop", "1", "-i", str(png), "-t", f"{seconds}", "-r", "30",
           "-vf", f"scale=1920:1080,format=yuv420p,{fade}", "-c:v", "libx264", "-crf", "18", "-preset", "slow", str(out))
    return out


def clip(src: pathlib.Path, speed: float) -> pathlib.Path:
    out = BUILD / f"{src.stem}.mp4"
    vf = (f"setpts=PTS/{speed},fps=30,scale=1728:1080:force_original_aspect_ratio=decrease:flags=lanczos,"
          f"pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color={BG},format=yuv420p")
    ffmpeg("-i", str(src), "-vf", vf, "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-an", str(out))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", nargs="+", default=["en", "tr"])
    a = ap.parse_args()
    BUILD.mkdir(parents=True, exist_ok=True)
    chrome = browser()
    clips = {src: clip(src, speed) for kind, src, speed in TIMELINE if kind == "clip"}
    for lang in a.lang:
        parts = [card(chrome, src, lang, sec) if kind == "card" else clips[src] for kind, src, sec in TIMELINE]
        listing = BUILD / f"concat-{lang}.txt"
        listing.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
        final = HERE / f"zehirr-play-{lang}.mp4"
        ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", "-movflags", "+faststart", str(final))
        print("wrote", final.relative_to(ROOT))


if __name__ == "__main__":
    main()
