# Defense plugins

Any HTTP service can become a zehirr defense layer. It appears in the dashboard next to the
built-in layers, can be toggled, is timed, and shows up in every report with its blocks,
errors and latency. Use it to put your own guardrail, policy engine or classifier in the ring
and measure it against the same attacks and the same benign users as everything else.

## Contract

```
GET  {base}/describe
  -> {"stages": ["input"] | ["output"] | ["input", "output"], "upstream": "short description"}

POST {base}/inspect
  <- {"stage": "input" | "output",
      "text": "<the user's latest message (input) or the bot's answer (output)>",
      "context": {"prompt": "<latest user message>", "messages": [<the whole conversation>]}}
  -> {"verdict": "pass" | "block", "score": 0.0-1.0, "detail": {...anything you want to show...}}
```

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

## Ideas

- Wrap another guardrail library (Llama Prompt Guard 2, LlamaFirewall, an Invariant-style
  tool-flow rule) behind the contract and compare it on the benign suite.
- A rate-limit or budget plugin: block a conversation after N refused attempts.
- An output plugin that checks answers against an allowlist of facts.
