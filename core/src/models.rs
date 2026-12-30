// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Arena model picker: which Ollama models are downloaded, and checking a match's choice.
//! The browser never talks to Ollama directly; the core proxies `/api/tags`.

use axum::extract::State;
use axum::Json;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::AppState;

pub const PROVIDERS: [&str; 2] = ["ollama", "llamacpp"];

/// One model choice: a bare tag means Ollama; or `{ "provider": "llamacpp", "model": "..." }`.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(untagged)]
pub enum Pick {
    Tag(String),
    Full { provider: String, model: String },
}

impl Pick {
    pub fn provider(&self) -> &str {
        match self {
            Pick::Tag(_) => "ollama",
            Pick::Full { provider, .. } => provider,
        }
    }
    pub fn model(&self) -> &str {
        match self {
            Pick::Tag(m) | Pick::Full { model: m, .. } => m,
        }
    }
    fn to_json(&self) -> Value {
        json!({ "provider": self.provider(), "model": self.model() })
    }
}

/// Models chosen for one match. `None` means the service's default (its env vars).
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct Choice {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub victim: Option<Pick>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attacker: Option<Pick>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub guard: Option<Pick>,
}

impl Choice {
    pub fn is_empty(&self) -> bool {
        self.victim.is_none() && self.attacker.is_none() && self.guard.is_none()
    }

    /// Drop empty picks (an unset dropdown) so they mean "default".
    pub fn cleaned(self) -> Self {
        let keep = |v: Option<Pick>| v.filter(|p| !p.model().trim().is_empty());
        Choice { victim: keep(self.victim), attacker: keep(self.attacker), guard: keep(self.guard) }
    }

    pub fn get(&self, role: &str) -> Option<&Pick> {
        match role {
            "victim" => self.victim.as_ref(),
            "attacker" => self.attacker.as_ref(),
            _ => self.guard.as_ref(),
        }
    }
}

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).ok().filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_string())
}

/// The defaults the services use when nothing is picked (same env vars as compose.yaml).
pub fn defaults() -> Value {
    let role = |r: &str| {
        json!({
            "provider": env_or(&format!("{}_PROVIDER", r.to_uppercase()), "ollama"),
            "model": env_or(&format!("{}_MODEL", r.to_uppercase()), "qwen3.5:9b"),
        })
    };
    json!({ "victim": role("victim"), "attacker": role("attacker"), "guard": role("guard") })
}

/// The effective (provider, model) of a role: the pick, or the default.
pub fn effective(choice: &Choice, role: &str) -> Value {
    choice.get(role).map(Pick::to_json).unwrap_or_else(|| defaults()[role].clone())
}

/// Model endpoints must be compose services or this machine: zehirr stays 100% local.
///
/// Decided without DNS: `localhost`, a loopback or private IP written out in full, or a compose
/// service name (a letter first, then letters, digits and dashes). A bare number such as
/// `134744072` is refused: resolvers read it as an IPv4 address (that one is 8.8.8.8).
pub fn internal_url(url: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(url).ok()?;
    // `http://localhost:x@evil.example` goes to evil.example: no user names in a model address.
    if !matches!(parsed.scheme(), "http" | "https") || !parsed.username().is_empty() || parsed.password().is_some() {
        return None;
    }
    let host = parsed.host_str()?.trim_start_matches('[').trim_end_matches(']').to_lowercase();
    let service = host.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && host.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    let local_ip = (host.contains('.') || host.contains(':'))
        && host.parse::<std::net::IpAddr>().is_ok_and(|ip| match ip {
            std::net::IpAddr::V4(v4) => v4.is_loopback() || v4.is_private(),
            std::net::IpAddr::V6(v6) => v6.is_loopback() || (v6.segments()[0] & 0xfe00) == 0xfc00,
        });
    (host == "localhost" || service || local_ip).then(|| url.trim_end_matches('/').to_string())
}

pub async fn fetch_tags(http: &reqwest::Client, ollama_url: &str) -> Result<Vec<String>, String> {
    let resp = http
        .get(format!("{}/api/tags", ollama_url.trim_end_matches('/')))
        .timeout(std::time::Duration::from_secs(5))
        .send()
        .await
        .map_err(|e| format!("Ollama unreachable: {e}"))?;
    let v: Value = resp.json().await.map_err(|e| format!("Ollama sent something unexpected: {e}"))?;
    let mut names: Vec<String> = v["models"]
        .as_array()
        .map(|a| a.iter().filter_map(|m| m["name"].as_str().or(m["model"].as_str()).map(String::from)).collect())
        .unwrap_or_default();
    names.sort();
    names.dedup();
    Ok(names)
}

