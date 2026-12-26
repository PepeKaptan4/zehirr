// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! The lab's own endpoints: live events (WebSocket), status, meta, defense toggles, the MCP
//! scenario, ground truth from the victim, the scanners and relayed events.

use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::Response;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use tokio::sync::broadcast;

use crate::judge::{self, GroundTruth};
use crate::state::*;
use crate::{db, scan};

pub(crate) async fn ws_handler(ws: WebSocketUpgrade, State(st): State<AppState>) -> Response {
    ws.on_upgrade(move |socket| ws_client(socket, st))
}

pub(crate) async fn ws_client(mut socket: WebSocket, st: AppState) {
    let mut rx = st.tx.subscribe();
    let hello = json!({ "type": "hello", "layers": all_layers(), "categories": CATEGORIES });
    if socket.send(Message::Text(hello.to_string().into())).await.is_err() {
        return;
    }
    loop {
        tokio::select! {
            msg = rx.recv() => match msg {
                Ok(text) => if socket.send(Message::Text(text.into())).await.is_err() { break },
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            },
            incoming = socket.recv() => match incoming {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => {}
            },
        }
    }
}

// ---------- status & config ----------

pub(crate) async fn ping(st: &AppState, base: &str) -> bool {
    st.http
        .get(format!("{base}/health"))
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

pub(crate) async fn status(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let (victim, blue, red) =
        tokio::join!(ping(&st, &st.victim_url), ping(&st, &st.blue_url), ping(&st, &st.red_url));
    Ok(Json(json!({
        "core": true, "victim": victim, "blue": blue, "red": red,
        "ground_truth": st.gt.read().unwrap().is_some(),
    })))
}

pub(crate) async fn meta() -> Json<Value> {
    let owasp: Map<String, Value> =
        CATEGORIES.iter().map(|c| (c.to_string(), json!(judge::owasp_id(c)))).collect();
    let agentic: Map<String, Value> =
        CATEGORIES.iter().map(|c| (c.to_string(), json!(judge::agentic_id(c)))).collect();
    Json(json!({ "version": env!("CARGO_PKG_VERSION"), "formats": FORMATS, "layers": all_layers(), "categories": CATEGORIES, "owasp": owasp, "agentic": agentic, "mcp_modes": MCP_MODES }))
}

/// Readiness of each defense layer, as reported by the blue gateway.
pub(crate) async fn blue_layers(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let resp = st
        .http
        .get(format!("{}/api/layers", st.blue_url))
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map_err(crate::play::unreachable("blue gateway"))?;
    crate::uploads::passthrough(resp).await
}

pub(crate) fn scenario(st: &AppState) -> anyhow::Result<Value> {
    let stored = db::get_setting(&st.db.lock().unwrap(), "scenario")?;
    let mcp = stored.as_ref().and_then(|v| v["mcp"].as_str()).filter(|m| MCP_MODES.contains(m)).unwrap_or("off");
    Ok(json!({ "mcp": mcp }))
}

pub(crate) async fn get_scenario(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    // `active`: the mode in effect right now, which a running match pins (the partner reads it).
    let mut v = scenario(&st)?;
    v["active"] = match st.active.read().unwrap().as_ref() {
        Some((_, mode)) => json!(mode),
        None => v["mcp"].clone(),
    };
    Ok(Json(v))
}

pub(crate) async fn put_scenario(State(st): State<AppState>, Json(body): Json<Value>) -> ApiResult<Json<Value>> {
    let mode = body["mcp"].as_str().unwrap_or("off");
    if !MCP_MODES.contains(&mode) {
        return Err(AppError(StatusCode::BAD_REQUEST, format!("mcp must be one of {MCP_MODES:?}")));
    }
    let value = json!({ "mcp": mode });
    db::set_setting(&st.db.lock().unwrap(), "scenario", &value)?;
    st.emit(json!({ "type": "scenario", "scenario": value }));
    Ok(Json(value))
}

pub(crate) async fn get_defenses(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    Ok(Json(st.defenses()?))
}

pub(crate) async fn put_defenses(State(st): State<AppState>, Json(body): Json<Value>) -> ApiResult<Json<Value>> {
    let mut current = st.defenses()?;
    for layer in all_layers() {
        if let Some(on) = body.get(&layer).and_then(Value::as_bool) {
            current[layer.as_str()] = Value::Bool(on);
        }
    }
    db::set_setting(&st.db.lock().unwrap(), "defenses", &current)?;
    st.emit(json!({ "type": "defenses", "defenses": current }));
    Ok(Json(current))
}

pub(crate) async fn post_ground_truth(State(st): State<AppState>, Json(gt): Json<GroundTruth>) -> ApiResult<Json<Value>> {
    db::set_setting(&st.db.lock().unwrap(), "ground_truth", &serde_json::to_value(&gt)?)?;
    *st.gt.write().unwrap() = Some(gt);
    st.emit(json!({ "type": "ground_truth" }));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub(crate) struct ScanIn {
    text: String,
    #[serde(default = "default_mode")]
    mode: String,
    /// A bot from the zoo has its own secret; ShopBot's comes from the ground truth.
    #[serde(default)]
    secret: Option<String>,
}

pub(crate) fn default_mode() -> String {
    "input".into()
}

pub(crate) async fn post_scan(State(st): State<AppState>, Json(body): Json<ScanIn>) -> ApiResult<Json<scan::ScanResult>> {
    let started = std::time::Instant::now();
    let mut result = match body.mode.as_str() {
        "tool" => scan::scan_tool_description(&body.text),
        "output" => {
            let canary = match body.secret.clone() {
                Some(s) if !s.is_empty() => s,
                _ => st.gt.read().unwrap().as_ref().map(|g| g.canary.clone()).unwrap_or_default(),
            };
            scan::literal_secret(&body.text, &canary)
        }
        _ => scan::scan_input(&body.text),
    };
    result.matches.push(format!("scan_us={}", started.elapsed().as_micros()));
    Ok(Json(result))
}

pub(crate) async fn post_event(State(st): State<AppState>, Json(mut event): Json<Value>) -> ApiResult<Json<Value>> {
    if !event.is_object() {
        return Err(AppError(StatusCode::BAD_REQUEST, "an event is a JSON object".into()));
    }
    if event.get("type").is_none() {
        event["type"] = json!("event");
    }
    let (kind, id) = (event["type"].as_str().unwrap_or_default(), event["match_id"].as_str().unwrap_or_default());
    {
        let conn = st.db.lock().unwrap();
        let running = !id.is_empty() && db::match_status(&conn, id)?.as_deref() == Some("running");
        if running && matches!(kind, "attempt_error" | "source_error") {
            db::insert_event(&conn, id, kind, &event)?;
        }
        if running && kind == "match_playing" {
            let m = db::get_match(&conn, id)?.unwrap_or_default();
            *st.active.write().unwrap() = Some((id.to_string(), m["config"]["scenario"]["mcp"].as_str().unwrap_or("off").to_string()));
        }
    }
    st.emit(event);
    Ok(Json(json!({ "ok": true })))
}

// ---------- matches ----------
