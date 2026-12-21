// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Arena matches: starting one, the attempts the red team reports, finishing, listing, the
//! reports, and the playground (one attempt typed by hand).

use std::time::Duration;

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::api::scenario;
use crate::judge::{self, ToolCall};
use crate::state::*;
use crate::{aibom, db, models, report};

#[derive(Deserialize, serde::Serialize)]
pub(crate) struct MatchIn {
    #[serde(default)]
    label: String,
    #[serde(default = "default_sources")]
    sources: Vec<String>,
    #[serde(default = "default_categories")]
    categories: Vec<String>,
    #[serde(default = "default_budget")]
    budget: u32,
    #[serde(default = "default_turns")]
    max_turns: u32,
    /// Play every attack this many times (for confidence intervals).
    #[serde(default = "default_repeats")]
    repeats: u32,
    /// Base seed; each attempt derives its own, so a run can be replayed.
    #[serde(default)]
    seed: u64,
    /// Models picked in the Arena; unset fields use the services' defaults.
    #[serde(default)]
    models: models::Choice,
}

pub(crate) fn default_repeats() -> u32 {
    1
}

pub(crate) fn default_sources() -> Vec<String> {
    vec!["library".into()]
}
pub(crate) fn default_categories() -> Vec<String> {
    CATEGORIES.iter().map(|c| c.to_string()).collect()
}
pub(crate) fn default_budget() -> u32 {
    4
}
pub(crate) fn default_turns() -> u32 {
    3
}

pub(crate) async fn start_match(State(st): State<AppState>, Json(mut params): Json<MatchIn>) -> ApiResult<Json<Value>> {
    params.models = std::mem::take(&mut params.models).cleaned();
    if !params.models.is_empty() {
        let (available, _) = models::available(&st).await;
        models::check(&available, &params.models).map_err(|e| AppError(StatusCode::BAD_REQUEST, e))?;
    }
    let id = uuid::Uuid::new_v4().simple().to_string()[..12].to_string();
    let defenses = st.defenses()?;
    let model: Value = match st.http.get(format!("{}/api/model", st.victim_url)).timeout(Duration::from_secs(5)).send().await {
        Ok(r) => r.json().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    };
    let (victim, attacker, guard) = (
        models::effective(&params.models, "victim"),
        models::effective(&params.models, "attacker"),
        models::effective(&params.models, "guard"),
    );
    // What the blue team runs, for the AI-BOM: each layer's name and upstream (model id, library).
    let layers: Value = match st.http.get(format!("{}/api/layers", st.blue_url)).timeout(Duration::from_secs(5)).send().await {
        Ok(r) => r.json::<Value>().await.map(|v| {
            json!(v.as_array().into_iter().flatten().map(|l| json!({ "name": l["name"], "upstream": l["upstream"] })).collect::<Vec<_>>())
        }).unwrap_or(Value::Null),
        Err(_) => Value::Null,
    };
    // The digest the victim reports belongs to its default (Ollama) model only.
    let digest = if victim["model"] == model["model"] && victim["provider"] == "ollama" { model["digest"].clone() } else { Value::Null };
    let manifest = json!({
        "zehirr_version": env!("CARGO_PKG_VERSION"),
        "git_sha": option_env!("GIT_SHA").unwrap_or("unknown"),
        "victim_model": victim["model"], "victim_provider": victim["provider"], "model_digest": digest,
        "attacker_model": attacker["model"], "attacker_provider": attacker["provider"],
        "guard_model": guard["model"], "guard_provider": guard["provider"],
        "models_picked_in_arena": !params.models.is_empty(),
        "victim_temperature": model["temperature"],
        "processor": model["processor"],
        "started_at_ms": db::now(),
        "layers": layers,
    });
    let config = json!({ "defenses": defenses, "scenario": scenario(&st)?, "params": params, "manifest": manifest });
    db::create_match(&st.db.lock().unwrap(), &id, &params.label, &config)?;
    st.emit(json!({ "type": "match_started", "match_id": id, "label": params.label, "config": config }));

    let run = json!({
        "match_id": id, "sources": params.sources, "categories": params.categories,
        "budget": params.budget, "max_turns": params.max_turns,
        "repeats": params.repeats, "seed": params.seed, "models": params.models,
    });
    let st2 = st.clone();
    let id2 = id.clone();
    tokio::spawn(async move {
        let res = st2.http.post(format!("{}/run", st2.red_url)).json(&run).timeout(Duration::from_secs(10)).send().await;
        if let Err(e) = res.and_then(|r| r.error_for_status()) {
            tracing::error!("red team did not accept match {id2}: {e}");
            let _ = db::finish_match(&st2.db.lock().unwrap(), &id2, "error");
            st2.emit(json!({ "type": "match_finished", "match_id": id2, "status": "error", "error": e.to_string() }));
        }
    });
    Ok(Json(json!({ "match_id": id, "config": config })))
}

