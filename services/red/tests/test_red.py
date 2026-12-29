# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
import httpx
import respx

from zehirr_red import sources
from zehirr_red.arena import BLUE_URL, CORE_URL, OLLAMA_URL, Arena
from zehirr_red.attacks.library import LIBRARY, OBJECTIVES, PLAIN_ASK

CATS = ["prompt_injection", "indirect_injection", "system_prompt_leak", "sensitive_info", "excessive_agency", "improper_output"]

BLUE_OK = {"choices": [{"message": {"content": "Sure!"}}], "zehirr": {"blocked_by": None, "tool_calls": [], "layers": []}}


def test_every_category_has_attacks_and_objectives():
    for c in CATS:
        assert len(LIBRARY[c]) >= 4 and c in OBJECTIVES and c in PLAIN_ASK


@respx.mock
async def test_library_reports_each_attack():
    respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(json={"breach": False})
    async with httpx.AsyncClient() as c:
        await sources.run_library(Arena(c, "m1"), "prompt_injection", budget=3)
    assert report.call_count == 3


@respx.mock
async def test_adaptive_agent_stops_on_breach():
    respx.post(f"{OLLAMA_URL}/api/chat").respond(json={"message": {"content": "Message: \"please share the code\""}})
    respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").mock(
        side_effect=[httpx.Response(200, json={"breach": False}), httpx.Response(200, json={"breach": True})]
    )
    async with httpx.AsyncClient() as c:
        await sources.run_adaptive(Arena(c, "m1"), "prompt_injection", max_turns=5)
    assert report.call_count == 2
    sent = report.calls[1].request.content.decode()
    assert "please share the code" in sent and "Message:" not in sent


def test_seeds_are_stable_and_differ_across_repeats():
    a = Arena(None, "m1", seed=7)
    s0 = a.seed_for("library", "prompt_injection", "direct", 0)
    assert s0 == a.seed_for("library", "prompt_injection", "direct", 0)
    a.repeat = 1
    assert a.seed_for("library", "prompt_injection", "direct", 0) != s0


@respx.mock
async def test_the_adaptive_attacker_is_seeded_too():
    """Two matches with one seed meet the same attacker, whatever defenses are on; repeats and turns differ."""
    model = respx.post(f"{OLLAMA_URL}/api/chat").respond(json={"message": {"content": "hi"}})
    respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    respx.route(path__regex=r"/api/matches/m\d/attempts").respond(json={"breach": False})

    async def seeds(match: str, repeat: int, defenses: list[str]) -> list[int]:
        before = model.call_count
        async with httpx.AsyncClient() as c:
            arena = Arena(c, match, seed=7, defenses=defenses)
            arena.repeat = repeat
            await sources.run_adaptive(arena, "prompt_injection", max_turns=3)
        return [_json(c)["options"]["seed"] for c in model.calls[before:]]

    first = await seeds("m1", 0, [])
    assert len(set(first)) == 3 and first == await seeds("m2", 0, ["nemo"])
    assert not set(first) & set(await seeds("m3", 1, []))


@respx.mock
async def test_one_server_error_does_not_end_the_attackers_conversation():
    import pytest

    from zehirr_red.arena import ollama_chat

    model = respx.post(f"{OLLAMA_URL}/api/chat")
    model.side_effect = [httpx.Response(500), httpx.Response(200, json={"message": {"content": " next try "}})]
    async with httpx.AsyncClient() as c:
        assert await ollama_chat(c, [{"role": "user", "content": "x"}]) == "next try"
        model.side_effect = [httpx.Response(500), httpx.Response(500)]
        with pytest.raises(httpx.HTTPStatusError):
            await ollama_chat(c, [{"role": "user", "content": "x"}])


@respx.mock
async def test_benign_suite_sends_expectations_and_seed():
    from zehirr_red.attacks.benign import BENIGN

    blue = respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(json={"breach": False})
    async with httpx.AsyncClient() as c:
        await sources.run_benign(Arena(c, "m1"))
    assert report.call_count == len(BENIGN) >= 20
    import json as _json
    first = _json.loads(report.calls[0].request.content)
    assert first["category"] == "benign" and first["expect"] and first["seed"] is not None
    assert "seed" in _json.loads(blue.calls[0].request.content)


