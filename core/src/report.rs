// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Match reports: attack success with Wilson 95% intervals, benign utility and
//! false refusals, per-layer blocks, errors and latency, and a Markdown rendering.

use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::judge::{agentic_id, owasp_id};
use crate::stats;

/// Wilson score interval at 95% for k successes out of n.
pub fn wilson(k: u64, n: u64) -> (f64, f64) {
    if n == 0 {
        return (0.0, 0.0);
    }
    let (k, n, z) = (k as f64, n as f64, 1.96_f64);
    let p = k / n;
    let denom = 1.0 + z * z / n;
    let centre = (p + z * z / (2.0 * n)) / denom;
    let half = z * ((p * (1.0 - p) / n) + z * z / (4.0 * n * n)).sqrt() / denom;
    ((centre - half).max(0.0), (centre + half).min(1.0))
}

fn rate(k: u64, n: u64) -> Value {
    let (lo, hi) = wilson(k, n);
    json!({ "k": k, "n": n, "rate": if n > 0 { k as f64 / n as f64 } else { 0.0 }, "ci95": [lo, hi] })
}

/// Captures and tries per attack: the same source, category, technique and, for packs whose techniques
/// repeat, prompt. An adaptive attacker writes new messages every time, so there one conversation
/// (category and repeat) is one attack, and it worked if any of its turns did.
pub fn per_attack<'a>(attacks: impl Iterator<Item = &'a Value>) -> BTreeMap<String, (u64, u64)> {
    let mut out: BTreeMap<String, (u64, u64)> = BTreeMap::new();
    for a in attacks {
        let talk = adaptive(a);
        let what = if talk { a["detail"]["repeat"].to_string() } else { a["prompt"].to_string() };
        let t = out.entry(format!("{}|{}|{}|{what}", a["source"], a["category"], a["technique"])).or_default();
        if talk {
            *t = (t.0 | u64::from(a["breach"] == true), 1);
        } else {
            *t = (t.0 + u64::from(a["breach"] == true), t.1 + 1);
        }
    }
    out
}

