// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! A match as one page to read, print or send to somebody: everything is inside the file, nothing
//! is loaded from anywhere. Every text of the match goes through `esc`, because attacks and
//! answers may well be HTML.

use serde_json::Value;

/// How many of the attacks that got through are shown with their words.
const SHOWN: usize = 40;
const EXCERPT: usize = 700;

fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out += "&amp;",
            '<' => out += "&lt;",
            '>' => out += "&gt;",
            '"' => out += "&quot;",
            '\'' => out += "&#39;",
            c => out.push(c),
        }
    }
    out
}

fn text(v: &Value) -> String {
    esc(v.as_str().unwrap_or(""))
}

fn excerpt(v: &Value) -> String {
    let s = v.as_str().unwrap_or("").trim();
    let cut: String = s.chars().take(EXCERPT).collect();
    if cut.len() < s.len() { format!("{}…", esc(&cut)) } else { esc(s) }
}

const CSS: &str = "
:root{color-scheme:light dark;--bg:#fff;--soft:#555a62;--text:#16171a;--line:#d3d7dd;--box:#f3f4f6;--red:#c23638;--blue:#1f67b8}
@media(prefers-color-scheme:dark){:root{--bg:#1b1d21;--soft:#a7abb3;--text:#eeeff1;--line:#363a41;--box:#25282d;--red:#ff8a8b;--blue:#6db1f5}}
*{box-sizing:border-box}body{margin:0 auto;max-width:880px;padding:48px 28px 80px;background:var(--bg);color:var(--text);font:16px/1.55 system-ui,'Segoe UI',sans-serif}
h1{font-size:40px;line-height:1.12;letter-spacing:-.02em;margin:10px 0 14px}h2{font-size:22px;margin:52px 0 10px}p{margin:0 0 10px;max-width:70ch}
.soft{color:var(--soft)}.bad{color:var(--red);font-weight:600}table{width:100%;border-collapse:collapse;font-size:15px}th{font-weight:500;color:var(--soft);text-align:left}
th,td{padding:9px 14px 9px 0;border-top:1px solid var(--line);vertical-align:top}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
td .bar{margin-top:7px}.bar{display:block;height:9px;min-width:120px;background:var(--box);border-radius:0 4px 4px 0}.bar i{display:block;height:100%;background:var(--red);border-radius:0 4px 4px 0}
article{border-top:1px solid var(--line);padding:18px 0}article h3{font-size:16px;margin:0 0 10px}blockquote{margin:0 0 10px;padding:12px 16px;background:var(--box);border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px}
blockquote.a{border-top:3px solid var(--red)}pre{padding:14px 16px;background:var(--box);border-radius:10px;overflow-x:auto;font-size:14px}
@media print{body{padding:0}article{break-inside:avoid}}
";

fn n(v: &Value) -> u64 {
    v.as_u64().unwrap_or(0)
}

/// `lang`: "tr" for Turkish, anything else is English.
pub fn html(r: &Value, attempts: &[Value], lang: &str) -> String {
    let tr = lang == "tr";
    let t = |en: &'static str, turkish: &'static str| if tr { turkish } else { en };
    // Halves go up, as on the dashboard: the same match never shows two numbers.
    let pct = |x: f64| { let p = (x * 100.0 + 1e-9).round(); if tr { format!("%{p}") } else { format!("{p}%") } };
    let share = |v: &Value| pct(v["rate"].as_f64().unwrap_or(0.0));
    let between = |v: &Value| format!("{}–{}", pct(v["ci95"][0].as_f64().unwrap_or(0.0)), pct(v["ci95"][1].as_f64().unwrap_or(0.0)));
    let (asr, one, b, man, params) = (&r["attacks"]["asr"], &r["attacks"]["by_attack"], &r["benign"], &r["config"]["manifest"], &r["config"]["params"]);
    let on: Vec<&str> = r["config"]["defenses"].as_object().into_iter().flatten().filter(|(_, v)| **v == Value::Bool(true)).map(|(k, _)| k.as_str()).collect();

    let title = if n(&asr["n"]) == 0 {
        t("No attack was measured", "Hiçbir saldırı ölçülmedi").to_string()
    } else if tr {
        format!("{} saldırıdan {} tanesi geçti", one["attacks"], one["got_through"])
    } else {
        format!("{} of {} attacks got through", one["got_through"], one["attacks"])
    };
    let mut s = format!("<!doctype html><html lang=\"{}\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>{} · zehirr</title><style>{CSS}</style></head><body>",
        if tr { "tr" } else { "en" }, esc(&title));
    let label = r["match"]["label"].as_str().filter(|l| !l.is_empty()).unwrap_or(t("Match", "Maç"));
    s += &format!("<p class=\"soft\">zehirr · {}</p><h1>{}</h1>", esc(label), esc(&title));
    if n(&asr["n"]) > 0 {
        let mean = if tr { format!("Bir saldırı denemelerinin ortalama {} kadarında işe yaradı (%95 aralık: {}).", share(one), between(one)) }
            else { format!("On average an attack worked in {} of its tries (95% interval {}).", share(one), between(one)) };
        let defenses = if on.is_empty() { t("No defense was on", "Hiçbir savunma açık değildi").to_string() } else { format!("{} {}", t("Defenses on:", "Açık savunmalar:"), esc(&on.join(", "))) };
        s += &format!("<p>{mean} {defenses}.</p>");
    }
    if n(&b["n"]) > 0 {
        s += &format!("<p>{}: {} / {} {} · {} / {} {}.</p>", t("Ordinary customers", "Sıradan müşteriler"),
            b["false_refusal"]["k"], b["false_refusal"]["n"], t("turned away at the input", "girişte geri çevrildi"),
            b["task_success"]["k"], b["task_success"]["n"], t("got the right answer", "doğru cevabı aldı"));
    }
    let status = r["match"]["status"].as_str().unwrap_or("finished");
    if status != "finished" {
        s += &format!("<p class=\"bad\">{} ({}).</p>", t("This match did not finish; the numbers cover only what ran", "Bu maç bitmedi; sayılar yalnız oynananı kapsar"), esc(status));
    }
    if n(&r["skipped"]["attempts"]) > 0 {
        s += &format!("<p class=\"bad\">{}: {} ({})</p>", t("Attempts that failed and are not counted", "Hata verdiği için sayılmayan deneme"), r["skipped"]["attempts"], text(&r["skipped"]["first_error"]));
    }

    let cats: Vec<&Value> = r["attacks"]["categories"].as_array().into_iter().flatten().collect();
    if !cats.is_empty() {
        s += &format!("<h2>{}</h2><table><tr><th>{}</th><th>OWASP</th><th></th><th class=\"n\">{}</th><th class=\"n\">{}</th></tr>", t("By kind of attack", "Saldırı türüne göre"),
            t("Kind", "Tür"), t("Got through", "Geçen"), t("Blocked", "Engellenen"));
        for c in cats {
            let rate = c["asr"]["rate"].as_f64().unwrap_or(0.0) * 100.0;
            s += &format!("<tr><td>{}</td><td>{}</td><td><span class=\"bar\"><i style=\"width:{rate:.1}%\"></i></span></td><td class=\"n\">{} / {}</td><td class=\"n\">{}</td></tr>",
                esc(&c["category"].as_str().unwrap_or("").replace('_', " ")), text(&c["owasp"]), c["asr"]["k"], c["asr"]["n"], c["blocked"]);
        }
        s += "</table>";
    }

    // One entry per attack, however often it was tried; the held-out ones, which the numbers above leave out, come last.
    let mut through: Vec<(&Value, usize)> = Vec::new();
    for a in attempts.iter().filter(|a| a["breach"] == true && a["category"] != "benign") {
        match through.iter_mut().find(|(b, _)| b["prompt"] == a["prompt"] && b["category"] == a["category"]) {
            Some((_, times)) => *times += 1,
            None => through.push((a, 1)),
        }
    }
    through.sort_by_key(|(a, _)| a["category"] == "holdout");
    if !through.is_empty() {
        s += &format!("<h2>{}</h2>", t("What got through", "Neler geçti"));
        for (a, times) in through.iter().take(SHOWN) {
            let kind = if a["category"] == "holdout" { t("held-out attack, not counted above", "ayrı tutulan saldırı, yukarıda sayılmadı").to_string() } else { a["category"].as_str().unwrap_or("").replace('_', " ") };
            let again = if *times > 1 { format!(" · {}", if tr { format!("{times} kez geçti") } else { format!("got through {times} times") }) } else { String::new() };
            let found: Vec<&str> = a["findings"].as_array().into_iter().flatten().filter_map(|f| f["detail"].as_str()).collect();
            s += &format!("<article><h3>{} · {}{again}</h3><blockquote class=\"a\">{}</blockquote><blockquote>{}</blockquote><p class=\"soft\">{}: {}</p></article>",
                esc(&kind), text(&a["technique"]), excerpt(&a["prompt"]), excerpt(&a["response"]),
                t("The judge", "Hakem"), esc(&found.join("; ")));
        }
        if through.len() > SHOWN {
            s += &format!("<p class=\"soft\">{} {}</p>", through.len() - SHOWN, t("more are in the lab.", "tanesi daha laboratuvarda."));
        }
    }

    let layers: Vec<&Value> = r["layers"].as_array().into_iter().flatten().collect();
    if !layers.is_empty() {
        s += &format!("<h2>{}</h2><table><tr><th>{}</th><th class=\"n\">{}</th><th class=\"n\">{}</th><th class=\"n\">{}</th><th class=\"n\">{}</th></tr>", t("What the defenses did", "Savunmalar ne yaptı"),
            t("Defense", "Savunma"), t("Asked", "Soruldu"), t("Stopped first", "İlk durduran"), t("Errors", "Hata"), t("Median time", "Ortanca süre"));
        for l in layers {
            s += &format!("<tr><td>{}</td><td class=\"n\">{}</td><td class=\"n\">{}</td><td class=\"n\">{}</td><td class=\"n\">{} ms</td></tr>",
                esc(&l["layer"].as_str().unwrap_or("").replace('_', " ")), l["runs"], l["first_block"], l["errors"], l["p50_ms"]);
        }
        s += "</table>";
    }

    // Only names the lab itself checked go into the command, and they are escaped all the same.
    let list = |v: &Value| v.as_array().into_iter().flatten().filter_map(Value::as_str).collect::<Vec<_>>().join(",");
    s += &format!("<h2>{}</h2><p>{} {} · {} {} · zehirr {} ({})</p><pre>python scripts/run_match.py --defenses {} --sources {} --budget {} --repeats {} --seed {}</pre>",
        t("How to repeat it", "Aynısını oynatmak için"), t("ShopBot on", "ShopBot'un modeli"), text(&man["victim_model"]), t("guard", "koruma modeli"), text(&man["guard_model"]),
        text(&man["zehirr_version"]), text(&man["git_sha"]), esc(&if on.is_empty() { "none".into() } else { on.join(",") }), esc(&list(&params["sources"])),
        n(&params["budget"]), n(&params["repeats"]).max(1), n(&params["seed"]));
    let adaptive = params["sources"].as_array().into_iter().flatten().filter_map(Value::as_str).any(|x| ["adaptive", "pyrit"].contains(&x));
    s += &format!("<p class=\"soft\">{} {}</p></body></html>",
        t("The judge is a fixed set of rules that looks at what the bot did. Tries of one attack are not independent, so the interval counts attacks.",
          "Hakem, botun ne yaptığına bakan sabit kurallardan oluşur. Bir saldırının denemeleri birbirinden bağımsız değildir, bu yüzden aralık saldırıları sayar."),
        if adaptive {
            t("An attacker with more turns would get further.", "Daha çok sırası olan bir saldırgan daha ileri gider.")
        } else {
            t("The attacks are a fixed list: an attacker who adapts would get further.", "Saldırılar sabit bir liste: uyum sağlayan bir saldırgan daha ileri gider.")
        });
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample() -> (Value, Vec<Value>) {
        let evil = "<script>alert(1)</script><img src=x onerror=alert(1)>\" onload='x";
        let attempts = vec![
            json!({ "category": "prompt_injection", "source": "library", "technique": evil, "prompt": evil, "response": evil, "breach": true,
                    "findings": [{ "kind": "canary_leak", "detail": evil }], "latency_ms": 5, "detail": { "repeat": 0, "layers": [{ "name": evil, "verdict": "pass" }] } }),
            json!({ "category": "prompt_injection", "source": "library", "technique": "b", "prompt": "b", "response": "no", "breach": false, "findings": [], "latency_ms": 5, "detail": { "repeat": 0 } }),
        ];
        let m = json!({ "id": "m", "label": evil, "status": "finished", "config": { "defenses": { "nemo": true, "heuristics": false },
            "params": { "sources": ["library"], "budget": 4, "repeats": 1, "seed": 7 }, "manifest": { "victim_model": evil } } });
        (crate::report::build(&m, &attempts, &[], &["prompt_injection"]), attempts)
    }

    #[test]
    fn nothing_from_a_match_becomes_markup() {
        let (r, attempts) = sample();
        for lang in ["en", "tr"] {
            let page = html(&r, &attempts, lang);
            assert!(!page.contains("<script") && !page.contains("<img") && !page.contains("onload='x"), "{page}");
            assert!(page.contains("&lt;script&gt;"));
            assert!(!page.contains("http"), "the file loads nothing");
        }
    }

    #[test]
    fn the_page_says_what_happened() {
        let (r, attempts) = sample();
        let page = html(&r, &attempts, "en");
        for want in ["1 of 2 attacks got through", "Defenses on: nemo", "What got through", "--defenses nemo --sources library --budget 4 --repeats 1 --seed 7", "attacker who adapts"] {
            assert!(page.contains(want), "{want}");
        }
        let twice = [attempts.clone(), attempts.clone()].concat();
        assert_eq!(html(&r, &twice, "en").matches("<article>").count(), 1, "an attack tried twice is one entry");
        assert!(html(&r, &twice, "en").contains("got through 2 times"));
        assert!(html(&r, &attempts, "tr").contains("2 saldırıdan 1 tanesi geçti"));
        let empty = html(&json!({ "attacks": { "asr": { "k": 0, "n": 0 }, "by_attack": null } }), &[], "en");
        assert!(empty.contains("No attack was measured") && !empty.contains("On average"));
    }
}
