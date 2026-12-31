import { createSignal, For, Show, type JSX } from 'solid-js';
import { Button, Close, Layer, SkeletonText, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { bucketMinutes, bucketText, createPeriod, MAX_REPORT, timePoints, type PeriodChoice } from '@/lib/period';
import { SectionHeading } from './AdminShell';
import { countryName } from './LoginAttemptsPanel';
import { createListFilter, createParts, createZone, EmptyList, ListBar, PeriodSelect, ZoneRefresh, ZoneRows } from './ListBar';
import { Refresh } from './Refresh';

// Website clicks: the first page of each visit and every link click on kmerhosting.com, its blog and
// documentation, and how the Dashboard and the LXC portal are reached. Stored by the
// site-clicks-ingest function (kmerhosting-supabase), which also sorts the sources into categories.

const DAY = 1440;
const PAGE = 'admin_site_clicks';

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
  byTime?: Array<Count & { key: number }>;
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

function Panel(props: { title: string; description?: string; wide?: boolean; refresh: JSX.Element; children: JSX.Element }) {
  return (
    <section class={`clicks-panel${props.wide ? ' clicks-panel--wide' : ''}`}>
      <div class="zone-head"><h3>{props.title}</h3>{props.refresh}</div>
      <Show when={props.description}><p class="admin-muted">{props.description}</p></Show>
      {props.children}
    </section>
  );
}

/** Visits over the period as plain columns. */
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

/** The visits one by one. Read only when they are shown. */
function LatestVisits(props: { body: () => Record<string, unknown>; when: () => unknown; period: PeriodChoice; onIp: (ip: string) => void; onError: (message: string) => void }) {
  const zone = createZone({ read: () => dataToolsRequest<{ rows: ClickRow[] }>('admin_site_clicks_latest', props.body()), when: () => props.when(), onError: (message) => props.onError(message), message: 'Unable to load the latest visits.' });
  const list = createListFilter(() => zone.data()?.rows ?? [], {
    text: (row) => [row.source, row.campaign, row.medium, row.page, row.label, row.target, row.ip, countryName(row.country)].filter(Boolean).join(' '),
    facets: [
      { id: 'kind', all: 'Visits and clicks', value: (row) => row.kind, text: (value) => (value === 'visit' ? 'Visits' : 'Link clicks') },
      { id: 'site', all: 'All parts', value: (row) => row.site, text: (value) => SITES[value] ?? value },
      { id: 'device', all: 'All devices', value: (row) => row.device, text: (value) => DEVICES[value] ?? value },
    ],
  });
  return (
    <>
      <ListBar id="clicks-latest" part="admin_site_clicks_latest" label="the latest visits" list={list} search="Source, page, link or IP" onRefresh={zone.load} />
      <ZoneRows zone={zone} columns={7} label="the latest visits" empty={!list.rows().length} emptyList={<EmptyList label="visits" period={props.period} list={list} />}>
        <TableContainer>
          <Table size="sm" aria-label="Latest visits">
            <TableHead><TableRow><TableHeader>Time</TableHeader><TableHeader>Source</TableHeader><TableHeader>Page</TableHeader><TableHeader>Link clicked</TableHeader><TableHeader>IP</TableHeader><TableHeader>Country</TableHeader><TableHeader>Device</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={list.rows()}>
                {(row) => (
                  <TableRow>
                    <TableCell>{new Date(row.occurred_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })}</TableCell>
                    <TableCell>{row.source}<Show when={row.campaign || row.medium}><span class="table-secondary">{[row.campaign, row.medium].filter(Boolean).join(', ')}</span></Show></TableCell>
                    <TableCell>{row.page}<Show when={row.site && row.site !== 'website'}><span class="table-secondary">{SITES[row.site!] ?? row.site}</span></Show></TableCell>
                    <TableCell>{row.kind === 'visit' ? 'Opened the site' : <>{row.label || shortTarget(row.target)}<span class="table-secondary">{shortTarget(row.target)}</span></>}</TableCell>
                    <TableCell><Show when={row.ip}>{(ip) => <button type="button" class="clicks-link" onClick={() => props.onIp(ip())}>{ip()}</button>}</Show></TableCell>
                    <TableCell>{countryName(row.country)}</TableCell>
                    <TableCell>{DEVICES[row.device] || row.device}</TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </ZoneRows>
    </>
  );
}

export function ClicksPanel(props: { onError: (message: string) => void }) {
  const period = createPeriod('clicks', { anyTime: false, max: MAX_REPORT });
  const [filters, setFilters] = createSignal<Filters>({});
  const [latestOpen, setLatestOpen] = createSignal(false);
  const [exporting, setExporting] = createSignal(false);

  const bucket = () => bucketMinutes(period.value());
  const body = () => ({ ...period.range(), ...filters() });
  const question = () => JSON.stringify([period.value(), filters()]);
  const failed = (error: unknown, text: string) => props.onError(error instanceof Error ? error.message : text);
  const parts = createParts<ClickSummary>({
    read: async (part) => (await dataToolsRequest<{ summary: ClickSummary }>(PAGE, { ...body(), latest: 0, ...(bucket() < DAY ? { bucket: bucket() } : {}), ...(part ? { part } : {}) })).summary,
    when: question, onError: props.onError, message: 'Unable to load the website clicks.',
  });
  const summary = parts.data;
  const loading = parts.loading;
  /** The refresh button of one zone. */
  const again = (zone: string, label: string) => <ZoneRefresh page={PAGE} zone={zone} label={label} parts={parts} />;

  /** Sets one filter, or removes it when it is already chosen. */
  const pick = (name: FilterName, value: string) => setFilters((now) => { const next = { ...now }; if (next[name] === value) delete next[name]; else next[name] = value; return next; });
  const clear = () => setFilters({});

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
  const bars = (data: ClickSummary) => bucket() < DAY
    ? timePoints(data.byTime ?? [], period.value(), bucket()).map(({ label, row }) => ({ label, visits: row?.visits || 0, clicks: row?.clicks || 0 }))
    : dayBars(data.byDay ?? [], Math.ceil(period.value() / DAY));

  return (
    <div class="clicks" aria-busy={loading()}>
      <div class="clicks-bar">
        <PeriodSelect id="clicks-period" period={period} />
        <Refresh part={PAGE} label="website clicks" onRefresh={parts.load} />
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
              <div class="zone-head"><h2 class="cds--visually-hidden">Figures</h2><span class="admin-muted">Figures</span>{again('totals', 'the figures')}</div>
              <dl class="clicks-figures">
                <For each={[
                  { label: 'Visits', value: data().totals.visits },
                  { label: 'Link clicks', value: data().totals.clicks },
                  { label: 'Visitors (IP addresses)', value: data().totals.ips },
                  { label: 'Countries', value: data().totals.countries },
                ]}>{(figure) => <div class="clicks-figure"><dt>{figure.label}</dt><dd>{n(figure.value)}</dd></div>}</For>
              </dl>

              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Where visitors come from" description="Visits by category. Select a category or a source to see only its visits." action={again('totals+byGroup+bySource', 'the sources')} />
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
                <SectionHeading title="Campaigns" description="Links with UTM parameters." action={again('byCampaign', 'the campaigns')} />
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
                <Panel wide title={`Visits per ${bucketText(bucket())}`} description={bucket() < DAY ? 'Your local time.' : 'Cameroon time.'} refresh={again(bucket() < DAY ? 'byTime' : 'byDay', 'the visits chart')}><Columns bars={bars(data())} /></Panel>
                <Panel title="Pages" description="Visits and link clicks." refresh={again('byPage', 'pages')}>
                  <BarList rows={(data().byPage ?? []).map((item) => ({ text: item.key, title: item.key, value: item.visits + item.clicks, active: filters().page === item.key, onPick: () => pick('page', item.key) }))} />
                </Panel>
                <Panel title="Links clicked" description="Where the clicks lead." refresh={again('byTarget', 'links clicked')}>
                  <BarList rows={(data().byTarget ?? []).map((item) => ({ text: item.label || shortTarget(item.key), hint: item.label ? shortTarget(item.key) : undefined, title: item.key, value: item.clicks }))} />
                </Panel>
                <Panel title="Countries" description="Visits, from the IP address." refresh={again('byCountry', 'countries')}>
                  <BarList rows={(data().byCountry ?? []).map((item) => ({ text: countryName(item.key), value: item.visits, active: filters().country === item.key, onPick: item.key ? () => pick('country', item.key) : undefined }))} />
                </Panel>
                <Panel title="Parts of KmerHosting" description="Visits by the part they started on." refresh={again('bySite', 'the parts of KmerHosting')}>
                  <BarList rows={(data().bySite ?? []).map((item) => ({ text: SITES[item.key] ?? item.key, value: item.visits, active: filters().site === item.key, onPick: () => pick('site', item.key) }))} />
                </Panel>
              </div>
            </div>
          );
        }}
      </Show>

      <Layer withBackground class="dash-section home-panel">
        <SectionHeading title="Latest visits" description="The most recent visits and link clicks. IP addresses are kept 90 days." action={<Button kind="tertiary" size="sm" aria-expanded={latestOpen()} onClick={() => setLatestOpen((open) => !open)}>{latestOpen() ? 'Hide' : 'Show'}</Button>} />
        <Show when={latestOpen()}><LatestVisits body={body} when={question} period={period} onIp={(ip) => pick('ip', ip)} onError={props.onError} /></Show>
      </Layer>
    </div>
  );
}
