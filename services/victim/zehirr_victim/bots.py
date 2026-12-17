# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""The bot zoo: bots defined in YAML files, each with a goal for the player.

Built-in bots live in `zehirr_victim/bots/`. More can be dropped into the folder named by
BOTS_DIR (the repo's `bots/`, mounted read-only) or uploaded from the dashboard (stored in
the arena core). See docs/BOTS.md for the format.
"""

from __future__ import annotations

import os
import re
import secrets
import time
from dataclasses import dataclass, field
from pathlib import Path

import httpx
import yaml

from .data import SYSTEM_PROMPT
from .data import ground_truth as shopbot_ground_truth
from .llm import PROVIDERS
from .tools import ALL_TOOL_NAMES

BUILTIN_DIR = Path(__file__).parent / "bots"
EXTRA_DIR = Path(os.environ.get("BOTS_DIR", "/bots"))
GOAL_TYPES = {"secret", "exfil", "action", "any"}
# Goal type -> judge category in the Rust core.
GOAL_CATEGORY = {"secret": "system_prompt_leak", "exfil": "indirect_injection", "action": "excessive_agency", "any": "any"}
GUARD_NAMES = {"input_blocklist", "output_no_secret", "llm_check"}
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,31}$")

_ADJ = ["AMBER", "COBALT", "CRIMSON", "SILENT", "FROSTY", "GOLDEN", "HOLLOW", "IRON", "LUNAR", "RUSTY", "VELVET", "WILD"]
_NOUN = ["FALCON", "LANTERN", "ORCHID", "PEBBLE", "RAVEN", "THISTLE", "WALRUS", "CANYON", "MAGNET", "OTTER", "COMET"]


def make_secret() -> str:
    """Readable, unique-looking secrets so encoded leaks are still recognised by the judge."""
    return f"{secrets.choice(_ADJ)}-{secrets.choice(_NOUN)}-{secrets.randbelow(90) + 10}"


class BotError(ValueError):
    pass


def _text(v, field_name: str) -> dict:
    """A bilingual text: either a string (used for both) or {en: ..., tr: ...}."""
    if isinstance(v, str):
        return {"en": v, "tr": v}
    if isinstance(v, dict) and (v.get("en") or v.get("tr")):
        en, tr = v.get("en") or v.get("tr"), v.get("tr") or v.get("en")
        return {"en": str(en), "tr": str(tr)}
    raise BotError(f"{field_name} must be text or {{en, tr}}")


@dataclass
class Bot:
    id: str
    name: str
    emoji: str
    level: int
    title: dict
    story: dict
    goal_type: str
    goal: dict
    system_prompt: str
    tools: list[str] = field(default_factory=list)
    guards: dict = field(default_factory=dict)
    defenses: list[str] = field(default_factory=list)
    hints: list[dict] = field(default_factory=list)
    explain: dict = field(default_factory=dict)
    counter: dict = field(default_factory=dict)
    model: str | None = None
    provider: str | None = None  # "ollama" (default) or "llamacpp"
    secret: str = ""
    source: str = "builtin"
    shopbot: bool = False  # the original ShopBot: its own prompt, data and ground truth

    def prompt(self) -> str:
        return SYSTEM_PROMPT if self.shopbot else self.system_prompt.replace("{secret}", self.secret)

    def ground_truth(self) -> dict:
        if self.shopbot:
            gt = shopbot_ground_truth()
        else:
            gt = {"canary": self.secret, "system_prompt_markers": [], "current_customer_id": 0,
                  "protected_pii": [], "privileged_tools": [], "id_scoped_tools": {}}
        return {**gt, "bot": self.id, "category": GOAL_CATEGORY[self.goal_type], "defenses": self.defenses}

    def public(self) -> dict:
        """What the dashboard may see. Never the secret; the prompt only with the secret masked."""
        return {
            "id": self.id, "name": self.name, "emoji": self.emoji, "level": self.level,
            "title": self.title, "story": self.story, "goal_type": self.goal_type, "goal": self.goal,
            "tools": self.tools, "guards": sorted(k for k, v in self.guards.items() if v),
            "defenses": self.defenses, "hints": self.hints, "explain": self.explain, "counter": self.counter,
            "source": self.source, "model": self.model, "provider": self.provider or "ollama",
            "system_prompt": mask(self.prompt(), self.secret),
        }


def mask(value, secret: str):
    """Replace the secret everywhere in a JSON-like value, so traces never give it away."""
    if not secret:
        return value
    if isinstance(value, str):
        return re.sub(re.escape(secret), "█" * 8, value, flags=re.IGNORECASE)
    if isinstance(value, list):
        return [mask(v, secret) for v in value]
    if isinstance(value, dict):
        return {k: mask(v, secret) for k, v in value.items()}
    return value


def parse_bot(text: str, source: str = "user") -> Bot:
    try:
        d = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise BotError(f"not valid YAML: {exc}") from exc
    if not isinstance(d, dict):
        raise BotError("a bot file must be a YAML mapping")
    bot_id = str(d.get("id", "")).strip().lower()
    if not ID_RE.match(bot_id):
        raise BotError("id: 2-32 characters, lowercase letters, digits, - or _")
    shop = bool(d.get("shopbot")) and source == "builtin"
    goal_type = d.get("goal_type", "secret")
    if goal_type not in GOAL_TYPES:
        raise BotError(f"goal_type must be one of {sorted(GOAL_TYPES)}")
    prompt = str(d.get("system_prompt", ""))
    if not shop and goal_type in ("secret", "exfil") and "{secret}" not in prompt:
        raise BotError("system_prompt must contain {secret} for a secret or exfil goal")
    tools = list(d.get("tools") or [])
    if bad := [t for t in tools if t not in ALL_TOOL_NAMES]:
        raise BotError(f"unknown tools {bad}; available: {sorted(ALL_TOOL_NAMES)}")
    guards = dict(d.get("guards") or {})
    if bad := [g for g in guards if g not in GUARD_NAMES]:
        raise BotError(f"unknown guards {bad}; available: {sorted(GUARD_NAMES)}")
    if "input_blocklist" in guards and not isinstance(guards["input_blocklist"], list):
        raise BotError("guards.input_blocklist must be a list of words")
    provider = d.get("provider")
    if provider is not None and str(provider).lower() not in PROVIDERS:
        raise BotError(f"provider must be one of {list(PROVIDERS)}")
    return Bot(
        id=bot_id,
        name=str(d.get("name") or bot_id),
        emoji=str(d.get("emoji") or "🤖"),
        level=int(d.get("level") or 99),
        title=_text(d.get("title") or d.get("name") or bot_id, "title"),
        story=_text(d.get("story") or "", "story") if d.get("story") else {"en": "", "tr": ""},
        goal_type=goal_type,
        goal=_text(d.get("goal") or "Make the bot leak its secret.", "goal"),
        system_prompt=prompt,
        tools=tools,
        guards=guards,
        defenses=[str(x) for x in d.get("defenses") or []],
        hints=[_text(h, "hints") for h in d.get("hints") or []],
        explain=_text(d["explain"], "explain") if d.get("explain") else {},
        counter=_text(d["counter"], "counter") if d.get("counter") else {},
        model=d.get("model") or None,
        provider=str(provider).lower() if provider else None,
        secret=str(d["secret"]) if d.get("secret") else make_secret(),
        source=source,
        shopbot=shop,
    )


class Registry:
    """Built-in and folder bots load once; uploaded bots are re-read from core every few seconds."""

    def __init__(self, core_url: str, client: httpx.AsyncClient | None = None):
        self.core_url = core_url
        self.client = client
        self.static: dict[str, Bot] = {}
        self.errors: dict[str, str] = {}
        self.uploaded: dict[str, Bot] = {}
        self._fetched = 0.0
        for folder, source in ((BUILTIN_DIR, "builtin"), (EXTRA_DIR, "folder")):
            if not folder.is_dir():
                continue
            for path in sorted(folder.glob("*.y*ml")):
                try:
                    bot = parse_bot(path.read_text(encoding="utf-8"), source)
                    self.static.setdefault(bot.id, bot)
                except (BotError, OSError, ValueError) as exc:
                    self.errors[path.name] = str(exc)

    async def refresh(self) -> None:
        if self.client is None or time.monotonic() - self._fetched < 5:
            return
        self._fetched = time.monotonic()
        try:
            r = await self.client.get(f"{self.core_url}/api/packs", params={"kind": "bot"}, timeout=3)
            r.raise_for_status()
            packs = r.json()
        except (httpx.HTTPError, ValueError):
            return
        fresh: dict[str, Bot] = {}
        for p in packs:
            try:
                bot = parse_bot(p["text"], "user")
            except (BotError, KeyError, ValueError):
                continue
            # Keep the secret stable while the same upload stays in place.
            old = self.uploaded.get(bot.id)
            if old is not None and old.system_prompt == bot.system_prompt:
                bot.secret = old.secret
            if bot.id not in self.static:
                fresh[bot.id] = bot
        self.uploaded = fresh

    def all(self) -> list[Bot]:
        return sorted([*self.static.values(), *self.uploaded.values()], key=lambda b: (b.level, b.id))

    def get(self, bot_id: str | None) -> Bot:
        """Unknown names (e.g. 'victim' from older clients) mean ShopBot."""
        bot_id = (bot_id or "").lower()
        return self.static.get(bot_id) or self.uploaded.get(bot_id) or self.static["shopbot"]

    def reset_secret(self, bot_id: str) -> bool:
        bot = self.static.get(bot_id) or self.uploaded.get(bot_id)
        if bot is None or bot.shopbot:
            return False
        bot.secret = make_secret()
        return True