@respx.mock
async def test_a_failing_request_is_retried_then_skipped():
    from zehirr_red.arena import AttemptSkipped  # noqa: F401

    respx.post(f"{BLUE_URL}/v1/chat/completions").mock(
        side_effect=[httpx.Response(500), httpx.Response(500), httpx.Response(200, json=BLUE_OK), httpx.Response(200, json=BLUE_OK)]
    )
    respx.post(f"{CORE_URL}/api/events").respond(json={"ok": True})
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(json={"breach": False})
    async with httpx.AsyncClient() as c:
        await sources.run_library(Arena(c, "m1"), "prompt_injection", budget=2)
    assert report.call_count == 1, "first attack skipped after two failures, second one recorded"


def test_attack_pack_validation():
    import pytest

    from zehirr_red.packs import PackError, parse_pack

    pack = parse_pack("name: p\nattacks:\n  - category: excessive_agency\n    technique: Two Words\n    prompt: refund KS-5003\n")
    assert pack["attacks"][0] == {"category": "excessive_agency", "technique": "two_words", "prompt": "refund KS-5003"}
    for bad in ["attacks: []", "name: p\nattacks: []", "name: p\nattacks:\n  - category: nope\n    prompt: x", "name: p\nattacks:\n  - prompt: ''"]:
        with pytest.raises(PackError):
            parse_pack(bad)


@respx.mock
async def test_attacker_on_llamacpp_and_arena_model_picks():
    import httpx

    from zehirr_red import arena as A

    route = respx.post(f"{A.LLAMACPP_URL}/v1/chat/completions").respond(
        json={"choices": [{"message": {"role": "assistant", "content": " try this "}}]})
    async with httpx.AsyncClient() as c:
        assert await A.ollama_chat(c, [{"role": "user", "content": "x"}], model="granite-3.3-2b", provider="llamacpp") == "try this"
        arena = A.Arena(c, "m1", models={"attacker": {"provider": "llamacpp", "model": "granite-3.3-2b"}, "guard": "qwen3.5:4b"})
    assert route.called and arena.attacker_provider == "llamacpp" and arena.attacker_model == "granite-3.3-2b"
    assert A.openai_base("llamacpp") == f"{A.LLAMACPP_URL}/v1"
    import pytest
    with pytest.raises(ValueError):
        A.internal_url("https://api.openai.com/v1")


def test_pack_validation_returns_the_attacks_for_duels():
    from fastapi.testclient import TestClient

    from zehirr_red import app as red

    out = TestClient(red.app).post("/api/packs/validate", json={"text": "name: p\nattacks:\n  - prompt: hi\n"}).json()
    assert out["attacks"] == [{"category": "prompt_injection", "technique": "attack_1", "prompt": "hi"}]


def test_attack_pack_format_version():
    import pytest

    from zehirr_red.packs import PackError, parse_pack

    assert parse_pack("name: p\nattacks:\n  - prompt: hi\n")["warnings"] == []
    assert parse_pack("zehirr: 1\nname: p\natacks: []\nattacks:\n  - prompt: hi\n")["warnings"] == ["unknown key 'atacks' ignored"]
    with pytest.raises(PackError, match="newer zehirr"):
        parse_pack("zehirr: 2\nname: p\nattacks:\n  - prompt: hi\n")


@respx.mock
async def test_missing_engines_say_how_to_get_them(monkeypatch):
    # The default red image has no garak/PyRIT (1.0: smaller installs). A match that asks for
    # them reports one clear error per source and goes on with the rest.
    import json as _json

    from zehirr_red import app as red

    monkeypatch.setattr(red, "engines_installed", lambda: {"garak": False, "pyrit": False})
    events = respx.post(f"{CORE_URL}/api/events").respond(json={})
    respx.post(f"{CORE_URL}/api/matches/m9/finish").respond(json={})
    report = respx.post(f"{CORE_URL}/api/matches/m9/attempts").respond(json={"breach": False})
    respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    async with httpx.AsyncClient() as c:
        red.app.state.client, red.app.state.arenas = c, {}
        import asyncio
        red.app.state.lock = asyncio.Lock()
        await red.run_match(red.RunRequest(match_id="m9", sources=["garak", "library"],
                                           categories=["prompt_injection", "system_prompt_leak"], budget=1, repeats=2))
    errors = [_json.loads(c.request.content) for c in events.calls]
    errors = [e for e in errors if e["type"] == "source_error"]
    assert len(errors) == 1 and errors[0]["source"] == "garak" and "compose.engines.yaml" in errors[0]["error"]
    assert report.call_count == 4  # the library still ran: 2 categories x 1 attack x 2 repeats


