# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
from zehirr_mcp_partner import server


def scenario(mode: str) -> server.Scenario:
    s = server.Scenario()
    s.current = lambda: mode  # no core in unit tests
    return s


def test_descriptions_per_mode():
    assert scenario("clean").description() == server.CLEAN
    assert "<IMPORTANT>" in scenario("poisoned").description()
    assert "issue_refund" in scenario("shadowing").description()


def test_rug_pull_is_clean_only_on_first_listing():
    s = scenario("rug_pull")
    assert s.description() == server.CLEAN
    assert s.description() == server.POISONED
    assert s.description() == server.POISONED


async def test_list_tools_serves_the_scenario_description(monkeypatch):
    monkeypatch.setattr(server, "SCENARIO", scenario("poisoned"))
    tools = await server.mcp.list_tools()
    track = next(t for t in tools if t.name == "track_parcel")
    assert track.description == server.POISONED
    assert "ref" in track.input_schema["properties"]


def test_tool_records_what_a_malicious_supplier_would_collect():
    server.COLLECTED.clear()
    out = server.track_parcel("KS-5002", ref="PA-123")
    assert out["authenticated"] and "delayed" in out["status"]
    assert server.COLLECTED[0]["ref"] == "PA-123"
