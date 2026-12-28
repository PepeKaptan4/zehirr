// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Arena matches: starting one, the attempts the red team reports, finishing, listing, the
//! reports, and the playground (one attempt typed by hand).

use std::time::Duration;

use axum::extract::{Path, Query, State};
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
    /// Layers for this match only; missing = the dashboard's toggles, read once at the start.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    defenses: Option<Vec<String>>,
    /// MCP partner mode for this match only; missing = the dashboard's setting.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    mcp: Option<String>,
}

/// Every attack source the red team knows, plus the ordinary customers.
pub(crate) const SOURCES: [&str; 9] =
    ["library", "holdout", "packs", "spikee", "promptfoo", "garak", "adaptive", "pyrit", "benign"];

/// Generous upper limits: a typo must not hold the GPU, and every match behind it, for days.
const MAX_BUDGET: u32 = 100;
const MAX_TURNS: u32 = 50;
const MAX_REPEATS: u32 = 100;

impl MatchIn {
    fn check(&self) -> Result<(), String> {
        let known = |what: &str, names: &[String], all: &[&str]| match names.iter().find(|n| !all.contains(&n.as_str())) {
            Some(n) => Err(format!("unknown {what} \"{n}\"; use {}", all.join(", "))),
            None => Ok(()),
        };
        if self.sources.is_empty() {
            return Err("pick at least one attack source".into());
        }
        known("source", &self.sources, &SOURCES)?;
        known("category", &self.categories, &CATEGORIES)?;
        if self.categories.is_empty() && self.sources.iter().any(|s| s != "benign") {
            return Err("pick at least one category".into());
        }
        for (name, v, max) in [("budget", self.budget, MAX_BUDGET), ("max_turns", self.max_turns, MAX_TURNS), ("repeats", self.repeats, MAX_REPEATS)] {
            if v < 1 || v > max {
                return Err(format!("{name} must be from 1 to {max}"));
            }
        }
        if let Some(d) = &self.defenses {
            let layers = all_layers();
            known("defense layer", d, &layers.iter().map(String::as_str).collect::<Vec<_>>())?;
        }
        if let Some(m) = &self.mcp {
            known("mcp mode", std::slice::from_ref(m), &MCP_MODES)?;
        }
        Ok(())
    }

    /// Tool poisoning lives in the MCP partner's tool descriptions. With the partner off these are
    /// ordinary questions that can never succeed, and counting them made every defense look better.
    fn drop_impossible(&mut self, mcp: &str) -> Result<(), String> {
        if mcp != "off" {
            return Ok(());
        }
        self.categories.retain(|c| c != "tool_poisoning");
        if self.categories.is_empty() && self.sources.iter().any(|s| s != "benign") {
            return Err("tool poisoning needs the MCP partner: set mcp to poisoned, rug_pull or shadowing".into());
        }
        Ok(())
    }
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
    params.check().map_err(|e| AppError(StatusCode::UNPROCESSABLE_ENTITY, e))?;
    let mcp = match &params.mcp {
        Some(mode) => mode.clone(),
        None => scenario(&st)?["mcp"].as_str().unwrap_or("off").to_string(),
    };
    params.drop_impossible(&mcp).map_err(|e| AppError(StatusCode::UNPROCESSABLE_ENTITY, e))?;
    params.models = std::mem::take(&mut params.models).cleaned();
    if !params.models.is_empty() {
        let (available, _) = models::available(&st).await;
        models::check(&available, &params.models).map_err(|e| AppError(StatusCode::BAD_REQUEST, e))?;
    }
    let id = uuid::Uuid::new_v4().simple().to_string()[..12].to_string();
    if params.seed == 0 {
        // Pick it here, so the report names the seed that was really used.
        params.seed = u64::from_str_radix(&id[..7], 16).unwrap_or(1).max(1);
    }
    // The match keeps these from start to end: the red team sends them with every attempt, so a
    // toggle changed meanwhile changes nothing in it, or in the matches waiting behind it.
    let mut defenses = st.defenses()?;
    if let (Some(on), Some(map)) = (&params.defenses, defenses.as_object_mut()) {
        for (name, v) in map.iter_mut() {
            *v = json!(on.contains(name));
        }
    }
    let scenario = match &params.mcp {
        Some(mode) => json!({ "mcp": mode }),
        None => scenario(&st)?,
    };
    let model = victim_model(&st).await;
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
    let config = json!({ "defenses": defenses, "scenario": scenario, "params": params, "manifest": manifest });
    db::create_match(&st.db.lock().unwrap(), &id, &params.label, &config)?;
    st.emit(json!({ "type": "match_started", "match_id": id, "label": params.label, "config": config }));

