import { createSignal, For, onMount, Show } from 'solid-js';
import { Button, Column, Grid, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput, Tile } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { CarbonDonutChart, CarbonLineChart } from './CarbonDataVisualization';
import { SectionHeading } from './AdminShell';
import { countryName } from './LoginAttemptsPanel';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Website clicks: the first page of each visit and every link click on kmerhosting.com, stored by
// the site-clicks-ingest function (kmerhosting-supabase). IP addresses are kept 90 days.

const PERIODS = [
  { value: '1', text: 'Last 24 hours' },
  { value: '7', text: 'Last 7 days' },
  { value: '30', text: 'Last 30 days' },
  { value: '90', text: 'Last 90 days' },
];
/** Slices of a circle; the rest is counted together as "Other". */
const SLICES = 7;

type ClickFilters = { from: string; to: string; source?: string; page?: string; country?: string; ip?: string };
type Bucket = { key: string; visits: number; clicks: number; label?: string };
type ClickRow = { kind: 'visit' | 'click'; page: string; label: string; target: string; source: string; ip: string | null; country: string | null; device: string };
type ClickSummary = {
  totals: { visits: number; clicks: number; ips: number; countries: number };
  bySource: Bucket[]; byTarget: Array<{ key: string; label: string; clicks: number }>; byPage: Bucket[]; byCountry: Bucket[]; byDevice: Bucket[];
  byHour: Array<{ key: number; visits: number; clicks: number }>;
  recent: Array<ClickRow & { occurredAt: string }>;
};

const n = (value: unknown) => Number(value || 0).toLocaleString();
const DEVICES: Record<string, string> = { desktop: 'Computer', mobile: 'Phone', tablet: 'Tablet' };
/** "dash.kmerhosting.com/login" reads better than the full address. */
const shortTarget = (target: string) => target.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') || '/';

export function slices(items: Array<{ label: string; value: number }>, limit = SLICES) {
  const sorted = items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= limit) return sorted;
  const rest = sorted.slice(limit).reduce((sum, item) => sum + item.value, 0);
  return [...sorted.slice(0, limit), { label: 'Other', value: rest }];
}

