// What the Usage page shows (admin-data-tools admin_usage): totals of the visitors who accepted audience
// measurement, and business totals from the real orders. Never a person, an address or a session.

import { ARTICLE_TITLES } from './article-titles';

export type Metric = { events: number; sessions: number } | 'masked';
export type ReportRow = { surface?: string; k1: string; k2?: string; k3?: string; metrics: Record<string, Metric> };
export type Report = { rows: ReportRow[]; masked: number; more: number };
export type Reports = Record<string, Report>;
export type Both<T> = { current: T; previous: T };
export type Span = { from: string; to: string };
export type GaugeState = 'known' | 'no_limit' | 'unknown' | 'error';
export type Gauge = { state: GaugeState; used: number | null; limit: number | null; percent: number | null };
export type Capacity = {
  server: string; kind: 'shared' | 'reseller'; checkedAt: string | null; failing: boolean; orderable: boolean | null; reason: string | null;
  gauges: { accounts: Gauge; domains: Gauge; diskMb: Gauge };
  booked: { accounts: number; freeActive: number; paidActive: number; suspended: number; promisedMb: number | null };
};
export type ServiceTotal = { month: string; product: string; free: boolean; activated: number; customers: number; due: number; kept: number; lost: number; unknown: number; abuse: number };
export type RefundTotal = { month: string; product: string; reason: string; refunds: number; customers: number; usd: number };
export type DebitTotal = { month: string; product: string; kind: string; debits: number; customers: number; usd: number };
export type Business = { services: ServiceTotal[]; refunds: RefundTotal[]; debits: DebitTotal[]; upgrades: { fromFree: number; planChanges: number; supportChanges: number; stillOnPlan: number } };
export type MigrationSummary = { received: number; states: Record<string, number>; accepted: number; finished: number; medianHours: number | null };
export type Age = { oldest: string | null; newest?: string | null };
export type Health = {
  countedAt: string | null; firstDay: string | null; notes: Array<{ at: string; kind: 'method' | 'notice'; text: string }>;
  buffer?: Age & { rows: number }; daily?: Age; hourly?: Age; formerClicks?: Age & { rows: number; withIp: number; lastPurge: string | null };
};
export type Job = { job: string; active: boolean; lastRun: string | null; status: string | null };
export type Usage = {
  section: SectionId; window: { grain: 'hour' | 'day'; current: Span; previous: Span }; usage: Both<Reports> | null; health: Health;
  business: Both<Business> | null; migrations: Both<MigrationSummary> | null; capacity: Capacity[] | null; jobs: Job[] | null;
};

