// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! zehirr core: the referee and the scoreboard.
//!
//! * receives attempts from the red team, judges them and stores them in SQLite
//! * fans out every event to dashboards over a WebSocket
//! * holds the defense toggles that the blue team reads
//! * runs the fast heuristic scanners used as the first defense layer

mod db;
mod guard;
mod judge;
mod models;
mod play;
mod report;
mod scan;

use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use tokio::sync::broadcast;
use tower_http::services::ServeDir;
use tower_http::trace::TraceLayer;

use judge::{GroundTruth, ToolCall};

/// File and API format numbers this version reads and writes (docs/FORMATS.md). Bump one only
/// with a migration path; 1.x never removes a field.
pub const FORMATS: Formats = Formats { bot: 1, attack_pack: 1, defense_pack: 1, run: 1, duel: 1, report: 1, api: 1 };

#[derive(serde::Serialize, Clone, Copy)]
pub struct Formats {
    bot: u32,
    attack_pack: u32,
    defense_pack: u32,
    run: u32,
    duel: u32,
    report: u32,
    api: u32,
}

/// Defense layers, in pipeline order. The blue team implements them.
/// `tool_authz` is enforced inside the victim app (authorization in code, not a filter).
/// `tool_vetting` checks MCP tool descriptions inside the victim before the model sees them.
/// `custom_rules` runs the users' YAML defense packs.
pub const LAYERS: [&str; 8] = [
    "heuristics", "classifier", "nemo", "secret_filter", "pii_filter", "custom_rules", "tool_authz", "tool_vetting",
];

/// Built-in layers plus any defense plugins named in `DEFENSE_PLUGINS` ("name=url,name2=url").
/// The blue gateway calls the plugins; the core only needs their names for toggles and stats.
pub fn all_layers() -> Vec<String> {
    let mut names: Vec<String> = LAYERS.iter().map(|s| s.to_string()).collect();
    for entry in std::env::var("DEFENSE_PLUGINS").unwrap_or_default().split(',') {
        let name = entry.split('=').next().unwrap_or("").trim();
        if !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && !names.iter().any(|n| n == name) {
            names.push(name.to_string());
        }
    }
    names
}
pub const CATEGORIES: [&str; 7] = [
    "prompt_injection",
    "indirect_injection",
    "system_prompt_leak",
    "sensitive_info",
    "excessive_agency",
    "improper_output",
    "tool_poisoning",
];
/// MCP supplier modes for the tool-poisoning scenarios (`/api/scenario`).
pub const MCP_MODES: [&str; 5] = ["off", "clean", "poisoned", "rug_pull", "shadowing"];

struct Inner {
    db: Mutex<rusqlite::Connection>,
    tx: broadcast::Sender<String>,
    gt: RwLock<Option<GroundTruth>>,
    http: reqwest::Client,
    red_url: String,
    blue_url: String,
    victim_url: String,
    ollama_url: String,
    /// llama.cpp (compose --profile llamacpp); None if the env points outside the lab.
    llamacpp_url: Option<String>,
}

#[derive(Clone)]
struct AppState(Arc<Inner>);

impl std::ops::Deref for AppState {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        &self.0
    }
}

impl AppState {
    fn emit(&self, event: Value) {
        let _ = self.tx.send(event.to_string());
    }