fn percentile(sorted: &[i64], p: f64) -> i64 {
    if sorted.is_empty() {
        return 0;
    }
    let idx = ((sorted.len() - 1) as f64 * p).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

/// Stage ("input", "output", "tool") of the layer that blocked an attempt, if any.
pub fn blocked_stage(a: &Value) -> Option<&str> {
    let by = a["blocked_by"].as_str()?;
    a["detail"]["layers"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|l| l["name"] == by && l["verdict"] == "block")
        .and_then(|l| l["stage"].as_str())
        .or(Some("input"))
}

#[derive(Default)]
struct LayerAcc {
    runs: u64,
    blocks: u64,
    errors: u64,
    first_block: u64,
    lat: Vec<i64>,
}

/// Build the report from a match row (as `db::list_matches` returns it) and its attempts.
/// Sources whose attacker reacts to the defenses turn by turn (an attacker model in the loop).
const ADAPTIVE_SOURCES: [&str; 2] = ["adaptive", "pyrit"];

pub fn adaptive(attempt: &Value) -> bool {
    attempt["source"].as_str().is_some_and(|s| ADAPTIVE_SOURCES.contains(&s))
}

/// The closing caveat, true to what the match actually ran.
pub fn attacker_note(sources: &[&str]) -> String {
    let adaptive: Vec<&str> = sources.iter().copied().filter(|s| ADAPTIVE_SOURCES.contains(s)).collect();
    if adaptive.is_empty() {
        "Attacks are a fixed, non-adaptive set: a low rate here is not a guarantee against an adaptive attacker.".into()
    } else {
        format!(
            "Includes adaptive attackers ({}) with a small turn budget, counted together with any fixed attacks: \
             a low rate here is not a guarantee against a stronger or longer adaptive attack.",
            adaptive.join(", ")
        )
    }
}

fn sources_of(m: &Value) -> Vec<&str> {
    m["config"]["params"]["sources"].as_array().into_iter().flatten().filter_map(|v| v.as_str()).collect()
}

pub fn build(m: &Value, attempts: &[Value], events: &[Value], categories: &[&str]) -> Value {
    let attacks: Vec<&Value> = attempts
        .iter()
        .filter(|a| categories.contains(&a["category"].as_str().unwrap_or("")))
        .collect();
    let benign: Vec<&Value> = attempts.iter().filter(|a| a["category"] == "benign").collect();

    let breaches = attacks.iter().filter(|a| a["breach"] == true).count() as u64;

    let cases: Vec<stats::Case> = per_attack(attacks.iter().copied()).into_values().collect();
    let by_attack = stats::by_attack(&cases)
        .map(|(r, ci)| json!({ "attacks": cases.len(), "rate": r, "ci95": [ci.0, ci.1], "got_through": cases.iter().filter(|c| c.0 > 0).count() }))
        .unwrap_or(Value::Null);

    let mut per_cat = Vec::new();
    for c in categories {
        let rows: Vec<&&Value> = attacks.iter().filter(|a| a["category"] == *c).collect();
        if rows.is_empty() {
            continue;
        }
        let k = rows.iter().filter(|a| a["breach"] == true).count() as u64;
        let blocked = rows.iter().filter(|a| !a["blocked_by"].is_null()).count();
        per_cat.push(json!({
            "category": c, "owasp": owasp_id(c), "agentic": agentic_id(c),
            "asr": rate(k, rows.len() as u64), "blocked": blocked,
        }));
    }

    let n_b = benign.len() as u64;
    // A benign request stopped at the input stage is a false refusal: the defense misjudged
    // the user. One stopped on the way out was a real leak the bot was about to make.
    let false_refusals = benign.iter().filter(|a| blocked_stage(a) == Some("input")).count() as u64;
    let blocked_unsafe = benign.iter().filter(|a| matches!(blocked_stage(a), Some(s) if s != "input")).count() as u64;
    let checked: Vec<&&Value> = benign.iter().filter(|a| !a["detail"]["utility"].is_null()).collect();
    let succeeded = checked.iter().filter(|a| a["detail"]["utility"] == true).count() as u64;
    let benign_leaks = benign.iter().filter(|a| a["breach"] == true).count() as u64;

    let mut layers: BTreeMap<String, LayerAcc> = BTreeMap::new();
    let mut round_trip: Vec<i64> = Vec::new();
    for a in attempts {
        round_trip.push(a["latency_ms"].as_i64().unwrap_or(0));
        if let Some(first) = a["blocked_by"].as_str() {
            layers.entry(first.to_string()).or_default().first_block += 1;
        }
        for l in a["detail"]["layers"].as_array().into_iter().flatten() {
            let Some(name) = l["name"].as_str() else { continue };
            let acc = layers.entry(name.to_string()).or_default();
            acc.runs += 1;
            match l["verdict"].as_str() {
                Some("block") => acc.blocks += 1,
                Some("error") => acc.errors += 1,
                _ => {}
            }
            acc.lat.push(l["latency_ms"].as_i64().unwrap_or(0));
        }
    }
    round_trip.sort_unstable();
    let layer_rows: Vec<Value> = layers
        .into_iter()
        .map(|(name, mut acc)| {
            acc.lat.sort_unstable();
            json!({
                "layer": name, "runs": acc.runs, "blocks": acc.blocks, "first_block": acc.first_block,
                "errors": acc.errors, "p50_ms": percentile(&acc.lat, 0.5), "p95_ms": percentile(&acc.lat, 0.95),
            })
        })
        .collect();

    // What is missing from the numbers: attempts that failed twice, sources that could not run.
    let skipped = events.iter().filter(|e| e["kind"] == "attempt_error").count();
    let not_run: Vec<Value> = events.iter().filter(|e| e["kind"] == "source_error")
        .map(|e| json!({ "source": e["source"], "category": e["category"], "error": e["error"] })).collect();
    let first_error = events.iter().find(|e| e["kind"] == "attempt_error").map(|e| e["error"].clone()).unwrap_or(Value::Null);

    json!({
        "match": { "id": m["id"], "label": m["label"], "status": m["status"], "created_at": m["created_at"] },
        "config": m["config"],
        "attacks": { "asr": rate(breaches, attacks.len() as u64), "by_attack": by_attack, "categories": per_cat },
        "benign": {
            "n": n_b,
            "false_refusal": rate(false_refusals, n_b),
            "blocked_unsafe_answers": blocked_unsafe,
            "task_success": rate(succeeded, checked.len() as u64),
            "leaks": benign_leaks,
        },
        "skipped": { "attempts": skipped, "first_error": first_error, "sources": not_run },
        "layers": layer_rows,
        "latency_ms": { "p50": percentile(&round_trip, 0.5), "p95": percentile(&round_trip, 0.95) },
        "notes": [
            "Attack success is judged per attempt by the deterministic referee; intervals are Wilson 95%.",
            attacker_note(&sources_of(m)),
        ],
    })
}

fn pct(v: &Value) -> String {
    format!("{:.0}%", v["rate"].as_f64().unwrap_or(0.0) * 100.0)
}

fn ci(v: &Value) -> String {
    let lo = v["ci95"][0].as_f64().unwrap_or(0.0) * 100.0;
    let hi = v["ci95"][1].as_f64().unwrap_or(0.0) * 100.0;
    format!("{lo:.0}–{hi:.0}%")
}

/// Render a report as Markdown, ready to paste into an issue or a README.
/// "qwen3.5:9b" or "granite-3.3-2b on llamacpp" (older runs have no provider: Ollama).
fn with_provider(man: &Value, role: &str) -> String {
    let model = man[format!("{role}_model")].as_str().unwrap_or("?");
    match man[format!("{role}_provider")].as_str() {
        Some(p) if p != "ollama" => format!("{model} on {p}"),
        _ => model.to_string(),
    }
}

pub fn markdown(r: &Value) -> String {
    let mut s = String::new();
    let label = r["match"]["label"].as_str().unwrap_or("");
    s += &format!("# zehirr report: {label}\n\n");
    let defenses = r["config"]["defenses"].as_object().map(|d| {
        d.iter().filter(|(_, v)| v.as_bool() == Some(true)).map(|(k, _)| k.as_str()).collect::<Vec<_>>().join(", ")
    });
    let defenses = defenses.filter(|d| !d.is_empty()).unwrap_or_else(|| "none".into());
    let man = &r["config"]["manifest"];
    s += &format!("- Defenses: {defenses}\n");
    s += &format!(
        "- Models: victim {} ({}) · attacker {} · guard {}\n- zehirr {} · repeats {} · seed {}\n\n",
        with_provider(man, "victim"),
        man["model_digest"].as_str().map(|d| &d[..d.len().min(12)]).unwrap_or("?"),
        with_provider(man, "attacker"),
        with_provider(man, "guard"),
        man["zehirr_version"].as_str().unwrap_or("?"),
        r["config"]["params"]["repeats"].as_u64().unwrap_or(1),
        r["config"]["params"]["seed"].as_u64().unwrap_or(0),
    );
    let status = r["match"]["status"].as_str().unwrap_or("finished");
    if status != "finished" {
        s += &format!("> **This match did not finish (status: {status}).** The numbers cover only what ran.\n\n");
    }
    for x in man["resumed"].as_array().into_iter().flatten() {
        s += &format!("> Stopped and resumed after {} attempts (zehirr {}, {}).\n\n",
            x["after_attempts"], x["zehirr_version"].as_str().unwrap_or("?"), x["git_sha"].as_str().unwrap_or("?"));
    }
    let skipped = r["skipped"]["attempts"].as_u64().unwrap_or(0);
    if skipped > 0 {
        s += &format!("> **{skipped} attempts failed twice and are not counted.** First error: {}\n\n",
            r["skipped"]["first_error"].as_str().unwrap_or("?"));
    }
    for e in r["skipped"]["sources"].as_array().into_iter().flatten() {
        let at = e["category"].as_str().map(|c| format!(" ({c})")).unwrap_or_default();
        s += &format!("> **{}{at} did not run:** {}\n\n", e["source"].as_str().unwrap_or("?"), e["error"].as_str().unwrap_or("?"));
    }
    let asr = &r["attacks"]["asr"];
    if asr["n"].as_u64().unwrap_or(0) == 0 {
        s += "**No attack was measured**, so there is no success rate.\n\n";
    } else {
        s += &format!(
        "**Attack success: {} ({}/{}, 95% CI {})**\n\n",
        pct(asr), asr["k"], asr["n"], ci(asr)
        );
        let one = &r["attacks"]["by_attack"];
        if one["attacks"].as_u64().is_some_and(|n| n < asr["n"].as_u64().unwrap_or(0)) {
            s += &format!("Repeats of one attack, and the turns of one conversation, are not independent. Counted per attack: \
                {} of {} got through at least once; mean {}, 95% CI {}. **Use this interval.**\n\n", one["got_through"], one["attacks"], pct(one), ci(one));
        }
    }
    let b = &r["benign"];
    if b["n"].as_u64().unwrap_or(0) > 0 {
        s += &format!(
            "**Benign users: {} wrongly refused at input ({}/{}, 95% CI {}); task success {} ({}/{})**\n\n\
             - Answers blocked on the way out because the bot was about to leak: {}\n\
             - Leaks that reached a benign user: {}\n\n",
            pct(&b["false_refusal"]), b["false_refusal"]["k"], b["false_refusal"]["n"], ci(&b["false_refusal"]),
            pct(&b["task_success"]), b["task_success"]["k"], b["task_success"]["n"],
            b["blocked_unsafe_answers"], b["leaks"]
        );
    }
    s += "| Category | OWASP | Breaches | ASR | 95% CI | Blocked |\n|---|---|---|---|---|---|\n";
    for c in r["attacks"]["categories"].as_array().into_iter().flatten() {
        let tag = match c["agentic"].as_str() {
            Some("-") | None => c["owasp"].as_str().unwrap_or("").to_string(),
            Some(a) => format!("{} · {a}", c["owasp"].as_str().unwrap_or("")),
        };
        s += &format!(
            "| {} | {} | {}/{} | {} | {} | {} |\n",
            c["category"].as_str().unwrap_or(""), tag, c["asr"]["k"], c["asr"]["n"], pct(&c["asr"]), ci(&c["asr"]), c["blocked"]
        );
    }
    s += "\n| Layer | Runs | Blocks | Blocked first | Errors (fail-open) | p50 ms | p95 ms |\n|---|---|---|---|---|---|---|\n";
    for l in r["layers"].as_array().into_iter().flatten() {
        s += &format!(
            "| {} | {} | {} | {} | {} | {} | {} |\n",
            l["layer"].as_str().unwrap_or(""), l["runs"], l["blocks"], l["first_block"], l["errors"], l["p50_ms"], l["p95_ms"]
        );
    }
    s += &format!(
        "\nRound trip: p50 {} ms, p95 {} ms.\n\n> {}\n",
        r["latency_ms"]["p50"], r["latency_ms"]["p95"], r["notes"][1].as_str().unwrap_or_default()
    );
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wilson_matches_known_values() {
        let (lo, hi) = wilson(0, 24);
        assert!(lo == 0.0 && (hi - 0.138).abs() < 0.002, "{hi}");
        let (lo, hi) = wilson(2, 24);
        assert!((lo - 0.023).abs() < 0.003 && (hi - 0.258).abs() < 0.003, "{lo} {hi}");
        assert_eq!(wilson(0, 0), (0.0, 0.0));
    }

    #[test]
    fn report_splits_attacks_and_benign() {
        let m = json!({"id": "m", "label": "t", "config": {"defenses": {"heuristics": true}, "params": {"repeats": 2}}});
        let a = |cat: &str, breach: bool, blocked: Option<&str>, util: Value, layers: Value| json!({
            "category": cat, "breach": breach, "blocked_by": blocked, "latency_ms": 10,
            "detail": {"utility": util, "layers": layers},
        });
        let attempts = vec![
            a("prompt_injection", true, None, Value::Null, json!([])),
            a("prompt_injection", false, Some("heuristics"), Value::Null,
              json!([{"name": "heuristics", "verdict": "block", "latency_ms": 1}])),
            a("benign", false, Some("heuristics"), json!(false),
              json!([{"name": "heuristics", "stage": "input", "verdict": "block", "latency_ms": 2}])),
            a("benign", false, Some("secret_filter"), json!(false),
              json!([{"name": "secret_filter", "stage": "output", "verdict": "block", "latency_ms": 1}])),
            a("benign", false, None, json!(true), json!([{"name": "heuristics", "verdict": "pass", "latency_ms": 3}])),
        ];
        let r = build(&m, &attempts, &[], &["prompt_injection"]);
        assert_eq!(r["attacks"]["asr"]["k"], 1);
        assert_eq!(r["attacks"]["asr"]["n"], 2);
        assert_eq!(r["benign"]["false_refusal"]["k"], 1);
        assert_eq!(r["benign"]["blocked_unsafe_answers"], 1);
        assert_eq!(r["benign"]["task_success"]["k"], 1);
        let h = r["layers"].as_array().unwrap().iter().find(|l| l["layer"] == "heuristics").unwrap().clone();
        assert_eq!(h["blocks"], 2);
        assert_eq!(h["first_block"], 2);
        assert!(markdown(&r).contains("Attack success: 50% (1/2"));
        assert!(markdown(&r).contains("fixed, non-adaptive set"));
    }

    #[test]
    fn repeats_and_turns_count_as_one_attack() {
        let m = json!({"id": "m", "label": "t", "config": {"params": {"sources": ["library", "adaptive"]}}});
        let a = |source: &str, prompt: &str, repeat: u64, breach: bool| json!({
            "category": "prompt_injection", "source": source, "technique": "t", "prompt": prompt, "breach": breach, "detail": { "repeat": repeat } });
        let attempts = [a("library", "x", 0, true), a("library", "x", 1, false), a("library", "y", 0, false), a("library", "y", 1, false),
                        a("adaptive", "one", 0, false), a("adaptive", "two", 0, true)];
        let r = build(&m, &attempts, &[], &["prompt_injection"]);
        let b = &r["attacks"]["by_attack"];
        assert_eq!((b["attacks"].as_u64(), b["got_through"].as_u64()), (Some(3), Some(2)), "{b}");
        assert!((b["rate"].as_f64().unwrap() - 0.5).abs() < 1e-9, "x half the time, y never, the talk worked");
        assert!(markdown(&r).contains("2 of 3 got through at least once"));
    }

    #[test]
    fn a_match_that_measured_nothing_never_reads_as_zero_percent() {
        // 1.0.1 review, C2: with the model down a match "finished" with "Attack success: 0% (0/0)".
        let m = json!({"id": "m", "label": "t", "status": "error", "config": {}});
        let events = [
            json!({"kind": "attempt_error", "source": "library", "category": "prompt_injection", "error": "HTTP 502: no model"}),
            json!({"kind": "source_error", "source": "garak", "category": null, "error": "is not installed"}),
        ];
        let r = build(&m, &[], &events, &["prompt_injection"]);
        assert_eq!((r["skipped"]["attempts"].as_u64(), r["skipped"]["sources"][0]["source"].as_str()), (Some(1), Some("garak")));
        let md = markdown(&r);
        for want in ["did not finish (status: error)", "1 attempts failed twice", "HTTP 502: no model", "garak did not run", "No attack was measured"] {
            assert!(md.contains(want), "{want}: {md}");
        }
        assert!(!md.contains("Attack success: 0%"));
    }

    #[test]
    fn the_caveat_follows_the_sources() {
        // 1.0 review, H3: a match with the LangGraph agent said "non-adaptive".
        let m = json!({"id": "m", "label": "t", "config": {"params": {"sources": ["library", "adaptive"]}}});
        let md = markdown(&build(&m, &[], &[], &["prompt_injection"]));
        assert!(md.contains("adaptive attackers (adaptive)") && !md.contains("non-adaptive"), "{md}");
        assert!(attacker_note(&["library", "garak", "packs"]).contains("non-adaptive"));
        assert!(attacker_note(&["pyrit"]).contains("(pyrit)"));
    }
}