export function ClicksPanel(props: { onError: (message: string) => void }) {
  const [period, setPeriod] = createSignal('7');
  const [source, setSource] = createSignal('');
  const [page, setPage] = createSignal('');
  const [country, setCountry] = createSignal('');
  const [ip, setIp] = createSignal('');
  const [summary, setSummary] = createSignal<ClickSummary | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [exporting, setExporting] = createSignal(false);

  const filters = (): ClickFilters => {
    const to = new Date();
    return {
      from: new Date(to.getTime() - Number(period()) * 86_400_000).toISOString(), to: to.toISOString(),
      source: source() || undefined, page: page().trim() || undefined, country: country().trim().toUpperCase() || undefined, ip: ip().trim() || undefined,
    };
  };
  const load = async () => {
    setLoading(true);
    try {
      setSummary((await dataToolsRequest<{ summary: ClickSummary }>('admin_site_clicks', filters())).summary);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the website clicks.');
    } finally {
      setLoading(false);
    }
  };
  onMount(() => { void load(); });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { rows } = await dataToolsRequest<{ rows: Array<ClickRow & { occurred_at: string }> }>('admin_site_clicks_rows', filters());
      downloadCsv('website-clicks', ['Time (UTC)', 'Type', 'Source', 'Page', 'Link', 'Link text', 'IP', 'Country', 'Device'],
        rows.map((row) => [row.occurred_at, row.kind, row.source, row.page, row.target, row.label, row.ip || '', row.country || '', row.device]));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to export the website clicks.');
    } finally {
      setExporting(false);
    }
  };

  const sourceOptions = () => [{ value: '', text: 'All sources' }, ...[...new Set([...(summary()?.bySource || []).map((item) => item.key), ...(source() ? [source()] : [])])].map((value) => ({ value, text: value }))];
  const hours = (data: ClickSummary) => Array.from({ length: 24 }, (_, hour) => {
    const found = data.byHour.find((item) => item.key === hour);
    return { label: `${String(hour).padStart(2, '0')}:00`, value: (found?.visits || 0) + (found?.clicks || 0) };
  });

  return (
    <>
      <form class="admin-offers__toolbar" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <Select id="clicks-period" size="sm" labelText="Period" value={period()} options={PERIODS} onChange={(event) => setPeriod(event.currentTarget.value)} />
        <Select id="clicks-source" size="sm" labelText="Source" value={source()} options={sourceOptions()} onChange={(event) => setSource(event.currentTarget.value)} />
        <TextInput id="clicks-page" size="sm" labelText="Page" placeholder="/pricing" value={page()} onInput={(event) => setPage(event.currentTarget.value)} />
        <TextInput id="clicks-country" size="sm" labelText="Country (ISO code)" placeholder="CM" maxLength={2} value={country()} onInput={(event) => setCountry(event.currentTarget.value)} />
        <TextInput id="clicks-ip" size="sm" labelText="IP address" placeholder="192.0.2.1" value={ip()} onInput={(event) => setIp(event.currentTarget.value)} />
        <Button type="submit" size="sm" disabled={loading()}>Apply</Button>
        <Refresh part="admin_site_clicks" label="website clicks" onRefresh={load} />
        <Button kind="tertiary" size="sm" disabled={exporting() || !summary()?.recent.length} onClick={() => void exportCsv()}>{exporting() ? 'Exporting...' : 'Export CSV'}</Button>
      </form>
      <Show when={summary()} fallback={<TableSkeleton columns={5} label="Loading website clicks" />}>
        {(data) => (
          <Grid class="home admin-overview">
            <For each={[
              { label: 'Visits', value: n(data().totals.visits), hint: 'In the period' },
              { label: 'Link clicks', value: n(data().totals.clicks), hint: 'In the period' },
              { label: 'IP addresses', value: n(data().totals.ips), hint: 'Distinct' },
              { label: 'Countries', value: n(data().totals.countries), hint: 'Distinct' },
            ]}>
              {(kpi) => (
                <Column sm={2} md={4} lg={4} class="home-cell">
                  <Tile class="home-kpi">
                    <span class="home-kpi__top"><span class="home-kpi__label">{kpi.label}</span></span>
                    <strong class="home-kpi__value">{kpi.value}</strong>
                    <span class="home-kpi__hint">{kpi.hint}</span>
                  </Tile>
                </Column>
              )}
            </For>
            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Where visitors come from and what they click" description="Known robots are left out. Pages in every language are counted together." />
                <div class="home-charts">
                  <div class="home-charts__grid">
                    <CarbonDonutChart title="Source" description="Where the visits come from." centerLabel="Visits" items={slices(data().bySource.map((item) => ({ label: item.key, value: item.visits })))} />
                    <CarbonDonutChart title="Link clicked" description="Where the links lead." centerLabel="Clicks" items={slices(data().byTarget.map((item) => ({ label: shortTarget(item.key), value: item.clicks })))} />
                    <CarbonDonutChart title="Page" description="Visits and clicks by page." centerLabel="Total" items={slices(data().byPage.map((item) => ({ label: item.key, value: item.visits + item.clicks })))} />
                    <CarbonDonutChart title="Country" description="From the IP address." centerLabel="Visits" items={slices(data().byCountry.map((item) => ({ label: countryName(item.key), value: item.visits })))} />
                    <CarbonLineChart wide title="Hour" description="Visits and clicks by hour of the day, Cameroon time." items={hours(data())} />
                  </div>
                </div>
              </Layer>
            </Column>
            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Latest visits and clicks" description="The 200 most recent; export the CSV for all of them." />
                <Show when={data().recent.length} fallback={<p>Nothing recorded for these filters yet.</p>}>
                  <TableContainer>
                    <Table size="sm" aria-label="Latest visits and clicks">
                      <TableHead><TableRow><TableHeader>Time</TableHeader><TableHeader>Source</TableHeader><TableHeader>Page</TableHeader><TableHeader>Link clicked</TableHeader><TableHeader>IP</TableHeader><TableHeader>Country</TableHeader><TableHeader>Device</TableHeader></TableRow></TableHead>
                      <TableBody>
                        <For each={data().recent}>
                          {(row) => (
                            <TableRow>
                              <TableCell>{new Date(row.occurredAt).toLocaleString()}</TableCell>
                              <TableCell>{row.source}</TableCell>
                              <TableCell><code>{row.page}</code></TableCell>
                              <TableCell>{row.kind === 'visit' ? 'Opened the site' : <><strong>{row.label || shortTarget(row.target)}</strong><span class="table-secondary">{shortTarget(row.target)}</span></>}</TableCell>
                              <TableCell><code>{row.ip || ''}</code></TableCell>
                              <TableCell>{countryName(row.country)}</TableCell>
                              <TableCell>{DEVICES[row.device] || row.device}</TableCell>
                            </TableRow>
                          )}
                        </For>
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Show>
              </Layer>
            </Column>
          </Grid>
        )}
      </Show>
    </>
  );
}
