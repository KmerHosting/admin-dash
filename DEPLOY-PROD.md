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

## 1. Get the build

Production has no compiler and needs none. The interface, with the two public values, is compiled
into the one binary. The commands below run in `/root/admin-dash-rust-release`, which ends up
holding `bin/` and `deploy/`.

**From a GitHub release.** GitHub builds it with the repository variables
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the build fails if the key is
not compiled in). Compare them first with the values of the Next.js unit:

```sh
systemctl show admin.dash.kmerhosting.com.service -p Environment --value | tr ' ' '\n' \
  | grep -E '^NEXT_PUBLIC_SUPABASE_(URL|PUBLISHABLE_KEY)='
install -d /root/admin-dash-rust-release && cd /root/admin-dash-rust-release
base=https://github.com/KmerHosting/admin-dash-rust/releases/latest/download   # or .../releases/download/<tag>
curl -fsSLO "$base/kmerhosting-admin-dash-x86_64-linux.tar.gz" && curl -fsSLO "$base/kmerhosting-admin-dash-x86_64-linux.tar.gz.sha256"
sha256sum -c kmerhosting-admin-dash-x86_64-linux.tar.gz.sha256 && tar -xzf kmerhosting-admin-dash-x86_64-linux.tar.gz
cat VERSION
install -m 0755 bin/kmerhosting-admin-dash /usr/local/bin/kmerhosting-admin-dash
```

**Or from the build host** (host77), if no release is published yet:

```sh
# On host77, after exporting the two NEXT_PUBLIC_SUPABASE_* lines shown above:
git clone https://github.com/KmerHosting/admin-dash-rust && cd admin-dash-rust
(cd web && bun install --frozen-lockfile && bun run check)
(cd server && cargo test --locked && ADMIN_DASH_REQUIRE_WEB=1 cargo build --release --locked)
ssh root@PRODUCTION install -d /root/admin-dash-rust-release
scp server/target/release/kmerhosting-admin-dash root@PRODUCTION:/usr/local/bin/
scp -r deploy root@PRODUCTION:/root/admin-dash-rust-release/
```

A glibc build from host77 runs on production when host77's Ubuntu is not newer
(`ldd --version | head -n1` on both). The release build is static and runs anywhere.

## 2. Start it on port 23000

The unit runs with a systemd dynamic account, so no account is created or reused.

```sh
cd /root/admin-dash-rust-release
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
journalctl -u kmerhosting-admin-dash -n 50 --no-pager
```

## 4. Switch nginx

```sh
site=$(grep -Rl 'server_name admin.dash.kmerhosting.com' /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ | head -n1); echo "$site"
grep -n proxy_pass "$(readlink -f "$site")"   # port 3000 must be there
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
install -m 0644 /root/admin-dash-rust-release/deploy/kmerhosting-admin-dash.service /etc/systemd/system/   # port 3000
systemctl daemon-reload && systemctl restart kmerhosting-admin-dash
curl -fsS http://127.0.0.1:3000/healthz
sed -i 's#proxy_pass http://127.0.0.1:23000#proxy_pass http://127.0.0.1:3000#g' "$(readlink -f "$site")"
nginx -t && systemctl reload nginx
```

## Updates from GitHub releases (after the finish)

Each release that Release Please publishes gets a static build attached by GitHub Actions
(`artifacts.yml`). The server only downloads it: no compiler, no checkout, no token (public
repository). The timer checks every five minutes; a release whose health check fails is switched
back at once and not retried.

```sh
cd /root/admin-dash-rust-release                         # the unpacked release (or a checkout) that holds deploy/
install -d -m 0755 /etc/kmerhosting
install -m 0755 deploy/release-deploy.sh /usr/local/sbin/kh-release-deploy
install -m 0644 deploy/admin.dash.kmerhosting.com.release.env /etc/kmerhosting/
install -m 0644 deploy/systemd/admin.dash.kmerhosting.com-release-deploy.service deploy/systemd/admin.dash.kmerhosting.com-release-deploy.timer /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now admin.dash.kmerhosting.com-release-deploy.timer
systemctl start admin.dash.kmerhosting.com-release-deploy && journalctl -u admin.dash.kmerhosting.com-release-deploy -n 20 --no-pager
```

Check the paths in `/etc/kmerhosting/admin.dash.kmerhosting.com.release.env` against the server first. To install a
given release by hand: `kh-release-deploy /etc/kmerhosting/admin.dash.kmerhosting.com.release.env v1.2.3`; to retry a
release that failed here: add `KH_FORCE=1` in front. To pause updates:
`systemctl disable --now admin.dash.kmerhosting.com-release-deploy.timer`.
