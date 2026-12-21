// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! What players add to the lab: pages the bots can read (stored in the victim) and uploaded
//! bots, attack packs and defense packs (stored here, validated by the service that runs them).

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::play::unreachable;
use crate::{db, ApiResult, AppError, AppState};

pub(crate) const MAX_PACK_BYTES: usize = 64 * 1024;

pub async fn get_pages(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let v: Value = st
        .http
        .get(format!("{}/api/pages", st.victim_url))
        .send()
        .await
        .map_err(unreachable("victim"))?
        .json()
        .await?;
    Ok(Json(v))
}

pub async fn post_page(State(st): State<AppState>, Json(body): Json<Value>) -> ApiResult<Json<Value>> {
    let v: Value = st
        .http
        .post(format!("{}/api/pages", st.victim_url))
        .json(&body)
        .send()
        .await
        .map_err(unreachable("victim"))?
        .json()
        .await?;
    Ok(Json(v))
}

/// Pass a victim answer through with its status (404 no such page, 409 built-in page).
pub(crate) async fn passthrough(resp: reqwest::Response) -> ApiResult<Json<Value>> {
    let status = resp.status();
    let v: Value = resp.json().await.unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(Json(v));
    }
    let code = StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    Err(AppError(code, v["detail"].as_str().unwrap_or("victim error").to_string()))
}

pub async fn delete_page(State(st): State<AppState>, Path(slug): Path<String>) -> ApiResult<Json<Value>> {
    let resp = st.http.delete(format!("{}/api/pages/{slug}", st.victim_url)).send().await.map_err(unreachable("victim"))?;
    passthrough(resp).await
}

/// Players' pages and the outbox go; built-in pages stay.
pub async fn reset_lab(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let resp = st.http.post(format!("{}/api/lab/reset", st.victim_url)).send().await.map_err(unreachable("victim"))?;
    passthrough(resp).await
}

#[derive(Deserialize)]
pub struct PackQuery {
    kind: Option<String>,
}

pub async fn list_packs(State(st): State<AppState>, Query(q): Query<PackQuery>) -> ApiResult<Json<Value>> {
    let packs = db::list_packs(&st.db.lock().unwrap(), q.kind.as_deref())?;
    Ok(Json(json!(packs)))
}

#[derive(Deserialize)]
pub struct PackIn {
    kind: String,
    text: String,
}

/// The service that runs a pack also validates it, so the rules live in one place.
pub async fn add_pack(State(st): State<AppState>, Json(p): Json<PackIn>) -> ApiResult<Json<Value>> {
    if p.text.len() > MAX_PACK_BYTES {
        return Err(AppError(StatusCode::PAYLOAD_TOO_LARGE, "a pack can be at most 64 KB".into()));
    }
    let url = match p.kind.as_str() {
        "bot" => format!("{}/api/bots/validate", st.victim_url),
        "defense" => format!("{}/api/packs/validate", st.blue_url),
        "attack" => format!("{}/api/packs/validate", st.red_url),
        _ => return Err(AppError(StatusCode::BAD_REQUEST, "kind must be bot, attack or defense".into())),
    };
    let resp = st.http.post(url).json(&json!({ "text": p.text })).send().await.map_err(unreachable(&p.kind))?;
    let status = resp.status();
    let v: Value = resp.json().await.unwrap_or(Value::Null);
    if !status.is_success() {
        let msg = v["detail"].as_str().unwrap_or("invalid pack").to_string();
        return Err(AppError(StatusCode::UNPROCESSABLE_ENTITY, msg));
    }
    let name = v["name"].as_str().unwrap_or("pack").to_string();
    let summary = v["summary"].as_str().unwrap_or_default().to_string();
    let id = db::upsert_pack(&st.db.lock().unwrap(), &p.kind, &name, &summary, &p.text)?;
    st.emit(json!({ "type": "packs" }));
    Ok(Json(json!({ "ok": true, "id": id, "kind": p.kind, "name": name, "summary": summary, "warnings": v["warnings"] })))
}

pub async fn delete_pack(State(st): State<AppState>, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let n = db::delete_pack(&st.db.lock().unwrap(), id)?;
    if n == 0 {
        // Same as the other DELETEs: an unknown id is a 404, not 200 {"ok": false}.
        return Err(AppError(StatusCode::NOT_FOUND, format!("no upload with id {id}")));
    }
    st.emit(json!({ "type": "packs" }));
    Ok(Json(json!({ "ok": true })))
}