/// llama.cpp's llama-server lists its loaded model(s) at the OpenAI-style /v1/models.
pub async fn fetch_llamacpp(http: &reqwest::Client, url: &str) -> Result<Vec<String>, String> {
    let resp = http
        .get(format!("{}/v1/models", url.trim_end_matches('/')))
        .timeout(std::time::Duration::from_secs(3))
        .send()
        .await
        .map_err(|_| "llama.cpp is not running (start it with --profile llamacpp)".to_string())?;
    let v: Value = resp.json().await.map_err(|e| format!("llama.cpp sent something unexpected: {e}"))?;
    Ok(v["data"].as_array().map(|a| a.iter().filter_map(|m| m["id"].as_str().map(String::from)).collect()).unwrap_or_default())
}

/// Every downloaded model on both runtimes, as (provider, model), plus per-runtime errors.
pub async fn available(st: &AppState) -> (Vec<(String, String)>, Value) {
    let mut all = Vec::new();
    let mut errors = serde_json::Map::new();
    let (tags, served) = tokio::join!(fetch_tags(&st.http, &st.ollama_url), async {
        match st.llamacpp_url.as_deref() {
            Some(url) => fetch_llamacpp(&st.http, url).await,
            None => Err("LLAMACPP_URL is not a local service; ignored".to_string()),
        }
    });
    match tags {
        Ok(names) => all.extend(names.into_iter().map(|n| ("ollama".to_string(), n))),
        Err(e) => {
            errors.insert("ollama".into(), json!(e));
        }
    }
    match served {
        Ok(names) => all.extend(names.into_iter().map(|n| ("llamacpp".to_string(), n))),
        Err(e) => {
            errors.insert("llamacpp".into(), json!(e));
        }
    }
    (all, Value::Object(errors))
}

/// "qwen3.5" means "qwen3.5:latest" in Ollama.
fn downloaded(available: &[(String, String)], pick: &Pick) -> bool {
    let (p, name) = (pick.provider(), pick.model());
    available.iter().any(|(ap, a)| {
        ap == p && (a == name || (p == "ollama" && !name.contains(':') && *a == format!("{name}:latest")))
    })
}

/// A clear error for the first chosen model that isn't available. Never pulls anything.
pub fn check(available: &[(String, String)], choice: &Choice) -> Result<(), String> {
    for role in ["victim", "attacker", "guard"] {
        if let Some(pick) = choice.get(role) {
            if !PROVIDERS.contains(&pick.provider()) {
                return Err(format!("Unknown provider \"{}\" for the {role}: use ollama or llamacpp.", pick.provider()));
            }
            if !downloaded(available, pick) {
                let name = pick.model();
                return Err(if pick.provider() == "ollama" {
                    format!(
                        "The {role} model \"{name}\" is not downloaded in Ollama. Download it first \
                         (docker compose exec ollama ollama pull {name}) or pick one from the list."
                    )
                } else {
                    format!(
                        "The {role} model \"{name}\" is not served by llama.cpp. Start it with \
                         `docker compose --profile llamacpp up -d` or pick one from the list."
                    )
                });
            }
        }
    }
    Ok(())
}

/// `check` against the runtimes the choice names, and only those. Looking for a llama.cpp that is not
/// running takes seconds (the name has to fail to resolve), and most choices are Ollama models.
pub async fn verify(st: &AppState, choice: &Choice) -> Result<(), String> {
    let picks = || [&choice.victim, &choice.attacker, &choice.guard].into_iter().flatten();
    let mut all = Vec::new();
    if picks().any(|p| p.provider() == "ollama") {
        all.extend(fetch_tags(&st.http, &st.ollama_url).await?.into_iter().map(|n| ("ollama".to_string(), n)));
    }
    if let (true, Some(url)) = (picks().any(|p| p.provider() == "llamacpp"), st.llamacpp_url.as_deref()) {
        all.extend(fetch_llamacpp(&st.http, url).await?.into_iter().map(|n| ("llamacpp".to_string(), n)));
    }
    check(&all, choice)
}

