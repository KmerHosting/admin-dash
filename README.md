<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-inline-white.png">
  <img src=".github/assets/logo-inline-blue.png" alt="KmerHosting" height="56">
</picture>

# KmerHosting Admin Dash

**The internal operations console of KmerHosting, with a Rust server and a SolidJS interface.**

[![CI](https://github.com/KmerHosting/admin-dash-rust/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KmerHosting/admin-dash-rust/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Rust 1.85+](https://img.shields.io/badge/rust-1.85%2B-orange.svg?logo=rust)](https://www.rust-lang.org)
[![SolidJS 1.9](https://img.shields.io/badge/SolidJS-1.9-2c4f7c.svg?logo=solid&logoColor=white)](https://www.solidjs.com)
[![Ubuntu 24.04](https://img.shields.io/badge/CI-Ubuntu%2024.04-e95420.svg?logo=ubuntu&logoColor=white)](.github/workflows/ci.yml)

[Development](docs/DEVELOPMENT.md) · [Production](DEPLOY-PROD.md)

</div>

---

Customers, services, credit, renewals, support, sessions and audited impersonation, in one
Carbon console. Every check runs in the Edge Functions of `KmerHosting/kmerhosting-supabase` (`supabase/functions`): the Rust binary
holds no credential and only serves the interface.

## Highlights

- **One binary** that embeds the console and answers `/healthz`.
- **Admin sign-in** with password and a one-time code, isolated from customer sessions.
- **Money in micro-USD** (1 USD = 1,000,000), converted only at the edges.
- **Checked.** Carbon and operations audits, tests, clippy and `cargo audit` on every push.

## Quick start

```sh
cp .env.example .env.local     # Supabase URL and publishable key
cd web && bun install --frozen-lockfile && bun run dev
```

Production build:

```sh
(cd web && bun run build)
cd server && ADMIN_DASH_REQUIRE_WEB=1 cargo build --release
PORT=3000 HOSTNAME=127.0.0.1 ./target/release/kmerhosting-admin-dash
```

## Production

Serves `admin.dash.kmerhosting.com`, for KmerHosting staff only. `deploy/` holds the systemd
unit, the nginx site and the release deploy script. [DEPLOY-PROD.md](DEPLOY-PROD.md) covers
deployment, health checks, rollback and updates from GitHub releases.

## License

[GNU Affero General Public License v3.0](LICENSE).