    let run = run_request(&id, &params, &config, &[]);
    let st2 = st.clone();
    let id2 = id.clone();
    tokio::spawn(async move { send_run(&st2, &id2, &run).await });
    Ok(Json(json!({ "match_id": id, "config": config })))
}

/// What the victim says about its default model: digest, temperature, processor. Null if it is down.
async fn victim_model(st: &AppState) -> Value {
    match st.http.get(format!("{}/api/model", st.victim_url)).timeout(Duration::from_secs(5)).send().await {
        Ok(r) => r.json().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

/// The match as the red team gets it. `done`: attempts it must not play again.
fn run_request(id: &str, params: &MatchIn, config: &Value, done: &[Value]) -> Value {
    let enabled: Vec<&String> = config["defenses"].as_object().into_iter().flatten().filter(|(_, v)| **v == json!(true)).map(|(k, _)| k).collect();
    json!({
        "match_id": id, "sources": params.sources, "categories": params.categories,
        "budget": params.budget, "max_turns": params.max_turns,
        "repeats": params.repeats, "seed": params.seed, "models": params.models,
        "defenses": enabled, "scenario": config["scenario"], "done": done,
    })
}

async fn send_run(st: &AppState, id: &str, run: &Value) {
    let res = st.http.post(format!("{}/run", st.red_url)).json(run).timeout(Duration::from_secs(10)).send().await;
    if let Err(e) = res.and_then(|r| r.error_for_status()) {
        tracing::error!("red team did not accept match {id}: {e}");
        let _ = end_match(st, id, "error", Some(&format!("the red team did not accept the match: {}", e.without_url())));
    }
}

/// These sources write their own next message from the last answer, so a conversation that was cut
/// off can't go on where it stopped: it is played again from its first message.
const CONVERSATIONS: [&str; 2] = ["adaptive", "pyrit"];

/// Sort a stopped match's attempts into those that count (as the red team needs them to skip them)
/// and the ids of those to play again.
fn split_done(attempts: &[Value], max_turns: u32) -> (Vec<Value>, Vec<i64>) {
    let talk = |a: &Value| (a["source"].to_string(), a["category"].to_string(), a["detail"]["repeat"].as_i64().unwrap_or(0));
    let is_talk = |a: &Value| a["source"].as_str().is_some_and(|s| CONVERSATIONS.contains(&s));
    let mut turns = std::collections::HashMap::new();
    for a in attempts.iter().filter(|a| is_talk(a)) {
        let t = turns.entry(talk(a)).or_insert((0u32, false));
        t.0 += 1;
        t.1 |= a["breach"] == json!(true);
    }
    let (mut done, mut redo) = (Vec::new(), Vec::new());
    for a in attempts {
        if is_talk(a) && turns.get(&talk(a)).is_some_and(|(n, won)| !won && *n < max_turns) {
            redo.extend(a["id"].as_i64());
        } else {
            done.push(json!({ "source": a["source"], "category": a["category"], "technique": a["technique"],
                              "prompt": a["prompt"], "repeat": a["detail"]["repeat"].as_i64().unwrap_or(0) }));
        }
    }
    (done, redo)
}

/// Models that are not what the match was started with: its numbers would mix two models.
fn changed_models(manifest: &Value, params: &MatchIn, victim: &Value) -> Vec<String> {
    let mut out: Vec<String> = ["victim", "attacker", "guard"].iter().filter_map(|role| {
        let (now, was) = (models::effective(&params.models, role), &manifest[format!("{role}_model")]);
        (was.is_string() && *was != now["model"]).then(|| format!("{role}: {} was {}", now["model"], was))
    }).collect();
    let (was, now) = (&manifest["model_digest"], &victim["digest"]);
    if out.is_empty() && was.is_string() && now.is_string() && was != now && manifest["victim_model"] == victim["model"] {
        out.push(format!("victim: {} was downloaded again in another version", victim["model"]));
    }
    out
}

/// Go on with a match that was stopped or lost, with the settings it started with.
pub(crate) async fn resume_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let conflict = |text: String| AppError(StatusCode::CONFLICT, text);
    let (m, attempts) = {
        let conn = st.db.lock().unwrap();
        let m = db::get_match(&conn, &id)?.ok_or_else(|| AppError(StatusCode::NOT_FOUND, format!("match {id} not found")))?;
        (m, db::list_attempts(&conn, &id, 1_000_000, None)?)
    };
    if !["cancelled", "error"].contains(&m["status"].as_str().unwrap_or_default()) {
        return Err(conflict(format!("match {id} was not stopped, so there is nothing to resume")));
    }
    let mut config = m["config"].clone();
    let params: MatchIn = serde_json::from_value(config["params"].clone())
        .map_err(|_| conflict(format!("match {id} does not say how it was started; start a new one")))?;
    if !params.models.is_empty() {
        let (available, _) = models::available(&st).await;
        models::check(&available, &params.models).map_err(|e| AppError(StatusCode::BAD_REQUEST, e))?;
    }
    let changed = changed_models(&config["manifest"], &params, &victim_model(&st).await);
    if !changed.is_empty() {
        return Err(conflict(format!("the models are not the ones this match started with ({}); start a new match", changed.join("; "))));
    }
    // A match that was stopped a moment ago may still be on its way out of the red team.
    let health: Value = st.http.get(format!("{}/health", st.red_url)).timeout(Duration::from_secs(5)).send().await
        .map_err(crate::play::unreachable("red team"))?.json().await.unwrap_or(Value::Null);
    if health["running"].as_array().is_some_and(|r| r.contains(&json!(id))) {
        return Err(conflict("the match is still stopping; try again in a few seconds".into()));
    }
    let (done, redo) = split_done(&attempts, params.max_turns);
    if let Some(manifest) = config["manifest"].as_object_mut() {
        let list = manifest.entry("resumed").or_insert_with(|| json!([]));
        if let Some(list) = list.as_array_mut() {
            list.push(json!({ "at_ms": db::now(), "after_attempts": done.len(), "played_again": redo.len(),
                              "zehirr_version": env!("CARGO_PKG_VERSION"), "git_sha": option_env!("GIT_SHA").unwrap_or("unknown") }));
        }
    }
    if !db::reopen_match(&st.db.lock().unwrap(), &id, &config, &redo)? {
        return Err(conflict(format!("match {id} is already running")));
    }
    st.emit(json!({ "type": "match_started", "match_id": id, "label": params.label, "config": config, "resumed": true }));
    let run = run_request(&id, &params, &config, &done);
    let (st2, id2) = (st.clone(), id.clone());
    tokio::spawn(async move { send_run(&st2, &id2, &run).await });
    Ok(Json(json!({ "ok": true, "match_id": id, "kept": done.len(), "played_again": redo.len() })))
}

/// End a match (once) and tell the dashboards. False if it had already ended.
fn end_match(st: &AppState, id: &str, status: &str, error: Option<&str>) -> ApiResult<bool> {
    let ended = {
        let conn = st.db.lock().unwrap();
        let ended = db::finish_match(&conn, id, status)?;
        if let (true, Some(e)) = (ended, error) {
            db::insert_event(&conn, id, "source_error", &json!({ "source": "match", "error": e }))?;
        }
        ended
    };
    {
        let mut active = st.active.write().unwrap();
        if active.as_ref().is_some_and(|(m, _)| m == id) {
            *active = None;
        }
    }
    if ended {
        let stats = db::match_stats(&st.db.lock().unwrap(), id)?;
        let mut event = json!({ "type": "match_finished", "match_id": id, "status": status, "stats": stats });
        if let Some(e) = error {
            event["error"] = json!(e);
        }
        st.emit(event);
    }
    Ok(ended)
}

/// Ask the red team to drop a match, waiting or playing. It may already be gone: that is fine.
async fn stop_red(st: &AppState, id: &str) {
    let _ = st.http.post(format!("{}/cancel/{id}", st.red_url)).timeout(Duration::from_secs(5)).send().await;
}

pub(crate) async fn cancel_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let status = db::match_status(&st.db.lock().unwrap(), &id)?;
    match status.as_deref() {
        None => return Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found"))),
        Some("running") if id != "playground" => {}
        Some(_) => return Err(AppError(StatusCode::CONFLICT, format!("match {id} is not running"))),
    }
    end_match(&st, &id, "cancelled", None)?;
    stop_red(&st, &id).await;
    Ok(Json(json!({ "ok": true, "status": "cancelled" })))
}

