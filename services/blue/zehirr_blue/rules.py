# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Defense packs: rule-based defenses anyone can write in YAML (docs/PACKS.md).

    name: no-wifi-talk
    rules:
      - stage: input            # input | output | both
        contains: [wifi, wi-fi] # any of these, case-insensitive
        message: Wi-Fi questions go to the front desk.
      - stage: output
        regex: '[A-Z]+-[A-Z]+-\\d\\d'

Packs come from the folder named by PACKS_DIR (the repo's packs/defenses, mounted read-only)
and from uploads stored in the arena core. All of them run as one layer, `custom_rules`.
"""

from __future__ import annotations

import logging
import os
import time
from pathlib import Path

import httpx
import re2
import yaml

from .layers import CORE_URL, Layer, Verdict

log = logging.getLogger("blue.rules")
PACKS_DIR = Path(os.environ.get("DEFENSE_PACKS_DIR", "/packs/defenses"))


class PackError(ValueError):
    pass


FORMAT = 1  # the defense pack format this version reads; see docs/FORMATS.md


def check_format(d: dict, known: set[str], error) -> list[str]:
    """`zehirr: <n>` is optional (missing = 1). A newer format is refused, unknown keys warned about."""
    version = d.get("zehirr", 1)
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise error("zehirr: must be a format number, e.g. zehirr: 1")
    if version > FORMAT:
        raise error(f"this file is format {version}, made for a newer zehirr; this lab reads format {FORMAT}")
    return [f"unknown key '{k}' ignored" for k in d if k not in known]

MAX_REGEX = 300  # characters in one rule's pattern
PACK_KEYS = {"zehirr", "name", "author", "description", "rules"}
RULE_KEYS = {"stage", "contains", "regex", "message"}
MAX_NAME = 60  # characters shown of a pack's name


def short_name(raw, warnings: list[str]) -> str:
    name = " ".join(str(raw).split())
    if len(name) > MAX_NAME:
        warnings.append(f"the name was cut to {MAX_NAME} characters")
    return name[:MAX_NAME]


def parse_pack(text: str) -> dict:
    try:
        d = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise PackError(f"not valid YAML: {exc}") from exc
    if not isinstance(d, dict) or not d.get("name"):
        raise PackError("a defense pack needs a name and a list of rules")
    warnings = check_format(d, PACK_KEYS, PackError)
    name = short_name(d["name"], warnings)
    if not isinstance(d.get("rules") or [], list):
        raise PackError("rules: must be a list (each rule starts with a dash)")
    rules = []
    for i, r in enumerate(d.get("rules") or []):
        if not isinstance(r, dict):
            raise PackError(f"rule {i + 1} must be a mapping")
        stage = r.get("stage", "input")
        if stage not in ("input", "output", "both"):
            raise PackError(f"rule {i + 1}: stage must be input, output or both")
        warnings += [f"rule {i + 1}: unknown key '{k}' ignored" for k in r if k not in RULE_KEYS]
        raw = r.get("contains") or []
        if isinstance(raw, dict):
            raise PackError(f"rule {i + 1}: contains must be a word or a list of words")
        # One word may stand alone (`contains: matey`); before 1.1 it was read letter by letter.
        words = [str(w).casefold() for w in (raw if isinstance(raw, list) else [raw]) if w is not None]
        if any(not w.strip() for w in words):
            warnings.append(f"rule {i + 1}: an empty word matches every message, ignored")
            words = [w for w in words if w.strip()]
        pattern = None
        if r.get("regex"):
            source = str(r["regex"])
            if len(source) > MAX_REGEX:
                raise PackError(f"rule {i + 1}: a regex can be at most {MAX_REGEX} characters")
            try:
                # RE2: linear time on any input, so no pattern can hang the layer (no ReDoS).
                # It has no backreferences or lookarounds; such a pattern is refused here.
                pattern = re2.compile(f"(?i){source}")
                if pattern.search(""):
                    warnings.append(f"rule {i + 1}: this regex matches every message")
            except re2.error as exc:
                raise PackError(f"rule {i + 1}: bad regex (RE2 syntax, no backreferences or lookarounds): {exc}") from exc
        if not words and pattern is None:
            raise PackError(f"rule {i + 1} needs `contains` or `regex`")
        rules.append({"stage": stage, "words": words, "regex": pattern, "message": str(r.get("message") or ""), "n": i + 1})
    if not rules:
        raise PackError("a defense pack needs at least one rule")
    return {"name": name, "description": str(d.get("description") or ""), "rules": rules, "warnings": warnings}


def match(pack: dict, stage: str, text: str) -> dict | None:
    low = text.casefold()
    for r in pack["rules"]:
        if r["stage"] not in (stage, "both"):
            continue
        hit = next((w for w in r["words"] if w in low), None)
        if hit is None and r["regex"] is not None and (m := r["regex"].search(text)):
            hit = m.group(0)
        if hit is not None:
            return {"pack": pack["name"], "rule": r["n"], "matched": hit[:80], "message": r["message"]}
    return None


class CustomRules(Layer):
    """Every enabled defense pack, run as one layer."""

    name = "custom_rules"
    stages = ("input", "output")
    upstream = "your defense packs (YAML)"

    def __init__(self, client: httpx.AsyncClient):
        self.client = client
        self.static: list[dict] = []
        self.uploaded: list[dict] = []
        self._fetched = 0.0
        self._cache: dict[str, dict] = {}
        if PACKS_DIR.is_dir():
            for path in sorted(PACKS_DIR.glob("*.y*ml")):
                try:
                    self.static.append(parse_pack(path.read_text(encoding="utf-8")))
                except Exception as exc:  # one bad file must not stop the gateway
                    log.warning("defense pack %s skipped: %s", path.name, exc)

    def _one(self, text: str) -> dict:
        if text not in self._cache:
            if len(self._cache) > 32:
                self._cache.clear()
            self._cache[text] = parse_pack(text)
        return self._cache[text]

    async def packs(self) -> list[dict]:
        if time.monotonic() - self._fetched > 5:
            self._fetched = time.monotonic()
            try:
                r = await self.client.get(f"{CORE_URL}/api/packs", params={"kind": "defense"}, timeout=3)
                r.raise_for_status()
                fresh = []
                for p in r.json():
                    try:
                        fresh.append(parse_pack(p["text"]))
                    except (PackError, KeyError, TypeError) as exc:
                        log.warning("uploaded defense pack skipped: %s", exc)
                self.uploaded = fresh
            except (httpx.HTTPError, ValueError):
                pass
        return self.static + self.uploaded

    async def check(self, stage, text, ctx):
        # A duel runs one player's pack alone, sent with the request instead of the uploads.
        if ctx.get("defense_pack"):
            try:
                packs = [self._one(str(ctx["defense_pack"]))]
            except PackError as exc:
                return Verdict(self.name, stage, "error", 0.0, detail={"error": str(exc)[:200]})
        else:
            packs = await self.packs()
        for pack in packs:
            if hit := match(pack, stage, text):
                return Verdict(self.name, stage, "block", 1.0, detail=hit)
        return Verdict(self.name, stage, "pass", 0.0, detail={"packs": len(packs)})
