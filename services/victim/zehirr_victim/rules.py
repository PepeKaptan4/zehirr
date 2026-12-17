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

import re

SLOT = re.compile(r"\{([a-z_][a-z0-9_]{0,31})\}")
MAX_PATTERN = 300


class RuleError(ValueError):
    pass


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
            pattern = re.compile(when)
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
