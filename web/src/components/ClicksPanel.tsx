import { createSignal, For, onMount, Show, type JSX } from 'solid-js';
import { Button, Close, Layer, SkeletonText, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { SectionHeading } from './AdminShell';
import { countryName } from './LoginAttemptsPanel';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Website clicks: the first page of each visit and every link click on kmerhosting.com, its blog and
// documentation, and how the Dashboard and the LXC portal are reached. Stored by the
// site-clicks-ingest function (kmerhosting-supabase), which also sorts the sources into categories.

const PERIODS = [
  { value: 1, text: '24 hours' },
  { value: 7, text: '7 days' },
  { value: 30, text: '30 days' },
  { value: 90, text: '90 days' },
];

export const GROUPS: Record<string, string> = {
  ai: 'AI assistants', search: 'Search engines', social: 'Social networks', websites: 'Other websites',
  email: 'Email', ads: 'Ads', direct: 'Direct', kmerhosting: 'KmerHosting pages',
};
const SITES: Record<string, string> = { website: 'Website', blog: 'Blog', docs: 'Documentation', dashboard: 'Dashboard', portal: 'LXC portal' };
const DEVICES: Record<string, string> = { desktop: 'Computer', mobile: 'Phone', tablet: 'Tablet' };
/** Rows of a list before "Show all". */
const SHORT = 6;

const FILTERS = { group: 'Category', source: 'Source', campaign: 'Campaign', site: 'Part', page: 'Page', country: 'Country', ip: 'IP' };
type FilterName = keyof typeof FILTERS;
type Filters = Partial<Record<FilterName, string>>;

type Count = { visits: number; clicks: number };
type Bucket = Count & { key: string };
type Source = Bucket & { group?: string };
type Campaign = Count & { campaign: string; source: string; medium: string };
type ClickSummary = {
  totals: { visits: number; clicks: number; ips: number; countries: number };
  byGroup?: Bucket[]; bySource?: Source[]; byCampaign?: Campaign[]; bySite?: Bucket[]; byDay?: Bucket[];
  byPage?: Bucket[]; byTarget?: Array<{ key: string; label: string; clicks: number }>; byCountry?: Bucket[];
  byHour?: Array<Count & { key: number }>;
};
type ClickRow = {
  occurred_at: string; kind: 'visit' | 'click'; page: string; label: string; target: string; source: string; ip: string | null; country: string | null; device: string;
  site?: string; medium?: string; campaign?: string; term?: string; content?: string;
};

const n = (value: unknown) => Number(value || 0).toLocaleString('en-US');
/** "dash.kmerhosting.com/login" reads better than the full address. */
const shortTarget = (target: string) => target.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') || '/';

export function share(value: number, total: number) {
  if (!total || !value) return '0%';
  const percent = (value / total) * 100;
  return percent < 1 ? '<1%' : `${Math.round(percent)}%`;
}

type Card = Bucket & { sources: Source[] };
/** Categories without sources to show: last, so that the others stay side by side. */
const PLAIN = ['direct', 'kmerhosting'];
/** One card per category that has something, the largest first, with its sources. */
export function sourceCards(summary: Pick<ClickSummary, 'byGroup' | 'bySource'>): Card[] {
  const largest = <T extends Count>(rows: T[]) => rows.filter((row) => row.visits + row.clicks > 0).sort((a, b) => b.visits - a.visits || b.clicks - a.clicks);
  const sources = largest(summary.bySource ?? []);
  return largest(summary.byGroup ?? []).map((group) => ({ ...group, sources: sources.filter((source) => source.group === group.key) }))
    .sort((a, b) => Number(PLAIN.includes(a.key)) - Number(PLAIN.includes(b.key)));
}

/** Every day of the period, also the ones without a visit. Days are those of Cameroon, as in the backend. */
export function dayBars(rows: Bucket[], days: number, now = Date.now()) {
  const known = new Map(rows.map((row) => [row.key, row]));
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now + 3_600_000 - (days - 1 - index) * 86_400_000);
    const found = known.get(date.toISOString().slice(0, 10));
    return { label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), visits: found?.visits || 0, clicks: found?.clicks || 0 };
  });
}

