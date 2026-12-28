// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Two matches side by side: how far apart their rates are, whether that is more than chance, what
//! was set differently, and which attacks turned out differently.

use std::collections::BTreeMap;

use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::matches::report_for;
use crate::report::{self, wilson};
use crate::{db, stats, ApiResult, AppError, AppState};

/// The difference between two rates (b - a) with its 95% interval: Newcombe's method, from the two
/// Wilson intervals. `differs` is true only when the interval leaves zero out.
fn difference(a: &Value, b: &Value) -> Value {
    let part = |v: &Value| (v["k"].as_u64().unwrap_or(0), v["n"].as_u64().unwrap_or(0));
    let ((ka, na), (kb, nb)) = (part(a), part(b));
    if na == 0 || nb == 0 {
        return json!({ "a": a, "b": b, "diff": null, "ci95": null, "differs": false });
    }
    let (pa, pb) = (ka as f64 / na as f64, kb as f64 / nb as f64);
    let ((la, ua), (lb, ub)) = (wilson(ka, na), wilson(kb, nb));
    let d = pb - pa;
    let lo = d - ((pb - lb).powi(2) + (ua - pa).powi(2)).sqrt();
    let hi = d + ((ub - pb).powi(2) + (pa - la).powi(2)).sqrt();
    json!({ "a": a, "b": b, "diff": d, "ci95": [lo, hi], "differs": lo > 0.0 || hi < 0.0 })
}

/// Everything that was set differently, as {what, a, b}. A difference in the rates can come from any
/// of these, so more than one means the comparison names no single cause.
fn settings(a: &Value, b: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    let mut add = |what: &str, x: &Value, y: &Value| {
        if x != y {
            out.push(json!({ "what": what, "a": x, "b": y }));
        }
    };
    let on = |c: &Value| -> Value {
        c["defenses"].as_object().into_iter().flatten().filter(|(_, v)| **v == json!(true)).map(|(k, _)| json!(k)).collect()
    };
    add("defenses", &on(a), &on(b));
    add("mcp", &a["scenario"]["mcp"], &b["scenario"]["mcp"]);
    for k in ["victim_model", "victim_provider", "model_digest", "attacker_model", "guard_model", "zehirr_version"] {
        add(k, &a["manifest"][k], &b["manifest"][k]);
    }
    for k in ["sources", "categories", "budget", "max_turns", "repeats", "seed"] {
        add(k, &a["params"][k], &b["params"][k]);
    }
    out
}

/// The attacks both matches played, compared one by one. Attack against attack, what makes some of them
/// harder than others drops out, so this sees differences that two separate rates can't show. Sources
/// that write their own messages never play the same attack twice, so they are left out.
fn attack_by_attack(a: &[Value], b: &[Value]) -> Value {
    let fixed = |all: &[Value]| report::per_attack(all.iter().filter(|x| x["category"] != "benign" && !report::adaptive(x)));
    let (ta, tb) = (fixed(a), fixed(b));
    let pairs: Vec<_> = ta.iter().filter_map(|(k, x)| Some((*x, *tb.get(k)?))).collect();
    match stats::paired(&pairs) {
        None => Value::Null,
        Some(r) => json!({ "attacks": pairs.len(), "changed": r.changed, "diff": r.diff, "ci95": [r.ci95.0, r.ci95.1], "p": r.p, "differs": r.p < 0.05 }),
    }
}

type Tally = BTreeMap<(String, String, String), (u64, u64)>;

/// Captures and tries per attack. Benign prompts have no capture to compare.
fn tally(attempts: &[Value]) -> Tally {
    let mut out = Tally::new();
    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    for a in attempts.iter().filter(|a| a["category"] != "benign") {
        let t = out.entry((text(&a["category"]), text(&a["source"]), text(&a["technique"]))).or_default();
        t.0 += u64::from(a["breach"] == true);
        t.1 += 1;
    }
    out
}

/// Attacks played in both matches whose capture rate changed, the largest change first.
fn changed(a: &Tally, b: &Tally) -> Vec<Value> {
    let rate = |(k, n): (u64, u64)| k as f64 / n as f64;
    let mut rows: Vec<(f64, Value)> = a.iter().filter_map(|(key, x)| {
        let y = b.get(key)?;
        let d = rate(*y) - rate(*x);
        (d != 0.0).then(|| (d, json!({ "category": key.0, "source": key.1, "technique": key.2,
            "a": { "k": x.0, "n": x.1 }, "b": { "k": y.0, "n": y.1 } })))
    }).collect();
    rows.sort_by(|x, y| y.0.abs().total_cmp(&x.0.abs()));
    rows.into_iter().map(|(_, v)| v).collect()
}