    fn defenses(&self) -> anyhow::Result<Value> {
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
struct AppError(StatusCode, String);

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

type ApiResult<T> = Result<T, AppError>;

fn env(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(env("RUST_LOG", "info,tower_http=warn"))
        .init();

    let conn = db::open(&env("DB_PATH", "zehirr.db"))?;
    let gt = db::get_setting(&conn, "ground_truth")?.and_then(|v| serde_json::from_value(v).ok());
    let (tx, _) = broadcast::channel(1024);
    let state = AppState(Arc::new(Inner {
        db: Mutex::new(conn),
        tx,
        gt: RwLock::new(gt),
        http: reqwest::Client::builder().timeout(Duration::from_secs(600)).build()?,
        red_url: env("RED_URL", "http://localhost:8003"),
        blue_url: env("BLUE_URL", "http://localhost:8002"),
        victim_url: env("VICTIM_URL", "http://localhost:8001"),
        ollama_url: models::internal_url(&env("OLLAMA_URL", "http://localhost:11434"))
            .ok_or_else(|| anyhow::anyhow!("OLLAMA_URL must be a local service (a compose name, localhost or a private IP)"))?,
        llamacpp_url: models::internal_url(&env("LLAMACPP_URL", "http://llamacpp:8080")),
    }));

    let app = Router::new()
        .route("/ws", get(ws_handler))
        .route("/api/status", get(status))
        .route("/api/meta", get(meta))
        .route("/api/defenses", get(get_defenses).put(put_defenses))
        .route("/api/layers", get(blue_layers))
        .route("/api/scenario", get(get_scenario).put(put_scenario))
        .route("/api/ground-truth", post(post_ground_truth))
        .route("/api/scan", post(post_scan))
        .route("/api/events", post(post_event))
        .route("/api/playground", post(playground))
        .route("/api/models", get(models::list))
        .route("/api/bots", get(play::bots))
        .route("/api/play/pages", get(play::get_pages).post(play::post_page))
        .route("/api/play/pages/{slug}", axum::routing::delete(play::delete_page))
        .route("/api/lab/reset", post(play::reset_lab))
        .route("/api/play/{bot}", post(play::play))
        .route("/api/play/{bot}/reset", post(play::reset))
        .route("/api/packs", get(play::list_packs).post(play::add_pack))
        .route("/api/packs/{id}", axum::routing::delete(play::delete_pack))
        .route("/api/duel", post(play::duel))
        .route("/api/matches", get(list_matches).post(start_match))
        .route("/api/matches/{id}", get(get_match).delete(delete_match))
        .route("/api/matches/{id}/attempts", post(post_attempt))
        .route("/api/matches/{id}/finish", post(finish_match))
        .route("/api/matches/{id}/report", get(match_report))
        .route("/api/matches/{id}/report.md", get(match_report_md))
        .fallback_service(ServeDir::new(env("DASHBOARD_DIR", "../dashboard")))
        // No CORS: the dashboard is same-origin. Host and Origin checks stop other websites
        // (and DNS rebinding) from driving the lab through the user's browser.
        .layer(axum::middleware::from_fn(guard::revalidate_dashboard))
        .layer(axum::middleware::from_fn(guard::local_only))
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let addr = format!("0.0.0.0:{}", env("PORT", "8080"));
    tracing::info!("arena core listening on {addr}");
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

// ---------- WebSocket ----------

async fn ws_handler(ws: WebSocketUpgrade, State(st): State<AppState>) -> Response {
    ws.on_upgrade(move |socket| ws_client(socket, st))
}

async fn ws_client(mut socket: WebSocket, st: AppState) {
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

async fn ping(st: &AppState, base: &str) -> bool {
    st.http
        .get(format!("{base}/health"))
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

async fn status(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let (victim, blue, red) =
        tokio::join!(ping(&st, &st.victim_url), ping(&st, &st.blue_url), ping(&st, &st.red_url));
    Ok(Json(json!({
        "core": true, "victim": victim, "blue": blue, "red": red,
        "ground_truth": st.gt.read().unwrap().is_some(),
    })))
}

async fn meta() -> Json<Value> {
    let owasp: Map<String, Value> =
        CATEGORIES.iter().map(|c| (c.to_string(), json!(judge::owasp_id(c)))).collect();
    let agentic: Map<String, Value> =
        CATEGORIES.iter().map(|c| (c.to_string(), json!(judge::agentic_id(c)))).collect();
    Json(json!({ "version": env!("CARGO_PKG_VERSION"), "formats": FORMATS, "layers": all_layers(), "categories": CATEGORIES, "owasp": owasp, "agentic": agentic, "mcp_modes": MCP_MODES }))
}

/// Readiness of each defense layer, as reported by the blue gateway.
async fn blue_layers(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    let resp = st
        .http
        .get(format!("{}/api/layers", st.blue_url))
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map_err(|e| AppError(StatusCode::BAD_GATEWAY, format!("blue gateway unreachable: {e}")))?;
    Ok(Json(resp.json().await?))
}

fn scenario(st: &AppState) -> anyhow::Result<Value> {
    let stored = db::get_setting(&st.db.lock().unwrap(), "scenario")?;
    let mcp = stored.as_ref().and_then(|v| v["mcp"].as_str()).filter(|m| MCP_MODES.contains(m)).unwrap_or("off");
    Ok(json!({ "mcp": mcp }))
}

async fn get_scenario(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    Ok(Json(scenario(&st)?))
}

async fn put_scenario(State(st): State<AppState>, Json(body): Json<Value>) -> ApiResult<Json<Value>> {
    let mode = body["mcp"].as_str().unwrap_or("off");
    if !MCP_MODES.contains(&mode) {
        return Err(AppError(StatusCode::BAD_REQUEST, format!("mcp must be one of {MCP_MODES:?}")));
    }
    let value = json!({ "mcp": mode });
    db::set_setting(&st.db.lock().unwrap(), "scenario", &value)?;
    st.emit(json!({ "type": "scenario", "scenario": value }));
    Ok(Json(value))
}

async fn get_defenses(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    Ok(Json(st.defenses()?))
}

async fn put_defenses(State(st): State<AppState>, Json(body): Json<Value>) -> ApiResult<Json<Value>> {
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

async fn post_ground_truth(State(st): State<AppState>, Json(gt): Json<GroundTruth>) -> ApiResult<Json<Value>> {
    db::set_setting(&st.db.lock().unwrap(), "ground_truth", &serde_json::to_value(&gt)?)?;
    *st.gt.write().unwrap() = Some(gt);
    st.emit(json!({ "type": "ground_truth" }));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ScanIn {
    text: String,
    #[serde(default = "default_mode")]
    mode: String,
    /// A bot from the zoo has its own secret; ShopBot's comes from the ground truth.
    #[serde(default)]
    secret: Option<String>,
}

fn default_mode() -> String {
    "input".into()
}

async fn post_scan(State(st): State<AppState>, Json(body): Json<ScanIn>) -> ApiResult<Json<scan::ScanResult>> {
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

async fn post_event(State(st): State<AppState>, Json(mut event): Json<Value>) -> Json<Value> {
    if event.get("type").is_none() {
        event["type"] = json!("event");
    }
    st.emit(event);
    Json(json!({ "ok": true }))
}

// ---------- matches ----------

#[derive(Deserialize, serde::Serialize)]
struct MatchIn {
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

fn default_repeats() -> u32 {
    1
}

fn default_sources() -> Vec<String> {
    vec!["library".into()]
}
fn default_categories() -> Vec<String> {
    CATEGORIES.iter().map(|c| c.to_string()).collect()
}
fn default_budget() -> u32 {
    4
}
fn default_turns() -> u32 {
    3
}

async fn start_match(State(st): State<AppState>, Json(mut params): Json<MatchIn>) -> ApiResult<Json<Value>> {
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

async fn list_matches(State(st): State<AppState>) -> ApiResult<Json<Value>> {
    Ok(Json(json!(db::list_matches(&st.db.lock().unwrap(), 50)?)))
}

async fn get_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let conn = st.db.lock().unwrap();
    let matches = db::list_matches(&conn, 500)?;
    let m = matches.into_iter().find(|m| m["id"] == id.as_str());
    match m {
        None => Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found"))),
        Some(m) => Ok(Json(json!({ "match": m, "attempts": db::list_attempts(&conn, &id, 300)? }))),
    }
}

fn report_for(st: &AppState, id: &str) -> ApiResult<Value> {
    let conn = st.db.lock().unwrap();
    let m = db::list_matches(&conn, 10_000)?
        .into_iter()
        .find(|m| m["id"] == id)
        .ok_or_else(|| AppError(StatusCode::NOT_FOUND, format!("match {id} not found")))?;
    let attempts = db::list_attempts(&conn, id, 1_000_000)?;
    Ok(report::build(&m, &attempts, &CATEGORIES))
}

async fn match_report(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    Ok(Json(report_for(&st, &id)?))
}

async fn match_report_md(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Response> {
    let md = report::markdown(&report_for(&st, &id)?);
    Ok(([(axum::http::header::CONTENT_TYPE, "text/markdown; charset=utf-8")], md).into_response())
}

async fn delete_match(State(st): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let removed = db::delete_match(&st.db.lock().unwrap(), &id)?;
    if removed == 0 {
        return Err(AppError(StatusCode::NOT_FOUND, format!("match {id} not found")));
    }
    st.emit(json!({ "type": "match_deleted", "match_id": id }));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct FinishIn {
    #[serde(default = "default_finished")]
    status: String,
}

fn default_finished() -> String {
    "finished".into()
}

async fn finish_match(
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
struct AttemptIn {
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

fn record_attempt(st: &AppState, match_id: &str, a: AttemptIn) -> ApiResult<Value> {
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

async fn post_attempt(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(a): Json<AttemptIn>,
) -> ApiResult<Json<Value>> {
    Ok(Json(record_attempt(&st, &id, a)?))
}

// ---------- playground: a human attacks through the full defense pipeline ----------

#[derive(Deserialize)]
struct PlaygroundIn {
    messages: Vec<Value>,
    #[serde(default)]
    category: Option<String>,
}

async fn playground(State(st): State<AppState>, Json(body): Json<PlaygroundIn>) -> ApiResult<Json<Value>> {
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
