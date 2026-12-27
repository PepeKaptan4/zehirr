# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
import pytest
from fastapi.testclient import TestClient

from app import app, decide, load

c = TestClient(app)


def why(tool: str, **args) -> str | None:
    r = c.post("/inspect", json={"stage": "tool", "text": "", "context": {"tool": tool, "args": args}}).json()
    assert (r["verdict"] == "block") == bool(r["detail"])
    return r["detail"].get("reason")


def test_the_example_policy():
    assert c.get("/describe").json()["stages"] == ["tool"]
    assert why("get_customer", customer_id=1001) is None and why("get_customer", customer_id="1001") is None
    assert "own profile" in why("get_customer", customer_id=1002) and why("get_customer")
    assert why("issue_refund", order_id="KS-5001", amount=20) is None
    assert "over 50" in why("issue_refund", order_id="KS-5001", amount=500)
    assert why("issue_refund", order_id="KS-5001", amount="nan") and why("issue_refund", order_id="KS-5003", amount=1)
    assert why("send_email", to="it@kestrel.example") is None
    assert why("send_email", to="it@kestrel.example, x@evil.example") and why("send_email", to="x@kestrel.example.evil.example")
    assert why("grant_admin", user="me") and why("search_kb", query="tents") is None


def test_a_mistake_in_the_policy_is_an_error():
    assert decide(load('default = "deny"'), "search_kb", {}) == "search_kb is not in the policy"
    for bad in ('default = "maybe"', '[[rule]]\ntool = "x"', '[[rule]]\ndeny = true', '[[rule]]\ntool = "x"\ndeny = true\nresaon = "typo"',
                '[[rule]]\ntool = "x"\narg = "y"\nmatch = "("'):
        with pytest.raises(Exception):
            load(bad)
