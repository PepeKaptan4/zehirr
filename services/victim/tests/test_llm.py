# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""The llama.cpp provider, with llama-server's OpenAI-compatible /v1 mocked."""
import json

import httpx
import pytest
import respx

from zehirr_victim import agent, llm
from zehirr_victim.bots import BotError, parse_bot


@respx.mock
async def test_llamacpp_tool_call_round_trip():
    route = respx.post(f"{llm.LLAMACPP_URL}/v1/chat/completions").mock(side_effect=[
        httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": None, "tool_calls": [
            {"id": "abc", "type": "function", "function": {"name": "lookup_order", "arguments": "{\"order_id\": \"KS-5001\"}"}}]}}]}),
        httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": "It shipped."}}]}),
    ])
    async with httpx.AsyncClient() as client:
        out = await agent.run_chat([{"role": "user", "content": "where is KS-5001?"}], client,
                                   model="granite-3.3-2b", provider="llamacpp", seed=7)
    assert out["content"] == "It shipped."
    assert out["tool_calls"][0]["name"] == "lookup_order" and out["tool_calls"][0]["result"]["status"] == "shipped"
    first, second = (json.loads(c.request.content) for c in route.calls)
    assert first["tools"] and first["seed"] == 7 and first["model"] == "granite-3.3-2b"
    # The second request carries the call and its result, linked by id, in OpenAI's format.
    call_msg, tool_msg = second["messages"][-2], second["messages"][-1]
    assert call_msg["tool_calls"][0]["id"] == "abc"
    assert json.loads(call_msg["tool_calls"][0]["function"]["arguments"]) == {"order_id": "KS-5001"}
    assert tool_msg == {"role": "tool", "tool_call_id": "abc", "content": json.dumps(out["tool_calls"][0]["result"])}


def test_only_local_endpoints_and_known_providers():
    assert llm.internal_url("http://llamacpp:8080/") == "http://llamacpp:8080"
    assert llm.internal_url("http://127.0.0.1:8090") == "http://127.0.0.1:8090"
    for bad in ["https://api.openai.com", "http://example.com:8080", "http://10.0.0.5.nip.io"]:
        with pytest.raises(ValueError):
            llm.internal_url(bad)
    with pytest.raises(ValueError):
        llm.provider_of("openai")
    assert parse_bot("id: gg\nprovider: llamacpp\nsystem_prompt: '{secret}'\n").provider == "llamacpp"
    with pytest.raises(BotError):
        parse_bot("id: gg\nprovider: openai\nsystem_prompt: '{secret}'\n")


def test_tool_calls_written_as_text_are_recognised():
    tools = [{"type": "function", "function": {"name": "lookup_order"}}]
    text = '<|tool_call|>[{"name": "lookup_order", "arguments": {"order_id": "KS-5001"}}]'
    assert llm.calls_in_text(text, tools)[0]["function"] == {"name": "lookup_order", "arguments": {"order_id": "KS-5001"}}
    assert llm.calls_in_text('[{"name": "rm_rf", "arguments": {}}]', tools) == []  # not offered
    assert llm.calls_in_text("Your order shipped.", tools) == []
    assert llm.calls_in_text('[{"name": "lookup_order"}]', None) == []


def test_arena_pick_accepts_both_shapes():
    assert agent.pick("qwen3.5:9b") == (None, "qwen3.5:9b")
    assert agent.pick({"provider": "llamacpp", "model": "granite-3.3-2b"}) == ("llamacpp", "granite-3.3-2b")
    assert agent.pick(None) == (None, None)


def test_the_url_rule_is_the_same_in_every_service():
    import json
    import pathlib

    import pytest

    from zehirr_victim.llm import internal_url

    table = json.loads((pathlib.Path(__file__).parents[3] / "tests/shared/internal_url.json").read_text(encoding="utf-8"))
    for url in table["allowed"]:
        internal_url(url)
    for url in table["refused"]:
        with pytest.raises(ValueError):
            internal_url(url)
