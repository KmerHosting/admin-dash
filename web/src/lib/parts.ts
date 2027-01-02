import { createRoot, createSignal } from 'solid-js';

// Each part of the console (a list, a chart, a figure) loads by itself and has its own refresh button.
// The answer of a read is kept in memory for five minutes, so going back to a page, or two parts asking
// for the same thing, costs no request. A change (approve, save, delete…) empties the memory, so the next
// read is always up to date. Nothing is written to the browser's storage.

export const KEEP_MS = 5 * 60_000;

type Entry = { part: string; at: number; value: Promise<unknown> };
export type PartState = { at: number | null; loading: number };

const entries = new Map<string, Entry>();
const [states, setStates] = createRoot(() => createSignal<Record<string, PartState>>({}));
const update = (part: string, change: (state: PartState) => PartState) =>
  setStates((all) => ({ ...all, [part]: change(all[part] ?? { at: null, loading: 0 }) }));

/** When the data on screen was read, and whether a request is running. */
export const partState = (part: string): PartState => states()[part] ?? { at: null, loading: 0 };

/** Reads through the memory: the same key within five minutes gives the same answer, without a request. */
export function readPart<T>(part: string, key: string, run: () => Promise<T>, now = Date.now): Promise<T> {
  const known = entries.get(key);
  if (known && now() - known.at < KEEP_MS) return known.value as Promise<T>;
  const entry: Entry = { part, at: now(), value: Promise.resolve() };
  update(part, (state) => ({ ...state, loading: state.loading + 1 }));
  const value = run().then(
    (result) => { update(part, (state) => ({ at: now(), loading: state.loading - 1 })); return result; },
    (error) => {
      if (entries.get(key) === entry) entries.delete(key);
      update(part, (state) => ({ ...state, loading: state.loading - 1 }));
      throw error;
    },
  );
  entry.value = value;
  entries.set(key, entry);
  return value;
}

/**
 * Forgets one part, so its next read is a request. A zone of a page (`page#zone`) also forgets the
 * whole page, which would bring the older figures of the zone back.
 */
export function forgetPart(part: string) {
  const page = part.split('#')[0];
  for (const [key, entry] of entries) if (entry.part === part || entry.part === page) entries.delete(key);
}

/** Forgets everything: after a change, and at sign-out. */
export function forgetAll() {
  entries.clear();
}

/** The reads that are kept. `part` is the last piece of the address, or the action. */
const READS = new Set([
  '/admin/overview', '/admin/users', '/admin/payments', '/admin/renewals', '/admin/support', '/admin/affiliates', '/admin/events', '/admin/sessions',
  '/admin/activity', '/admin/oauth/connections', '/admin/credit/history', '/admin/users/analysis', '/admin/offers', '/admin/audit', '/admin/failed-payments',
  '/admin/account-deletions', '/admin/security/logins', '/admin/security/signups', '/admin/security/blocked-domain-users',
  'partner-program:admin_overview', 'affiliate-program:admin_overview', 'admin_partner_tiers', 'admin_reseller_orders', 'admin_payouts',
  'dashboard-site-campaigns:list', 'dashboard-lxc-offers:list',
  'admin_messages', 'admin_debts', 'admin_api_keys', 'admin_newsletter', 'admin_donations', 'admin_cashback', 'admin_refunds', 'admin_ops_failures', 'admin_site_clicks', 'admin_conversion', 'admin_site_clicks_latest',
  'admin_free_vps_requests', 'admin_free_vps_waitlist', 'admin_lxc_servers', 'admin_lxc_hosts', 'admin_blocked_domains',
  'admin_abuse_alerts', 'admin_abuse_reports', 'admin_abuse_unread', 'admin_linked_accounts', 'admin_protection', 'admin_waitlist_removals', 'admin_usage', 'admin_migration_requests',
]);
/** Requests that neither change what the lists show nor are worth keeping. */
const NEUTRAL = new Set([
  '/admin/auth/login', '/admin/auth/verify', '/admin/support/view', '/admin/support/attachment', '/admin/impersonate',
  'admin_abuse_mark_read', 'admin_abuse_report', 'admin_abuse_reports_new', 'admin_site_clicks_rows', 'admin_agreement_file',
  'admin_message', 'admin_messages_waiting', 'admin_migration_request', 'admin_migration_requests_new', 'admin_lxc_logs', 'admin_lxc_check', 'admin_lxc_terminal',
]);

/** The name of the part a request belongs to, and what to do with its answer. */
export function describeRequest(functionPath: string, body: Record<string, unknown>): { part: string; key: string; kind: 'read' | 'neutral' | 'change' } {
  const [, name = '', path = ''] = /^\/functions\/v1\/([^/]+)(\/.*)?$/.exec(functionPath) ?? [];
  const action = typeof body.action === 'string' ? body.action : '';
  const part = path || (READS.has(`${name}:${action}`) ? `${name}:${action}` : action || name);
  // An export of the raw rows is not kept: it is large and used once.
  const kind = body.mode === 'rows' || NEUTRAL.has(part) ? 'neutral' : READS.has(part) ? 'read' : 'change';
  // One chart or one customer: a part of its own, with its own time.
  const sub = typeof body.part === 'string' ? `#${body.part}` : part === '/admin/users' && body.userId ? '#one' : '';
  // "The last hour" is the same question a minute later.
  const span = typeof body.from === 'string' && typeof body.to === 'string' ? Math.round((Date.parse(body.to) - Date.parse(body.from)) / 60_000) : null;
  return { part: part + sub, key: `${functionPath} ${JSON.stringify(span === null ? body : { ...body, from: span, to: span })}`, kind };
}
