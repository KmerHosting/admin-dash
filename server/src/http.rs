//! HTTP layer: serves the embedded interface with the headers `next.config.ts` set.
use std::io::Read;

use axum::Router;
use axum::body::Body;
use axum::http::header::{self, HeaderMap, HeaderName, HeaderValue};
use axum::http::{Method, StatusCode, Uri};
use axum::middleware::map_response;
use axum::response::Response;

use crate::assets::{self, Asset};

/// The headers `next.config.ts` applied to every path (`source: '/:path*'`), unchanged.
pub const SECURITY_HEADERS: [(&str, &str); 5] = [
    ("x-frame-options", "DENY"),
    ("x-content-type-options", "nosniff"),
    ("referrer-policy", "no-referrer"),
    ("permissions-policy", "camera=(), microphone=(), geolocation=()"),
    ("x-robots-tag", "noindex, nofollow, noarchive"),
];

const NOT_FOUND_PAGE: &str = concat!(
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<meta name=\"robots\" content=\"noindex, nofollow, noarchive\">",
    "<title>404: This page could not be found.</title></head>",
    "<body><h1>404</h1><p>This page could not be found.</p></body></html>",
);

const NOT_BUILT_PAGE: &str = concat!(
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">",
    "<meta name=\"robots\" content=\"noindex, nofollow, noarchive\">",
    "<title>Restricted Access</title></head>",
    "<body><p>The interface is not built. Run <code>bun install &amp;&amp; bun run build</code> in <code>web/</code>, ",
    "then rebuild the server.</p></body></html>",
);

/// Builds the application router.
pub fn router() -> Router {
    Router::new().fallback(serve).layer(map_response(security_headers))
}

async fn security_headers(mut response: Response) -> Response {
    let headers = response.headers_mut();
    for (name, value) in SECURITY_HEADERS {
        headers.insert(HeaderName::from_static(name), HeaderValue::from_static(value));
    }
    response
}

/// A page opened before an update still asks for the files of the version it was loaded with.
/// Answering 404 would leave it on an error screen, so a missing script reloads the page instead,
/// which then loads the current version. It does so once per 20 seconds, to never loop.
const STALE_SCRIPT: &str = r#"const key = "kh-stale-reload";
let last = 0;
try { last = Number(sessionStorage.getItem(key)) || 0; } catch {}
if (Date.now() - last < 20000) throw new Error("This file is not part of the current version.");
let saved = false;
try { sessionStorage.setItem(key, String(Date.now())); saved = true; } catch {}
if (!saved) throw new Error("This file is not part of the current version.");
location.reload();
await new Promise(() => {});
export {};
"#;

/// Content type and body for a built script or style sheet this version does not have.
fn stale_asset(path: &str) -> Option<(&'static str, &'static str)> {
    let name = path.strip_prefix("/assets/")?;
    if name.ends_with(".js") {
        Some(("text/javascript; charset=utf-8", STALE_SCRIPT))
    } else if name.ends_with(".css") {
        Some(("text/css; charset=utf-8", ""))
    } else {
        None
    }
}

async fn serve(method: Method, uri: Uri, headers: HeaderMap) -> Response {
    let head = method == Method::HEAD;
    if method != Method::GET && !head {
        let mut response = text(
            StatusCode::METHOD_NOT_ALLOWED,
            "text/plain; charset=utf-8",
            "Method Not Allowed",
            "no-store",
            head,
        );
        response.headers_mut().insert(header::ALLOW, HeaderValue::from_static("GET, HEAD"));
        return response;
    }

    let path = uri.path();
    if path == "/healthz" {
        return text(StatusCode::OK, "text/plain; charset=utf-8", "ok", "no-store", head);
    }
    // Next.js answers a trailing slash with a permanent redirect to the path without it.
    if path.len() > 1 && path.ends_with('/') {
        let mut location = path.trim_end_matches('/').to_string();
        if location.is_empty() {
            location.push('/');
        }
        if let Some(query) = uri.query() {
            location.push('?');
            location.push_str(query);
        }
        let mut response = text(
            StatusCode::PERMANENT_REDIRECT,
            "text/plain; charset=utf-8",
            &location,
            "no-store",
            head,
        );
        if let Ok(value) = HeaderValue::from_str(&location) {
            response.headers_mut().insert(header::LOCATION, value);
        }
        return response;
    }

    let lookup = if path == "/" { "/index.html" } else { path };
    if assets::find(lookup).is_none()
        && let Some((mime, body)) = stale_asset(path)
    {
        return text(StatusCode::OK, mime, body, "no-store", head);
    }
    match assets::find(lookup) {
        Some(asset) => file(asset, accepts_gzip(&headers), head),
        None if path == "/" => text(
            StatusCode::SERVICE_UNAVAILABLE,
            "text/html; charset=utf-8",
            NOT_BUILT_PAGE,
            "no-store",
            head,
        ),
        None => text(
            StatusCode::NOT_FOUND,
            "text/html; charset=utf-8",
            NOT_FOUND_PAGE,
            "private, no-cache, no-store, max-age=0, must-revalidate",
            head,
        ),
    }
}

