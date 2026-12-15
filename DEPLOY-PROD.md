# Production cutover: admin.dash.kmerhosting.com

> **New server from zero:** follow `NEW-SERVER.md` in the private `KmerHosting/kmerhosting-supabase`
> (what runs where, ports, DNS, values to copy, final checks). This file covers the switch on the
> current server.

Moves the Admin Dash from the Next.js standalone server (`admin.dash.kmerhosting.com.service`,
on production port 3212) to one Rust binary with the interface embedded. The Rust server starts on
port 23000 next to the running one, nginx switches only after the health checks pass, and the
Next.js server keeps running so one nginx reload rolls back. The Rust server stays on 23000 after
the finish: port 3000 belongs to the blog (`blog.kmerhosting.com-web.service`) on production.

The guide reads the Next.js port from its unit and never assumes it.

Supabase is not changed. Run everything as root on the production server.

## What changes

| | Next.js (now) | Rust (during cutover) | Rust (finished) |
| --- | --- | --- | --- |
| Unit | `admin.dash.kmerhosting.com.service` | `kmerhosting-admin-dash.service` | same |
| Port | `PORT=` of the unit (3212 on production) | `127.0.0.1:23000` | `127.0.0.1:23000` |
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
ss -ltnp | grep -q ':23000 ' && echo "port 23000 is taken: stop here"
install -m 0644 deploy/kmerhosting-admin-dash.service /etc/systemd/system/   # PORT=23000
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
old_port=$(systemctl show -p Environment --value admin.dash.kmerhosting.com.service | tr ' ' '\n' | sed -n 's/^PORT=//p')
echo "Next.js admin port: ${old_port:?no PORT= in the Next.js unit}"          # 3212 on production
site=$(readlink -f "$(grep -Rl 'server_name admin.dash.kmerhosting.com' /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ | head -n1)"); echo "$site"
grep -n proxy_pass "$site"                    # every admin proxy_pass must use $old_port (two on production)
cp -a "$site" /root/admin.dash.nginx.before-rust
sed -i "s#proxy_pass http://127.0.0.1:$old_port#proxy_pass http://127.0.0.1:23000#g" "$site"
diff /root/admin.dash.nginx.before-rust "$site"   # must show each changed proxy_pass; empty means stop
nginx -t && systemctl reload nginx
curl -fsS https://admin.dash.kmerhosting.com/healthz
```

Sign in with an admin account (password and code), open users, orders, partners and
"Open as customer", and watch `journalctl -fu kmerhosting-admin-dash`.

## Rollback (seconds)

```sh
cp -a /root/admin.dash.nginx.before-rust "$site"
nginx -t && systemctl reload nginx
```

## 5. Finish (after 48 hours without problems)

Do this only after the dashboard's [step 1](../dash-rust/DEPLOY-PROD.md) has saved its build
values to `/etc/dash.kmerhosting.com/build.env`: the dashboard's auto-deploy used to read them from
the Next.js admin unit.

The Rust server keeps port 23000 and nginx already points to it, so the finish only stops the
Next.js server.

```sh
cp -a /etc/systemd/system/admin.dash.kmerhosting.com.service /root/admin.dash.kmerhosting.com.service.next
systemctl disable --now admin.dash.kmerhosting.com.service          # Next.js; its port stays free
curl -fsS https://admin.dash.kmerhosting.com/healthz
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