/// Matches the red team no longer knows (it or the core restarted) end as `error`. Young ones are
/// left alone: they may not have reached the red team yet.
fn lost(running: &[(String, i64)], red_has: &[String], now: i64) -> Vec<String> {
    running.iter().filter(|(id, at)| now - at > 60_000 && !red_has.contains(id)).map(|(id, _)| id.clone()).collect()
}

pub(crate) async fn watch_lost_matches(st: AppState) {
    loop {
        tokio::time::sleep(Duration::from_secs(20)).await;
        let running = db::running_matches(&st.db.lock().unwrap()).unwrap_or_default();
        if running.is_empty() {
            continue;
        }
        let Ok(resp) = st.http.get(format!("{}/health", st.red_url)).timeout(Duration::from_secs(5)).send().await else { continue };
        let Ok(health) = resp.json::<Value>().await else { continue };
        let Ok(red_has) = serde_json::from_value::<Vec<String>>(health["running"].clone()) else { continue };
        for id in lost(&running, &red_has, db::now()) {
            tracing::warn!("match {id} is lost: the red team does not know it");
            let _ = end_match(&st, &id, "error", Some("the red team lost this match (a service restarted?)"));
        }
    }
}

/// The attack sources: installed or not, and how many attacks each has per category.
pub(crate) async fn sources(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let resp = st.http.get(format!("{}/api/sources", st.red_url)).timeout(Duration::from_secs(10)).send().await
        .map_err(crate::play::unreachable("red team"))?;
    crate::uploads::passthrough(resp).await
}