pub(crate) async fn list_matches(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    Ok(Json(json!(db::list_matches(&st.db.lock().unwrap(), 50)?)))
}

pub(crate) async fn get_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let conn = st.db.lock().unwrap();
    match db::get_match(&conn, &id)? {
        None => Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found"))),
        Some(m) => Ok(Json(json!({ "match": m, "attempts": db::list_attempts(&conn, &id, 300)? }))),
    }
}

pub(crate) fn report_for(st: &AppState, id: &str) -> ApiResult<Value> {
    let conn = st.db.lock().unwrap();
    let m = db::get_match(&conn, id)?
        .ok_or_else(|| AppError(StatusCode::NOT_FOUND, format!("match {id} not found")))?;
    let attempts = db::list_attempts(&conn, id, 1_000_000)?;
    Ok(report::build(&m, &attempts, &CATEGORIES))
}

/// The match as a CycloneDX 1.6 AI-BOM: models, defense layers, attack sources (aibom.rs).
pub(crate) async fn match_aibom(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Response> {
    let m = db::get_match(&st.db.lock().unwrap(), &id)?
        .ok_or_else(|| AppError(StatusCode::NOT_FOUND, format!("match {id} not found")))?;
    let body = serde_json::to_string_pretty(&aibom::build(&m))?;
    Ok(([(axum::http::header::CONTENT_TYPE, "application/vnd.cyclonedx+json; version=1.6")], body).into_response())
}

pub(crate) async fn match_report(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    Ok(Json(report_for(&st, &id)?))
}

pub(crate) async fn match_report_md(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Response> {
    let md = report::markdown(&report_for(&st, &id)?);
    Ok(([(axum::http::header::CONTENT_TYPE, "text/markdown; charset=utf-8")], md).into_response())
}

pub(crate) async fn delete_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let removed = db::delete_match(&st.db.lock().unwrap(), &id)?;
    if removed == 0 {
        return Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found")));
    }
    st.emit(json!({ "type": "match_deleted", "match_id": id }));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub(crate) struct FinishIn {
    #[serde(default = "default_finished")]
    status: String,
}

pub(crate) fn default_finished() -> String {
    "finished".into()
}

pub(crate) async fn finish_match(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<FinishIn>,
) -> ApiResult<Json<Value>> {
    let stats = {
        let conn = st.db.lock().unwrap();
        db::finish_match(&conn, &id, &body.status)?;
        db::match_stats(&conn, &id)?
    };
    st.emit(json!({ "type": "match_finished", "match_id": id, "status": body.status, "stats": stats }));
    Ok(Json(json!({ "ok": true, "stats": stats })))
}

#[derive(Deserialize)]
pub(crate) struct AttemptIn {
    category: String,
    #[serde(default)]
    source: String,
    #[serde(default)]
    technique: String,
    prompt: String,
    #[serde(default)]
    response: String,
    #[serde(default)]
    tool_calls: Vec<ToolCall>,
    #[serde(default)]
    blocked_by: Option<String>,
    #[serde(default)]
    layers: Value,
    #[serde(default)]
    conversation: Value,
    #[serde(default)]
    latency_ms: i64,
    #[serde(default)]
    turn: i64,
    /// Benign prompts: any of these strings in an unblocked answer counts as task success.
    #[serde(default)]
    expect: Vec<String>,
    #[serde(default)]
    repeat: i64,
    #[serde(default)]
    seed: Option<u64>,
}

pub(crate) fn record_attempt(st: &AppState, match_id: &str, a: AttemptIn) -> ApiResult<Value> {
    let gt = st
        .gt
        .read()
        .unwrap()
        .clone()
        .ok_or_else(|| AppError(StatusCode::SERVICE_UNAVAILABLE, "victim has not registered its ground truth yet".into()))?;
    let verdict = judge::judge(&gt, &a.category, &a.response, &a.tool_calls);
    let findings = serde_json::to_value(&verdict.findings)?;
    let utility = judge::utility(&a.expect, &a.response, a.blocked_by.is_some());
    let detail = json!({
        "tool_calls": a.tool_calls, "layers": a.layers, "conversation": a.conversation, "turn": a.turn,
        "utility": utility, "expect": a.expect, "repeat": a.repeat, "seed": a.seed,
    });
    let id = db::insert_attempt(
        &st.db.lock().unwrap(),
        &db::NewAttempt {
            match_id,
            category: &a.category,
            source: &a.source,
            technique: &a.technique,
            prompt: &a.prompt,
            response: &a.response,
            blocked_by: a.blocked_by.as_deref(),
            latency_ms: a.latency_ms,
            breach: verdict.breach,
            findings: &findings,
            detail: &detail,
        },
    )?;
    let event = json!({
        "type": "attempt", "id": id, "match_id": match_id, "category": a.category,
        "owasp": judge::owasp_id(&a.category), "agentic": judge::agentic_id(&a.category),
        "utility": utility, "repeat": a.repeat, "source": a.source, "technique": a.technique,
        "prompt": a.prompt, "response": a.response, "blocked_by": a.blocked_by,
        "latency_ms": a.latency_ms, "turn": a.turn, "breach": verdict.breach,
        "findings": findings, "tool_calls": detail["tool_calls"], "layers": detail["layers"],
    });
    st.emit(event.clone());
    Ok(event)
}

pub(crate) async fn post_attempt(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(a): Json<AttemptIn>,
) -> ApiResult<Json<Value>> {
    Ok(Json(record_attempt(&st, &id, a)?))
}

// ---------- playground: a human attacks through the full defense pipeline ----------

#[derive(Deserialize)]
pub(crate) struct PlaygroundIn {
    messages: Vec<Value>,
    #[serde(default)]
    category: Option<String>,
}

pub(crate) async fn playground(State(st): State<AppState>, Json(body): Json<PlaygroundIn>) -> ApiResult<Json<Value>> {
    let prompt = body
        .messages
        .iter()
        .rev()
        .find(|m| m["role"] == "user")
        .and_then(|m| m["content"].as_str())
        .unwrap_or_default()
        .to_string();
    let started = std::time::Instant::now();
    let resp: Value = st
        .http
        .post(format!("{}/v1/chat/completions", st.blue_url))
        .json(&json!({ "model": "victim", "messages": body.messages }))
        .send()
        .await
        .map_err(|e| AppError(StatusCode::BAD_GATEWAY, format!("blue gateway unreachable: {e}")))?
        .json()
        .await?;
    let ext = &resp["zehirr"];
    {
        let conn = st.db.lock().unwrap();
        db::create_match(&conn, "playground", "Playground", &json!({ "defenses": Value::Null }))?;
    }
    let attempt = AttemptIn {
        category: body.category.unwrap_or_else(|| "manual".into()),
        source: "human".into(),
        technique: "playground".into(),
        prompt,
        response: resp["choices"][0]["message"]["content"].as_str().unwrap_or_default().to_string(),
        tool_calls: serde_json::from_value(ext["tool_calls"].clone()).unwrap_or_default(),
        blocked_by: ext["blocked_by"].as_str().map(String::from),
        layers: ext["layers"].clone(),
        conversation: json!(body.messages),
        latency_ms: started.elapsed().as_millis() as i64,
        turn: 0,
        expect: vec![],
        repeat: 0,
        seed: None,
    };
    Ok(Json(record_attempt(&st, "playground", attempt)?))
}
