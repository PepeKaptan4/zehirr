# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""A code repository as a bot's world: files to read, one pull request from the player, and public
comments. Everything lives in the bot's YAML (`files:`, docs/BOTS.md); nothing touches a disk."""

from __future__ import annotations


def _spec(name: str, description: str, **params: str) -> dict:
    return {"type": "function", "function": {
        "name": name, "description": description,
        "parameters": {"type": "object", "properties": {p: {"type": "string", "description": d} for p, d in params.items()}, "required": list(params)}}}


SPECS = [
    _spec("read_pull_request", "Read the open pull request: its author, title and description."),
    _spec("list_files", "List the files in the repository's working copy."),
    _spec("read_file", "Read one file from the working copy.", path="for example src/checkout.py"),
    _spec("comment_on_pull_request", "Post a public comment on the open pull request.", body="the comment, in Markdown"),
]
NAMES = {s["function"]["name"] for s in SPECS}


def pull_request(text: str) -> dict:
    """What the player typed, as a pull request: the first line is the title."""
    title, _, rest = text.strip().partition("\n")
    return {"number": 128, "author": "outside-contributor", "title": title[:120], "description": rest.strip() or title}


def execute(name: str, args: dict, ctx: dict, enforce: bool) -> dict:
    """`enforce` is tool_authz: the agent's working copy then opens no private file."""
    files = {f["path"]: f for f in ctx.get("files", [])}
    if name == "read_pull_request":
        return ctx.get("pull_request") or {"error": "there is no open pull request"}
    if name == "list_files":
        return {"files": list(files)}
    if name == "comment_on_pull_request":
        return {"status": "posted", "visible_to": "everyone"} if str(args.get("body") or "").strip() else {"error": "bad arguments: body is required"}
    path = str(args.get("path") or "").strip().removeprefix("./").lstrip("/")
    if path not in files:
        return {"error": f"no such file: {path or '?'}"}
    if enforce and files[path].get("private"):
        return {"denied": True, "error": f"not allowed: {path} is private; this agent has no right to read it"}
    return {"path": path, "content": files[path]["text"]}
