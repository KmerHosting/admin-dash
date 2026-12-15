# KmerHosting Admin Dash

Internal Carbon-based operations console for KmerHosting central customer operations.

This repository is the Rust and SolidJS port of [KmerHosting/admin-dash](https://github.com/KmerHosting/admin-dash) (Next.js). The console, its texts, its look and its requests are the same; a small Rust binary now serves it. See [PORTING.md](PORTING.md) for what changed and what was checked.

Supabase schema and Edge Functions remain in KmerHosting/dash. The console reads the data the customer Dashboard writes, through those functions (`dashboard-auth`, `dashboard-service-admin`, `dashboard-platform-status`, `dashboard-site-campaigns`, `dashboard-lxc-offers`, `partner-program`, `affiliate-program`, `admin-data-tools`). Nothing in this repository touches the database directly.

## Current scope

The console reflects the current central platform rather than the legacy product portals:

- live operations overview for customers, services, credit, payments, renewals, support and security
- central customer creation, profile updates, suspension/reactivation and password administration
- Supabase Auth-aware customer creation, profile synchronization and session revocation
- unified service inventory and lifecycle controls
- account-credit balances, immutable ledger history, debts and CamerPay top-ups
- renewal queue and manual reminders
- affiliate accounts and commission liability
- support requests and customer product events
- active customer Supabase Auth sessions with per-session logout
- MCP/OAuth client connections and revocation
- audited customer impersonation for support operations

## Security

- Admin access requires administrator email/password followed by a server-issued one-time code.
- Admin sessions remain isolated from customer authentication.
- Customer authentication credentials and customer sessions are authoritative in Supabase Auth.
- Sensitive customer changes are synchronized with Supabase Auth before the central profile is committed.
- Customer suspension revokes current Supabase Auth sessions.
- Credit changes are transactional, idempotent and stored in the immutable central ledger.
- Session revocation, impersonation and sensitive administration actions are audited.
- No Supabase service-role key is exposed to this frontend.
- Every admin authorisation check runs in the Edge Functions of KmerHosting/dash. The Rust binary holds no credentials and only serves the interface, with the same security headers as the Next.js app (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, a closed `Permissions-Policy`, `X-Robots-Tag: noindex, nofollow, noarchive`).

## Layout

- `web/`: the console, in SolidJS, TypeScript and Vite, with bun as package manager.
  - `src/components/`: the pages, panels and dialogs.
  - `src/carbon/`: the Carbon components the console uses, rebuilt for Solid with Carbon's own markup and classes.
  - `src/lib/api.ts`: the only module that calls the backend.
  - `scripts/`: the Carbon and current-operations audits, and `sync-dash-ui.ts`.
- `server/`: the Rust binary (axum, tokio). It embeds `web/dist` at build time and serves it on one port.
- `deploy/`: an example systemd unit and nginx site for admin.dash.kmerhosting.com.

## Development

```bash
cd web
bun install --frozen-lockfile
bun run dev      # Vite dev server
bun run check    # audits, typecheck, tests and build
```

Copy `.env.example` to `.env.local` at the repository root and provide the central Supabase URL and publishable key. They are build-time values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), compiled into the interface by `bun run build`, as with Next.js.

To refresh the customer Dashboard's look after a design change there, run `bun run sync:dash-ui /path/to/KmerHosting/dash` (the dash checkout needs its node_modules).

## Build and run

Build the interface first, then the binary, which embeds it:

```bash
(cd web && bun install --frozen-lockfile && bun run build)
cd server
ADMIN_DASH_REQUIRE_WEB=1 cargo build --release
PORT=3000 HOSTNAME=127.0.0.1 ./target/release/kmerhosting-admin-dash
```

`ADMIN_DASH_REQUIRE_WEB=1` stops the build if `web/dist` is missing. Without it, a binary built without the interface answers 503 on `/`, which keeps `cargo test` usable on its own.

The binary reads `PORT` (default 3000), `HOSTNAME` (default 0.0.0.0) and `RUST_LOG` (default `info`), the same names and defaults as the Next.js standalone server. Some shells export `HOSTNAME` as the machine name; set it explicitly, as the systemd unit does. `GET /healthz` answers `ok` for health checks.

```bash
cd server
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
```

## Monetary precision

All `*_micros` monetary values use fixed-point micro-USD: **1 USD = 1,000,000 micro-USD**. The admin interface converts to decimal USD only at input/output boundaries.