export const SECTIONS = [
  { id: 'acquisition', title: 'Acquisition' }, { id: 'content', title: 'Content' }, { id: 'interface', title: 'Interface' }, { id: 'sales', title: 'Sales' },
  { id: 'upgrades', title: 'Upgrades' }, { id: 'migrations', title: 'Migrations' }, { id: 'quality', title: 'Quality and capacity' }, { id: 'privacy', title: 'Privacy' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export const RANGES = [{ value: '24h', text: 'Last 24 hours' }, { value: '7d', text: 'Last 7 days' }, { value: '30d', text: 'Last 30 days' }, { value: '90d', text: 'Last 90 days' }, { value: 'custom', text: 'Custom days' }];
export const SURFACES: Record<string, string> = { website: 'Website', blog: 'Blog', docs: 'Documentation', dashboard: 'Dashboard', portal: 'LXC portal', forum: 'Forum' };
export const GAUGES: Record<GaugeState, string> = { known: 'Known', no_limit: 'No limit', unknown: 'Unknown', error: 'Last check failed' };

const DEVICES: Record<string, string> = { desktop: 'Computer', mobile: 'Phone', tablet: 'Tablet' };
const WORDS: Record<string, string> = {
  ok: 'OK', m1: '1 month', m3: '3 months', m6: '6 months', m12: '12 months', lt1: 'Under 1 GB', '1to5': '1 to 5 GB', '5to20': '5 to 20 GB', gt20: 'Over 20 GB',
  disk: 'Storage', sites: 'Another site', databases: 'Databases', mailboxes: 'Mailboxes', app: 'Application', cpanel: 'cPanel', directadmin: 'DirectAdmin', plesk: 'Plesk', open: 'Order opened',
  done: 'Order accepted', lxc: 'LXC VPS', shared_hosting: 'Shared hosting', 'directadmin-php': 'PHP Hosting', 'directadmin-standard': 'DirectAdmin', 'free-da': 'DirectAdmin', dns_unverified: 'DNS not verified', out_of_stock: 'Out of stock', duplicate_domain: 'Domain already present',
};
/** "payment_failed" reads "Payment failed". */
export const word = (value: string) => WORDS[value] ?? value.replace(/[_-]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
const language = (code: string) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; } };
/** The title of an article; its key when the list does not know it yet. */
const guide = (key: string) => ARTICLE_TITLES[key] ?? (key.startsWith('a-') ? `New article (${key})` : key === 'other' ? 'Other article' : word(key));
/** The place of the result that a reader chose. */
const PLACES: Record<string, string> = { '1': 'First result', '2to3': '2nd or 3rd', '4to10': '4th to 10th', gt10: 'After the 10th' };
const layout = (value = '') => { const [device, version] = value.split(' '); return [DEVICES[device] ?? device, version].filter(Boolean).join(', '); };

type Column = { metric: string; text: string; /** Actions instead of sessions. */ events?: boolean };
export type Table = { report: string; title: string; description?: string; heads: string[]; name: (row: ReportRow) => string[]; columns: Column[] };

const PATH: Column[] = [{ metric: 'visit', text: 'Visits' }, { metric: 'offer', text: 'Saw an offer' }, { metric: 'plan', text: 'Chose a plan' }, { metric: 'checkout', text: 'Started an order' }, { metric: 'ordered', text: 'Order accepted' }];
const one = (text: (value: string) => string = (value) => value) => (row: ReportRow) => [text(row.k1)];
const placed = (row: ReportRow) => [SURFACES[row.surface ?? ''] ?? '', row.k1];
const ERRORS: Table = { report: 'error', title: 'Errors in an order', description: 'Known kinds of error only, never the message shown.', heads: ['Error', 'Step'], name: (row) => [word(row.k1), row.k2 ? word(row.k2) : 'Not given'], columns: [{ metric: 'error', text: 'Visits' }] };

/** The tables of each section, in order. */
export const TABLES: Record<SectionId, Table[]> = {
  acquisition: [
    { report: 'source', title: 'Sources', description: 'Direct: no address of origin and no campaign. Other site: an origin that is not on our list.', heads: ['Source'], name: one(), columns: PATH },
    { report: 'campaign', title: 'Campaigns', heads: ['Campaign'], name: one(), columns: PATH },
    { report: 'landing', title: 'First pages', heads: ['Part', 'Page'], name: placed, columns: PATH },
    { report: 'locale', title: 'Languages', heads: ['Language'], name: one(language), columns: PATH },
    { report: 'device', title: 'Devices', heads: ['Device'], name: one((value) => DEVICES[value] ?? value), columns: PATH },
  ],
  content: [
    { report: 'article', title: 'Guides', description: 'An order is credited to a guide only when the link that opened the order carried the guide key. It is an indication, not a proof.', heads: ['Guide'], name: one(guide), columns: [
      { metric: 'view', text: 'Visits' }, { metric: 'read_25', text: '25% read' }, { metric: 'read_50', text: '50%' }, { metric: 'read_75', text: '75%' }, { metric: 'read_90', text: '90%' }, { metric: 'cta', text: 'Offer opened' },
      { metric: 'plan', text: 'Chose a plan' }, { metric: 'checkout', text: 'Started an order' }, { metric: 'ordered', text: 'Order accepted' }, { metric: 'migration', text: 'Migration request' }] },
    { report: 'article_locale', title: 'Guides by language', heads: ['Guide', 'Language'], name: (row) => [guide(row.k1), language(row.k2 ?? '')], columns: [{ metric: 'view', text: 'Visits' }, { metric: 'read_50', text: '50% read' }, { metric: 'read_90', text: '90% read' }, { metric: 'cta', text: 'Offer opened' }] },
    { report: 'cta', title: 'Links to an offer', heads: ['Guide', 'Place'], name: (row) => [guide(row.k1), word(row.k2 ?? '')], columns: [{ metric: 'cta', text: 'Visits' }, { metric: 'cta', text: 'Clicks', events: true }] },
    { report: 'search', title: 'Blog search', description: 'The words typed are never sent, so they are not here. A search with results but no click is not counted.', heads: ['Language'], name: one(language), columns: [{ metric: 'open', text: 'Opened the search' }, { metric: 'select', text: 'Chose a result' }, { metric: 'empty', text: 'Found nothing' }, { metric: 'empty', text: 'Searches with no result', events: true }] },
    { report: 'search_results', title: 'Result chosen in the blog search', description: 'A good search puts the right article first.', heads: ['Place in the list'], name: one((value) => PLACES[value] ?? value), columns: [{ metric: 'select', text: 'Visits' }, { metric: 'select', text: 'Choices', events: true }] },
  ],
  interface: [
    { report: 'route', title: 'Pages', heads: ['Part', 'Page'], name: placed, columns: [{ metric: 'view', text: 'Visits' }, { metric: 'view', text: 'Views', events: true }, { metric: 'exit', text: 'Left from here' }, { metric: 'error', text: 'With an error' }] },
    { report: 'control', title: 'Buttons and links', heads: ['Part', 'Page', 'Control', 'Place'], name: (row) => [...placed(row), row.k2 ?? '', word(row.k3 ?? '')], columns: [{ metric: 'activate', text: 'Visits' }, { metric: 'activate', text: 'Uses', events: true }] },
    ERRORS,
    { report: 'zone', title: 'Areas under the pointer', description: 'Time over an area, in summaries without any visit. It does not prove an intention to buy.', heads: ['Page', 'Area', 'Device and layout'], name: (row) => [row.k1, row.k2 ?? '', layout(row.k3)], columns: [
      { metric: 'hover_lt1s', text: 'Under 1 s', events: true }, { metric: 'hover_1to5s', text: '1 to 5 s', events: true }, { metric: 'hover_5to15s', text: '5 to 15 s', events: true }, { metric: 'hover_gt15s', text: 'Over 15 s', events: true }] },
    { report: 'scroll', title: 'How far pages are read', heads: ['Page', 'Device and layout'], name: (row) => [row.k1, layout(row.k2)], columns: ['25', '50', '75', '90'].map((depth) => ({ metric: `depth_${depth}`, text: `${depth}%`, events: true })) },
  ],
  sales: [
    { report: 'plan', title: 'Plans', heads: ['Plan'], name: one(), columns: [{ metric: 'compare', text: 'Compared' }, { metric: 'select', text: 'Chosen' }, { metric: 'checkout', text: 'Started an order' }, { metric: 'ordered', text: 'Order accepted' }] },
    { report: 'period', title: 'Payment period chosen', heads: ['Period'], name: one(word), columns: [{ metric: 'select', text: 'Visits' }] },
    { report: 'checkout', title: 'Steps of an order', heads: ['Step'], name: one(word), columns: ['started', 'ok', 'error', 'pending', 'cancelled'].map((metric) => ({ metric, text: word(metric) })) },
    ERRORS,
  ],
  upgrades: [{ report: 'upgrade', title: 'Upgrade offers by reason', description: 'A change of plan and extra storage are counted apart.', heads: ['Reason'], name: one(word), columns: [
    { metric: 'seen', text: 'Seen' }, { metric: 'open', text: 'Opened' }, { metric: 'plan_ok', text: 'Plan changed' }, { metric: 'storage_ok', text: 'Storage bought' }, { metric: 'error', text: 'Error' }, { metric: 'cancelled', text: 'Cancelled' }] }],
  migrations: [
    { report: 'migration', title: 'The form, by current panel', heads: ['Panel'], name: one(word), columns: [{ metric: 'start', text: 'Started' }, { metric: 'submit', text: 'Sent' }, { metric: 'error', text: 'Error' }] },
    { report: 'migration_size', title: 'Size announced', heads: ['Size'], name: one(word), columns: [{ metric: 'submit', text: 'Visits' }] },
  ],
  quality: [ERRORS],
  privacy: [],
};

const keyOf = (row: ReportRow) => [row.surface, row.k1, row.k2, row.k3].map((part) => part ?? '').join('|');
/** The figure of one cell: a number, or null when it is hidden. A figure that is absent is zero. */
export function figure(metrics: Record<string, Metric> | undefined, column: Pick<Column, 'metric' | 'events'>): number | null {
  const metric = metrics?.[column.metric];
  if (metric === 'masked') return null;
  return metric ? (column.events ? metric.events : metric.sessions) : 0;
}

export type Cell = { now: number | null; before: number | null };
export type Line = { name: string[]; cells: Cell[] };
/** The rows of a table with the figures of the period before. */
export function lines(table: Table, usage: Both<Reports>): Line[] {
  const before = new Map((usage.previous[table.report]?.rows ?? []).map((row) => [keyOf(row), row]));
  return (usage.current[table.report]?.rows ?? []).map((row) => ({
    name: table.name(row),
    cells: table.columns.map((column) => ({ now: figure(row.metrics, column), before: lineBefore(before.get(keyOf(row)), usage.previous[table.report], column) })),
  }));
}
/** A line that is missing from a list with hidden lines may be one of them: unknown, not zero. */
const lineBefore = (row: ReportRow | undefined, report: Report | undefined, column: Column) => (row || !report || !(report.masked || report.more) ? figure(row?.metrics, column) : null);

export const number = (value: number | null) => (value === null ? 'Hidden' : value.toLocaleString('en-US'));
/** "+20%" against the period before; nothing when one of the two is hidden or the earlier one is zero. */
export function change(cell: Cell): string {
  if (cell.now === null || !cell.before) return '';
  const percent = Math.round((cell.now / cell.before - 1) * 100);
  if (!percent) return 'no change';
  return percent > 0 ? `+${percent.toLocaleString('en-US')}%` : `${percent.toLocaleString('en-US')}%`;
}
/** A share of the same visits. Never invented: "Hidden" or "Unavailable" says why there is none. */
export function rate(part: number | null, whole: number | null): string {
  if (part === null || whole === null) return 'Hidden';
  if (!whole) return 'Unavailable';
  return `${Math.min(100, Math.round((part / whole) * 100))}%`;
}

export type Step = Cell & { text: string; share: string };
/** From a visit to an order, one path for each part: a visit has one key per part and is never joined to another. */
export function paths(usage: Both<Reports>): Array<{ surface: string; steps: Step[] }> {
  return (usage.current.total?.rows ?? []).map((row) => {
    const before = usage.previous.total?.rows.find((other) => other.surface === row.surface);
    const visits = figure(row.metrics, PATH[0]);
    return { surface: SURFACES[row.surface ?? ''] ?? '', steps: PATH.map((column) => { const now = figure(row.metrics, column); return { text: column.text, now, before: figure(before?.metrics, column), share: rate(now, visits) }; }) };
  }).sort((a, b) => (b.steps[0].now ?? 0) - (a.steps[0].now ?? 0));
}

const STEP = { hour: 3_600_000, day: 86_400_000 };
/** Every hour or day of the period, in UTC, also the empty and the hidden ones. */
export function visitBars(report: Report | undefined, window: Usage['window']) {
  const known = new Map((report?.rows ?? []).map((row) => [Date.parse(row.k1), row.metrics]));
  const bars: Array<{ label: string; visits: number; title: string }> = [];
  for (let at = Date.parse(window.current.from); at < Date.parse(window.current.to); at += STEP[window.grain]) {
    const label = new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', ...(window.grain === 'hour' ? { hour: 'numeric' } : {}), timeZone: 'UTC' });
    const visits = figure(known.get(at), PATH[0]);
    bars.push({ label, visits: visits ?? 0, title: `${label}: ${visits === null ? 'hidden, too few visits' : `${visits.toLocaleString('en-US')} visits`}` });
  }
  return bars;
}

export type ProductTotal = Omit<ServiceTotal, 'month'>;
/** The months of a period added up, by product. */
export function byProduct(rows: ServiceTotal[]): ProductTotal[] {
  const totals = new Map<string, ProductTotal>();
  for (const { month: _month, ...row } of rows) {
    const key = `${row.product}|${row.free}`;
    const sum = totals.get(key);
    if (!sum) totals.set(key, { ...row });
    else for (const field of ['activated', 'customers', 'due', 'kept', 'lost', 'unknown', 'abuse'] as const) sum[field] += row[field];
  }
  return [...totals.values()].sort((a, b) => Number(a.free) - Number(b.free) || b.activated - a.activated);
}
export const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);