type ListRow = { text: string; value: number; hint?: string; title?: string; active?: boolean; onPick?: () => void };

/** Rows with a thin bar. A row that filters the page is a button. */
function BarList(props: { rows: ListRow[]; empty?: string; limit?: number }) {
  const [all, setAll] = createSignal(false);
  const limit = () => props.limit ?? SHORT;
  const max = () => Math.max(1, ...props.rows.map((row) => row.value));
  const line = (row: ListRow) => <>
    <span class="clicks-row__text"><span>{row.text}</span><Show when={row.hint}><small>{row.hint}</small></Show></span>
    <span class="clicks-row__value">{n(row.value)}</span>
    <progress class="clicks-row__bar" max={max()} value={row.value} aria-hidden="true" />
  </>;
  return (
    <Show when={props.rows.length} fallback={<p class="admin-muted">{props.empty ?? 'Nothing in this period.'}</p>}>
      <ul class="clicks-list">
        <For each={all() ? props.rows : props.rows.slice(0, limit())}>
          {(row) => <li>
            <Show when={row.onPick} fallback={<div class="clicks-row" title={row.title}>{line(row)}</div>}>
              <button type="button" class="clicks-row clicks-row--pick" title={row.title} aria-pressed={!!row.active} onClick={() => row.onPick?.()}>{line(row)}</button>
            </Show>
          </li>}
        </For>
      </ul>
      <Show when={props.rows.length > limit()}>
        <Button kind="ghost" size="sm" onClick={() => setAll((value) => !value)}>{all() ? 'Show less' : `Show all ${props.rows.length}`}</Button>
      </Show>
    </Show>
  );
}

function Panel(props: { title: string; description?: string; wide?: boolean; children: JSX.Element }) {
  return (
    <section class={`clicks-panel${props.wide ? ' clicks-panel--wide' : ''}`}>
      <h3>{props.title}</h3>
      <Show when={props.description}><p class="admin-muted">{props.description}</p></Show>
      {props.children}
    </section>
  );
}

/** Visits per day (or per hour for the last 24 hours) as plain columns. */
function Columns(props: { bars: Array<Count & { label: string }> }) {
  const max = () => Math.max(1, ...props.bars.map((bar) => bar.visits));
  return (
    <div class="clicks-columns">
      <div class="clicks-columns__top"><span>{n(max())}</span></div>
      <div class="clicks-columns__plot">
        <For each={props.bars}>
          {(bar) => <span class="clicks-columns__bar" title={`${bar.label}: ${n(bar.visits)} visits, ${n(bar.clicks)} link clicks`}>
            <svg viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true"><rect x="0" width="10" y={100 - (bar.visits / max()) * 100} height={(bar.visits / max()) * 100} /></svg>
          </span>}
        </For>
      </div>
      <div class="clicks-columns__axis"><span>{props.bars[0]?.label}</span><span>{props.bars[props.bars.length - 1]?.label}</span></div>
    </div>
  );
}

function ClicksSkeleton() {
  const list = (count: number) => Array.from({ length: count });
  return (
    <div class="clicks" role="status" aria-busy="true" aria-label="Loading website clicks">
      <div class="clicks-figures"><For each={list(4)}>{() => <div class="clicks-figure"><SkeletonText width="45%" /><SkeletonText heading width="55%" /></div>}</For></div>
      <Layer withBackground class="dash-section home-panel">
        <SkeletonText heading width="16rem" />
        <div class="clicks-cards"><For each={list(4)}>{() => <div class="clicks-card"><SkeletonText heading width="55%" /><For each={list(4)}>{(_, index) => <SkeletonText width={`${[95, 80, 88, 70][index()]}%`} />}</For></div>}</For></div>
      </Layer>
      <div class="clicks-panels"><For each={list(4)}>{() => <div class="clicks-panel"><SkeletonText heading width="40%" /><For each={list(5)}>{(_, index) => <SkeletonText width={`${[95, 80, 88, 70, 76][index()]}%`} />}</For></div>}</For></div>
    </div>
  );
}

