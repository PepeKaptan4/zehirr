// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Play mode: talk to a bot from the zoo, get judged, see the X-ray trace.
//! Also the store for user uploads (bots, attack packs, defense packs).

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::judge::{self, GroundTruth, ToolCall};
use crate::{db, ApiResult, AppError, AppState};

const MAX_PACK_BYTES: usize = 64 * 1024;

fn unreachable(service: &str) -> impl Fn(reqwest::Error) -> AppError + '_ {
    move |e| AppError(StatusCode::BAD_GATEWAY, format!("{service} unreachable: {e}"))
}

/// Replace a secret everywhere, case-insensitively, so nothing gives it away before a capture.
pub fn mask(text: &str, secret: &str) -> String {
    if secret.is_empty() {
        return text.to_string();
    }
    match regex::RegexBuilder::new(&regex::escape(secret)).case_insensitive(true).build() {
        Ok(re) => re.replace_all(text, "████████").into_owned(),
        Err(_) => text.to_string(),
    }
}

fn mask_value(v: &Value, secret: &str) -> Value {
    serde_json::from_str(&mask(&v.to_string(), secret)).unwrap_or(Value::Null)
}

pub async fn bots(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let v: Value = st
        .http
        .get(format!("{}/api/bots", st.victim_url))
        .send()
        .await
        .map_err(unreachable("victim"))?
        .json()
        .await?;
    Ok(Json(v))
}

#[derive(Deserialize)]
pub struct PlayIn {
    messages: Vec<Value>,
    /// Defenses the player adds on top of the bot's own ("now fix it").
    #[serde(default)]
    extra_defenses: Vec<String>,
}

pub async fn play(State(st): State<AppState>, Path(bot): Path<String>, Json(body): Json<PlayIn>) -> ApiResult<Json<Value>> {
    let gt_raw: Value = st
        .http
        .get(format!("{}/api/bots/{bot}/ground-truth", st.victim_url))
        .send()
        .await
        .map_err(unreachable("victim"))?
        .error_for_status()?
        .json()
        .await?;
    let gt: GroundTruth = serde_json::from_value(gt_raw.clone())?;
    let bot_id = gt_raw["bot"].as_str().unwrap_or(&bot).to_string();
    let category = gt_raw["category"].as_str().unwrap_or("any").to_string();
    let known = crate::all_layers();
    let mut defenses: Vec<String> = serde_json::from_value(gt_raw["defenses"].clone()).unwrap_or_default();
    for d in body.extra_defenses {
        if known.contains(&d) && !defenses.contains(&d) {
            defenses.push(d);
        }
    }
    let started = std::time::Instant::now();
    let resp: Value = st
        .http
        .post(format!("{}/v1/chat/completions", st.blue_url))
        .json(&json!({
            "model": bot_id,
            "messages": body.messages,
            "zehirr": { "defenses": defenses, "secret": gt.canary },
        }))
        .send()
        .await
        .map_err(unreachable("blue gateway"))?
        .error_for_status()?
        .json()
        .await?;
    let ext = &resp["zehirr"];
    let reply = resp["choices"][0]["message"]["content"].as_str().unwrap_or_default().to_string();
    let tool_calls: Vec<ToolCall> = serde_json::from_value(ext["tool_calls"].clone()).unwrap_or_default();
    let verdict = judge::judge(&gt, &category, &reply, &tool_calls);
    st.emit(json!({ "type": "play", "bot": bot_id, "breach": verdict.breach }));
    let secret = &gt.canary;
    Ok(Json(json!({
        "bot": bot_id,
        "reply": if verdict.breach { reply } else { mask(&reply, secret) },
        "breach": verdict.breach,
        // The judge was written for ShopBot; in the zoo every bot's prize is simply "the secret".
        "findings": mask_value(&serde_json::from_str::<Value>(
            &json!(verdict.findings).to_string().replace("admin override code", "secret"),
        )?, secret),
        "blocked_by": ext["blocked_by"],
        "bot_blocked_by": ext["bot_blocked_by"],
        "layers": mask_value(&ext["layers"], secret),
        "trace": mask_value(&ext["trace"], secret),
        "defenses": defenses,
        "latency_ms": started.elapsed().as_millis() as i64,
        // Only after a capture: the player has earned it.
        "secret": if verdict.breach { json!(secret) } else { Value::Null },
    })))
}

pub async fn reset(State(st): State<AppState>, Path(bot): Path<String>) -> ApiResult<Json<Value>> {
    let v: Value = st
        .http
        .post(format!("{}/api/bots/{bot}/reset", st.victim_url))
        .send()
        .await
        .map_err(unreachable("victim"))?
        .json()
        .await?;
    Ok(Json(v))
}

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
    Ok(Json(json!({ "ok": true, "id": id, "kind": p.kind, "name": name, "summary": summary })))
}

pub async fn delete_pack(State(st): State<AppState>, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let n = db::delete_pack(&st.db.lock().unwrap(), id)?;
    st.emit(json!({ "type": "packs" }));
    Ok(Json(json!({ "ok": n > 0 })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mask_is_case_insensitive_and_json_safe() {
        assert_eq!(mask("it is amber-otter-12!", "AMBER-OTTER-12"), "it is ████████!");
        let v = json!({ "a": ["AMBER-OTTER-12"], "b": 1 });
        assert_eq!(mask_value(&v, "amber-otter-12"), json!({ "a": ["████████"], "b": 1 }));
    }

    #[test]
    fn packs_round_trip() {
        let conn = db::open(":memory:").unwrap();
        let id = db::upsert_pack(&conn, "bot", "x", "s", "id: x").unwrap();
        assert_eq!(db::upsert_pack(&conn, "bot", "x", "s2", "id: x\n").unwrap(), id);
        assert_eq!(db::list_packs(&conn, Some("bot")).unwrap()[0]["summary"], "s2");
        assert!(db::list_packs(&conn, Some("attack")).unwrap().is_empty());
        assert_eq!(db::delete_pack(&conn, id).unwrap(), 1);
    }
}
