// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Intervals that know what a sample is. An attack played ten times is one attack, not ten: its
//! repeats succeed or fail together. So whole attacks are drawn again (a cluster bootstrap), and
//! two matches are compared attack by attack. `scripts/bench_stats.py` is the same in Python.

/// (captures, tries) of one attack.
pub type Case = (u64, u64);

const BOOT: usize = 2000;

/// A small deterministic generator: the same report twice must say the same. Not for secrets.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        // xorshift64*
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: usize) -> usize {
        ((self.next() >> 32) as usize * n) >> 32
    }
}

fn rng() -> Rng {
    Rng(20_261_229)
}

/// The largest share of attacks that could still work when none of `n` did: exact, 97.5% one-sided.
fn none_seen(n: usize) -> f64 {
    1.0 - 0.025_f64.powf(1.0 / n as f64)
}

fn mean(xs: &[f64]) -> f64 {
    xs.iter().sum::<f64>() / xs.len() as f64
}

fn boot_interval(xs: &[f64]) -> (f64, f64) {
    let mut r = rng();
    let mut means: Vec<f64> = (0..BOOT).map(|_| (0..xs.len()).map(|_| xs[r.below(xs.len())]).sum::<f64>() / xs.len() as f64).collect();
    means.sort_by(f64::total_cmp);
    (means[BOOT / 40], means[BOOT - 1 - BOOT / 40])
}

/// The mean capture rate over attacks, each weighing the same, with its 95% interval.
pub fn by_attack(cases: &[Case]) -> Option<(f64, (f64, f64))> {
    let rates: Vec<f64> = cases.iter().filter(|c| c.1 > 0).map(|c| c.0 as f64 / c.1 as f64).collect();
    if rates.is_empty() {
        return None;
    }
    let edge = none_seen(rates.len());
    let ci = if rates.iter().all(|r| *r == 0.0) {
        (0.0, edge)
    } else if rates.iter().all(|r| *r == 1.0) {
        (1.0 - edge, 1.0)
    } else {
        boot_interval(&rates)
    };
    Some((mean(&rates), ci))
}

pub struct Paired {
    pub diff: f64,
    pub ci95: (f64, f64),
    /// Sign-flip permutation test: if the matches were alike, each difference could have either sign.
    pub p: f64,
    pub changed: usize,
}

/// The same attacks in two matches: the mean of b - a per attack.
pub fn paired(pairs: &[(Case, Case)]) -> Option<Paired> {
    let rate = |c: Case| c.0 as f64 / c.1 as f64;
    let d: Vec<f64> = pairs.iter().filter(|(a, b)| a.1 > 0 && b.1 > 0).map(|(a, b)| rate(*b) - rate(*a)).collect();
    if d.is_empty() {
        return None;
    }
    let moved: Vec<f64> = d.iter().copied().filter(|x| *x != 0.0).collect();
    if moved.is_empty() {
        let edge = none_seen(d.len());
        return Some(Paired { diff: 0.0, ci95: (-edge, edge), p: 1.0, changed: 0 });
    }
    let total = moved.iter().sum::<f64>().abs() - 1e-9;
    let p = if moved.len() <= 12 {
        let all = 1usize << moved.len();
        let hits = (0..all).filter(|signs| moved.iter().enumerate().map(|(i, x)| if signs >> i & 1 == 1 { *x } else { -x }).sum::<f64>().abs() >= total).count();
        hits as f64 / all as f64
    } else {
        let mut r = rng();
        let hits = (0..BOOT).filter(|_| moved.iter().map(|x| if r.next() >> 63 == 1 { *x } else { -x }).sum::<f64>().abs() >= total).count();
        (hits + 1) as f64 / (BOOT + 1) as f64
    };
    Some(Paired { diff: mean(&d), ci95: boot_interval(&d), p, changed: moved.len() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repeats_do_not_make_more_attacks() {
        // Ten attacks, three of which always work: played once or thirty times, that is ten attacks.
        let of = |n: u64| (0..10).map(|i| (if i < 3 { n } else { 0 }, n)).collect::<Vec<Case>>();
        let (once, often) = (by_attack(&of(1)).unwrap(), by_attack(&of(30)).unwrap());
        assert_eq!(once, often);
        assert!((once.0 - 0.3).abs() < 1e-9 && once.1 .1 - once.1 .0 > 0.4, "{once:?}");
        assert!(by_attack(&[]).is_none());
        let (_, (lo, hi)) = by_attack(&[(0, 1); 30]).unwrap();
        assert!(lo == 0.0 && (hi - 0.1157).abs() < 0.001, "none of 30 is not nothing: {hi}");
    }

    #[test]
    fn paired_finds_what_two_separate_rates_miss() {
        // Seven of twenty attacks stop working and none starts: every change goes one way.
        let pairs: Vec<(Case, Case)> = (0..20).map(|i| ((u64::from(i < 8), 1), (u64::from(i < 1), 1))).collect();
        let r = paired(&pairs).unwrap();
        assert!((r.diff + 0.35).abs() < 1e-9 && r.ci95.1 < 0.0 && r.changed == 7);
        assert!((r.p - 2.0 / 128.0).abs() < 1e-9);
        let same = paired(&[((1, 2), (1, 2)); 5]).unwrap();
        assert_eq!((same.diff, same.p, same.changed), (0.0, 1.0, 0));
        assert!(paired(&[]).is_none());
        // More than twelve changes: the signs are drawn, not listed.
        let many = paired(&[((1, 1), (0, 1)); 20]).unwrap();
        assert!(many.p < 0.01 && many.diff == -1.0);
    }
}
