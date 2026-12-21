// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! AI-BOM of a match: a CycloneDX 1.6 document listing what the run was made of, from the
//! manifest the core recorded when the match started. Models (victim, attacker, guard, the
//! injection classifier), the defense layers and whether each was on, and the attack sources.
//! It says what ran, not how good it was; that is the report's job.

use serde_json::{json, Value};

fn prop(name: &str, value: impl ToString) -> Value {
    json!({ "name": format!("zehirr:{name}"), "value": value.to_string() })
}

/// `org/model@revision` (Hugging Face) as a component with a purl.
fn hf_model(id: &str, role: &str) -> Value {
    let (name, version) = id.split_once('@').unwrap_or((id, ""));
    let purl = if version.is_empty() { format!("pkg:huggingface/{name}") } else { format!("pkg:huggingface/{name}@{version}") };
    json!({
        "type": "machine-learning-model", "bom-ref": format!("model:{role}"), "name": name, "version": version,
        "purl": purl, "properties": [prop("role", role)],
    })
}

fn local_model(m: &Value, role: &str) -> Option<Value> {
    let name = m[format!("{role}_model")].as_str()?;
    let mut props = vec![prop("role", role), prop("runtime", m[format!("{role}_provider")].as_str().unwrap_or("ollama"))];
    if role == "victim" {
        if let Some(d) = m["model_digest"].as_str() {
            props.push(prop("digest", d));
        }
        if let Some(t) = m["victim_temperature"].as_f64() {
            props.push(prop("temperature", t));
        }
    }
    Some(json!({ "type": "machine-learning-model", "bom-ref": format!("model:{role}"), "name": name, "properties": props }))
}

/// The CycloneDX document for one match row (as `db::get_match` returns it).
pub fn build(m: &Value) -> Value {
    let config = &m["config"];
    let man = &config["manifest"];
    let on = |layer: &str| config["defenses"][layer].as_bool().unwrap_or(false);
    let mut components: Vec<Value> = ["victim", "attacker", "guard"].iter().filter_map(|r| local_model(man, r)).collect();
    for layer in man["layers"].as_array().into_iter().flatten() {
        let name = layer["name"].as_str().unwrap_or("?");
        let upstream = layer["upstream"].as_str().unwrap_or("");
        if name == "classifier" && upstream.contains('/') {
            let mut c = hf_model(upstream, "classifier");
            c["properties"].as_array_mut().unwrap().push(prop("enabled", on(name)));
            components.push(c);
            continue;
        }
        components.push(json!({
            "type": "library", "bom-ref": format!("layer:{name}"), "name": name, "description": upstream,
            "properties": [prop("role", "defense layer"), prop("enabled", on(name))],
        }));
    }
    for src in config["params"]["sources"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        components.push(json!({
            "type": "data", "bom-ref": format!("data:{src}"), "name": format!("attack source: {src}"),
            "data": [{ "type": "dataset", "name": src }],
            "properties": [prop("role", "attack source")],
        }));
    }
    let started = man["started_at_ms"].as_i64().unwrap_or(0);
    let ts = chrono_like(started);
    json!({
        "bomFormat": "CycloneDX",
        "specVersion": "1.6",
        "serialNumber": format!("urn:uuid:{}", uuid::Uuid::new_v4()),
        "version": 1,
        "metadata": {
            "timestamp": ts,
            "tools": { "components": [{ "type": "application", "name": "zehirr", "version": man["zehirr_version"] }] },
            "component": {
                "type": "application", "bom-ref": format!("match:{}", m["id"].as_str().unwrap_or("")),
                "name": format!("zehirr match {}", m["label"].as_str().unwrap_or("")), "version": man["git_sha"],
            },
            "properties": [
                prop("match_id", m["id"].as_str().unwrap_or("")),
                prop("categories", config["params"]["categories"].as_array().map(|a| a.len()).unwrap_or(0)),
                prop("repeats", config["params"]["repeats"].as_u64().unwrap_or(1)),
                prop("mcp_scenario", config["scenario"]["mcp"].as_str().unwrap_or("off")),
            ],
        },
        "components": components,
    })
}

/// Milliseconds since the epoch as an RFC 3339 UTC timestamp, without a date crate.
fn chrono_like(ms: i64) -> String {
    let secs = ms.div_euclid(1000);
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // Civil-from-days (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if mo <= 2 { 1 } else { 0 };
    format!("{y:04}-{mo:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_match_becomes_a_cyclonedx_document() {
        let m = json!({
            "id": "abc123", "label": "all on",
            "config": {
                "defenses": { "classifier": true, "nemo": false },
                "scenario": { "mcp": "poisoned" },
                "params": { "sources": ["library", "benign"], "categories": ["prompt_injection"], "repeats": 2 },
                "manifest": {
                    "zehirr_version": "1.0.0", "git_sha": "deadbee", "started_at_ms": 1_797_811_200_000_i64,
                    "victim_model": "qwen3.5:9b", "victim_provider": "ollama", "model_digest": "sha256:1", "victim_temperature": 0.7,
                    "attacker_model": "qwen3.5:9b", "attacker_provider": "ollama",
                    "guard_model": "granite-3.3-2b", "guard_provider": "llamacpp",
                    "layers": [
                        { "name": "classifier", "upstream": "patronus-studio/wolf-defender-prompt-injection-small@v2.2" },
                        { "name": "nemo", "upstream": "NVIDIA-NeMo/Guardrails" },
                    ],
                },
            },
        });
        let b = build(&m);
        assert_eq!(b["bomFormat"], "CycloneDX");
        assert_eq!(b["specVersion"], "1.6");
        assert_eq!(b["metadata"]["timestamp"], "2026-12-21T00:00:00Z");
        let c = b["components"].as_array().unwrap();
        let find = |r: &str| c.iter().find(|x| x["bom-ref"] == r).unwrap();
        assert_eq!(find("model:victim")["name"], "qwen3.5:9b");
        assert!(find("model:victim")["properties"].to_string().contains("sha256:1"));
        assert!(find("model:guard")["properties"].to_string().contains("llamacpp"));
        let cls = find("model:classifier");
        assert_eq!(cls["purl"], "pkg:huggingface/patronus-studio/wolf-defender-prompt-injection-small@v2.2");
        assert!(cls["properties"].to_string().contains(r#""zehirr:enabled","value":"true""#));
        assert!(find("layer:nemo")["properties"].to_string().contains(r#""zehirr:enabled","value":"false""#));
        assert_eq!(find("data:benign")["type"], "data");
    }

    #[test]
    fn timestamps_are_rfc3339_utc() {
        assert_eq!(chrono_like(0), "1970-01-01T00:00:00Z");
        assert_eq!(chrono_like(951_782_400_000), "2000-02-29T00:00:00Z");
        assert_eq!(chrono_like(1_797_811_261_000), "2026-12-21T00:01:01Z");
    }
}
