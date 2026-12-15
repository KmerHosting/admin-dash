//! KmerHosting Admin Dash server.
//!
//! The console itself is a browser application (see `web/`): it signs in against the
//! `dashboard-auth` Supabase Edge Function and calls the other admin Edge Functions directly with
//! the admin session token. Every admin authorisation check lives in those functions (KmerHosting/kmerhosting-supabase,
//! `supabase/functions`). This server replaces the Next.js standalone server: it serves the built
//! interface, embedded in the binary, with the response headers the Next.js configuration set.
pub mod assets;
pub mod config;
pub mod error;
pub mod http;

pub use config::Config;
pub use error::Error;
pub use http::router;
