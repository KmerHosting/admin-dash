//! The built interface, embedded by `build.rs`.
include!(concat!(env!("OUT_DIR"), "/assets.rs"));

/// One embedded file.
#[derive(Debug, Clone, Copy)]
pub struct Asset {
    pub path: &'static str,
    pub content_type: &'static str,
    /// `bytes` holds the gzip encoding of the file.
    pub gzipped: bool,
    pub bytes: &'static [u8],
}

/// Looks up an embedded file by its URL path (`/index.html`, `/assets/index-abc.js`, …).
pub fn find(path: &str) -> Option<Asset> {
    ASSETS
        .iter()
        .find(|(url, ..)| *url == path)
        .map(|&(path, content_type, gzipped, bytes)| Asset {
            path,
            content_type,
            gzipped,
            bytes,
        })
}

/// Whether the interface was built before the server was compiled.
pub fn has_interface() -> bool {
    find("/index.html").is_some()
}
