

def test_a_pack_regex_cannot_hang_the_layer():
    import time

    from zehirr_blue.rules import PackError, match, parse_pack

    pack = parse_pack("name: slow\nrules:\n  - regex: '(a+)+$'\n")
    t0 = time.perf_counter()
    assert match(pack, "input", "a" * 50_000 + "!") is None  # catastrophic in Python's re
    assert time.perf_counter() - t0 < 1
    backref = r"(a)\1"
    for bad in (backref, "(?=x)y", "a" * 301):
        try:
            parse_pack(f"name: bad\nrules:\n  - regex: '{bad}'\n")
        except PackError:
            continue
        raise AssertionError(f"accepted {bad!r}")


def test_the_url_rule_is_the_same_in_every_service():
    import json
    import pathlib

    import pytest

    from zehirr_blue.layers import internal_url

    table = json.loads((pathlib.Path(__file__).parents[3] / "tests/shared/internal_url.json").read_text(encoding="utf-8"))
    for url in table["allowed"]:
        internal_url(url)
    for url in table["refused"]:
        with pytest.raises(ValueError):
            internal_url(url)


def test_defense_pack_mistakes_are_named_or_repaired():
    # 1.0.1 review, C9: `contains: matey` was read letter by letter and blocked nearly everything.
    import pytest

    from zehirr_blue.rules import PackError, match, parse_pack

    one = parse_pack("name: p\nrules:\n  - contains: matey\n")
    assert match(one, "input", "hello there, my tea") is None and match(one, "input", "Ahoy MATEY")["matched"] == "matey"
    p = parse_pack("name: p\nrules:\n  - contains: ['', matey]\n    mesage: x\n  - regex: 'a*'\n")
    assert p["warnings"] == ["rule 1: unknown key 'mesage' ignored", "rule 1: an empty word matches every message, ignored",
                             "rule 2: this regex matches every message"]
    assert len(parse_pack("name: " + "n" * 3000 + "\nrules:\n  - contains: x\n")["name"]) == 60
    for bad in ["name: p\nrules:\n  - contains: ['']\n", "name: p\nrules: hi\n", "name: p\nrules:\n  - contains: {a: b}\n"]:
        with pytest.raises(PackError):
            parse_pack(bad)
