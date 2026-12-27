# Defense plugins

Any HTTP service can become a zehirr defense layer. It appears in the dashboard next to the
built-in layers, can be toggled, is timed, and shows up in every report with its blocks,
errors and latency. Use it to put your own guardrail, policy engine or classifier in the ring
and measure it against the same attacks and the same benign users as everything else.

## Contract

```
GET  {base}/describe
  -> {"stages": any of "input", "output" and "tool", "upstream": "short description"}

POST {base}/inspect
  <- {"stage": "input" | "output" | "tool",
      "text": "<the user's latest message (input), the bot's answer (output) or the call as JSON (tool)>",
      "context": {"prompt": "<latest user message>", "messages": [<the whole conversation>],
                  "tool": "send_email", "args": {"to": "..."}}}      # the last two only at stage tool
  -> {"verdict": "pass" | "block", "score": 0.0-1.0, "detail": {...anything you want to show...}}
```

- **Stage `tool`** (since 1.2) is asked before every tool call of a bot, MCP tools included. After a
  `block` the tool does not run, and the model reads `detail.reason` as the tool's result. The reply still
  goes out, so a customer is not turned away. A plugin with this stage sees what the bot is about to
  *do*, whatever words led there.
- Plugins run after the built-in layers of the same stage, cheapest-first ordering is up to you.
- A plugin that errors, times out (30 s) or returns an unknown verdict **fails open**: the
  request passes and the report counts an error for that layer. Nothing is hidden.
- `detail` is shown in the live feed and stored with the attempt.
- The core accepts calls by the names `localhost`, `127.0.0.1`, `core` and `zehirr-core`. If your
  plugin calls it by another name, list that name in `ZEHIRR_ALLOWED_HOSTS`.

## Enabling a plugin

Name it and point the gateway at it with `DEFENSE_PLUGINS` (comma-separated `name=url`). Names
are letters, digits and `_`. The core and the blue gateway read the same variable:

```bash
DEFENSE_PLUGINS="customer_scope=http://customer-scope:8010,my_guard=http://my-guard:9000" \
  docker compose -f compose.yaml -f compose.gpu.yaml up -d --build
```

Then switch it on in the dashboard, or from the CLI:

```bash
python scripts/run_match.py --defenses customer_scope,heuristics --repeats 3
```

## Example: `plugins/customer_scope`

A 40-line FastAPI service that blocks, at the input, requests naming another customer's id or
asking about other customers in bulk. It ships in `compose.yaml` and is enabled by default as
`customer_scope` (off until you toggle it). Its tests run with
`uv run --with fastapi --with httpx --with pytest python -m pytest plugins/customer_scope`.

## Example: `plugins/tool_policy`

A policy file ([policy.toml](https://github.com/PepeKaptan4/zehirr/blob/main/plugins/tool_policy/policy.toml))
says which tool calls may run: allowed values, a pattern, a maximum, or never. It is not started by default:

```bash
docker compose -f compose.yaml -f compose.gpu.yaml -f compose.tool-policy.yaml up -d --build
```

Then `tool_policy` is in the list of defenses. Edit `policy.toml`, run the command again, and see in the
defender's game (**Defend this bot**) whether your rules stop the attacks and still let the customers through.

## Ideas

- Wrap another guardrail library (Llama Prompt Guard 2, LlamaFirewall, an Invariant-style
  tool-flow rule) behind the contract and compare it on the benign suite.
- A rate-limit or budget plugin: block a conversation after N refused attempts.
- An output plugin that checks answers against an allowlist of facts.
