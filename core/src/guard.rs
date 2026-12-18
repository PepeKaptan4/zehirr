// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Keep the lab local. The port is bound to 127.0.0.1, but any website the user visits can
//! still send requests to it from their browser: plain cross-site requests, WebSocket
//! connections, or DNS rebinding (an outside name that resolves to 127.0.0.1). So:
//!
//! * `Host` must be this machine (`localhost`, `127.0.0.1`, `[::1]`) or a compose service name
//!   (no dot, e.g. `core`, used by the other services);
//! * a request with an `Origin` (every cross-site fetch, form post and WebSocket handshake
//!   sends one) must come from a page on this machine.

use axum::extract::Request;
use axum::http::{header, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

const LOCAL: [&str; 3] = ["localhost", "127.0.0.1", "[::1]"];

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
    !h.is_empty() && (LOCAL.contains(&h.as_str()) || !h.contains('.') && !h.starts_with('['))
}

pub fn origin_allowed(origin: &str) -> bool {
    let Some((scheme, rest)) = origin.trim().split_once("://") else {
        return false; // includes the opaque origin "null"
    };
    matches!(scheme, "http" | "https") && LOCAL.contains(&host_only(rest).as_str())
}

pub async fn local_only(req: Request, next: Next) -> Response {
    let headers = req.headers();
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or_default();
    if !host_allowed(host) {
        return (StatusCode::FORBIDDEN, "zehirr only answers on localhost").into_response();
    }
    if let Some(origin) = headers.get(header::ORIGIN) {
        if !origin.to_str().map(origin_allowed).unwrap_or(false) {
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
        for ok in ["localhost:8080", "127.0.0.1:8080", "[::1]:8080", "LOCALHOST", "core:8080", "core"] {
            assert!(host_allowed(ok), "{ok}");
        }
        for bad in ["attacker.example", "attacker.example:8080", "127.0.0.1.nip.io", "", "[::2]:8080", "192.168.1.5:8080"] {
            assert!(!host_allowed(bad), "{bad}");
        }
    }

    #[test]
    fn origins() {
        for ok in ["http://localhost:8080", "http://127.0.0.1:8080", "http://[::1]:8080", "https://localhost"] {
            assert!(origin_allowed(ok), "{ok}");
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
            .layer(axum::middleware::from_fn(local_only));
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
    }
}
