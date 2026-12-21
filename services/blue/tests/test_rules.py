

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
