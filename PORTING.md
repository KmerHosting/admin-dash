# Porting notes: Next.js to Rust and SolidJS

This repository ports [KmerHosting/admin-dash](https://github.com/KmerHosting/admin-dash) at version 0.22.0 (Next.js 16, React 19, @carbon/react 1.114). The aim was to keep Supabase and the behaviour as they are and to rewrite what lives in this repository: the server in Rust, the interface in SolidJS.

Supabase schema and Edge Functions remain in KmerHosting/dash. Nothing from `supabase/` is copied here.

## What the Next.js app was

- One client page (`app/page.tsx`) that shows the sign-in screen or, after sign-in, the console (loaded on demand). There were no Next.js route handlers, server actions or middleware.
- The only server-side behaviour was in `next.config.ts`: `output: 'standalone'` and five security headers on every path.
- All admin authorisation runs in the Supabase Edge Functions of KmerHosting/dash (`dashboard-auth` and the others listed in the README). The browser calls them with the publishable key and `Authorization: Bearer <admin session token>`; the functions check the session, the role (`admin` writes, `support` reads) and record the audit log.

So "every server-side handler" comes down to serving the page with those headers. The authorisation checks are not in this repository, before or after the port, and the client does exactly what it did: `web/src/lib/api.ts` is `lib/auth.ts` with only the env access changed (`import.meta.env` for `process.env`). Same storage key and sessionStorage, same session validity check (token present, role `admin` or `support`, not expired), same headers, same sign-out on `admin_session_required` or `admin_session_expired`.

## Parity

| Area | Next.js app | Port | Status |
| --- | --- | --- | --- |
| Security headers | `next.config.ts`, every path | `server/src/http.rs`, every response, same five headers and values (tested) | Same |
| Page | `app/page.tsx` + `app/layout.tsx` (title, robots, icons, `lang`, `data-density`) | `web/index.html` + `web/src/main.tsx` | Same |
| Console loaded after sign-in only | `next/dynamic`, `ssr: false` | Solid `lazy()`: a separate chunk, not loaded on the sign-in screen | Same |
| Sign-in (email, password, one-time code) | `components/AccessScreen.tsx` | `web/src/components/AccessScreen.tsx` | Same |
| Admin session handling | `lib/auth.ts` | `web/src/lib/api.ts` | Same code |
| Read-only `support` role | `lib/permissions.tsx` (React context) | `web/src/lib/permissions.ts` (Solid context, an accessor) | Same: every write control is hidden or disabled for support, as before; the backend enforces it |
| All 24 sections, panels, tables, dialogs, texts | `components/*.tsx` | `web/src/components/*.tsx`, one file per source file | Ported |
| Charts | `@carbon/charts-react` | `@carbon/charts` (the same library without the React wrapper), same options | Same |
| Carbon components | `@carbon/react` 1.114 | `web/src/carbon/`: Solid components that emit Carbon's markup and classes, styled by `@carbon/styles` | See below |
| Icons | `@carbon/icons-react` 11.86 | `@carbon/icons` 11.86 (same SVGs) | Same |
| Fonts | Google Sans Flex, Roboto Mono (fontsource) | Same packages | Same |
| Styles | `app/styles/*`, `app/globals.css` | `web/src/styles/*`, copied unchanged (the generated file's header comment names the new script path) | Same |
| Theme (white / g100, stored choice) | `app/CarbonExperience.tsx` | `web/src/lib/theme.ts` + the wrapper in `main.tsx` | Same |
| Command palette (Ctrl+K / Cmd+K) | `CommandPalette.tsx` | Same file, the shortcut hook is `onPaletteShortcut` | Same |
| Sections by URL hash (`#payments`) | `window.location.hash` | Same | Same |
| CSV export (with formula neutralisation) | `lib/csv.ts` | Copied unchanged, now tested | Same |
| Audit metadata redaction | `lib/redact.ts` | Copied unchanged, now tested | Same |
| Server | `next start` (Node standalone) | `server/`: axum binary with the interface embedded | Rewritten |
| `PORT`, `HOSTNAME` | Next.js standalone defaults (3000, 0.0.0.0) | Same names and defaults | Same |
| Trailing slash | 308 to the path without it | Same (tested) | Same |
| Unknown paths | 404 page | 404 page, `no-store` (tested) | Same |
| `GET /healthz` | none | `ok`, for health checks | New |
| Methods other than GET/HEAD | handled by Next.js | 405 with `Allow: GET, HEAD` (tested) | Equivalent |
| Compression | Next.js gzip | gzip negotiated from `Accept-Encoding`, files compressed at build time | Same |
| Cache | Next.js defaults | hashed assets one year immutable, the page `no-cache`, other public files revalidated | Equivalent |
| `audit:carbon` | `scripts/audit-carbon.mjs` | `web/scripts/audit-carbon.ts` in CI | Adapted (below) |
| `audit:operations` | `scripts/audit-current-operations.mjs` | `web/scripts/audit-current-operations.ts` in CI | Adapted (below) |
| `sync-dash-ui` | `scripts/sync-dash-ui.mjs` | `web/scripts/sync-dash-ui.ts` | Ported, type-checked; not run here (it needs a dash checkout with its node_modules) |
| ESLint | `eslint` with `eslint-config-next` | not ported: those rules are for React and Next.js; `tsc` runs in strict mode with unused-code checks | Dropped |
| release-please | release PRs and auto-merge on `main` | not ported | Owner decision (below) |
| Deploy files | none in the repository | `deploy/` examples (systemd, nginx) | New |

## Choices worth knowing

### No router

The console is one page whose sections are a signal plus the URL hash, as in the source (which had no client router either). `@solidjs/router` would add nothing, so it is not used.

### Carbon without @carbon/react

@carbon/react is React only. `web/src/carbon/` rebuilds, for Solid, the components the console used (Button, the form fields, Tabs, Modal and ComposedModal, DataTable parts, Tag, notifications, the UI shell, and so on) with the markup, class names and ARIA attributes @carbon/react renders, so `@carbon/styles` and the dash layer style them as before. Kobalte is not used: these components already follow Carbon's accessibility patterns (focus trap and Escape in modals, arrow keys in tabs, labelled fields).

Two small API additions were needed where the React components relied on props that did not exist in this set: `ModalFooter` takes custom buttons as children, and `Modal` takes `onSecondarySubmit`, as @carbon/react's Modal did.

### Styles

The stylesheet is `@carbon/styles` 1.113 compiled CSS (the version @carbon/react 1.114 depends on), then the generated dash layer, then the admin rules, in the same order as `app/styles/index.css`. Carbon nests selectors inside `@position-try` rules for its date picker, which the CSS minifier (lightningcss) rejects; the build keeps going and drops only those rules, and the console has no date picker.

### Audits

Both audits are TypeScript scripts with the same checks.

- `audit-carbon` scans `web/src` (the source scanned `app/` and `components/`) for hex colours and `style={{`. `src/carbon/` is scanned too and passes, although the source never scanned @carbon/react (it lived in node_modules). The exception for `CarbonExperience.tsx` is gone with that file.
- `audit-current-operations` requires the same routes, texts and types. Two checks read `activeSection() === 'overview'` and `activeSection() === 'security'` instead of `activeSection === …`, because the section is now a Solid signal; the `lib/auth.ts` check reads `src/lib/api.ts`.

### Tests

`bun run test` covers the CSV export, the redaction of audit metadata, the formatters and the components' pure helpers (palette search, session client label, service analysis labels, money and date inputs). Bun compiles TSX without Solid's compiler, so the tests load the components through Solid's hyperscript runtime (`web/tsconfig.test.json`); they render nothing. The Rust tests check the headers, the 404, 405, redirect, health check, gzip negotiation, cache headers and the embedded files.

## Not ported, or partial

- **release-please.** The source released with release-please (version bumps, CHANGELOG, a GitHub release, auto-merge of the release PR). Its configuration targets the Next.js `package.json`; this repository has two version files (`server/Cargo.toml`, `web/package.json`). Releases need a decision before they are set up again.
- **ESLint.** Not ported (React and Next.js rules); TypeScript strict mode and the audits stay.
- **CHANGELOG.** The history stays in KmerHosting/admin-dash; this repository starts at the port.
- **`sync-dash-ui.ts`** is ported and type-checked but was not run during the port: no dash checkout with node_modules was available. The committed `dash-ui.generated.css` is the source's file.
- **Browser testing.** The interface builds, type-checks and passes its tests and audits; it was not exercised in a browser against a live Supabase project during the port.

## Owner decisions

- **CI runner.** The source CI ran on a self-hosted runner (`[self-hosted, kh-ubuntu-24.04]`); the port's CI uses GitHub's `ubuntu-24.04` runner. Change `runs-on` back if the self-hosted runner should be used.
- **Releases.** Whether to bring back release-please, and for which version file.
- **Deploy.** `deploy/` holds examples only (a hardened systemd unit on 127.0.0.1:3000 and an nginx site for admin.dash.kmerhosting.com with certbot paths). Nothing was deployed.
- **HSTS.** Neither the Next.js app nor the nginx example sets `Strict-Transport-Security`; add it in nginx if wanted.

## Secrets

None found in the source. `.env.example` holds placeholders only, and CI uses the same placeholder build values as the source CI.