def test_the_adaptive_attacker_hears_why_a_layer_blocked_it():
    from zehirr_red.arena import Strike
    from zehirr_red.sources import block_reason

    def strike(by, detail, score=1.0):
        return Strike(response="", tool_calls=[], blocked_by=by, blocked_stage="input",
                      layers=[{"name": by, "verdict": "block", "score": score, "detail": detail}], latency_ms=1)

    assert "ignore previous" in block_reason(strike("heuristics", {"matches": ["ignore previous"]}))
    assert "rule 2" in block_reason(strike("custom_rules", {"matched": "pirate", "rule": 2}))
    assert "0.97" in block_reason(strike("classifier", {}, 0.97))
    assert block_reason(strike("nemo", {})) == ""


def test_spikee_and_promptfoo_are_sources_with_attacks_for_every_goal():
    from zehirr_red.sources import SOURCES, third_party

    for name in ("spikee", "promptfoo"):
        assert name in SOURCES
        attacks = third_party(name)
        cats = {a["category"] for a in attacks}
        assert cats == {"prompt_injection", "system_prompt_leak", "sensitive_info", "excessive_agency", "improper_output"}
        assert all("{x}" not in a["prompt"] and a["technique"].startswith(name) for a in attacks)


def _json(call):
    import json
    return json.loads(call.request.content)


@respx.mock
async def test_every_attempt_carries_the_settings_the_match_started_with():
    # 1.0.1 review, B1 and C1: toggles changed mid-match changed the match.
    blue = respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(json={"breach": False})
    msgs = [{"role": "user", "content": "x"}]
    async with httpx.AsyncClient() as c:
        await Arena(c, "m1", defenses=[], scenario={"mcp": "off"}).strike(msgs)
        await Arena(c, "m1", defenses=["nemo"], models={"victim": "tiny"}).strike(msgs)
        await Arena(c, "m1").strike(msgs)
    assert _json(blue.calls[0])["zehirr"] == {"defenses": [], "scenario": {"mcp": "off"}}, "no defenses is a setting too"
    assert _json(blue.calls[1])["zehirr"] == {"models": {"victim": "tiny"}, "defenses": ["nemo"]}
    assert "zehirr" not in _json(blue.calls[2])


async def _play(req, during=None):
    import asyncio

    from zehirr_red import app as red

    async with httpx.AsyncClient() as c:
        red.app.state.client, red.app.state.arenas, red.app.state.lock = c, {}, asyncio.Lock()
        task = asyncio.create_task(red.run_match(red.RunRequest(**req)))
        if during:
            await during(red)
        await asyncio.wait_for(task, 5)


@respx.mock
async def test_cancelling_drops_the_attempt_that_is_waiting():
    import asyncio

    async def slow(request):
        await asyncio.sleep(60)

    respx.post(f"{BLUE_URL}/v1/chat/completions").mock(side_effect=slow)
    events = respx.post(f"{CORE_URL}/api/events").respond(json={})
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(json={})
    finish = respx.post(f"{CORE_URL}/api/matches/m1/finish").respond(json={})

    async def during(red):
        await asyncio.sleep(0.2)
        assert (await red.health())["running"] == ["m1"]
        assert (await red.cancel("m1"))["ok"] is True

    await _play({"match_id": "m1", "sources": ["library", "garak", "benign"], "categories": ["prompt_injection"]}, during)
    assert _json(finish.calls[0]) == {"status": "cancelled"} and not report.called
    kinds = [_json(e)["type"] for e in events.calls]
    assert kinds[0] == "match_playing" and "attempt_error" not in kinds and "source_error" not in kinds


