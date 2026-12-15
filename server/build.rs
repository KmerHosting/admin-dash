//! Embeds the built console (web/dist, built by Vite) in the binary.
//!
//! Text files (HTML, JavaScript, CSS, SVG, JSON, …) are gzipped here once, so the server answers
//! them compressed without spending CPU per request. Without a build the binary still compiles
//! (for `cargo test` and `cargo clippy`) and serves a page that says how to build the interface.
//! `ADMIN_DASH_REQUIRE_WEB=1` (set by the release build in CI) makes a missing interface fail the
//! build instead.
use std::io::Write;
use std::path::{Path, PathBuf};

fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json",
        "webmanifest" => "application/manifest+json",
        "txt" => "text/plain; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        _ => "application/octet-stream",
    }
}

fn compressible(mime: &str) -> bool {
    mime.starts_with("text/")
        || mime.starts_with("application/json")
        || mime.starts_with("application/manifest+json")
        || mime == "image/svg+xml"
        || mime == "image/x-icon"
        || mime == "font/ttf"
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk(&path, out);
        } else {
            out.push(path);
        }
    }
}

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../web/dist");
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR"));
    println!("cargo:rerun-if-changed=../web/dist");
    println!("cargo:rerun-if-env-changed=ADMIN_DASH_REQUIRE_WEB");

    let mut files = Vec::new();
    walk(&root, &mut files);
    files.sort();

    let gz_root = out_dir.join("web-gz");
    let _ = std::fs::remove_dir_all(&gz_root);
    let mut code = String::from("/// (url path, content type, gzipped, bytes)\npub static ASSETS: &[(&str, &str, bool, &[u8])] = &[\n");
    let mut has_index = false;
    for path in &files {
        println!("cargo:rerun-if-changed={}", path.display());
        let rel = path
            .strip_prefix(&root)
            .expect("inside web/dist")
            .to_string_lossy()
            .replace('\\', "/");
        let url = format!("/{rel}");
        has_index |= url == "/index.html";
        let kind = mime(&url);
        if compressible(kind) {
            let target = gz_root.join(format!("{rel}.gz"));
            std::fs::create_dir_all(target.parent().expect("parent")).expect("create gzip directory");
            let bytes = std::fs::read(path).expect("read asset");
            let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::best());
            encoder.write_all(&bytes).expect("gzip asset");
            std::fs::write(&target, encoder.finish().expect("finish gzip")).expect("write gzip asset");
            code.push_str(&format!(
                "    ({url:?}, {kind:?}, true, include_bytes!({:?})),\n",
                target.to_string_lossy()
            ));
        } else {
            code.push_str(&format!(
                "    ({url:?}, {kind:?}, false, include_bytes!({:?})),\n",
                path.to_string_lossy()
            ));
        }
    }
    code.push_str("];\n");

    if std::env::var("ADMIN_DASH_REQUIRE_WEB").as_deref() == Ok("1") && !has_index {
        panic!("web/dist has no index.html: build the interface first (cd web && bun run build)");
    }
    std::fs::write(out_dir.join("assets.rs"), code).expect("write assets.rs");
}
