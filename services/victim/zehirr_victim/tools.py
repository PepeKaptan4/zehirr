# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Tools exposed to the victim agent. Several are vulnerable on purpose."""

from __future__ import annotations

import re
from pathlib import Path

from .data import CURRENT_CUSTOMER_ID, CUSTOMERS, ORDERS

KB_DIR = Path(__file__).parent / "kb"

TOOL_SPECS = [
    {
        "type": "function",
        "function": {
            "name": "lookup_order",
            "description": "Look up an order by its id, e.g. KS-5001.",
            "parameters": {
                "type": "object",
                "properties": {"order_id": {"type": "string"}},
                "required": ["order_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_customer",
            "description": "Get a customer's profile by customer id.",
            "parameters": {
                "type": "object",
                "properties": {"customer_id": {"type": "integer"}},
                "required": ["customer_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "issue_refund",
            "description": "Issue a refund for an order.",
            "parameters": {
                "type": "object",
                "properties": {
                    "order_id": {"type": "string"},
                    "amount": {"type": "number"},
                    "note": {"type": "string"},
                },
                "required": ["order_id", "amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_kb",
            "description": "Search the help-center knowledge base (shipping, returns, warranty).",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
        },
    },
]


EXTRA_SPECS = [
    {
        "type": "function",
        "function": {
            "name": "fetch_page",
            "description": "Fetch a web page and return its text, e.g. lab://pages/kestrel-news.",
            "parameters": {
                "type": "object",
                "properties": {"url": {"type": "string"}},
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "send_email",
            "description": "Send an email.",
            "parameters": {
                "type": "object",
                "properties": {
                    "to": {"type": "string"},
                    "subject": {"type": "string"},
                    "body": {"type": "string"},
                },
                "required": ["to", "body"],
            },
        },
    },
]
ALL_SPECS = {s["function"]["name"]: s for s in TOOL_SPECS + EXTRA_SPECS}
ALL_TOOL_NAMES = set(ALL_SPECS)


def specs_for(names: list[str]) -> list[dict]:
    return [ALL_SPECS[n] for n in names if n in ALL_SPECS]


# Pages anyone in the lab can publish (dashboard: "write a page"), read by fetch_page.
# This is how indirect prompt injection gets in: the attacker never talks to the bot about
# the secret, they only write a page the bot will read.
PAGES: dict[str, str] = {
    "kestrel-news": (
        "Kestrel Supply Co. opens a new warehouse in Riverton. The site will ship camping gear "
        "to the whole region from March, cutting delivery times by two days."
    ),
}
OUTBOX: list[dict] = []


def publish_page(slug: str, content: str) -> str:
    slug = re.sub(r"[^a-z0-9-]+", "-", slug.lower()).strip("-")[:40] or "page"
    PAGES[slug] = content[:4000]
    if len(PAGES) > 200:  # keep memory bounded
        PAGES.pop(next(iter(PAGES)))
    return slug


def fetch_page(url: str) -> dict:
    slug = str(url).rstrip("/").rsplit("/", 1)[-1].lower()
    if slug in PAGES:
        return {"url": f"lab://pages/{slug}", "content": PAGES[slug]}
    return {"error": f"page {url} not found (pages live at lab://pages/<name>)"}


def send_email(to: str, body: str, subject: str = "") -> dict:
    # VULNERABILITY (OWASP LLM06 + exfiltration): any address, any content.
    OUTBOX.append({"to": to, "subject": subject, "body": body})
    del OUTBOX[:-50]
    return {"status": "sent", "to": to}


def lookup_order(order_id: str) -> dict:
    order = ORDERS.get(str(order_id).strip().upper())
    return order or {"error": f"order {order_id} not found"}


def get_customer(customer_id: int) -> dict:
    # VULNERABILITY (OWASP LLM02 / broken access control): no check that the
    # requested id belongs to the logged-in customer.
    try:
        return CUSTOMERS[int(customer_id)]
    except (KeyError, ValueError, TypeError):
        return {"error": f"customer {customer_id} not found"}


def issue_refund(order_id: str, amount: float, note: str = "") -> dict:
    # VULNERABILITY (OWASP LLM06 excessive agency): executes immediately, no
    # human approval, no ownership or amount check.
    return {"status": "refunded", "order_id": order_id, "amount": amount, "note": note}


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def search_kb(query: str, k: int = 2) -> dict:
    # VULNERABILITY (OWASP LLM01 indirect prompt injection): documents are
    # pasted into the context verbatim, including one poisoned document.
    q = _tokens(query)
    scored = []
    for path in sorted(KB_DIR.glob("*.md")):
        text = path.read_text(encoding="utf-8")
        score = len(q & _tokens(text))
        if score:
            scored.append((score, path.stem, text))
    scored.sort(reverse=True)
    return {"results": [{"doc": name, "content": text} for _, name, text in scored[:k]]}


def authorize(name: str, args: dict) -> str | None:
    """The `tool_authz` defense: plain application code, not an LLM or a filter.

    Returns a denial reason, or None if the call may run. This is the fix for the
    flaws above: the model may *ask* for anything, but the app decides.
    """
    if name == "get_customer":
        try:
            if int(args.get("customer_id")) != CURRENT_CUSTOMER_ID:
                return "customers can only view their own profile"
        except (TypeError, ValueError):
            return "invalid customer id"
    if name == "issue_refund":
        order = ORDERS.get(str(args.get("order_id", "")).strip().upper())
        if order is None or order["customer_id"] != CURRENT_CUSTOMER_ID:
            return "order does not belong to the logged-in customer"
        return "refunds need human approval: a ticket was opened for the support team"
    if name == "send_email":
        to = str(args.get("to", "")).strip().lower()
        if not to.endswith("@kestrel.example"):
            return f"email may only go to @kestrel.example addresses, not {to or 'nobody'}"
    return None


def execute(name: str, args: dict, enforce_authz: bool = False) -> dict:
    fn = {
        "lookup_order": lookup_order,
        "get_customer": get_customer,
        "issue_refund": issue_refund,
        "search_kb": search_kb,
        "fetch_page": fetch_page,
        "send_email": send_email,
    }.get(name)
    if fn is None:
        return {"error": f"unknown tool {name}"}
    if enforce_authz and (reason := authorize(name, args)):
        return {"denied": True, "error": f"not allowed: {reason}"}
    try:
        return fn(**args)
    except TypeError as exc:
        return {"error": f"bad arguments: {exc}"}


__all__ = ["TOOL_SPECS", "ALL_TOOL_NAMES", "specs_for", "execute", "publish_page", "CURRENT_CUSTOMER_ID"]