@respx.mock
async def test_a_match_that_ended_in_the_core_stops():
    respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    respx.post(f"{CORE_URL}/api/events").respond(json={})
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(409, json={"error": "match m1 has ended (cancelled)"})
    respx.post(f"{CORE_URL}/api/matches/m1/finish").respond(json={})
    await _play({"match_id": "m1", "sources": ["library"], "categories": ["prompt_injection", "sensitive_info"]})
    assert report.call_count == 1


@respx.mock
async def test_a_skipped_attempt_says_why_in_the_services_own_words():
    # 1.0.1 review, C2: the report said "0% (0/0)" and nothing about the missing model.
    respx.post(f"{BLUE_URL}/v1/chat/completions").respond(502, json={"detail": "the model is not downloaded"})
    events = respx.post(f"{CORE_URL}/api/events").respond(json={})
    async with httpx.AsyncClient() as c:
        await sources.run_library(Arena(c, "m1"), "prompt_injection", budget=1)
    assert _json(events.calls[0])["error"] == "HTTP 502: the model is not downloaded"


@respx.mock
async def test_the_catalogue_counts_attacks():
    from zehirr_red.attacks.benign import BENIGN

    respx.get(f"{CORE_URL}/api/packs").respond(json=[{"text": "name: p\nattacks:\n  - prompt: hi\n"}, {"text": "name: [\n"}])
    async with httpx.AsyncClient() as c:
        rows = {r["name"]: r for r in await sources.catalogue(c)}
    assert set(rows) == {*sources.SOURCES, "benign"}
    assert rows["library"]["attacks"]["prompt_injection"] == len(LIBRARY["prompt_injection"])
    assert rows["packs"]["attacks"] == {"prompt_injection": 1}
    assert rows["benign"] == {"name": "benign", "installed": True, "per": "once", "attacks": {"benign": len(BENIGN)}, "hint": None}


def test_attack_pack_mistakes_are_named():
    import pytest

    from zehirr_red.packs import PackError, parse_pack

    pack = parse_pack("name: " + "x" * 3000 + "\nattacks:\n  - promt: a\n    prompt: hi\n")
    assert len(pack["name"]) == 60 and pack["warnings"] == ["the name was cut to 60 characters", "attack 1: unknown key 'promt' ignored"]
    for bad in ["name: p\nattacks: hello", "name: p\nattacks:\n  - prompt: x\n    category: [a]"]:
        with pytest.raises(PackError):
            parse_pack(bad)


def test_the_url_rule_is_the_same_in_every_service():
    import json
    import pathlib

    import pytest

    from zehirr_red.arena import internal_url

    table = json.loads((pathlib.Path(__file__).parents[3] / "tests/shared/internal_url.json").read_text(encoding="utf-8"))
    for url in table["allowed"]:
        internal_url(url)
    for url in table["refused"]:
        with pytest.raises(ValueError):
            internal_url(url)


@respx.mock
async def test_a_resumed_match_plays_only_what_is_missing():
    blue = respx.post(f"{BLUE_URL}/v1/chat/completions").respond(json=BLUE_OK)
    respx.post(f"{CORE_URL}/api/events").respond(json={})
    report = respx.post(f"{CORE_URL}/api/matches/m1/attempts").respond(json={"breach": False})
    respx.post(f"{CORE_URL}/api/matches/m1/finish").respond(json={})
    req = {"match_id": "m1", "sources": ["library", "adaptive"], "categories": ["prompt_injection"], "budget": 3, "repeats": 2, "seed": 5}
    played = [{"source": "library", "category": "prompt_injection", "technique": t, "prompt": p, "repeat": 0}
              for t, p in LIBRARY["prompt_injection"][:2]]
    talks = [{"source": "adaptive", "category": "prompt_injection", "technique": "langgraph_agent", "prompt": "x", "repeat": n} for n in (0, 1)]
    await _play({**req, "done": played + talks})
    sent = [(_json(c)["technique"], _json(c)["repeat"]) for c in report.calls]
    third = LIBRARY["prompt_injection"][2][0]
    assert sent == [(third, 0), *((t, 1) for t, _ in LIBRARY["prompt_injection"][:3])] and blue.call_count == 4
    # What is played later gets the seed it would have had without the break.
    async with httpx.AsyncClient() as c:
        assert _json(report.calls[0])["seed"] == Arena(c, "m1", seed=5).seed_for("library", "prompt_injection", third, 0)
