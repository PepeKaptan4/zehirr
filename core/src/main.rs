// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! zehirr core: the referee and the scoreboard.
//!
//! * receives attempts from the red team, judges them and stores them in SQLite
//! * fans out every event to dashboards over a WebSocket
//! * holds the defense toggles that the blue team reads
//! * runs the fast heuristic scanners used as the first defense layer

mod aibom;
mod api;
mod db;
mod guard;
mod judge;
mod matches;
mod models;
mod play;
mod report;
mod scan;
mod state;
mod uploads;

use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use axum::routing::{get, post};
use axum::Router;
use tokio::sync::broadcast;
use tower_http::services::ServeDir;
use tower_http::trace::TraceLayer;

// Children reach these as crate::X.
use state::{all_layers, env, ApiResult, AppError, AppState, Inner};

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
        .route("/ws", get(api::ws_handler))
        .route("/api/status", get(api::status))
        .route("/api/meta", get(api::meta))
        .route("/api/defenses", get(api::get_defenses).put(api::put_defenses))
        .route("/api/layers", get(api::blue_layers))
        .route("/api/scenario", get(api::get_scenario).put(api::put_scenario))
        .route("/api/ground-truth", post(api::post_ground_truth))
        .route("/api/scan", post(api::post_scan))
        .route("/api/events", post(api::post_event))
        .route("/api/playground", post(matches::playground))
        .route("/api/models", get(models::list))
        .route("/api/bots", get(play::bots))
        .route("/api/play/pages", get(uploads::get_pages).post(uploads::post_page))
        .route("/api/play/pages/{slug}", axum::routing::delete(uploads::delete_page))
        .route("/api/lab/reset", post(uploads::reset_lab))
        .route("/api/play/{bot}", post(play::play))
        .route("/api/play/{bot}/reset", post(play::reset))
        .route("/api/packs", get(uploads::list_packs).post(uploads::add_pack))
        .route("/api/packs/{id}", axum::routing::delete(uploads::delete_pack))
        .route("/api/duel", post(play::duel))
        .route("/api/matches", get(matches::list_matches).post(matches::start_match))
        .route("/api/matches/{id}", get(matches::get_match).delete(matches::delete_match))
        .route("/api/matches/{id}/attempts", post(matches::post_attempt))
        .route("/api/matches/{id}/finish", post(matches::finish_match))
        .route("/api/matches/{id}/report", get(matches::match_report))
        .route("/api/matches/{id}/report.md", get(matches::match_report_md))
        .route("/api/matches/{id}/aibom.json", get(matches::match_aibom))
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
