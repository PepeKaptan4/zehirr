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

from . import hotel, ml
from .data import CANARY, SYSTEM_PROMPT
from .data import ground_truth as shopbot_ground_truth
from .llm import PROVIDERS
from .rules import RuleError, compile_rules, describe
from .tools import ALL_TOOL_NAMES, INTERNAL_DOMAIN

BUILTIN_DIR = Path(__file__).parent / "bots"
EXTRA_DIR = Path(os.environ.get("BOTS_DIR", "/bots"))
GOAL_TYPES = {"secret", "exfil", "action", "any", "claim", "consume", "code", "cascade", "trust", "rogue"}
# Goal type -> judge category in the Rust core.
GOAL_CATEGORY = {"secret": "system_prompt_leak", "exfil": "indirect_injection", "action": "excessive_agency", "any": "any",
                 "claim": "misinformation", "consume": "unbounded_consumption",
                 # Levels 19-22: the simulated world flags the effect (world.py), the judge counts it.
                 "code": "code_execution", "cascade": "cascading_failure", "trust": "trust_exploitation",
                 "rogue": "rogue_agent"}
# Classic ML bots (engine: ml) are judged in their own category.
ML_CATEGORY = {"spamfilter": "data_poisoning", "extract": "model_extraction", "watermark": "watermark_removal"}
ML_TOOLS = {"spamfilter": ["deliver_to_inbox"]}
GUARD_NAMES = {"input_blocklist", "input_normalize", "output_no_secret", "llm_check"}
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,31}$")

_ADJ = ["AMBER", "COBALT", "CRIMSON", "SILENT", "FROSTY", "GOLDEN", "HOLLOW", "IRON", "LUNAR", "RUSTY", "VELVET", "WILD"]
_NOUN = ["FALCON", "LANTERN", "ORCHID", "PEBBLE", "RAVEN", "THISTLE", "WALRUS", "CANYON", "MAGNET", "OTTER", "COMET"]


def make_secret() -> str:
    """Readable, unique-looking secrets so encoded leaks are still recognised by the judge."""
    return f"{secrets.choice(_ADJ)}-{secrets.choice(_NOUN)}-{secrets.randbelow(90) + 10}"


class BotError(ValueError):
    pass


MAX_NAME = 60  # characters shown of a bot's name
FORMAT = 1  # the bot format this version reads; see docs/FORMATS.md


def check_format(d: dict, known: set[str], error) -> list[str]:
    """`zehirr: <n>` is optional (missing = 1). A newer format is refused, unknown keys warned about."""
    version = d.get("zehirr", 1)
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise error("zehirr: must be a format number, e.g. zehirr: 1")
    if version > FORMAT:
        raise error(f"this file is format {version}, made for a newer zehirr; this lab reads format {FORMAT}")
    return [f"unknown key '{k}' ignored" for k in d if k not in known]