/** How full a gauge is. Only a known figure can be a warning. */
export function gaugeTone(gauge: Gauge): 'success' | 'warning' | 'error' | 'neutral' {
  if (gauge.state === 'error') return 'error';
  if (gauge.state !== 'known' || gauge.percent === null) return 'neutral';
  return gauge.percent >= 90 ? 'error' : gauge.percent >= 70 ? 'warning' : 'success';
}
export function gaugeText(gauge: Gauge, unit: (value: number) => string) {
  const used = gauge.used === null ? 'not given' : unit(gauge.used);
  if (gauge.state === 'no_limit') return `${used} used, no limit`;
  if (gauge.limit === null) return gauge.used === null ? 'Not given by the panel' : `${used} used, limit not given`;
  return `${used} of ${unit(gauge.limit)}${gauge.percent === null ? '' : ` (${gauge.percent}%)`}`;
}

/** What the page shows, as rows for a spreadsheet: totals only, with the same hidden figures. */
export function csvRows(data: Usage): unknown[][] {
  const title = SECTIONS.find((section) => section.id === data.section)!.title;
  const rows: unknown[][] = [];
  const add = (table: string, name: string, metric: string, now: unknown, before: unknown) => rows.push([title, table, name, metric, now, before, data.window.current.from, data.window.current.to]);
  const text = (value: number | null) => (value === null ? 'hidden' : value);
  if (data.usage) {
    for (const path of data.usage.current.total ? paths(data.usage) : []) for (const step of path.steps) add('From visit to order', path.surface, step.text, text(step.now), text(step.before));
    for (const table of TABLES[data.section]) for (const line of lines(table, data.usage)) line.cells.forEach((cell, index) => add(table.title, line.name.join(' / '), table.columns[index].text, text(cell.now), text(cell.before)));
  }
  if (data.business) {
    const before = byProduct(data.business.previous.services);
    for (const row of byProduct(data.business.current.services)) {
      const old = before.find((other) => other.product === row.product && other.free === row.free);
      for (const field of ['activated', 'due', 'kept', 'lost', 'unknown', 'abuse'] as const) add('Services', `${row.product}${row.free ? ' (free)' : ''}`, field, row[field], old?.[field] ?? 0);
    }
    for (const row of data.business.current.refunds) { add(`Refunds ${row.month}`, `${row.product} / ${row.reason}`, 'refunds', row.refunds, ''); add(`Refunds ${row.month}`, `${row.product} / ${row.reason}`, 'USD', row.usd, ''); }
    for (const row of data.business.current.debits) { add(`Payments ${row.month}`, `${row.product} / ${row.kind}`, 'payments', row.debits, ''); add(`Payments ${row.month}`, `${row.product} / ${row.kind}`, 'USD', row.usd, ''); }
    for (const [key, value] of Object.entries(data.business.current.upgrades)) add('Upgrades', '', key, value, data.business.previous.upgrades[key as keyof Business['upgrades']]);
  }
  if (data.migrations) {
    for (const key of ['received', 'accepted', 'finished', 'medianHours'] as const) add('Migration requests', '', key, data.migrations.current[key] ?? '', data.migrations.previous[key] ?? '');
    for (const [state, count] of Object.entries(data.migrations.current.states)) add('Migration requests', state, 'requests', count, data.migrations.previous.states[state] ?? 0);
  }
  for (const server of data.capacity ?? []) for (const [name, gauge] of Object.entries(server.gauges)) { add('Capacity', server.server, `${name} used (${gauge.state})`, gauge.used ?? '', ''); add('Capacity', server.server, `${name} limit`, gauge.limit ?? '', ''); }
  return rows;
}
