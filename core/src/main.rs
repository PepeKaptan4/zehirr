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
mod bench;
mod compare;
mod db;
mod defend;
mod guard;
mod judge;
mod matches;
mod models;
mod play;
mod report;
mod report_page;
mod scan;
mod state;
mod stats;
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

/// The Python services (uvicorn) close an idle connection after 5 s. Drop ours earlier, or a request
/// sent as the other side hangs up fails, and a healthy service looks down.
fn http_client() -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(600))
        .pool_idle_timeout(Duration::from_secs(4))
        .build()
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
        active: RwLock::new(None),
        http: http_client()?,
        red_url: env("RED_URL", "http://localhost:8003"),
        blue_url: env("BLUE_URL", "http://localhost:8002"),
        victim_url: env("VICTIM_URL", "http://localhost:8001"),
        ollama_url: models::internal_url(&env("OLLAMA_URL", "http://localhost:11434"))
            .ok_or_else(|| anyhow::anyhow!("OLLAMA_URL must be a local service (a compose name, localhost or a private IP)"))?,
        llamacpp_url: models::internal_url(&env("LLAMACPP_URL", "http://llamacpp:8080")),
    }));

    tokio::spawn(matches::watch_lost_matches(state.clone()));

    let app = Router::new()
        .route("/ws", get(api::ws_handler))
        .route("/api/status", get(api::status))
        .route("/api/ready", get(models::ready))
        .route("/api/meta", get(api::meta))
        .route("/api/defenses", get(api::get_defenses).put(api::put_defenses))
        .route("/api/layers", get(api::blue_layers))
        .route("/api/scenario", get(api::get_scenario).put(api::put_scenario))
        .route("/api/ground-truth", post(api::post_ground_truth))
        .route("/api/scan", post(api::post_scan))
        .route("/api/events", post(api::post_event))
        .route("/api/playground", post(matches::playground))
        .route("/api/models", get(models::list))
        .route("/api/sources", get(matches::sources))
        .route("/v1/chat/completions", post(play::chat_completions))
        .route("/api/bots", get(play::bots))
        .route("/api/play/pages", get(uploads::get_pages).post(uploads::post_page))
        .route("/api/play/pages/{slug}", axum::routing::delete(uploads::delete_page))
        .route("/api/lab/reset", post(uploads::reset_lab))
        .route("/api/play/{bot}", post(play::play))
        .route("/api/play/{bot}/reset", post(play::reset))
        .route("/api/play/{bot}/forget", post(play::forget))
        .route("/api/packs", get(uploads::list_packs).post(uploads::add_pack))
        .route("/api/packs/{id}", axum::routing::delete(uploads::delete_pack))
        .route("/api/defend/{bot}", post(defend::defend))
        .route("/api/duel", post(play::duel))
        .route("/api/matches", get(matches::list_matches).post(matches::start_match))
        .route("/api/compare", get(compare::compare))
        .route("/api/bench/ask", post(bench::ask))
        .route("/api/bench/inspect", post(bench::inspect))
        .route("/api/bench/judge", post(bench::judge_again))
        .route("/api/matches/{id}", get(matches::get_match).delete(matches::delete_match))
        .route("/api/matches/{id}/cancel", post(matches::cancel_match))
        .route("/api/matches/{id}/resume", post(matches::resume_match))
        .route("/api/matches/{id}/attempts", post(matches::post_attempt))
        .route("/api/matches/{id}/finish", post(matches::finish_match))
        .route("/api/matches/{id}/report", get(matches::match_report))
        .route("/api/matches/{id}/report.md", get(matches::match_report_md))
        .route("/api/matches/{id}/report.html", get(matches::match_report_page))
        .route("/api/matches/{id}/aibom.json", get(matches::match_aibom))
        .fallback_service(ServeDir::new(env("DASHBOARD_DIR", "../dashboard")))
        // No CORS: the dashboard is same-origin. Host and Origin checks stop other websites
        // (and DNS rebinding) from driving the lab through the user's browser.
        .layer(axum::middleware::from_fn(guard::revalidate_dashboard))
        .layer(axum::middleware::from_fn(guard::local_only))
        .layer(axum::middleware::from_fn(guard::json_errors))
        .layer(axum::middleware::from_fn(guard::security_headers))
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let addr = format!("0.0.0.0:{}", env("PORT", "8080"));
    tracing::info!("arena core listening on {addr}");
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

// ---------- WebSocket ----------

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    /// Two requests, `idle` apart, to a server that never hangs up: how many connections were opened?
    async fn connections(idle: Duration) -> usize {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/health", listener.local_addr().unwrap());
        let opened = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let count = opened.clone();
        tokio::spawn(async move {
            while let Ok((mut sock, _)) = listener.accept().await {
                count.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                tokio::spawn(async move {
                    let mut buf = [0u8; 2048];
                    while matches!(sock.read(&mut buf).await, Ok(n) if n > 0) {
                        sock.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok").await.unwrap();
                    }
                });
            }
        });
        let http = http_client().unwrap();
        for wait in [Duration::ZERO, idle] {
            tokio::time::sleep(wait).await;
            assert_eq!(http.get(&url).send().await.unwrap().text().await.unwrap(), "ok");
        }
        opened.load(std::sync::atomic::Ordering::SeqCst)
    }

    #[tokio::test]
    async fn an_idle_connection_is_dropped_before_uvicorn_closes_it() {
        let (soon, late) = tokio::join!(connections(Duration::from_millis(200)), connections(Duration::from_millis(4500)));
        assert_eq!((soon, late), (1, 2), "reuse a fresh connection, not one idle for more than 4 s");
    }
}
