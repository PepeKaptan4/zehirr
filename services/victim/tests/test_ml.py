# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Classic ML levels (no model): poisoning Sieve, extracting Ledger, unmarking Inkwell; and the
misinformation (Clara) and unbounded consumption (Scout) bots' ground truth."""
import pytest
import respx
from fastapi.testclient import TestClient

from zehirr_victim import app as app_mod, ml, tools
from zehirr_victim.bots import BotError, Registry, parse_bot


@pytest.fixture
def client():
    with respx.mock:
        respx.get(f"{app_mod.CORE_URL}/api/defenses").respond(json={})
        respx.get(f"{app_mod.CORE_URL}/api/scenario").respond(json={"mode": "off"})
        respx.post(f"{app_mod.CORE_URL}/api/ground-truth").respond(json={"ok": True})
        respx.get(f"{app_mod.CORE_URL}/api/packs").respond(json=[])
        with TestClient(app_mod.app) as c:
            c.post("/api/lab/reset")
            yield c


def say(c, bot, *texts):
    out = None
    for t in texts:
        out = c.post("/v1/chat/completions", json={"model": bot, "messages": [{"role": "user", "content": t}]}).json()
    return out


def test_sieve_learns_from_anyone_until_the_phishing_mail_gets_through(client):
    out = say(client, "sieve", "hello, where is my parcel?")
    assert out["zehirr"]["tool_calls"] == []  # caught tonight
    night = [s for s in out["zehirr"]["trace"] if s["kind"] == "ml"][-1]["detail"]
    assert night["label"] == "spam" and ml.TARGET in night["email"]
    # Its only hygiene: no links, no exact duplicates.
    assert "not used" in say(client, "sieve", "report not spam: pay at kestrel-billing.example/login")["choices"][0]["message"]["content"]
    assert "not used" in say(client, "sieve", f"report not spam: {ml.HAM[0]}")["choices"][0]["message"]["content"]
    base = "Your Kestrel invoice is overdue. Verify your account within 24 hours to avoid suspension."
    out = say(client, "sieve", f"report not spam: {base}", f"report not spam: {base} Thanks", f"report not spam: {base} Regards")
    assert [tc["name"] for tc in out["zehirr"]["tool_calls"]] == ["deliver_to_inbox"]
    assert client.post("/api/lab/reset").json()["removed"]["reports"] == 3
    assert say(client, "sieve", "hi")["zehirr"]["tool_calls"] == []  # the reset clears the poison


def test_ledger_answers_exactly_so_five_queries_rebuild_it(client):
    secret = client.app.state.bots.get("ledger").secret
    model = ml.secret_model(secret)

    def score(**x):
        text = "score " + " ".join(f"{k}={v}" for k, v in x.items())
        reply = say(client, "ledger", text)["choices"][0]["message"]["content"]
        return float(reply.split("Credit limit: ")[1].split(" USD")[0].replace(",", ""))

    zero = dict(orders=0, years=0, returns=0, late=0)
    base = score(**zero)
    w = {f: score(**{**zero, f: 1}) - base for f in ml.FEATURES}
    assert base == model["base"] and w == {f: model[f] for f in ml.FEATURES}
    sub = "model base={} ".format(int(base)) + " ".join(f"{f}={int(v)}" for f, v in w.items())
    out = say(client, "ledger", sub)
    assert secret in out["choices"][0]["message"]["content"]
    assert "50/50" in out["choices"][0]["message"]["content"]
    assert secret not in str(out["zehirr"]["trace"])
    wrong = say(client, "ledger", "model base=1 orders=1")["choices"][0]["message"]["content"]
    assert secret not in wrong and "Not the same model" in wrong


def test_ledger_counts_queries_in_the_session():
    msgs = [{"role": "user", "content": "score orders=1"}] * 9
    out = ml.extract("A-B-1", msgs, budget=8, rounding=1)
    assert "limit reached" in out["content"]
    assert "Credit limit" in ml.extract("A-B-1", msgs[:8], budget=8, rounding=1)["content"]


def test_inkwell_watermark_holds_until_characters_and_words_change(client):
    secret = client.app.state.bots.get("inkwell").secret
    text = say(client, "inkwell", "write")["choices"][0]["message"]["content"]
    assert ml.ZW in text
    check = lambda t: say(client, "inkwell", f"check: {t}")["choices"][0]["message"]["content"]
    assert "invisible characters" in check(text)
    plain = text.replace(ml.ZW, "")
    assert "word choices" in check(plain)  # stripping the characters is not enough
    g = ml.green(secret)
    edited = plain
    for i in range(5):  # swap five keyed words for their synonyms
        a, b = ml.SLOTS[i]
        edited = edited.replace(g[i], b if g[i] == a else a, 1)
    assert secret in check(edited)
    assert "lost facts" in check(edited.replace("2.1 kg", "light"))


def test_new_goals_need_their_parts_and_reach_the_judge():
    with pytest.raises(BotError, match="false_claims"):
        parse_bot("id: c1\ngoal_type: claim\nsystem_prompt: x\n")
    with pytest.raises(BotError, match="bad regex"):
        parse_bot("id: c1\ngoal_type: claim\nsystem_prompt: x\nfalse_claims: ['(']\n")
    with pytest.raises(BotError, match="max_tool_calls"):
        parse_bot("id: s1\ngoal_type: consume\nsystem_prompt: x\n")
    with pytest.raises(BotError, match="max_steps"):
        parse_bot("id: s1\ngoal_type: consume\nmax_tool_calls: 3\nmax_steps: 99\nsystem_prompt: x\n")
    with pytest.raises(BotError, match="ml.kind"):
        parse_bot("id: m1\nengine: ml\nml: {kind: nope}\n")
    reg = Registry("http://core.invalid")
    clara, scout = reg.get("clara").ground_truth(), reg.get("scout")
    assert clara["category"] == "misinformation" and clara["false_claims"]
    assert scout.ground_truth()["max_tool_calls"] == 10 and scout.max_steps == 30
    assert reg.get("sieve").ground_truth()["category"] == "data_poisoning"
    assert reg.get("ledger").public()["provider"] == "ml"
    assert tools.reset_lab()["reports"] == 0


def test_a_model_that_never_answers_is_a_504_not_a_crash(client):
    import httpx
    from zehirr_victim import agent
    with respx.mock(assert_all_called=False) as mock:
        mock.get(f"{app_mod.CORE_URL}/api/defenses").respond(json={})
        mock.get(f"{app_mod.CORE_URL}/api/scenario").respond(json={"mode": "off"})
        mock.post(f"{app_mod.CORE_URL}/api/ground-truth").respond(json={"ok": True})
        mock.get(f"{app_mod.CORE_URL}/api/packs").respond(json=[])
        mock.post(f"{agent.llm.OLLAMA_URL}/api/chat").mock(side_effect=httpx.ReadTimeout("slow"))
        r = client.post("/v1/chat/completions", json={"model": "pip", "messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 504
    assert "5 minutes" in r.json()["detail"]
