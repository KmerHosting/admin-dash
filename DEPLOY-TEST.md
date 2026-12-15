# Test deployment: admin-test.kmerhosting.com

A copy of the Admin Dash on its own domain, next to production, to try the Rust port before the
switch. It uses the **production Supabase project** with real administrator rights, so every
action in it is real.

## Rules

- Never stop, restart, edit or replace a production service, nginx site, certificate or file.
  Everything here is new: its own folder, unit, port, nginx site and certificate.
- Never change Supabase (no migration, function deploy, secret or setting).
- Run `nginx -t` before every `systemctl reload nginx`; if it fails, remove the new site and stop.

## Layout

| What | Where |
| --- | --- |
| Checkout | `/opt/kmerhosting-test/admin-dash-rust` |
| Binary | `/opt/kmerhosting-test/bin/kmerhosting-admin-dash` (interface embedded) |
| Unit | `kmerhosting-admin-dash-test.service` ([deploy/test/](deploy/test/kmerhosting-admin-dash-test.service)) |
| Port | `127.0.0.1:13000` (`PORT`, `HOSTNAME`); check it is free with `ss -ltn` |
| nginx | [deploy/test/admin-test.kmerhosting.com.conf](deploy/test/admin-test.kmerhosting.com.conf) |
| Health | `curl -fsS https://admin-test.kmerhosting.com/healthz` |

## Requirements

- DNS: `admin-test.kmerhosting.com` points to this server.
- Rust stable (1.85 or later) and Bun 1.4 or later, for the user who builds.

## Build

The Supabase address and key are compiled into the interface, so the build is made for the test
domain. The publishable key is public: take it from the production Admin Dash's environment.

```sh
git clone https://github.com/KmerHosting/admin-dash-rust /opt/kmerhosting-test/admin-dash-rust
cd /opt/kmerhosting-test/admin-dash-rust/web
bun install --frozen-lockfile
NEXT_PUBLIC_SUPABASE_URL=https://admin-test.kmerhosting.com/supabase \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<production publishable key> \
NEXT_PUBLIC_DASH_URL=https://dash-test.kmerhosting.com \
NEXT_PUBLIC_LXC_URL=https://lxc-test.kmerhosting.com \
  bun run build
cd ../server
ADMIN_DASH_REQUIRE_WEB=1 cargo build --release --locked
install -D -m 0755 target/release/kmerhosting-admin-dash /opt/kmerhosting-test/bin/kmerhosting-admin-dash
```

| Build variable | Test value | Why |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://admin-test.kmerhosting.com/supabase` | nginx forwards it to Supabase (CORS) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | production value | same project |
| `NEXT_PUBLIC_DASH_URL` | `https://dash-test.kmerhosting.com` | "Open as customer" and dashboard links go to the test copy |
| `NEXT_PUBLIC_LXC_URL` | `https://lxc-test.kmerhosting.com` | LXC links go to the test copy |

## Install

```sh
certbot certonly --nginx -d admin-test.kmerhosting.com
cp deploy/test/admin-test.kmerhosting.com.conf /etc/nginx/sites-available/
ln -s /etc/nginx/sites-available/admin-test.kmerhosting.com.conf /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
cp deploy/test/kmerhosting-admin-dash-test.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now kmerhosting-admin-dash-test
curl -fsS http://127.0.0.1:13000/healthz
curl -fsS https://admin-test.kmerhosting.com/healthz
```

## Update

```sh
cd /opt/kmerhosting-test/admin-dash-rust && git pull --ff-only
# then the Build section again, and:
systemctl restart kmerhosting-admin-dash-test
```

## Why `/supabase/`

The Edge Functions answer browsers only from their own addresses. The test build talks to
`admin-test.kmerhosting.com/supabase/` and nginx forwards to the production project with
`Origin: https://admin.dash.kmerhosting.com`, so no function needs a change.

## For the owner

No Supabase setting is needed: administrator sign-in goes through the `dashboard-auth` function,
not through redirect URLs.

## What is real on the test copy

Everything. The test copy is a second door to the same console:

- **Maintenance switches turn maintenance on for the production sites.**
- Credit, refunds, renewals, offers, campaigns, users, partners and affiliates change real data.
- Emails and notifications go to real customers.
- "Open as customer" starts a real impersonation session (on dash-test when built as above).

Use it to look at pages and to check data; make changes only when you mean them for production.

## Remove

```sh
systemctl disable --now kmerhosting-admin-dash-test
rm /etc/systemd/system/kmerhosting-admin-dash-test.service /etc/nginx/sites-enabled/admin-test.kmerhosting.com.conf
nginx -t && systemctl reload nginx && systemctl daemon-reload
```