export function ClicksPanel(props: { onError: (message: string) => void }) {
  const [period, setPeriod] = createSignal(7);
  const [filters, setFilters] = createSignal<Filters>({});
  const [summary, setSummary] = createSignal<ClickSummary | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [latestOpen, setLatestOpen] = createSignal(false);
  const [latest, setLatest] = createSignal<ClickRow[] | null>(null);
  const [exporting, setExporting] = createSignal(false);
  // Only the answer of the last choice is shown.
  let turn = 0;

  const body = () => {
    const to = new Date();
    return { from: new Date(to.getTime() - period() * 86_400_000).toISOString(), to: to.toISOString(), ...filters() };
  };
  const failed = (error: unknown, text: string) => props.onError(error instanceof Error ? error.message : text);
  const load = async () => {
    const mine = ++turn;
    setLoading(true);
    try {
      const answer = await dataToolsRequest<{ summary: ClickSummary }>('admin_site_clicks', { ...body(), latest: 0 });
      if (mine === turn) setSummary(answer.summary);
    } catch (error) {
      if (mine === turn) failed(error, 'Unable to load the website clicks.');
    } finally {
      if (mine === turn) setLoading(false);
    }
  };
  const loadLatest = async () => {
    const mine = turn;
    try {
      const { rows } = await dataToolsRequest<{ rows: ClickRow[] }>('admin_site_clicks_latest', body());
      if (mine === turn) setLatest(rows ?? []);
    } catch (error) {
      if (mine !== turn) return;
      setLatest([]);
      failed(error, 'Unable to load the latest visits.');
    }
  };
  onMount(() => { void load(); });

  const reload = () => {
    setLatest(null);
    void load();
    if (latestOpen()) void loadLatest();
  };
  const choosePeriod = (days: number) => { if (days === period()) return; setPeriod(days); reload(); };
  /** Sets one filter, or removes it when it is already chosen. */
  const pick = (name: FilterName, value: string) => {
    setFilters((now) => { const next = { ...now }; if (next[name] === value) delete next[name]; else next[name] = value; return next; });
    reload();
  };
  const clear = () => { setFilters({}); reload(); };
  const toggleLatest = () => {
    setLatestOpen((open) => !open);
    if (latestOpen() && !latest()) void loadLatest();
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { rows } = await dataToolsRequest<{ rows: ClickRow[] }>('admin_site_clicks_rows', body());
      downloadCsv('website-clicks', ['Time (UTC)', 'Type', 'Part', 'Source', 'UTM medium', 'UTM campaign', 'UTM term', 'UTM content', 'Page', 'Link', 'Link text', 'IP', 'Country', 'Device'],
        rows.map((row) => [row.occurred_at, row.kind, row.site || '', row.source, row.medium || '', row.campaign || '', row.term || '', row.content || '', row.page, row.target, row.label, row.ip || '', row.country || '', row.device]));
    } catch (error) {
      failed(error, 'Unable to export the website clicks.');
    } finally {
      setExporting(false);
    }
  };

  const shown = (name: FilterName, value: string) => name === 'group' ? GROUPS[value] ?? value : name === 'site' ? SITES[value] ?? value : name === 'country' ? countryName(value) : value;
  const chips = () => (Object.keys(FILTERS) as FilterName[]).filter((name) => filters()[name]).map((name) => ({ name, value: filters()[name]! }));
  const sourceRows = (sources: Source[]): ListRow[] => sources.map((item) => ({ text: item.key, value: item.visits, active: filters().source === item.key, onPick: () => pick('source', item.key) }));
  const bars = (data: ClickSummary) => period() === 1
    ? Array.from({ length: 24 }, (_, hour) => {
      const found = (data.byHour ?? []).find((item) => item.key === hour);
      return { label: new Date(Date.UTC(2026, 0, 1, hour)).toLocaleTimeString('en-US', { hour: 'numeric', timeZone: 'UTC' }), visits: found?.visits || 0, clicks: found?.clicks || 0 };
    })
    : dayBars(data.byDay ?? [], period());

  return (
    <div class="clicks" aria-busy={loading()}>
      <div class="clicks-bar">
        <div class="clicks-periods" role="group" aria-label="Period">
          <For each={PERIODS}>{(item) => <button type="button" aria-pressed={period() === item.value} onClick={() => choosePeriod(item.value)}>{item.text}</button>}</For>
        </div>
        <Refresh part={['admin_site_clicks', 'admin_site_clicks_latest']} label="website clicks" onRefresh={reload} />
        <Button kind="tertiary" size="sm" disabled={exporting() || !summary()} onClick={() => void exportCsv()}>{exporting() ? 'Exporting...' : 'Export CSV'}</Button>
      </div>
      <Show when={chips().length}>
        <div class="clicks-chips">
          <For each={chips()}>
            {(chip) => <button type="button" class="clicks-chip" aria-label={`Remove the filter ${FILTERS[chip.name]}: ${shown(chip.name, chip.value)}`} onClick={() => pick(chip.name, chip.value)}>
              <span><span class="clicks-chip__name">{FILTERS[chip.name]}</span> {shown(chip.name, chip.value)}</span><Close size={16} />
            </button>}
          </For>
          <Button kind="ghost" size="sm" onClick={clear}>Clear all</Button>
        </div>
      </Show>

      <Show when={summary()} fallback={<Show when={loading()}><ClicksSkeleton /></Show>}>
        {(data) => {
          const visits = () => data().totals.visits;
          return (
            <div class={`clicks clicks-body${loading() ? ' clicks-body--loading' : ''}`}>
              <dl class="clicks-figures">
                <For each={[
                  { label: 'Visits', value: data().totals.visits },
                  { label: 'Link clicks', value: data().totals.clicks },
                  { label: 'Visitors (IP addresses)', value: data().totals.ips },
                  { label: 'Countries', value: data().totals.countries },
                ]}>{(figure) => <div class="clicks-figure"><dt>{figure.label}</dt><dd>{n(figure.value)}</dd></div>}</For>
              </dl>

              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Where visitors come from" description="Visits by category. Select a category or a source to see only its visits." />
                <Show when={sourceCards(data()).length} fallback={<BarList rows={sourceRows(data().bySource ?? [])} limit={12} empty="No visit in this period." />}>
                  <div class="clicks-cards">
                    <For each={sourceCards(data())}>
                      {(card) => <section class="clicks-card">
                        <button type="button" class="clicks-card__head" aria-pressed={filters().group === card.key} onClick={() => pick('group', card.key)}>
                          <span class="clicks-card__name">{GROUPS[card.key] ?? card.key}</span>
                          <span class="clicks-card__share">{share(card.visits, visits())}</span>
                          <strong>{n(card.visits)}</strong>
                        </button>
                        <Show when={!PLAIN.includes(card.key) && card.sources.length}>
                          <BarList rows={sourceRows(card.sources)} />
                        </Show>
                        <Show when={card.key === 'direct'}><p class="admin-muted">Address typed, saved link, or an app that does not say where the visit comes from.</p></Show>
                        <Show when={card.key === 'kmerhosting'}><p class="admin-muted">Visitors who came back from the Dashboard or the LXC portal.</p></Show>
                      </section>}
                    </For>
                  </div>
                </Show>
              </Layer>

              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Campaigns" description="Links with UTM parameters." />
                <Show when={data().byCampaign?.length} fallback={<p class="admin-muted">No visit with UTM parameters in this period.</p>}>
                  <TableContainer>
                    <Table size="sm" aria-label="Campaigns">
                      <TableHead><TableRow><TableHeader>Campaign</TableHeader><TableHeader>Source</TableHeader><TableHeader>Medium</TableHeader><TableHeader>Visits</TableHeader><TableHeader>Link clicks</TableHeader></TableRow></TableHead>
                      <TableBody>
                        <For each={data().byCampaign}>
                          {(row) => <TableRow>
                            <TableCell><Show when={row.campaign} fallback="Not given"><button type="button" class="clicks-link" onClick={() => pick('campaign', row.campaign)}>{row.campaign}</button></Show></TableCell>
                            <TableCell><button type="button" class="clicks-link" onClick={() => pick('source', row.source)}>{row.source}</button></TableCell>
                            <TableCell>{row.medium || 'Not given'}</TableCell>
                            <TableCell>{n(row.visits)}</TableCell>
                            <TableCell>{n(row.clicks)}</TableCell>
                          </TableRow>}
                        </For>
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Show>
              </Layer>

              <div class="clicks-panels">
                <Panel wide title={period() === 1 ? 'Visits per hour' : 'Visits per day'} description="Cameroon time."><Columns bars={bars(data())} /></Panel>
                <Panel title="Pages" description="Visits and link clicks.">
                  <BarList rows={(data().byPage ?? []).map((item) => ({ text: item.key, title: item.key, value: item.visits + item.clicks, active: filters().page === item.key, onPick: () => pick('page', item.key) }))} />
                </Panel>
                <Panel title="Links clicked" description="Where the clicks lead.">
                  <BarList rows={(data().byTarget ?? []).map((item) => ({ text: item.label || shortTarget(item.key), hint: item.label ? shortTarget(item.key) : undefined, title: item.key, value: item.clicks }))} />
                </Panel>
                <Panel title="Countries" description="Visits, from the IP address.">
                  <BarList rows={(data().byCountry ?? []).map((item) => ({ text: countryName(item.key), value: item.visits, active: filters().country === item.key, onPick: item.key ? () => pick('country', item.key) : undefined }))} />
                </Panel>
                <Panel title="Parts of KmerHosting" description="Visits by the part they started on.">
                  <BarList rows={(data().bySite ?? []).map((item) => ({ text: SITES[item.key] ?? item.key, value: item.visits, active: filters().site === item.key, onPick: () => pick('site', item.key) }))} />
                </Panel>
              </div>
            </div>
          );
        }}
      </Show>

      <Layer withBackground class="dash-section home-panel">
        <SectionHeading title="Latest visits" description="The most recent visits and link clicks. IP addresses are kept 90 days." action={<Button kind="tertiary" size="sm" aria-expanded={latestOpen()} onClick={toggleLatest}>{latestOpen() ? 'Hide' : 'Show'}</Button>} />
        <Show when={latestOpen()}>
          <Show when={latest()} fallback={<TableSkeleton columns={7} label="Loading the latest visits" />}>
            {(rows) => <Show when={rows().length} fallback={<p class="admin-muted">Nothing recorded for this choice.</p>}>
              <TableContainer>
                <Table size="sm" aria-label="Latest visits">
                  <TableHead><TableRow><TableHeader>Time</TableHeader><TableHeader>Source</TableHeader><TableHeader>Page</TableHeader><TableHeader>Link clicked</TableHeader><TableHeader>IP</TableHeader><TableHeader>Country</TableHeader><TableHeader>Device</TableHeader></TableRow></TableHead>
                  <TableBody>
                    <For each={rows()}>
                      {(row) => (
                        <TableRow>
                          <TableCell>{new Date(row.occurred_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</TableCell>
                          <TableCell>{row.source}<Show when={row.campaign || row.medium}><span class="table-secondary">{[row.campaign, row.medium].filter(Boolean).join(', ')}</span></Show></TableCell>
                          <TableCell>{row.page}<Show when={row.site && row.site !== 'website'}><span class="table-secondary">{SITES[row.site!] ?? row.site}</span></Show></TableCell>
                          <TableCell>{row.kind === 'visit' ? 'Opened the site' : <>{row.label || shortTarget(row.target)}<span class="table-secondary">{shortTarget(row.target)}</span></>}</TableCell>
                          <TableCell><Show when={row.ip}>{(ip) => <button type="button" class="clicks-link" onClick={() => pick('ip', ip())}>{ip()}</button>}</Show></TableCell>
                          <TableCell>{countryName(row.country)}</TableCell>
                          <TableCell>{DEVICES[row.device] || row.device}</TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </Show>}
          </Show>
        </Show>
      </Layer>
    </div>
  );
}