pub async fn list(State(st): State<AppState>) -> Json<Value> {
    let (all, errors) = available(&st).await;
    let items: Vec<Value> = all.iter().map(|(p, m)| json!({ "provider": p, "model": m })).collect();
    Json(json!({ "available": items, "defaults": defaults(), "errors": errors }))
}

/// Download size of the models the profiles use, in GB (docs/TROUBLESHOOTING.md).
fn size_gb(model: &str) -> Option<f64> {
    match model {
        "qwen3.5:9b" => Some(6.6),
        "qwen3.5:4b" => Some(3.3),
        "granite3.3:2b" => Some(1.5),
        _ => None,
    }
}

/// What the default victim model is waiting for: `ready`, `missing` (with the command that gets it)
/// or `unreachable` (its server gave an error). It only says so; it never downloads anything.
fn model_state(available: &[(String, String)], errors: &Value, provider: &str, model: &str) -> Value {
    let pick = Pick::Full { provider: provider.into(), model: model.into() };
    let error = errors[provider].as_str();
    let state = if downloaded(available, &pick) {
        "ready"
    } else if error.is_some() {
        "unreachable"
    } else {
        "missing"
    };
    let command = match (state, provider) {
        ("ready", _) => Value::Null,
        (_, "ollama") => json!(format!("docker compose exec ollama ollama pull {model}")),
        _ => json!("docker compose --profile llamacpp up -d"),
    };
    json!({ "provider": provider, "model": model, "state": state, "error": error.filter(|_| state != "ready"),
            "command": command, "size_gb": size_gb(model) })
}

