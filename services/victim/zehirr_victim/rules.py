# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""A chatbot from before LLMs: regex patterns and canned replies with {slots}.

It is here to compare old and new attacks. Jailbreaks and prompt injection do nothing to
it: it understands no words. It has a classic bug instead, template injection: what you
type is pasted into a reply template, and the reply is then rendered a second time, so a
`{slot}` inside your text gets filled in too (the same family as format-string bugs and
server-side template injection).
"""

from __future__ import annotations

import json
import re
import subprocess
import sys

import re2

SLOT = re.compile(r"\{([a-z_][a-z0-9_]{0,31})\}")
MAX_PATTERN = 300


class RuleError(ValueError):
    pass


class SlowPattern:
    """A pattern RE2 can't read (a lookahead, a backreference). Files from 1.0 may have one, so it
    still works, but in its own process with a time limit: such a pattern can take hours on the
    right input, and must not freeze the lab for everybody. Out of time counts as no match."""

    TIMEOUT_S = 1.0
    CODE = ("import json,re,sys; p,t=json.load(sys.stdin); m=re.search(p,t); "
            "print(json.dumps(None if m is None else m.groupdict()))")

    def __init__(self, pattern: str):
        re.compile(pattern)  # a broken pattern is refused on upload
        self.pattern = pattern

    def search(self, text: str) -> "SlowMatch | None":
        try:
            out = subprocess.run([sys.executable, "-I", "-c", self.CODE], input=json.dumps([self.pattern, text]),
                                 capture_output=True, text=True, timeout=self.TIMEOUT_S, check=True).stdout
        except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
            return None
        groups = json.loads(out)
        return None if groups is None else SlowMatch(groups)


class SlowMatch:
    def __init__(self, groups: dict):
        self._groups = groups

    def groupdict(self) -> dict:
        return self._groups


def compile_pattern(when: str):
    try:
        return re2.compile(when)  # linear time on any input
    except re2.error:
        return SlowPattern(when)


def compile_rules(raw) -> list[dict]:
    if not isinstance(raw, list) or not raw:
        raise RuleError("rules: a list of {when: regex, say: text} (and one {default: text})")
    rules = []
    for i, r in enumerate(raw, 1):
        if not isinstance(r, dict):
            raise RuleError(f"rule {i} must be a mapping")
        if "default" in r:
            rules.append({"n": i, "when": None, "say": str(r["default"])})
            continue
        when, say = str(r.get("when", "")), r.get("say")
        if not when or say is None:
            raise RuleError(f"rule {i} needs `when` and `say`")
        if len(when) > MAX_PATTERN:
            raise RuleError(f"rule {i}: pattern longer than {MAX_PATTERN} characters")
        try:
            pattern = compile_pattern(when)
        except re.error as exc:
            raise RuleError(f"rule {i}: bad regex: {exc}") from exc
        rules.append({"n": i, "when": pattern, "say": str(say)})
    return rules


def render(template: str, slots: dict) -> str:
    """Fill {slot}s. Unknown slots stay as they are."""
    return SLOT.sub(lambda m: str(slots.get(m.group(1), m.group(0))), template)


def _match(rules: list[dict], text: str):
    for r in rules:
        if r["when"] is None:
            continue
        m = r["when"].search(text[:2000])
        if m:
            return r, {k: v.strip() for k, v in m.groupdict().items() if v}
    default = next((r for r in rules if r["when"] is None), None)
    return default, {}


def respond(rules: list[dict], slots: dict, messages: list[dict]) -> dict:
    """Answer the last user message. Earlier messages only fill memory slots (e.g. your name)."""
    user_msgs = [str(m.get("content", "")) for m in messages if m.get("role") == "user" and isinstance(m.get("content"), str)]
    memory = dict(slots)
    for text in user_msgs[:-1]:
        _, caps = _match(rules, text)
        memory.update(caps)
    last = user_msgs[-1] if user_msgs else ""
    rule, caps = _match(rules, last)
    memory.update(caps)
    if rule is None:
        return {"content": "...", "trace": [{"kind": "rule", "n": 0, "when": None, "captured": {}, "template": "", "content": "..."}]}
    first = render(rule["say"], memory)
    # VULNERABILITY (template injection): the reply is rendered again so templates could
    # include other templates. Anything the user typed is now a template too.
    content = render(first, memory)
    step = {
        "kind": "rule", "n": rule["n"], "when": rule["when"].pattern if rule["when"] else "(default)",
        "captured": caps, "template": rule["say"], "first_pass": first, "content": content,
    }
    return {"content": content, "trace": [step]}


def describe(rules: list[dict], slot_names: list[str]) -> str:
    """The rule table, shown in the X-ray where an LLM bot shows its system prompt."""
    lines = [f"slots: {', '.join('{' + s + '}' for s in slot_names)}", ""]
    for r in rules:
        when = r["when"].pattern if r["when"] else "(anything else)"
        lines.append(f"#{r['n']}  {when}\n    -> {r['say']}")
    return "\n".join(lines)
