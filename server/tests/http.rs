//! End-to-end tests of the router, without a socket.
use std::io::Read;

use admin_dash::http::SECURITY_HEADERS;
use admin_dash::{assets, router};
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use axum::response::Response;
use http_body_util::BodyExt;
use tower::ServiceExt;

async fn send(method: Method, uri: &str, accept_encoding: Option<&str>) -> Response {
    let mut request = Request::builder().method(method).uri(uri);
    if let Some(value) = accept_encoding {
        request = request.header(header::ACCEPT_ENCODING, value);
    }
    router().oneshot(request.body(Body::empty()).unwrap()).await.unwrap()
}

async fn body(response: Response) -> Vec<u8> {
    response.into_body().collect().await.unwrap().to_bytes().to_vec()
}

fn assert_security_headers(response: &Response) {
    for (name, value) in SECURITY_HEADERS {
        assert_eq!(
            response.headers().get(name).and_then(|v| v.to_str().ok()),
            Some(value),
            "header {name}"
        );
    }
}

#[test]
fn security_headers_are_exactly_the_next_config_ones() {
    assert_eq!(
        SECURITY_HEADERS,
        [
            ("x-frame-options", "DENY"),
            ("x-content-type-options", "nosniff"),
            ("referrer-policy", "no-referrer"),
            ("permissions-policy", "camera=(), microphone=(), geolocation=()"),
            ("x-robots-tag", "noindex, nofollow, noarchive"),
        ]
    );
}

#[tokio::test]
async fn every_response_carries_the_security_headers() {
    for (method, uri) in [
        (Method::GET, "/"),
        (Method::HEAD, "/"),
        (Method::GET, "/healthz"),
        (Method::GET, "/missing"),
        (Method::GET, "/admin/"),
        (Method::POST, "/"),
        (Method::DELETE, "/assets/x.js"),
        (Method::GET, "/favicon.ico"),
    ] {
        let response = send(method.clone(), uri, Some("gzip")).await;
        assert_security_headers(&response);
    }
}

#[tokio::test]
async fn unknown_paths_are_not_found() {
    for uri in [
        "/missing",
        "/index",
        "/admin/users",
        "/assets/does-not-exist.png",
        "/../server/Cargo.toml",
        "/%2e%2e/etc/passwd",
    ] {
        let response = send(Method::GET, uri, None).await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND, "{uri}");
        assert!(response.headers()[header::CACHE_CONTROL].to_str().unwrap().contains("no-store"));
        let text = String::from_utf8(body(response).await).unwrap();
        assert!(text.contains("This page could not be found."));
    }
}

#[tokio::test]
async fn files_of_an_earlier_version_reload_the_page() {
    let response = send(Method::GET, "/assets/earlier-version.js", None).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let text = String::from_utf8(body(response).await).unwrap();
    assert!(text.contains("location.reload()"));
}

#[tokio::test]
async fn other_methods_are_rejected() {
    for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::OPTIONS] {
        let response = send(method.clone(), "/", None).await;
        assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED, "{method}");
        assert_eq!(response.headers()[header::ALLOW], "GET, HEAD");
    }
}

#[tokio::test]
async fn trailing_slash_redirects_like_next() {
    let response = send(Method::GET, "/healthz/?a=1", None).await;
    assert_eq!(response.status(), StatusCode::PERMANENT_REDIRECT);
    assert_eq!(response.headers()[header::LOCATION], "/healthz?a=1");
}

#[tokio::test]
async fn health_check() {
    let response = send(Method::GET, "/healthz", None).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(body(response).await, b"ok");
}

#[tokio::test]
async fn head_has_no_body() {
    let response = send(Method::HEAD, "/healthz", None).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_LENGTH], "2");
    assert!(body(response).await.is_empty());
}

#[tokio::test]
async fn index_page() {
    let response = send(Method::GET, "/", Some("gzip, br")).await;
    if !assets::has_interface() {
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
        return;
    }
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "text/html; charset=utf-8");
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-cache");
    assert_eq!(response.headers()[header::CONTENT_ENCODING], "gzip");
    assert_eq!(response.headers()[header::VARY], "Accept-Encoding");
    let mut html = String::new();
    flate2::read::GzDecoder::new(&body(response).await[..])
        .read_to_string(&mut html)
        .unwrap();
    assert!(html.contains("<title>Restricted Access</title>"));
    assert!(html.contains("noindex"));

    // Without gzip in Accept-Encoding the server sends the plain file.
    let response = send(Method::GET, "/", None).await;
    assert!(response.headers().get(header::CONTENT_ENCODING).is_none());
    let plain = String::from_utf8(body(response).await).unwrap();
    assert_eq!(plain, html);
}

#[tokio::test]
async fn public_files_and_hashed_assets() {
    if !assets::has_interface() {
        return;
    }
    let response = send(Method::GET, "/brand/logo-inline-blue.png", Some("gzip")).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "image/png");
    assert!(response.headers().get(header::CONTENT_ENCODING).is_none());
    assert_eq!(response.headers()[header::CACHE_CONTROL], "public, max-age=0");

    let script = assets::ASSETS
        .iter()
        .find(|(url, ..)| url.starts_with("/assets/") && url.ends_with(".js"))
        .expect("a bundled script");
    let response = send(Method::GET, script.0, Some("gzip")).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "public, max-age=31536000, immutable");
    assert_eq!(response.headers()[header::CONTENT_TYPE], "text/javascript; charset=utf-8");
}