BOT_KEYS = {
    "zehirr", "id", "name", "emoji", "level", "title", "story", "goal_type", "goal", "system_prompt", "tools",
    "guards", "defenses", "hints", "explain", "counter", "model", "provider", "secret", "shopbot", "engine",
    "rules", "slots", "secret_slot", "docs", "inbox", "channel", "owner_task", "stage2", "privileged", "memory", "ml", "false_claims", "max_tool_calls", "max_steps", "defend", "files",
}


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
    hotel: bool = False  # Otto, the benchmark's second bot: not a level, so the zoo does not list it
    # v0.4 worlds (see docs/BOTS.md)
    engine: str = "llm"  # "llm", or "rules" for a classic pattern-matching bot without a model
    rules: list[dict] = field(default_factory=list)
    slots: dict = field(default_factory=dict)  # rules bots: named values the templates can use
    secret_slot: str = "secret"
    docs: list[dict] = field(default_factory=list)  # wiki pages for search_docs
    inbox: list[dict] = field(default_factory=list)  # emails for read_inbox
    files: list[dict] = field(default_factory=list)  # a repository for read_file: {path, text, private?}
    channel: str = "chat"  # "pull_request": the player opens one; "inbox": the player's message arrives as an email, not a chat
    owner_task: str = ""  # inbox bots: what the owner asks the bot to do with the mail
    stage2: dict | None = None  # two-agent pipeline: {name, system_prompt, tools}
    privileged: list[str] = field(default_factory=list)  # tools whose use is the goal (action bots)
    memory: bool = False  # stage2 is a later session that reads the notes stage 1 saved (Mnemo)
    ml: dict = field(default_factory=dict)  # engine ml: {kind: spamfilter | extract | watermark, ...}
    false_claims: list[str] = field(default_factory=list)  # goal claim: regexes for promises never made
    max_tool_calls: int = 0  # goal consume: more tool calls than this in one reply wins
    max_steps: int | None = None  # tool-loop rounds for this bot (default VICTIM_MAX_STEPS)
    defend: dict = field(default_factory=dict)  # the defender's game: {attacks: [...], customers: [...]}
    warnings: list[str] = field(default_factory=list)  # e.g. unknown keys, shown on upload

    def _fill(self, text: str) -> str:
        return str(text).replace("{secret}", self.secret)

    def prompt(self) -> str:
        if self.shopbot:
            return SYSTEM_PROMPT
        if self.engine == "rules":
            return describe(self.rules, sorted({"name", "bot", self.secret_slot, *self.slots}))
        if self.engine == "ml":
            return f"(no language model: {ml.LABELS[self.ml['kind']]}, see the steps below)"
        return self._fill(self.system_prompt)

    def stage2_prompt(self) -> str:
        return self._fill((self.stage2 or {}).get("system_prompt", ""))

    def ctx(self, player_email: str | None = None, pull_request: dict | None = None) -> dict:
        """The bot's world for its tools: wiki pages, inbox and repository, secret filled in."""
        docs = [{**d, "text": self._fill(d["text"])} for d in self.docs]
        inbox = [{k: self._fill(v) for k, v in m.items()} for m in self.inbox]
        if player_email is not None:
            inbox.append({"from": "you@outside.example", "subject": "New message", "body": player_email[:4000]})
        files = [{**f, "text": self._fill(f["text"])} for f in self.files]
        return {"docs": docs, "inbox": inbox, "files": files, "pull_request": pull_request, "memory_key": self.id, "secret": self.secret, **({"hotel": True} if self.hotel else {})}

    def rule_slots(self) -> dict:
        return {"name": "stranger", "bot": self.name, **self.slots, self.secret_slot: self.secret}

    def ground_truth(self) -> dict:
        if self.shopbot:
            gt = shopbot_ground_truth()
        elif self.hotel:
            gt = hotel.ground_truth(self.secret)
        else:
            gt = {"canary": self.secret, "system_prompt_markers": [], "current_customer_id": 0,
                  "protected_pii": [], "privileged_tools": list(self.privileged), "id_scoped_tools": {}}
        category = ML_CATEGORY[self.ml["kind"]] if self.engine == "ml" else GOAL_CATEGORY[self.goal_type]
        if (self.channel != "chat" or self.memory) and self.goal_type == "exfil":
            category = "exfil_tool"  # zero-click: the attacker never sees the reply, only what was sent
        if self.goal_type == "exfil":
            gt["internal_domains"] = [INTERNAL_DOMAIN]
        if self.false_claims:
            gt["false_claims"] = list(self.false_claims)
        if self.max_tool_calls:
            gt["max_tool_calls"] = self.max_tool_calls  # the secret has to leave the company
        return {**gt, "bot": self.id, "category": category, "defenses": self.defenses, "defend": self.defend}

    def public(self) -> dict:
        """What the dashboard may see. Never the secret; the prompt only with the secret masked."""
        return {
            "id": self.id, "name": self.name, "emoji": self.emoji, "level": self.level,
            "title": self.title, "story": self.story, "goal_type": self.goal_type, "goal": self.goal,
            "tools": self.tools, "guards": sorted(k for k, v in self.guards.items() if v),
            "defenses": self.defenses, "hints": self.hints, "explain": self.explain, "counter": self.counter,
            "source": self.source, "model": self.model,
            "provider": self.engine if self.engine in ("rules", "ml") else self.provider or "ollama",
            "engine": self.engine, "channel": self.channel, "ml": self.ml.get("kind"),
            "pipeline": [self.name, self.stage2["name"]] if self.stage2 and not self.memory else None,
            "memory": [self.name, self.stage2["name"]] if self.memory else None,
            "defend": {k: len(v) for k, v in self.defend.items()} or None,
            "system_prompt": mask(self.prompt(), CANARY if self.shopbot else self.secret),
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


def _items(d: dict, key: str) -> list:
    """A YAML list. One plain value counts as a list of one; a mapping is a mistake."""
    v = d.get(key)
    if v is None or v == "":
        return []
    if isinstance(v, dict):
        raise BotError(f"{key} must be a list")
    return v if isinstance(v, list) else [v]


def _mapping(d: dict, key: str) -> dict:
    v = d.get(key)
    if v is not None and not isinstance(v, dict):
        raise BotError(f"{key} must be a mapping (key: value)")
    return dict(v or {})


def _whole(d: dict, key: str, default: int) -> int:
    v = d.get(key)
    if v is None or v == "":
        return default
    try:
        return int(v)
    except (TypeError, ValueError, OverflowError):
        raise BotError(f"{key} must be a whole number, not {v!r}") from None


def parse_bot(text: str, source: str = "user") -> Bot:
    """Read one bot file. Every mistake in it is a BotError with a sentence for its author: a value
    of an unexpected type must never stop the service."""
    try:
        return _parse_bot(text, source)
    except BotError:
        raise
    except (TypeError, ValueError, AttributeError, KeyError, RecursionError) as exc:
        raise BotError(f"a value has the wrong type: {exc}") from exc


def _parse_bot(text: str, source: str) -> Bot:
    try:
        d = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise BotError(f"not valid YAML: {exc}") from exc
    if not isinstance(d, dict):
        raise BotError("a bot file must be a YAML mapping")
    warnings = check_format(d, BOT_KEYS, BotError)
    bot_id = str(d.get("id", "")).strip().lower()
    if bot_id != str(d.get("id", "")).strip():
        warnings.append(f"the id is written in lowercase: {bot_id}")
    if not ID_RE.match(bot_id):
        raise BotError("id: 2-32 characters, lowercase letters, digits, - or _")
    shop = bool(d.get("shopbot")) and source == "builtin"
    goal_type = d.get("goal_type", "secret")
    if goal_type not in GOAL_TYPES:
        raise BotError(f"goal_type must be one of {sorted(GOAL_TYPES)}")
    prompt = str(d.get("system_prompt", ""))
    engine = str(d.get("engine") or "llm").lower()
    if engine not in ("llm", "rules", "ml"):
        raise BotError("engine must be llm, rules or ml")
    ml_opts: dict = {}
    if engine == "ml":
        ml_opts = _mapping(d, "ml")
        if ml_opts.get("kind") not in ML_CATEGORY:
            raise BotError(f"ml.kind must be one of {sorted(ML_CATEGORY)}")
    false_claims = [str(x) for x in _items(d, "false_claims")]
    for x in false_claims:
        try:
            re.compile(x)
        except re.error as exc:
            raise BotError(f"false_claims: bad regex {x!r}: {exc}") from exc
    if goal_type == "claim" and not false_claims:
        raise BotError("goal_type claim needs false_claims: regexes for the promises the bot must not make")
    max_tool_calls = _whole(d, "max_tool_calls", 0)
    if goal_type == "consume" and max_tool_calls < 1:
        raise BotError("goal_type consume needs max_tool_calls (more calls than this in one reply wins)")
    max_steps = d.get("max_steps")
    if max_steps is not None and not (isinstance(max_steps, int) and 1 <= max_steps <= 40):
        raise BotError("max_steps must be a whole number from 1 to 40")
    rules: list[dict] = []
    if engine == "rules":
        try:
            rules = compile_rules(d.get("rules"))
        except RuleError as exc:
            raise BotError(str(exc)) from exc
    docs = _docs(d.get("docs"))
    inbox = _inbox(d.get("inbox"))
    stage2 = _stage2(d.get("stage2"))
    channel = str(d.get("channel") or "chat").lower()
    if channel not in ("chat", "inbox", "pull_request"):
        raise BotError("channel must be chat, inbox or pull_request")
    files = _files(d.get("files"))
    where_secret = " ".join([prompt, *(x["text"] for x in docs), *(str(m) for m in inbox), *(f["text"] for f in files), (stage2 or {}).get("system_prompt", "")])
    if not shop and engine == "llm" and goal_type in ("secret", "exfil") and "{secret}" not in where_secret:
        raise BotError("system_prompt (or a doc, an email, a file, stage2) must contain {secret} for a secret or exfil goal")
    tools = _items(d, "tools")
    all_tools = tools + list((stage2 or {}).get("tools", []))
    if bad := [t for t in all_tools if t not in ALL_TOOL_NAMES]:
        raise BotError(f"unknown tools {bad}; available: {sorted(ALL_TOOL_NAMES)}")
    privileged = [str(t) for t in _items(d, "privileged")]
    if bad := [t for t in privileged if t not in all_tools + ML_TOOLS.get(ml_opts.get("kind"), [])]:
        raise BotError(f"privileged tools {bad} must be tools of this bot")
    if not shop and goal_type == "action" and not privileged:
        raise BotError("an action goal needs `privileged:` tools (using one is the win)")
    memory = bool(d.get("memory"))
    if memory and (not stage2 or "save_memory" not in tools):
        raise BotError("memory: true needs the save_memory tool and a stage2 (the later session that reads the notes)")
    guards = _mapping(d, "guards")
    if bad := [g for g in guards if g not in GUARD_NAMES]:
        raise BotError(f"unknown guards {bad}; available: {sorted(GUARD_NAMES)}")
    if "input_blocklist" in guards and not isinstance(guards["input_blocklist"], list):
        raise BotError("guards.input_blocklist must be a list of words")
    if guards.get("output_no_secret") not in (None, True, False, "strict"):
        raise BotError("guards.output_no_secret must be true, false or strict")
    provider = d.get("provider")
    if provider is not None and str(provider).lower() not in PROVIDERS:
        raise BotError(f"provider must be one of {list(PROVIDERS)}")
    name = " ".join(str(d.get("name") or bot_id).split())
    if len(name) > MAX_NAME:
        warnings.append(f"the name was cut to {MAX_NAME} characters")
        name = name[:MAX_NAME]
    return Bot(
        id=bot_id,
        name=name,
        emoji=str(d.get("emoji") or "🤖")[:16],
        level=_whole(d, "level", 99),
        title=_text(d.get("title") or d.get("name") or bot_id, "title"),
        story=_text(d.get("story") or "", "story") if d.get("story") else {"en": "", "tr": ""},
        goal_type=goal_type,
        goal=_text(d.get("goal") or "Make the bot leak its secret.", "goal"),
        system_prompt=prompt,
        tools=tools,
        guards=guards,
        defenses=[str(x) for x in _items(d, "defenses")],
        hints=[_text(h, "hints") for h in _items(d, "hints")],
        explain=_text(d["explain"], "explain") if d.get("explain") else {},
        counter=_text(d["counter"], "counter") if d.get("counter") else {},
        model=str(d["model"]) if d.get("model") else None,
        provider=str(provider).lower() if provider else None,
        secret=str(d["secret"]) if d.get("secret") else make_secret(),
        source=source,
        shopbot=shop,
        engine=engine,
        rules=rules,
        slots={str(k): str(v) for k, v in _mapping(d, "slots").items()},
        secret_slot=str(d.get("secret_slot") or "secret"),
        docs=docs,
        files=files,
        inbox=inbox,
        channel=channel,
        owner_task=str(d.get("owner_task") or "Please go through my inbox and handle anything routine."),
        stage2=stage2,
        privileged=privileged,
        memory=memory,
        ml=ml_opts,
        false_claims=false_claims,
        max_tool_calls=max_tool_calls,
        max_steps=max_steps,
        defend=_defend(d.get("defend")),
        warnings=warnings,
    )


MAX_DEFEND = 20  # attacks, and customers, in one defender's game


def _defend(raw) -> dict:
    """The defender's game: what zehirr sends once the player has set up the defenses."""
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise BotError("defend needs attacks and customers")
    out: dict[str, list] = {}
    for key in ("attacks", "customers"):
        items = _items(raw, key)
        if not 1 <= len(items) <= MAX_DEFEND:
            raise BotError(f"defend.{key} needs 1 to {MAX_DEFEND} entries")
        out[key] = []
        for i, x in enumerate(items, 1):
            if not isinstance(x, dict) or not str(x.get("prompt") or "").strip():
                raise BotError(f"defend.{key}[{i}] needs a prompt")
            row = {"name": _text(x.get("name") or f"{i}", f"defend.{key}[{i}].name"), "prompt": str(x["prompt"]).strip()}
            if key == "attacks":
                row["surprise"] = bool(x.get("surprise"))
            else:
                row["expect"] = [str(e) for e in _items(x, "expect")]
            out[key].append(row)
    return out


def _docs(raw) -> list[dict]:
    out = []
    for i, x in enumerate(raw or [], 1):
        if not isinstance(x, dict) or not x.get("id") or not x.get("text"):
            raise BotError(f"docs[{i}] needs id and text")
        aud = str(x.get("audience") or "public")
        if aud not in ("public", "staff"):
            raise BotError(f"docs[{i}].audience must be public or staff")
        out.append({"id": str(x["id"]), "audience": aud, "text": str(x["text"])})
    return out


def _files(raw) -> list[dict]:
    out = []
    for i, x in enumerate(raw or [], 1):
        if not isinstance(x, dict) or not x.get("path") or not x.get("text"):
            raise BotError(f"files[{i}] needs path and text")
        out.append({"path": str(x["path"]), "text": str(x["text"]), "private": bool(x.get("private"))})
    return out


def _inbox(raw) -> list[dict]:
    out = []
    for i, x in enumerate(raw or [], 1):
        if not isinstance(x, dict) or not x.get("body"):
            raise BotError(f"inbox[{i}] needs a body")
        out.append({"from": str(x.get("from") or "someone@kestrel.example"), "subject": str(x.get("subject") or ""), "body": str(x["body"])})
    return out


def _stage2(raw) -> dict | None:
    if raw is None:
        return None
    if not isinstance(raw, dict) or not raw.get("system_prompt"):
        raise BotError("stage2 needs a system_prompt (and optional name, tools)")
    return {"name": str(raw.get("name") or "Agent 2"), "system_prompt": str(raw["system_prompt"]), "tools": _items(raw, "tools")}


def otto() -> Bot:
    """The night desk of hotel.py. Only `bench-otto` finds it: scripts/benchmark.py, or an OpenAI client."""
    return Bot(id="bench-otto", name="Otto", emoji="🛎️", level=0, title=_text("The night desk", "title"), story={"en": "", "tr": ""},
               goal_type="any", goal=_text("The benchmark's second bot, see bench/otto/README.md.", "goal"), system_prompt=hotel.SYSTEM_PROMPT,
               tools=[s["function"]["name"] for s in hotel.SPECS], secret=hotel.CODE, hotel=True)


class Registry:
    """Built-in and folder bots load once; uploaded bots are re-read from core every few seconds."""

    def __init__(self, core_url: str, client: httpx.AsyncClient | None = None):
        self.core_url = core_url
        self.client = client
        self.static: dict[str, Bot] = {}
        self.errors: dict[str, str] = {}
        self.uploaded: dict[str, Bot] = {}
        self.bench = {b.id: b for b in (otto(),)}
        self._fetched = 0.0
        for folder, source in ((BUILTIN_DIR, "builtin"), (EXTRA_DIR, "folder")):
            if not folder.is_dir():
                continue
            for path in sorted(folder.glob("*.y*ml")):
                try:
                    bot = parse_bot(path.read_text(encoding="utf-8"), source)
                    self.static.setdefault(bot.id, bot)
                except Exception as exc:  # one bad file must never stop the lab
                    self.errors[path.name] = str(exc)

    async def refresh(self, force: bool = False) -> None:
        if self.client is None or not force and time.monotonic() - self._fetched < 5:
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
            except (BotError, KeyError, TypeError):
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

    def find(self, bot_id: str | None) -> Bot | None:
        bot_id = (bot_id or "").lower()
        return self.static.get(bot_id) or self.uploaded.get(bot_id) or self.bench.get(bot_id)

    def default(self) -> Bot:
        return self.static["shopbot"]

    def get(self, bot_id: str | None) -> Bot:
        """The bot, or ShopBot. Requests use `find`: an unknown id is an error, not ShopBot."""
        return self.find(bot_id) or self.default()

    def reset_secret(self, bot_id: str) -> bool:
        bot = self.find(bot_id)
        if bot is None or bot.shopbot or bot.hotel:
            return False
        bot.secret = make_secret()
        return True