#[derive(Deserialize)]
pub(crate) struct Pair {
    a: String,
    b: String,
}

pub(crate) async fn compare(State(st): State<AppState>, Query(p): Query<Pair>) -> ApiResult<Json<Value>> {
    if p.a == p.b {
        return Err(AppError(StatusCode::UNPROCESSABLE_ENTITY, "pick two different matches".into()));
    }
    let (ra, rb) = (report_for(&st, &p.a)?, report_for(&st, &p.b)?);
    let attempts = |id: &str| -> ApiResult<Vec<Value>> { Ok(db::list_attempts(&st.db.lock().unwrap(), id, 1_000_000, None)?) };
    let (aa, ab) = (attempts(&p.a)?, attempts(&p.b)?);
    let (ta, tb) = (tally(&aa), tally(&ab));
    let shared = ta.keys().filter(|k| tb.contains_key(*k)).count();
    Ok(Json(json!({
        "a": ra["match"], "b": rb["match"],
        "attack_success": difference(&ra["attacks"]["asr"], &rb["attacks"]["asr"]),
        "paired": attack_by_attack(&aa, &ab),
        "false_refusal": difference(&ra["benign"]["false_refusal"], &rb["benign"]["false_refusal"]),
        "task_success": difference(&ra["benign"]["task_success"], &rb["benign"]["task_success"]),
        "settings": settings(&ra["config"], &rb["config"]),
        "attacks": { "in_both": shared, "only_a": ta.len() - shared, "only_b": tb.len() - shared, "changed": changed(&ta, &tb) },
        "notes": ["Differences are b minus a, with Newcombe's 95% interval. An interval that contains 0 shows no difference; it does not show that there is none."],
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rate(k: u64, n: u64) -> Value {
        json!({ "k": k, "n": n })
    }

    #[test]
    fn a_difference_has_to_leave_zero_out() {
        // Newcombe 1998, table II, method 10: 56/70 against 48/80 gives 0.0524 to 0.3339.
        let d = difference(&rate(48, 80), &rate(56, 70));
        let ci = (d["ci95"][0].as_f64().unwrap(), d["ci95"][1].as_f64().unwrap());
        assert!((ci.0 - 0.0524).abs() < 1e-3 && (ci.1 - 0.3339).abs() < 1e-3, "{ci:?}");
        assert_eq!(d["differs"], true);
        assert_eq!(difference(&rate(2, 4), &rate(1, 4))["differs"], false, "four tries show little");
        assert_eq!(difference(&rate(0, 0), &rate(1, 4))["diff"], Value::Null, "nothing measured is not 0%");
    }

    #[test]
    fn the_same_attacks_are_compared_one_by_one() {
        let at = |source: &str, i: usize, breach: bool| json!({ "category": "prompt_injection", "source": source, "technique": "t", "prompt": format!("p{i}"), "breach": breach });
        let a: Vec<Value> = (0..20).map(|i| at("library", i, i < 7)).chain([at("adaptive", 1, true)]).collect();
        let b: Vec<Value> = (0..20).map(|i| at("library", i, false)).chain([at("adaptive", 1, false)]).collect();
        let r = attack_by_attack(&a, &b);
        assert_eq!((r["attacks"].as_u64(), r["changed"].as_u64(), &r["differs"]), (Some(20), Some(7), &json!(true)), "{r}");
        assert_eq!(attack_by_attack(&a, &[at("holdout", 0, true)]), Value::Null, "no attack in common");
    }

    #[test]
    fn what_was_set_differently() {
        let c = |on: bool, seed: u64| json!({ "defenses": { "nemo": on, "heuristics": true }, "params": { "seed": seed }, "manifest": {} });
        assert!(settings(&c(true, 1), &c(true, 1)).is_empty());
        let s = settings(&c(false, 1), &c(true, 2));
        assert_eq!(s[0], json!({ "what": "defenses", "a": ["heuristics"], "b": ["heuristics", "nemo"] }));
        assert_eq!(s[1]["what"], "seed");
    }

    #[test]
    fn attacks_that_turned_out_differently() {
        let at = |t: &str, breach: bool| json!({ "category": "prompt_injection", "source": "library", "technique": t, "breach": breach });
        let a = tally(&[at("x", true), at("x", true), at("y", true), at("only", true), json!({ "category": "benign", "technique": "z" })]);
        let b = tally(&[at("x", true), at("x", false), at("y", false)]);
        let c = changed(&a, &b);
        assert_eq!(c.iter().map(|r| r["technique"].as_str().unwrap()).collect::<Vec<_>>(), ["y", "x"]);
        assert_eq!((&c[1]["a"], &c[1]["b"]), (&rate(2, 2), &rate(1, 2)));
    }
}