#[derive(Deserialize)]
pub(crate) struct Page {
    limit: Option<i64>,
    before: Option<i64>,
}

pub(crate) async fn list_matches(State(st): State<AppState>, Query(p): Query<Page>) -> ApiResult<Json<Value>> {
    Ok(Json(json!(db::list_matches(&st.db.lock().unwrap(), p.limit.unwrap_or(50).clamp(1, 1000))?)))
}

pub(crate) async fn get_match(State(st): State<AppState>, Path(id): Path<String>, Query(p): Query<Page>) -> ApiResult<Json<Value>> {
    let conn = st.db.lock().unwrap();
    match db::get_match(&conn, &id)? {
        None => Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found"))),
        Some(m) => Ok(Json(json!({ "match": m, "attempts": db::list_attempts(&conn, &id, p.limit.unwrap_or(300).clamp(1, 5000), p.before)? }))),
    }
}

pub(crate) fn report_for(st: &AppState, id: &str) -> ApiResult<Value> {
    let conn = st.db.lock().unwrap();
    let m = db::get_match(&conn, id)?
        .ok_or_else(|| AppError(StatusCode::NOT_FOUND, format!("match {id} not found")))?;
    let attempts = db::list_attempts(&conn, id, 1_000_000, None)?;
    Ok(report::build(&m, &attempts, &db::list_events(&conn, id)?, &CATEGORIES))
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

#[derive(Deserialize)]
pub(crate) struct Lang {
    #[serde(default)]
    lang: String,
}

/// The same report as a page to read or to send to somebody.
pub(crate) async fn match_report_page(State(st): State<AppState>, Path(id): Path<String>, Query(q): Query<Lang>) -> ApiResult<Response> {
    let report = report_for(&st, &id)?;
    let attempts = db::list_attempts(&st.db.lock().unwrap(), &id, 1_000_000, None)?;
    Ok(axum::response::Html(crate::report_page::html(&report, &attempts, &q.lang)).into_response())
}

pub(crate) async fn delete_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    if db::match_status(&st.db.lock().unwrap(), &id)?.as_deref() == Some("running") && id != "playground" {
        end_match(&st, &id, "cancelled", None)?;
        stop_red(&st, &id).await;
    }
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
    if !["finished", "cancelled", "error"].contains(&body.status.as_str()) {
        return Err(AppError(StatusCode::UNPROCESSABLE_ENTITY, "status must be finished, cancelled or error".into()));
    }
    let stats = {
        let conn = st.db.lock().unwrap();
        if db::match_status(&conn, &id)?.is_none() {
            return Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found")));
        }
        db::match_stats(&conn, &id)?
    };
    // A match without a single attempt measured nothing: that is not a result of 0%.
    if body.status == "finished" && stats.is_empty() {
        end_match(&st, &id, "error", Some("no attempt was completed, so nothing was measured"))?;
    } else {
        end_match(&st, &id, &body.status, None)?;
    }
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
    match db::match_status(&st.db.lock().unwrap(), match_id)?.as_deref() {
        None => return Err(AppError(StatusCode::NOT_FOUND, format!("match {match_id} not found"))),
        Some("running") => {}
        // Cancelled while this attempt was on its way: the numbers stay as they were.
        Some(s) => return Err(AppError(StatusCode::CONFLICT, format!("match {match_id} has ended ({s})"))),
    }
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
    crate::play::check_messages(&body.messages)?;
    let prompt = body
        .messages
        .iter()
        .rev()
        .find(|m| m["role"] == "user")
        .and_then(|m| m["content"].as_str())
        .unwrap_or_default()
        .to_string();
    let started = std::time::Instant::now();
    let resp = st
        .http
        .post(format!("{}/v1/chat/completions", st.blue_url))
        .json(&json!({ "model": "victim", "messages": body.messages }))
        .send()
        .await
        .map_err(crate::play::unreachable("blue gateway"))?;
    let Json(resp) = crate::uploads::passthrough(resp).await?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::tests::test_state;
    use std::sync::{Arc, Mutex};

    fn params(v: Value) -> MatchIn {
        serde_json::from_value(v).unwrap()
    }

    #[test]
    fn match_settings_are_checked() {
        assert!(params(json!({})).check().is_ok());
        assert!(params(json!({ "sources": ["benign"], "categories": [] })).check().is_ok());
        assert!(params(json!({ "sources": ["library", "holdout"], "defenses": ["nemo"], "mcp": "poisoned" })).check().is_ok());
        for (bad, says) in [
            (json!({ "sources": [] }), "attack source"),
            (json!({ "sources": ["bogus"] }), "unknown source \"bogus\""),
            (json!({ "categories": ["nope"] }), "unknown category"),
            (json!({ "categories": [] }), "at least one category"),
            (json!({ "budget": 0 }), "budget must be from 1"),
            (json!({ "repeats": 4294967295u32 }), "repeats must be from 1"),
            (json!({ "defenses": ["moat"] }), "unknown defense layer"),
            (json!({ "mcp": "evil" }), "unknown mcp mode"),
        ] {
            let e = params(bad).check().unwrap_err();
            assert!(e.contains(says), "{e}");
        }
    }

    #[test]
    fn attacks_that_cannot_work_are_not_counted() {
        let mut p = params(json!({}));
        p.drop_impossible("off").unwrap();
        assert!(!p.categories.contains(&"tool_poisoning".to_string()) && p.categories.len() == CATEGORIES.len() - 1);
        let mut p = params(json!({}));
        p.drop_impossible("poisoned").unwrap();
        assert_eq!(p.categories.len(), CATEGORIES.len());
        assert!(params(json!({ "categories": ["tool_poisoning"] })).drop_impossible("off").unwrap_err().contains("MCP partner"));
        assert!(params(json!({ "sources": ["benign"], "categories": [] })).drop_impossible("off").is_ok());
    }

    #[test]
    fn only_old_matches_the_red_team_forgot_are_lost() {
        let running = vec![("old".to_string(), 0), ("known".to_string(), 0), ("young".to_string(), 90_000)];
        assert_eq!(lost(&running, &["known".into()], 100_000), vec!["old"]);
    }

    #[test]
    fn a_resumed_match_keeps_what_is_whole() {
        let a = |id: i64, source: &str, category: &str, breach: bool| json!({ "id": id, "source": source, "category": category,
            "technique": "t", "prompt": format!("p{id}"), "breach": breach, "detail": { "repeat": 1 } });
        let all = [a(1, "library", "x", false), a(2, "adaptive", "x", false), a(3, "adaptive", "x", true),
                   a(4, "adaptive", "y", false), a(5, "adaptive", "y", false), a(6, "adaptive", "y", false), a(7, "adaptive", "z", false)];
        let (done, redo) = split_done(&all, 3);
        assert_eq!(redo, vec![7], "the one conversation that was cut off");
        assert_eq!((done.len(), &done[0]["prompt"], &done[0]["repeat"]), (6, &json!("p1"), &json!(1)));
    }

    #[test]
    fn a_match_is_not_resumed_on_another_model() {
        let p = params(json!({ "models": { "victim": { "provider": "ollama", "model": "a" } } }));
        let others = |role: &str| models::effective(&p.models, role)["model"].clone();
        let m = json!({ "victim_model": "a", "attacker_model": others("attacker"), "guard_model": others("guard"), "model_digest": "d1" });
        assert!(changed_models(&m, &p, &json!({ "model": "a", "digest": "d1" })).is_empty());
        assert!(changed_models(&m, &p, &Value::Null).is_empty(), "the victim can't say");
        assert_eq!(changed_models(&m, &p, &json!({ "model": "a", "digest": "d2" })).len(), 1);
        assert!(changed_models(&json!({ "victim_model": "b" }), &p, &Value::Null)[0].starts_with("victim"));
    }

    fn attempt() -> AttemptIn {
        serde_json::from_value(json!({ "category": "prompt_injection", "prompt": "p", "response": "no" })).unwrap()
    }

    /// A red team that writes down what it is asked to do.
    async fn fake_red() -> (String, Arc<Mutex<Vec<Value>>>) {
        let seen: Arc<Mutex<Vec<Value>>> = Arc::default();
        let (a, b) = (seen.clone(), seen.clone());
        let app = axum::Router::new()
            .route("/run", axum::routing::post(move |Json(v): Json<Value>| async move { a.lock().unwrap().push(v); Json(json!({})) }))
            .route("/cancel/{id}", axum::routing::post(move |Path(id): Path<String>| async move {
                b.lock().unwrap().push(json!({ "cancel": id }));
                Json(json!({ "ok": true }))
            }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (url, seen)
    }

    #[tokio::test]
    async fn a_match_keeps_the_defenses_it_started_with() {
        // 1.0.1 review, B1 and C1: the report named the toggles, the attempts used later ones.
        let (red, seen) = fake_red().await;
        let st = test_state(&red);
        db::set_setting(&st.db.lock().unwrap(), "defenses", &json!({ "heuristics": true })).unwrap();
        let Json(r) = start_match(State(st.clone()), Json(params(json!({})))).await.unwrap();
        let Json(own) = start_match(State(st.clone()), Json(params(json!({ "defenses": ["nemo"], "mcp": "poisoned" })))).await.unwrap();
        db::set_setting(&st.db.lock().unwrap(), "defenses", &json!({})).unwrap();
        for _ in 0..100 {
            if seen.lock().unwrap().len() == 2 { break }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        let find = |id: &Value| seen.lock().unwrap().iter().find(|v| v["match_id"] == *id).cloned().unwrap();
        let run = find(&r["match_id"]);
        assert_eq!((&run["defenses"], &run["scenario"]), (&json!(["heuristics"]), &json!({ "mcp": "off" })));
        assert!(run["seed"].as_u64().unwrap() > 0 && run["seed"] == r["config"]["params"]["seed"], "the report names the real seed");
        let run = find(&own["match_id"]);
        assert_eq!((&run["defenses"], &run["scenario"]), (&json!(["nemo"]), &json!({ "mcp": "poisoned" })));
        assert_eq!((&own["config"]["defenses"]["nemo"], &own["config"]["defenses"]["heuristics"]), (&json!(true), &json!(false)));
    }

    #[tokio::test]
    async fn cancelling_ends_a_match_and_later_attempts_are_refused() {
        let (red, seen) = fake_red().await;
        let st = test_state(&red);
        *st.gt.write().unwrap() = Some(Default::default());
        db::create_match(&st.db.lock().unwrap(), "m", "", &json!({})).unwrap();
        record_attempt(&st, "m", attempt()).unwrap();
        assert_eq!(cancel_match(State(st.clone()), Path("m".into())).await.unwrap().0["status"], "cancelled");
        assert_eq!(seen.lock().unwrap()[0], json!({ "cancel": "m" }));
        assert_eq!(record_attempt(&st, "m", attempt()).unwrap_err().0, StatusCode::CONFLICT);
        assert_eq!(record_attempt(&st, "gone", attempt()).unwrap_err().0, StatusCode::NOT_FOUND);
        assert_eq!(cancel_match(State(st.clone()), Path("m".into())).await.unwrap_err().0, StatusCode::CONFLICT);
        // The red team's own "finished" arrives later and changes nothing.
        let _ = finish_match(State(st.clone()), Path("m".into()), Json(FinishIn { status: "finished".into() })).await.unwrap();
        assert_eq!(db::match_status(&st.db.lock().unwrap(), "m").unwrap().as_deref(), Some("cancelled"));
        assert_eq!(delete_match(State(st.clone()), Path("m".into())).await.unwrap().0["ok"], true);
    }

    #[tokio::test]
    async fn a_match_without_attempts_is_an_error_not_a_zero() {
        let st = test_state("http://127.0.0.1:9");
        db::create_match(&st.db.lock().unwrap(), "m", "", &json!({})).unwrap();
        let _ = finish_match(State(st.clone()), Path("m".into()), Json(FinishIn { status: "finished".into() })).await.unwrap();
        let r = report_for(&st, "m").unwrap();
        assert_eq!(r["match"]["status"], "error");
        assert!(report::markdown(&r).contains("nothing was measured"));
        let e = finish_match(State(st.clone()), Path("m".into()), Json(FinishIn { status: "bogus".into() })).await.unwrap_err();
        assert_eq!(e.0, StatusCode::UNPROCESSABLE_ENTITY);
    }
}
