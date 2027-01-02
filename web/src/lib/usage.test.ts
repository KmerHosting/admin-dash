import { expect, test } from 'bun:test';
import { byProduct, change, csvRows, figure, gaugeText, gaugeTone, lines, paths, rate, TABLES, visitBars, type Both, type Reports, type ServiceTotal, type Usage } from './usage';

const row = (k1: string, metrics: Record<string, number | 'masked'>, more: object = {}) => ({ k1, ...more, metrics: Object.fromEntries(Object.entries(metrics).map(([key, value]) => [key, value === 'masked' ? value : { events: value * 2, sessions: value }])) });
const report = (...rows: ReturnType<typeof row>[]) => ({ rows, masked: 0, more: 0 });
const usage: Both<Reports> = {
  current: { source: report(row('Google', { visit: 120, offer: 30, ordered: 'masked' }), row('Bing', { visit: 20 })), total: report(row('', { visit: 20 }, { surface: 'dashboard' }), row('', { visit: 200, offer: 50, plan: 'masked' }, { surface: 'website' })) },
  previous: { source: { rows: [row('Google', { visit: 100 })], masked: 2, more: 0 }, total: report(row('', { visit: 100 }, { surface: 'website' })) },
};

test('a hidden figure is never shown as zero, and a missing one is zero', () => {
  expect([figure({ a: 'masked' }, { metric: 'a' }), figure({}, { metric: 'a' }), figure({ a: { events: 8, sessions: 4 } }, { metric: 'a' }), figure({ a: { events: 8, sessions: 4 } }, { metric: 'a', events: true })]).toEqual([null, 0, 4, 8]);
  const [google, bing] = lines(TABLES.acquisition[0], usage);
  expect(google.cells.map((cell) => cell.now)).toEqual([120, 30, 0, 0, null]);
  expect(google.cells[0].before).toBe(100);
  // Bing may be one of the two hidden lines of the period before.
  expect(bing.cells[0]).toEqual({ now: 20, before: null });
});

test('changes and shares are not invented', () => {
  expect([change({ now: 120, before: 100 }), change({ now: 50, before: 100 }), change({ now: 5, before: 5 }), change({ now: 5, before: 0 }), change({ now: null, before: 5 }), change({ now: 5, before: null })]).toEqual(['+20%', '-50%', 'no change', '', '', '']);
  expect([rate(5, 20), rate(5, 0), rate(null, 20), rate(5, null), rate(25, 20)]).toEqual(['25%', 'Unavailable', 'Hidden', 'Hidden', '100%']);
});

test('each part has its own path, the largest first', () => {
  const [website, dashboard] = paths(usage);
  expect([website.surface, ...website.steps.map((step) => step.share)]).toEqual(['Website', '100%', '25%', 'Hidden', '0%', '0%']);
  expect([dashboard.surface, dashboard.steps[0].before]).toEqual(['Dashboard', 0]);
});

test('every day of the period has a column, in UTC', () => {
  const window = { grain: 'day' as const, current: { from: '2027-01-01T00:00:00.000Z', to: '2027-01-04T00:00:00.000Z' }, previous: { from: '', to: '' } };
  const bars = visitBars(report(row('2027-01-02T00:00Z', { visit: 40 }), row('2027-01-03T00:00Z', { visit: 'masked' })), window);
  expect(bars.map((bar) => bar.title)).toEqual(['Jan 1: 0 visits', 'Jan 2: 40 visits', 'Jan 3: hidden, too few visits']);
});

test('months are added by product, paid before free', () => {
  const total = (month: string, product: string, free: boolean, activated: number): ServiceTotal => ({ month, product, free, activated, customers: 1, due: activated, kept: 1, lost: 0, unknown: 0, abuse: 0 });
  expect(byProduct([total('2027-01', 'a', true, 9), total('2027-01', 'b', false, 1), total('2026-12', 'b', false, 2)]).map((row) => [row.product, row.activated, row.kept])).toEqual([['b', 3, 2], ['a', 9, 1]]);
});

test('a gauge says what is known', () => {
  const unit = String;
  const of = (state: 'known' | 'no_limit' | 'unknown' | 'error', used: number | null, limit: number | null, percent: number | null = null) => ({ state, used, limit, percent });
  expect([gaugeText(of('known', 4, 5, 80), unit), gaugeText(of('no_limit', 4, null), unit), gaugeText(of('unknown', null, null), unit), gaugeText(of('unknown', 4, null), unit)])
    .toEqual(['4 of 5 (80%)', '4 used, no limit', 'Not given by the panel', '4 used, limit not given']);
  expect([gaugeTone(of('known', 1, 5, 20)), gaugeTone(of('known', 4, 5, 80)), gaugeTone(of('known', 5, 5, 100)), gaugeTone(of('no_limit', 9, null)), gaugeTone(of('unknown', null, null)), gaugeTone(of('error', 1, 5, 20))])
    .toEqual(['success', 'warning', 'error', 'neutral', 'neutral', 'error']);
});

test('the export has the same hidden figures as the page', () => {
  const data = { section: 'acquisition', window: { grain: 'day', current: { from: 'A', to: 'B' }, previous: { from: 'C', to: 'D' } }, usage, health: { countedAt: null, firstDay: null, notes: [] }, business: null, migrations: null, capacity: null, jobs: null } as Usage;
  const rows = csvRows(data);
  expect(rows).toContainEqual(['Acquisition', 'Sources', 'Google', 'Order accepted', 'hidden', 0, 'A', 'B']);
  expect(rows).toContainEqual(['Acquisition', 'From visit to order', 'Website', 'Chose a plan', 'hidden', 0, 'A', 'B']);
});

test('the blog search: languages, places and titles in plain words', () => {
  const [articles] = TABLES.content;
  const search = TABLES.content.find((table) => table.report === 'search')!;
  const places = TABLES.content.find((table) => table.report === 'search_results')!;
  const rows = { current: { search: { rows: [{ k1: 'fr', metrics: { open: { events: 30, sessions: 20 }, empty: { events: 12, sessions: 10 } } }], masked: 0, more: 0 } }, previous: {} };
  expect(lines(search, rows)[0]).toMatchObject({ name: ['French'], cells: [{ now: 20 }, { now: 0 }, { now: 10 }, { now: 12 }] });
  expect(['1', '2to3', '4to10', 'gt10'].map((k1) => places.name({ k1, metrics: {} })[0])).toEqual(['First result', '2nd or 3rd', '4th to 10th', 'After the 10th']);
  expect(articles.name({ k1: 'da-b03', metrics: {} })).toEqual(['How to Deploy a Vite Project Without a VPS']);
  expect(articles.name({ k1: 'a-00000000', metrics: {} })).toEqual(['New article (a-00000000)']);
});