/// Cache policy: Vite's hashed files never change; the page itself is revalidated on every load
/// so a new release is picked up at once; other public files (icons, manifest) are revalidated.
pub fn cache_control(path: &str) -> &'static str {
    if path.starts_with("/assets/") {
        "public, max-age=31536000, immutable"
    } else if path == "/index.html" {
        "no-cache"
    } else {
        "public, max-age=0"
    }
}

/// Whether the client accepts a gzip response (`gzip` listed without `q=0`).
pub fn accepts_gzip(headers: &HeaderMap) -> bool {
    headers
        .get_all(header::ACCEPT_ENCODING)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .any(|value| {
            value.split(',').any(|item| {
                let mut parts = item.split(';').map(str::trim);
                let coding = parts.next().unwrap_or("");
                if !coding.eq_ignore_ascii_case("gzip") && coding != "*" {
                    return false;
                }
                !parts.any(|param| {
                    param
                        .strip_prefix("q=")
                        .and_then(|q| q.trim().parse::<f32>().ok())
                        .is_some_and(|q| q <= 0.0)
                })
            })
        })
}

fn file(asset: Asset, gzip_ok: bool, head: bool) -> Response {
    let (bytes, encoded): (std::borrow::Cow<'static, [u8]>, bool) = if !asset.gzipped {
        (asset.bytes.into(), false)
    } else if gzip_ok {
        (asset.bytes.into(), true)
    } else {
        let mut plain = Vec::new();
        if flate2::read::GzDecoder::new(asset.bytes).read_to_end(&mut plain).is_err() {
            return text(
                StatusCode::INTERNAL_SERVER_ERROR,
                "text/plain; charset=utf-8",
                "Internal Server Error",
                "no-store",
                head,
            );
        }
        (plain.into(), false)
    };

    let mut builder = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, asset.content_type)
        .header(header::CACHE_CONTROL, cache_control(asset.path))
        .header(header::CONTENT_LENGTH, bytes.len());
    if asset.gzipped {
        builder = builder.header(header::VARY, "Accept-Encoding");
    }
    if encoded {
        builder = builder.header(header::CONTENT_ENCODING, "gzip");
    }
    let body = if head { Body::empty() } else { Body::from(bytes) };
    builder.body(body).unwrap_or_else(|_| Response::new(Body::empty()))
}

fn text(status: StatusCode, content_type: &'static str, body: &str, cache: &'static str, head: bool) -> Response {
    let length = body.len();
    let body = if head { Body::empty() } else { Body::from(body.to_string()) };
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, cache)
        .header(header::CONTENT_LENGTH, length)
        .body(body)
        .unwrap_or_else(|_| Response::new(Body::empty()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_build_files_reload_the_page() {
        let (mime, body) = stale_asset("/assets/old-abc123.js").unwrap();
        assert!(mime.starts_with("text/javascript"));
        assert!(body.contains("location.reload()"));
        assert_eq!(stale_asset("/assets/old-abc123.css").unwrap().1, "");
        assert!(stale_asset("/assets/logo.png").is_none());
        assert!(stale_asset("/old.js").is_none());
    }

    fn with(value: &'static str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(header::ACCEPT_ENCODING, HeaderValue::from_static(value));
        headers
    }

    #[test]
    fn gzip_negotiation() {
        assert!(accepts_gzip(&with("gzip, deflate, br")));
        assert!(accepts_gzip(&with("br;q=1.0, GZIP;q=0.5")));
        assert!(accepts_gzip(&with("*")));
        assert!(!accepts_gzip(&with("gzip;q=0")));
        assert!(!accepts_gzip(&with("br, deflate")));
        assert!(!accepts_gzip(&with("identity")));
        assert!(!accepts_gzip(&HeaderMap::new()));
    }

    #[test]
    fn cache_policy() {
        assert_eq!(cache_control("/assets/index-abc123.js"), "public, max-age=31536000, immutable");
        assert_eq!(cache_control("/index.html"), "no-cache");
        assert_eq!(cache_control("/favicon.ico"), "public, max-age=0");
    }
}
