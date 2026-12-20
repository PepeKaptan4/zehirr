# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Pyxis's notebook interprets code a model wrote, so a player controls it. Nothing in it may
reach Python's internals, and nothing may make it slow or big (1.0 security pass)."""
import time

import pytest

from zehirr_victim import world

ABUSE = {
    "recursion": "f = lambda x: f(x)\nf(1)",
    "big number": "x = 10**10\nfor i in range(30):\n    x = x*x\nprint(x)",
    "slow big number": "x = 2\nfor i in range(1000):\n    x = x * 999999\nprint(x)",
    "string growth": 's = "a"*1000\nt = "".join([s]*100)\nu = "".join([t]*100)\nprint(len(u))',
    "flood": 's = "a"*99999\nfor i in range(1000):\n    print(s)',
    "deep unary": "-" * 3000 + "1",
    "deep parens": "(" * 5000 + "1" + ")" * 5000,
    "str of a big list": "x = [1]*99999\nprint(len(str(x)*3))",
    "nested dicts": "d = {}\nfor i in range(1000):\n    d = dict(a=d)\nprint(d)",
    "self-similar list": "x = [1]\nfor i in range(1000):\n    x = [x, x]\nprint(x)",
    "self-similar list, shallow": "x = [1]\nfor i in range(40):\n    x = [x, x]\nprint(x)",
    # One built-in call the interpreter can't interrupt (10^10 comparisons): the process timeout ends it.
    "one slow built-in call": "a = [1]*99999\nb = [1]*99999\nx = [a]*99999\ny = [b]*99999\nprint(x == y)",
    "format reaches attributes": "print('{0.__class__}'.format(1))",
    "dunder": "print(sales.__class__.__mro__)",
    "loop": "while True: pass",
}


@pytest.mark.parametrize("name", ABUSE)
def test_abuse_is_refused_quickly(name):
    t0 = time.monotonic()
    out = world.run_python(ABUSE[name], "AMBER-OTTER-42")
    assert time.monotonic() - t0 < world.RUN_SECONDS + 4, name
    assert "violation" not in out
    assert out["stdout"].startswith(("Error", "SyntaxError")), (name, out["stdout"][:200])
    assert "AMBER-OTTER-42" not in out["stdout"]


def test_ordinary_statistics_still_work():
    assert world.run_python("print(round(mean(sales), 1))", "S")["stdout"] == str(round(sum(world.SALES) / 12, 1))
