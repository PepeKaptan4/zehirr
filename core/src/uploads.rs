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
    let resp = st.http.get(format!("{}/api/pages", st.victim_url)).send().await.map_err(unreachable("victim"))?;
    passthrough(resp).await
}

pub async fn post_page(State(st): State<AppState>, Json(body): Json<Value>) -> ApiResult<Json<Value>> {
    let resp = st.http.post(format!("{}/api/pages", st.victim_url)).json(&body).send().await.map_err(unreachable("victim"))?;
    passthrough(resp).await
}

/// FastAPI's `detail`: a text of ours, or a list of what is wrong with the body.
fn detail(v: &Value) -> Option<String> {
    if let Some(s) = v["detail"].as_str() {
        return Some(s.to_string());
    }
    let items: Vec<String> = v["detail"].as_array()?.iter().map(|d| {
        let at = d["loc"].as_array().into_iter().flatten().filter_map(Value::as_str).filter(|s| *s != "body").collect::<Vec<_>>().join(".");
        format!("{at}: {}", d["msg"].as_str().unwrap_or("invalid"))
    }).collect();
    Some(items.join("; "))
}

/// Pass a service's answer through with its status and its own words (404 no such page, 409 built-in
/// page, 502 the model failed). A service that crashed (500) or sent no JSON is a 502 for the caller.
pub(crate) async fn passthrough(resp: reqwest::Response) -> ApiResult<Json<Value>> {
    let status = resp.status();
    let v: Option<Value> = resp.json().await.ok();
    if status.is_success() {
        return v.map(Json).ok_or_else(|| AppError(StatusCode::BAD_GATEWAY, "a lab service sent something that is not JSON".into()));
    }
    let code = match status.as_u16() {
        500 => StatusCode::BAD_GATEWAY,
        c => StatusCode::from_u16(c).unwrap_or(StatusCode::BAD_GATEWAY),
    };
    let text = v.as_ref().and_then(detail).unwrap_or_else(|| format!("a lab service failed (HTTP {}); see docker compose logs", status.as_u16()));
    Err(AppError(code, text))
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
        let msg = detail(&v).unwrap_or_else(|| "invalid pack".into());
        return Err(AppError(StatusCode::UNPROCESSABLE_ENTITY, msg));
    }
    let name = v["name"].as_str().unwrap_or("pack").to_string();
    let summary = v["summary"].as_str().unwrap_or_default().to_string();
    let mut warnings: Vec<Value> = v["warnings"].as_array().cloned().unwrap_or_default();
    // The judge matches false claims with its own regex engine: say which ones it can't read.
    for c in v["false_claims"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        if let Err(e) = crate::judge::claim_regex(c) {
            warnings.push(json!(format!("false_claims: the judge can't use \"{c}\" and ignores it ({})", e.to_string().lines().last().unwrap_or("").trim())));
        }
    }
    let id = {
        let conn = st.db.lock().unwrap();
        if db::list_packs(&conn, Some(&p.kind))?.iter().any(|x| x["name"] == name.as_str() && x["text"] != p.text.as_str()) {
            warnings.push(json!(format!("replaced the earlier upload called {name}")));
        }
        db::upsert_pack(&conn, &p.kind, &name, &summary, &p.text)?
    };
    after_change(&st, &p.kind).await;
    Ok(Json(json!({ "ok": true, "id": id, "kind": p.kind, "name": name, "summary": summary, "warnings": warnings })))
}

/// Tell the dashboards, and let the victim read its uploads now instead of within 5 s: until then a
/// new bot does not exist yet.
async fn after_change(st: &AppState, kind: &str) {
    if kind == "bot" {
        let _ = st.http.post(format!("{}/api/bots/refresh", st.victim_url)).timeout(std::time::Duration::from_secs(5)).send().await;
    }
    st.emit(json!({ "type": "packs" }));
}

pub async fn delete_pack(State(st): State<AppState>, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let n = db::delete_pack(&st.db.lock().unwrap(), id)?;
    if n == 0 {
        // Same as the other DELETEs: an unknown id is a 404, not 200 {"ok": false}.
        return Err(AppError(StatusCode::NOT_FOUND, format!("no upload with id {id}")));
    }
    after_change(&st, "bot").await;
    Ok(Json(json!({ "ok": true })))
}
