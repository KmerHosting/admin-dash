# Production cutover: admin.dash.kmerhosting.com

Moves the Admin Dash from the Next.js standalone server (`admin.dash.kmerhosting.com.service`,
port 3000) to one Rust binary with the interface embedded. The Rust server starts on port 23000
next to the running one, nginx switches only after the health checks pass, and the Next.js server
keeps running so one nginx reload rolls back.

Supabase is not changed. Run everything as root on the production server.

## What changes

| | Next.js (now) | Rust (during cutover) | Rust (finished) |
| --- | --- | --- | --- |
| Unit | `admin.dash.kmerhosting.com.service` | `kmerhosting-admin-dash.service` | same |
| Port | `127.0.0.1:3000` | `127.0.0.1:23000` | `127.0.0.1:3000` |
| Binary | `.next/standalone` | `/usr/local/bin/kmerhosting-admin-dash` | same |
| Health | | `GET /healthz` | same |

## Environment

Runtime: `PORT` and `HOSTNAME`, the same names as the Next.js standalone server, plus `RUST_LOG`.
The binary reads no secret; every Supabase call is made by the browser with the signed-in
admin's session, as before.

Build time (compiled into the interface, same names, public values):

| Variable | Production value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the production project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the production publishable key |
| `NEXT_PUBLIC_DASH_URL`, `NEXT_PUBLIC_LXC_URL` | leave unset (production domains) |

The other variables of the Next.js unit are no longer read.

## 1. Build

```sh
git clone https://github.com/KmerHosting/admin-dash-rust /opt/admin.dash.kmerhosting.com-rust
cd /opt/admin.dash.kmerhosting.com-rust
eval "$(systemctl show admin.dash.kmerhosting.com.service -p Environment --value | tr ' ' '\n' \
  | grep -E '^NEXT_PUBLIC_SUPABASE_(URL|PUBLISHABLE_KEY)=' | sed 's/^/export /')"
(cd web && bun install --frozen-lockfile && bun run check)
(cd server && cargo test --locked && ADMIN_DASH_REQUIRE_WEB=1 cargo build --release --locked)
install -m 0755 server/target/release/kmerhosting-admin-dash /usr/local/bin/kmerhosting-admin-dash
```

## 2. Start it on port 23000

```sh
sed 's/^Environment=PORT=3000/Environment=PORT=23000/' deploy/kmerhosting-admin-dash.service \
  > /etc/systemd/system/kmerhosting-admin-dash.service
systemctl daemon-reload && systemctl enable --now kmerhosting-admin-dash
```

## 3. Health checks (all must pass)

```sh
curl -fsS http://127.0.0.1:23000/healthz
for p in / /nope; do
  printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:23000$p)" "$p"
done                                                       # 200 /, 404 /nope
grep -rlF "$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" web/dist/assets | head -n1   # a file: the key is compiled in
journalctl -u kmerhosting-admin-dash -n 50 --no-pager
```

## 4. Switch nginx

```sh
site=$(grep -rl 'server_name admin.dash.kmerhosting.com' /etc/nginx/sites-enabled/ | head -n1); echo "$site"
cp -a "$(readlink -f "$site")" /root/admin.dash.nginx.before-rust
sed -i 's#proxy_pass http://127.0.0.1:3000#proxy_pass http://127.0.0.1:23000#g' "$(readlink -f "$site")"
nginx -t && systemctl reload nginx
curl -fsS https://admin.dash.kmerhosting.com/healthz
```

Sign in with an admin account (password and code), open users, orders, partners and
"Open as customer", and watch `journalctl -fu kmerhosting-admin-dash`.

## Rollback (seconds)

```sh
cp -a /root/admin.dash.nginx.before-rust "$(readlink -f "$site")"
nginx -t && systemctl reload nginx
```

## 5. Finish (after 48 hours without problems)

Do this only after the dashboard's [step 1](../dash-rust/DEPLOY-PROD.md) has saved its build
values to `/etc/dash.kmerhosting.com/build.env`: the dashboard's auto-deploy used to read them from
the Next.js admin unit.

```sh
systemctl disable --now admin.dash.kmerhosting.com.service          # Next.js, frees port 3000
cp -a /etc/systemd/system/admin.dash.kmerhosting.com.service /root/admin.dash.kmerhosting.com.service.next
install -m 0644 deploy/kmerhosting-admin-dash.service /etc/systemd/system/   # port 3000
systemctl daemon-reload && systemctl restart kmerhosting-admin-dash
curl -fsS http://127.0.0.1:3000/healthz
sed -i 's#proxy_pass http://127.0.0.1:23000#proxy_pass http://127.0.0.1:3000#g' "$(readlink -f "$site")"
nginx -t && systemctl reload nginx
```

Updates: `git pull`, then steps 1 and the `systemctl restart kmerhosting-admin-dash`. The repository
has no auto-deploy, as the Next.js one had none.
