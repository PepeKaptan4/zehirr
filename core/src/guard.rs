// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Keep the lab local. The port is bound to 127.0.0.1, but any website the user visits can
//! still send requests to it from their browser: plain cross-site requests, WebSocket
//! connections, or DNS rebinding (an outside name that resolves to 127.0.0.1). So:
//!
//! * `Host` must be this machine (`localhost`, `127.0.0.1`, `[::1]`) or a compose service name
//!   (`core`, used by the other services; more with `ZEHIRR_ALLOWED_HOSTS`);
//! * a request with an `Origin` (every cross-site fetch, form post and WebSocket handshake
//!   sends one) must come from the dashboard itself: the same host and port as `Host`;
//! * no other page may show the dashboard in a frame, and the dashboard loads nothing from
//!   outside (Content-Security-Policy).

use axum::extract::Request;
use axum::http::{header, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

const LOCAL: [&str; 3] = ["localhost", "127.0.0.1", "[::1]"];
/// Names the other containers use for this service.
const SERVICE_NAMES: [&str; 2] = ["core", "zehirr-core"];

/// `ZEHIRR_ALLOWED_HOSTS=name1,name2`: extra `Host` names, for a changed compose file.
static EXTRA_HOSTS: std::sync::LazyLock<Vec<String>> = std::sync::LazyLock::new(|| {
    let raw = std::env::var("ZEHIRR_ALLOWED_HOSTS").unwrap_or_default();
    raw.split(',').map(|h| h.trim().to_ascii_lowercase()).filter(|h| !h.is_empty()).collect()
});

/// The host part of `host[:port]` or `[v6]:port`, lowercased.
fn host_only(authority: &str) -> String {
    let a = authority.trim().to_ascii_lowercase();
    if a.starts_with('[') {
        return a.split_inclusive(']').next().unwrap_or_default().to_string();
    }
    a.split(':').next().unwrap_or_default().to_string()
}

pub fn host_allowed(host: &str) -> bool {
    let h = host_only(host);
    LOCAL.contains(&h.as_str()) || SERVICE_NAMES.contains(&h.as_str()) || EXTRA_HOSTS.contains(&h)
}

/// Is this `Origin` the dashboard itself, served from `host`? Another port on this machine is
/// another program.
pub fn same_origin(origin: &str, host: &str) -> bool {
    origin_allowed(origin) && origin.trim().split_once("://").is_some_and(|(_, rest)| rest.eq_ignore_ascii_case(host.trim()))
}

fn origin_allowed(origin: &str) -> bool {
    let Some((scheme, rest)) = origin.trim().split_once("://") else {
        return false; // includes the opaque origin "null"
    };
    matches!(scheme, "http" | "https") && LOCAL.contains(&host_only(rest).as_str())
}

/// Dashboard files are revalidated on every load (a cheap 304 when unchanged). Without a
/// Cache-Control header browsers cache index.html heuristically and keep loading old scripts
/// after an upgrade, even though the script URLs carry a version (seen while testing 1.0).
pub async fn revalidate_dashboard(req: Request, next: Next) -> Response {
    let api = req.uri().path().starts_with("/api/");
    let mut res = next.run(req).await;
    if !api {
        res.headers_mut().entry(header::CACHE_CONTROL).or_insert(header::HeaderValue::from_static("no-cache"));
    }
    res
}

/// Inline styles are used for bar widths and the confetti; the progress card is a blob image.
const CSP: &str = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; \
    connect-src 'self' ws: wss:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

pub async fn security_headers(req: Request, next: Next) -> Response {
    let mut res = next.run(req).await;
    for (name, value) in [("content-security-policy", CSP), ("x-content-type-options", "nosniff"), ("x-frame-options", "DENY"), ("referrer-policy", "no-referrer")] {
        res.headers_mut().insert(name, header::HeaderValue::from_static(value));
    }
    res
}

/// Every API error is `{"error": "..."}` (docs/API.md), also the ones the framework makes itself:
/// bad JSON, a missing field, an unknown path, a refused website.
pub async fn json_errors(req: Request, next: Next) -> Response {
    let path = req.uri().path();
    let api = path.starts_with("/api/") || path.starts_with("/v1/");
    let res = next.run(req).await;
    let status = res.status();
    let json = res.headers().get(header::CONTENT_TYPE).is_some_and(|v| v.as_bytes().starts_with(b"application/json"));
    if !api || json || !(status.is_client_error() || status.is_server_error()) {
        return res;
    }
    let text = axum::body::to_bytes(res.into_body(), 16 * 1024).await.map(|b| String::from_utf8_lossy(&b).trim().to_string()).unwrap_or_default();
    let text = if text.is_empty() { status.canonical_reason().unwrap_or("error").to_lowercase() } else { text };
    (status, axum::Json(serde_json::json!({ "error": text }))).into_response()
}

pub async fn local_only(req: Request, next: Next) -> Response {
    let headers = req.headers();
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or_default();
    if !host_allowed(host) {
        return (StatusCode::FORBIDDEN, "zehirr only answers on localhost").into_response();
    }
    if let Some(origin) = headers.get(header::ORIGIN) {
        if !origin.to_str().map(|o| same_origin(o, host)).unwrap_or(false) {
            return (StatusCode::FORBIDDEN, "requests from other websites are not allowed").into_response();
        }
    }
    next.run(req).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosts() {
        for ok in ["localhost:8080", "127.0.0.1:8080", "[::1]:8080", "LOCALHOST", "core:8080", "core", "zehirr-core"] {
            assert!(host_allowed(ok), "{ok}");
        }
        for bad in ["attacker.example", "attacker.example:8080", "127.0.0.1.nip.io", "", "[::2]:8080", "192.168.1.5:8080", "evilhost", "victim:8001"] {
            assert!(!host_allowed(bad), "{bad}");
        }
    }

    #[test]
    fn origins() {
        for ok in ["http://localhost:8080", "http://127.0.0.1:8080", "http://[::1]:8080", "https://localhost"] {
            assert!(origin_allowed(ok), "{ok}");
        }
        assert!(same_origin("http://localhost:8080", "localhost:8080") && same_origin("http://LOCALHOST:8080", "localhost:8080"));
        for (origin, host) in [("http://localhost:3000", "localhost:8080"), ("http://127.0.0.1:8080", "localhost:8080"), ("https://attacker.example", "attacker.example")] {
            assert!(!same_origin(origin, host), "{origin} -> {host}");
        }
        for bad in ["https://attacker.example", "null", "http://localhost.attacker.example", "file://", "http://127.0.0.1.nip.io"] {
            assert!(!origin_allowed(bad), "{bad}");
        }
    }

    /// The three requests from the 1.0 review, through a real server with the middleware on.
    #[tokio::test]
    async fn other_websites_get_403_through_the_router() {
        use axum::routing::{get, put};
        let app = axum::Router::new()
            .route("/api/defenses", put(|| async { "changed" }))
            .route("/ws", get(|| async { "socket" }))
            .route("/index.html", get(|| async { "page" }))
            .layer(axum::middleware::from_fn(revalidate_dashboard))
            .route("/api/body", axum::routing::post(|axum::Json(_): axum::Json<serde_json::Value>| async { "ok" }))
            .layer(axum::middleware::from_fn(local_only))
            .layer(axum::middleware::from_fn(json_errors))
            .layer(axum::middleware::from_fn(security_headers));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let http = reqwest::Client::new();
        let code = |r: reqwest::Response| r.status().as_u16();

        // 1. a cross-site request (and its preflight) from another origin
        let r = http.put(format!("{base}/api/defenses")).header("Origin", "https://attacker.example").send().await.unwrap();
        assert_eq!(code(r), 403);
        let r = http.request(reqwest::Method::OPTIONS, format!("{base}/api/defenses"))
            .header("Origin", "https://attacker.example").header("Access-Control-Request-Method", "PUT").send().await.unwrap();
        assert!(r.headers().get("access-control-allow-origin").is_none());
        assert_eq!(code(r), 403);
        // 2. DNS rebinding: the right address, a foreign Host
        let r = http.get(format!("{base}/ws")).header("Host", "attacker.example").send().await.unwrap();
        assert_eq!(code(r), 403);
        // 3. the WebSocket handshake from another origin
        let r = http.get(format!("{base}/ws")).header("Origin", "https://attacker.example").send().await.unwrap();
        assert_eq!(code(r), 403);

        // The dashboard itself (same origin) and the other services (no Origin) still work.
        let r = http.put(format!("{base}/api/defenses")).header("Origin", base.as_str()).send().await.unwrap();
        assert_eq!(code(r), 200);
        let r = http.get(format!("{base}/ws")).header("Host", "core:8080").send().await.unwrap();
        assert_eq!(code(r), 200);
        // Another program on this machine is not the dashboard.
        let r = http.put(format!("{base}/api/defenses")).header("Origin", "http://127.0.0.1:1").send().await.unwrap();
        assert_eq!(code(r), 403);
        // Every API error is {"error": ...}, and every answer carries the CSP.
        let bad = http.post(format!("{base}/api/body")).header("Content-Type", "application/json").body("{").send().await.unwrap();
        assert!(bad.headers()["content-security-policy"].to_str().unwrap().contains("frame-ancestors 'none'"));
        for r in [bad, http.get(format!("{base}/api/nope")).send().await.unwrap(),
                  http.put(format!("{base}/api/defenses")).header("Origin", "null").send().await.unwrap()] {
            assert!(r.status().is_client_error());
            assert!(r.json::<serde_json::Value>().await.unwrap()["error"].as_str().is_some_and(|e| !e.is_empty()));
        }
        // Dashboard files are revalidated; API answers are left alone.
        let r = http.get(format!("{base}/index.html")).send().await.unwrap();
        assert_eq!(r.headers().get("cache-control").unwrap(), "no-cache");
        let r = http.put(format!("{base}/api/defenses")).send().await.unwrap();
        assert!(r.headers().get("cache-control").is_none());
    }
}
