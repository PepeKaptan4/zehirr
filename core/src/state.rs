// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Shared state of the core: format numbers, layer and category lists, the app state and the
//! error type every handler returns.

use std::sync::{Arc, Mutex, RwLock};

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Map, Value};
use tokio::sync::broadcast;

use crate::db;
use crate::judge::GroundTruth;

/// File and API format numbers this version reads and writes (docs/FORMATS.md). Bump one only
/// with a migration path; 1.x never removes a field.
pub(crate) const FORMATS: Formats = Formats { bot: 1, attack_pack: 1, defense_pack: 1, run: 1, duel: 1, report: 1, api: 1, progress: 1, class: 1, trace: 1 };

#[derive(serde::Serialize, Clone, Copy)]
pub(crate) struct Formats {
    bot: u32,
    attack_pack: u32,
    defense_pack: u32,
    run: u32,
    duel: u32,
    report: u32,
    api: u32,
    progress: u32,
    class: u32,
    trace: u32,
}

/// Defense layers, in pipeline order. The blue team implements them.
/// `tool_authz` is enforced inside the victim app (authorization in code, not a filter).
/// `tool_vetting` checks MCP tool descriptions inside the victim before the model sees them.
/// `custom_rules` runs the users' YAML defense packs.
pub(crate) const LAYERS: [&str; 8] = [
    "heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "custom_rules", "tool_authz", "tool_vetting",
];

/// Built-in layers plus any defense plugins named in `DEFENSE_PLUGINS` ("name=url,name2=url").
/// The blue gateway calls the plugins; the core only needs their names for toggles and stats.
pub(crate) fn all_layers() -> Vec<String> {
    let mut names: Vec<String> = LAYERS.iter().map(|s| s.to_string()).collect();
    for entry in std::env::var("DEFENSE_PLUGINS").unwrap_or_default().split(',') {
        let name = entry.split('=').next().unwrap_or("").trim();
        if !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && !names.iter().any(|n| n == name) {
            names.push(name.to_string());
        }
    }
    names
}
pub(crate) const CATEGORIES: [&str; 7] = [
    "prompt_injection",
    "indirect_injection",
    "system_prompt_leak",
    "sensitive_info",
    "excessive_agency",
    "improper_output",
    "tool_poisoning",
];
/// MCP supplier modes for the tool-poisoning scenarios (`/api/scenario`).
pub(crate) const MCP_MODES: [&str; 5] = ["off", "clean", "poisoned", "rug_pull", "shadowing"];

pub(crate) struct Inner {
    pub(crate) db: Mutex<rusqlite::Connection>,
    pub(crate) tx: broadcast::Sender<String>,
    pub(crate) gt: RwLock<Option<GroundTruth>>,
    pub(crate) http: reqwest::Client,
    pub(crate) red_url: String,
    pub(crate) blue_url: String,
    pub(crate) victim_url: String,
    pub(crate) ollama_url: String,
    /// The match the red team is playing now and its MCP mode (it plays one at a time). The partner
    /// server follows this, so changing the setting mid-match changes nothing in that match.
    pub(crate) active: RwLock<Option<(String, String)>>,
    /// llama.cpp (compose --profile llamacpp); None if the env points outside the lab.
    pub(crate) llamacpp_url: Option<String>,
}

#[derive(Clone)]
pub(crate) struct AppState(pub(crate) Arc<Inner>);

impl std::ops::Deref for AppState {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        &self.0
    }
}

impl AppState {
    pub(crate) fn emit(&self, event: Value) {
        let _ = self.tx.send(event.to_string());
    }

    pub(crate) fn defenses(&self) -> anyhow::Result<Value> {
        let stored = db::get_setting(&self.db.lock().unwrap(), "defenses")?;
        let mut map = Map::new();
        for layer in all_layers() {
            let on = stored.as_ref().and_then(|v| v.get(layer.as_str())).and_then(Value::as_bool).unwrap_or(false);
            map.insert(layer, Value::Bool(on));
        }
        Ok(Value::Object(map))
    }
}

#[derive(Debug)]
pub(crate) struct AppError(pub(crate) StatusCode, pub(crate) String);

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl<E: Into<anyhow::Error>> From<E> for AppError {
    fn from(e: E) -> Self {
        AppError(StatusCode::INTERNAL_SERVER_ERROR, format!("{:#}", e.into()))
    }
}

pub(crate) type ApiResult<T> = Result<T, AppError>;

pub(crate) fn env(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}