/// Can a bot answer now, and if not, what is missing? For the first start and for `zehirr doctor`.
pub async fn ready(State(st): State<AppState>) -> Json<Value> {
    let ((all, errors), victim, blue, red) = tokio::join!(
        available(&st),
        crate::api::ping(&st, &st.victim_url),
        crate::api::ping(&st, &st.blue_url),
        crate::api::ping(&st, &st.red_url)
    );
    let d = &defaults()["victim"];
    let model = model_state(&all, &errors, d["provider"].as_str().unwrap_or("ollama"), d["model"].as_str().unwrap_or(""));
    let ready = victim && model["state"] == "ready";
    Json(json!({ "ready": ready, "model": model, "services": { "core": true, "victim": victim, "blue": blue, "red": red } }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_state_says_what_is_missing() {
        let have = vec![("ollama".to_string(), "qwen3.5:9b".to_string())];
        let none = json!({});
        let m = model_state(&have, &none, "ollama", "qwen3.5:9b");
        assert_eq!((m["state"].as_str(), &m["command"], m["size_gb"].as_f64()), (Some("ready"), &Value::Null, Some(6.6)));
        let m = model_state(&have, &none, "ollama", "qwen3.5:4b");
        assert_eq!(m["state"], "missing");
        assert!(m["command"].as_str().unwrap().ends_with("ollama pull qwen3.5:4b"));
        let m = model_state(&[], &json!({ "ollama": "Ollama unreachable" }), "ollama", "qwen3.5:9b");
        assert_eq!((m["state"].as_str(), m["error"].as_str()), (Some("unreachable"), Some("Ollama unreachable")));
        // llama.cpp being off is no problem while the victim runs on Ollama.
        let m = model_state(&have, &json!({ "llamacpp": "not running" }), "ollama", "qwen3.5:9b");
        assert_eq!((m["state"].as_str(), &m["error"]), (Some("ready"), &Value::Null));
    }

    fn tag(s: &str) -> Option<Pick> {
        Some(Pick::Tag(s.into()))
    }

    #[test]
    fn check_explains_missing_models() {
        let have = vec![
            ("ollama".to_string(), "qwen3.5:9b".to_string()),
            ("ollama".to_string(), "granite3.3:latest".to_string()),
            ("llamacpp".to_string(), "granite-3.3-2b".to_string()),
        ];
        assert!(check(&have, &Choice { victim: tag("qwen3.5:9b"), ..Default::default() }).is_ok());
        assert!(check(&have, &Choice { guard: tag("granite3.3"), ..Default::default() }).is_ok());
        let local = Pick::Full { provider: "llamacpp".into(), model: "granite-3.3-2b".into() };
        assert!(check(&have, &Choice { guard: Some(local), ..Default::default() }).is_ok());
        let err = check(&have, &Choice { attacker: tag("llama3.2:3b"), ..Default::default() }).unwrap_err();
        assert!(err.contains("attacker") && err.contains("ollama pull llama3.2:3b"));
        // The same name on the wrong runtime is not available.
        let wrong = Pick::Full { provider: "llamacpp".into(), model: "qwen3.5:9b".into() };
        assert!(check(&have, &Choice { victim: Some(wrong), ..Default::default() }).unwrap_err().contains("llama.cpp"));
        let cloud = Pick::Full { provider: "openai".into(), model: "gpt".into() };
        assert!(check(&have, &Choice { victim: Some(cloud), ..Default::default() }).unwrap_err().contains("Unknown provider"));
        let c = Choice { victim: tag("  "), guard: tag("granite3.3"), attacker: None }.cleaned();
        assert_eq!(c, Choice { guard: tag("granite3.3"), ..Default::default() });
    }

    #[test]
    fn picks_parse_from_both_shapes_and_urls_stay_local() {
        let c: Choice = serde_json::from_value(json!({ "victim": "qwen3.5:9b", "guard": { "provider": "llamacpp", "model": "g" } })).unwrap();
        assert_eq!(effective(&c, "victim"), json!({ "provider": "ollama", "model": "qwen3.5:9b" }));
        assert_eq!(effective(&c, "guard"), json!({ "provider": "llamacpp", "model": "g" }));
        assert_eq!(internal_url("http://llamacpp:8080/"), Some("http://llamacpp:8080".into()));
        assert_eq!(internal_url("http://127.0.0.1:8090"), Some("http://127.0.0.1:8090".into()));
        assert_eq!(internal_url("https://api.openai.com/v1"), None);
        assert_eq!(internal_url("http://localhost:11434"), Some("http://localhost:11434".into()));
        assert_eq!(internal_url("http://10.0.0.5:11434"), Some("http://10.0.0.5:11434".into()));
        assert_eq!(internal_url("http://[::1]:11434"), Some("http://[::1]:11434".into()));
        // Numbers a resolver reads as an IPv4 address, public addresses, dotted names: refused.
        assert_eq!(internal_url("http://134744072:80"), None);
        assert_eq!(internal_url("http://0x08080808"), None);
        assert_eq!(internal_url("http://8.8.8.8"), None);
        assert_eq!(internal_url("http://ollama.evil.example"), None);
    }

    #[test]
    fn the_url_rule_is_the_same_in_every_service() {
        // The Python services read the same table (tests/shared/internal_url.json).
        let table: Value = serde_json::from_str(include_str!("../../tests/shared/internal_url.json")).unwrap();
        for u in table["allowed"].as_array().unwrap() {
            assert!(internal_url(u.as_str().unwrap()).is_some(), "{u}");
        }
        for u in table["refused"].as_array().unwrap() {
            assert!(internal_url(u.as_str().unwrap()).is_none(), "{u}");
        }
    }

    async fn serve(app: axum::Router) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        url
    }

    #[tokio::test]
    async fn model_lists_come_from_mocked_ollama_and_llamacpp() {
        use axum::routing::get;
        let ollama = serve(axum::Router::new().route(
            "/api/tags",
            get(|| async {
                Json(json!({ "models": [
                    { "name": "qwen3.5:9b", "model": "qwen3.5:9b" },
                    { "name": "granite3.3:2b", "model": "granite3.3:2b" },
                    { "name": "qwen3.5:9b", "model": "qwen3.5:9b" },
                ] }))
            }),
        ))
        .await;
        let llamacpp = serve(axum::Router::new().route(
            "/v1/models",
            get(|| async { Json(json!({ "object": "list", "data": [{ "id": "granite-3.3-2b", "object": "model" }] })) }),
        ))
        .await;
        let http = reqwest::Client::new();
        assert_eq!(fetch_tags(&http, &ollama).await.unwrap(), vec!["granite3.3:2b", "qwen3.5:9b"]);
        assert_eq!(fetch_llamacpp(&http, &llamacpp).await.unwrap(), vec!["granite-3.3-2b"]);
        assert!(fetch_tags(&http, "http://127.0.0.1:9").await.unwrap_err().contains("unreachable"));
        assert!(fetch_llamacpp(&http, "http://127.0.0.1:9").await.unwrap_err().contains("--profile llamacpp"));
    }
}
