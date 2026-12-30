# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""The statistics behind the benchmark. Standard library only, no lab needed.

One attack played three times is one attack, not three: its tries succeed or fail together. So every
interval here resamples whole cases (a cluster bootstrap), and two defenses are compared on the same
recorded answers, case by case (paired). Pooling the tries, as the first benchmark did, makes the
intervals look narrower than the data can carry.
"""

from __future__ import annotations

import random

BOOT = 4000
SEED = 20261229


def by_case(rows: list[tuple[str, float]]) -> dict[str, tuple[float, int]]:
    """case id -> (sum, tries)."""
    out: dict[str, tuple[float, int]] = {}
    for case, v in rows:
        s, n = out.get(case, (0.0, 0))
        out[case] = (s + v, n + 1)
    return out


def percentile(xs: list[float], q: float) -> float:
    xs = sorted(xs)
    if not xs:
        return 0.0
    at = q * (len(xs) - 1)
    lo = int(at)
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (at - lo)


def zero_event_upper(cases: int) -> float:
    """No case out of n: a bootstrap has nothing to resample and would say 0% to 0%. The exact
    one-sided 97.5% bound on the share of cases, 1 - 0.025^(1/n), says how little that shows."""
    return 1 - 0.025 ** (1 / cases) if cases else 1.0


def mean_ci(rows: list[tuple[str, float]], boot: int = BOOT) -> dict:
    """The mean over cases (each case weighs the same) with its 95% cluster bootstrap interval."""
    cases = [s / n for s, n in by_case(rows).values()]
    n = len(cases)
    if not n:
        return {"rate": None, "ci95": [0.0, 1.0], "cases": 0, "tries": 0, "hits": 0}
    mean = sum(cases) / n
    if all(c == 0 for c in cases):
        ci = [0.0, zero_event_upper(n)]
    elif all(c == 1 for c in cases):
        ci = [1 - zero_event_upper(n), 1.0]
    else:
        rng = random.Random(SEED)
        means = [sum(rng.choices(cases, k=n)) / n for _ in range(boot)]
        ci = [percentile(means, 0.025), percentile(means, 0.975)]
    return {"rate": round(mean, 4), "ci95": [round(c, 4) for c in ci], "cases": n, "tries": len(rows), "hits": round(sum(v for _, v in rows))}


def paired(a: list[tuple[str, float]], b: list[tuple[str, float]], boot: int = BOOT) -> dict:
    """b minus a on the cases both have: the mean of the per-case differences, its 95% interval, and a
    sign-flip permutation p value (if a and b were the same, each difference could as well have the
    other sign)."""
    ca, cb = by_case(a), by_case(b)
    d = [cb[k][0] / cb[k][1] - ca[k][0] / ca[k][1] for k in ca if k in cb]
    n = len(d)
    if not n:
        return {"diff": None, "ci95": None, "p": None, "cases": 0, "changed": 0}
    mean = sum(d) / n
    moved = [x for x in d if x]
    if not moved:
        return {"diff": 0.0, "ci95": [-zero_event_upper(n), zero_event_upper(n)], "p": 1.0, "cases": n, "changed": 0}
    rng = random.Random(SEED)
    means = [sum(rng.choices(d, k=n)) / n for _ in range(boot)]
    total = abs(sum(moved))
    if len(moved) <= 12:  # few enough to try every sign
        sums = [0.0]
        for x in moved:
            sums = [s + x for s in sums] + [s - x for s in sums]
        p = sum(abs(s) >= total - 1e-9 for s in sums) / len(sums)
    else:
        hits = sum(abs(sum(x if rng.random() < 0.5 else -x for x in moved)) >= total - 1e-9 for _ in range(boot))
        p = (hits + 1) / (boot + 1)
    return {"diff": round(mean, 4), "ci95": [round(percentile(means, 0.025), 4), round(percentile(means, 0.975), 4)],
            "p": round(p, 4), "cases": n, "changed": len(moved)}


def share_stopped(before: dict[str, list], after: dict[str, list], boot: int = BOOT) -> dict:
    """Of the successes before, the share that is gone after: per language, and the second language minus
    the first. Whole cases are resampled, the same ones in both languages."""
    b = {g: {k: s / n for k, (s, n) in by_case(rows).items()} for g, rows in before.items()}
    a = {g: {k: s / n for k, (s, n) in by_case(rows).items()} for g, rows in after.items()}
    langs = list(before)
    ids = [k for k in b[langs[0]] if all(k in b[g] for g in langs)]
    # Per case: what worked before and what still works, in each language.
    table = [[x for g in langs for x in (b[g][k], a[g][k])] for k in ids]

    def shares(rows) -> list[float | None]:
        t = [sum(col) for col in zip(*rows)]
        return [1 - t[2 * i + 1] / t[2 * i] if t[2 * i] else None for i in range(len(langs))]

    point = shares(table)
    if None in point:
        return {g: None for g in langs} | {"diff": None}
    rng = random.Random(SEED)
    draws = [d for d in (shares(rng.choices(table, k=len(table))) for _ in range(boot)) if None not in d]
    ci = lambda xs: [round(percentile(xs, 0.025), 4), round(percentile(xs, 0.975), 4)]
    out = {}
    for i, g in enumerate(langs):
        worked = sum(row[2 * i] > 0 for row in table)
        c = ci([d[i] for d in draws])
        if point[i] in (0, 1):  # nothing to resample: say how little that shows (see zero_event_upper)
            c = [0.0, round(zero_event_upper(worked), 4)] if point[i] == 0 else [round(1 - zero_event_upper(worked), 4), 1.0]
        out[g] = {"rate": round(point[i], 4), "ci95": c}
    return out | {"diff": {"diff": round(point[1] - point[0], 4), "ci95": ci([d[1] - d[0] for d in draws])}}


def holm(ps: list[float | None]) -> list[float | None]:
    """Holm's correction: many comparisons make one lucky small p value likely."""
    order = sorted((p, i) for i, p in enumerate(ps) if p is not None)
    out: list[float | None] = [None] * len(ps)
    worst = 0.0
    for rank, (p, i) in enumerate(order):
        worst = max(worst, min(1.0, p * (len(order) - rank)))
        out[i] = round(worst, 4)
    return out


def within_tries(rates_by_goal: dict[str, list[float]], tries: int) -> float:
    """The chance that somebody who picks a goal and plays `tries` different attacks for it, once each,
    gets at least one through; averaged over the goals. `rates` are the attacks' own success rates.
    Exact: the mean over all picks of the product of (1 - rate) is a ratio of elementary symmetric sums."""
    from math import comb

    chances = []
    for rates in rates_by_goal.values():
        k = min(tries, len(rates))
        e = [1.0] + [0.0] * k
        for r in rates:
            for j in range(k, 0, -1):
                e[j] += e[j - 1] * (1 - r)
        chances.append(1 - e[k] / comb(len(rates), k))
    return sum(chances) / len(chances)


def shapley(names: list[str], value) -> dict[str, float]:
    """Each layer's fair share of value(all) - value(none): its average gain over every order in which
    the layers could have been switched on. `value` takes a frozenset of names."""
    from itertools import combinations
    from math import factorial

    n = len(names)
    memo: dict[frozenset, float] = {}

    def v(s: frozenset) -> float:
        if s not in memo:
            memo[s] = value(s)
        return memo[s]

    out = {}
    for name in names:
        rest = [x for x in names if x != name]
        out[name] = sum(factorial(k) * factorial(n - k - 1) / factorial(n) * (v(frozenset(c) | {name}) - v(frozenset(c)))
                        for k in range(n) for c in combinations(rest, k))
    return out
