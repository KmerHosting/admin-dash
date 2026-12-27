import { createSignal, For, onMount, Show } from 'solid-js';
import { Button, Column, Grid, InlineNotification, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput, Tile } from '@/carbon';
import { loginAttemptsRows, loginAttemptsSummary, type LoginAttemptFilters, type LoginBucket, type LoginSummary } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { CarbonBarChart, CarbonLineChart } from './CarbonDataVisualization';
import { SectionHeading } from './AdminShell';
import { StatusDot } from './StatusDot';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Login attempts (KmerHosting/kmerhosting-supabase#44): SSH, mail, databases and the LXC panel come
// from the per-host collectors as hourly counters; Dashboard and Admin Console sign-ins one by one.
// Hour of day is Douala time.

const PERIODS = [
  { value: '1', text: 'Last 24 hours' },
  { value: '7', text: 'Last 7 days' },
  { value: '30', text: 'Last 30 days' },
  { value: '90', text: 'Last 90 days' },
];
const RESULTS = [
  { value: '', text: 'All results' },
  { value: 'failure', text: 'Failed' },
  { value: 'success', text: 'Succeeded' },
];

const SERVICE_NAMES: Record<string, string> = {
  ssh: 'SSH', dash: 'Dashboard', 'admin-portal': 'Admin Console', webmail: 'Webmail', 'lxc-panel': 'LXC panel', 'lxc-terminal': 'LXC web terminal',
  mysql: 'MySQL', postgres: 'PostgreSQL', 'mail-ratelimited': 'Mail (rate-limited)',
};

export function serviceName(key: string) {
  if (SERVICE_NAMES[key]) return SERVICE_NAMES[key];
  const mail = /^(imap|pop3|smtp|sieve)-(\d+)$/.exec(key);
  if (mail) return `${mail[1] === 'sieve' ? 'ManageSieve' : mail[1].toUpperCase()} ${mail[2]}`;
  return key;
}

/** Entry path as stored ('' for rows recorded before entry paths existed). */
export function entryName(key: string | null | undefined) {
  return key ? key : 'Not recorded';
}

export function countryName(code: string | null | undefined) {
  if (!code) return 'Unknown';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

const n = (value: unknown) => Number(value || 0).toLocaleString();

export function LoginAttemptsPanel(props: { onError: (message: string) => void }) {
  const [period, setPeriod] = createSignal('7');
  const [host, setHost] = createSignal('');
  const [service, setService] = createSignal('');
  const [result, setResult] = createSignal('');
  const [country, setCountry] = createSignal('');
  const [entry, setEntry] = createSignal('');
  const [summary, setSummary] = createSignal<LoginSummary | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [exporting, setExporting] = createSignal(false);

  const filters = (): LoginAttemptFilters => {
    const to = new Date();
    const from = new Date(to.getTime() - Number(period()) * 86_400_000);
    return { from: from.toISOString(), to: to.toISOString(), host: host() || undefined, service: service() || undefined, result: result() || undefined, country: country().trim().toUpperCase() || undefined, entry: entry() || undefined };
  };

  const load = async () => {
    setLoading(true);
    try {
      setSummary((await loginAttemptsSummary(filters())).summary);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the login attempts.');
    } finally {
      setLoading(false);
    }
  };
  onMount(() => { void load(); });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { rows } = await loginAttemptsRows(filters());
      downloadCsv('login-attempts', ['Hour (UTC)', 'Last seen (UTC)', 'Host', 'Service', 'Entry path', 'Result', 'IP', 'Country', 'Username', 'Attempts'],
        rows.map((row) => [row.hour, row.last_seen, row.host, row.service, row.entry || '', row.result, row.ip, row.country || '', row.username, row.attempts]));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to export the login attempts.');
    } finally {
      setExporting(false);
    }
  };

  const hostOptions = () => [{ value: '', text: 'All hosts' }, ...[...new Set([...(summary()?.hosts || []), 'dash.kmerhosting.com', 'admin.dash.kmerhosting.com'])].sort().map((value) => ({ value, text: value }))];
  const serviceOptions = () => [{ value: '', text: 'All services' }, ...[...new Set(summary()?.services || [])].sort().map((value) => ({ value, text: serviceName(value) }))];
  const entryOptions = () => [{ value: '', text: 'All entry paths' }, ...[...new Set([...(summary()?.entries || []), ...(entry() ? [entry()] : [])])].sort().map((value) => ({ value, text: value }))];
  const hours = () => {
    const byHour = new Map((summary()?.byHourOfDay || []).map((item) => [Number(item.key), item]));
    return Array.from({ length: 24 }, (_, hour) => ({ label: `${String(hour).padStart(2, '0')}:00`, value: Number(byHour.get(hour)?.attempts || 0) }));
  };
  const share = (item: LoginBucket) => (item.attempts ? Math.round((item.failures / item.attempts) * 100) : 0);

  return (
    <>
      <form class="admin-offers__toolbar" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <Select id="login-period" size="sm" labelText="Period" value={period()} options={PERIODS} onChange={(event) => setPeriod(event.currentTarget.value)} />
        <Select id="login-host" size="sm" labelText="Host" value={host()} options={hostOptions()} onChange={(event) => setHost(event.currentTarget.value)} />
        <Select id="login-service" size="sm" labelText="Service" value={service()} options={serviceOptions()} onChange={(event) => setService(event.currentTarget.value)} />
        <Select id="login-entry" size="sm" labelText="Entry path" value={entry()} options={entryOptions()} onChange={(event) => setEntry(event.currentTarget.value)} />
        <Select id="login-result" size="sm" labelText="Result" value={result()} options={RESULTS} onChange={(event) => setResult(event.currentTarget.value)} />
        <TextInput id="login-country" size="sm" labelText="Country (ISO code)" placeholder="CM" maxLength={2} value={country()} onInput={(event) => setCountry(event.currentTarget.value)} />
        <Button type="submit" size="sm" disabled={loading()}>Apply</Button>
        <Refresh part="/admin/security/logins" label="login attempts" onRefresh={load} />
        <Button kind="tertiary" size="sm" disabled={exporting() || !summary()?.totals.attempts} onClick={() => void exportCsv()}>{exporting() ? 'Exporting...' : 'Export CSV'}</Button>
      </form>

      <Show when={summary()} fallback={<TableSkeleton columns={5} label="Loading login attempts" />}>
        {(data) => (
          <Grid class="home admin-overview">
            <For each={[
              { label: 'Attempts', value: n(data().totals.attempts), hint: 'In the period' },
              { label: 'Failed', value: n(data().totals.failures), hint: `${data().totals.attempts ? Math.round((data().totals.failures / data().totals.attempts) * 100) : 0}% of attempts` },
              { label: 'Succeeded', value: n(data().totals.successes), hint: 'Signed in' },
              { label: 'Distinct IPs', value: n(data().totals.distinctIps), hint: `${n(data().totals.countries)} countries` },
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

            <Show when={Number(data().olderDaily?.attempts || 0) > 0}>
              <Column sm={4} md={8} lg={16} class="home-cell">
                <InlineNotification kind="info" lowContrast hideCloseButton title="Older than 90 days" subtitle={`${n(data().olderDaily.attempts)} more attempts (${n(data().olderDaily.failures)} failed) are kept as daily totals only and are not in the charts below.`} />
              </Column>
            </Show>

            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="When and where" description="Attempts per day, per hour of the day (Douala time), per service and per host." />
                <div class="home-charts">
                  <div class="home-charts__grid">
                    <CarbonLineChart wide title="Attempts per day" description="All results in the period." items={data().byDay.map((item) => ({ label: String(item.key), value: item.attempts }))} />
                    <CarbonBarChart title="Hour of the day" description="Douala time (UTC+1)." items={hours()} />
                    <CarbonBarChart title="By service" description="SSH, mail ports, databases, panels." items={data().byService.map((item) => ({ label: serviceName(String(item.key)), value: item.attempts }))} />
                    <CarbonBarChart title="By entry path" description="Port and protocol, or method and page." items={(data().byEntry || []).slice(0, 12).map((item) => ({ label: entryName(String(item.key)), value: item.attempts }))} />
                    <CarbonBarChart title="By host" description="Servers and portals." items={data().byHost.map((item) => ({ label: String(item.key), value: item.attempts }))} />
                    <CarbonBarChart title="Top countries" description="From DB-IP Lite or Cloudflare." items={data().byCountry.slice(0, 10).map((item) => ({ label: countryName(String(item.key)), value: item.attempts }))} />
                  </div>
                </div>
              </Layer>
            </Column>

            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="By entry path" description="By which port, protocol or page the attempts came in. Click one to filter." />
                <TableContainer>
                  <Table size="sm" aria-label="Login attempts by entry path">
                    <TableHead><TableRow><TableHeader>Entry path</TableHeader><TableHeader>Attempts</TableHeader><TableHeader>Failed</TableHeader><TableHeader>IPs</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().byEntry || []}>
                        {(item) => (
                          <TableRow>
                            <TableCell>
                              <Show when={item.key} fallback={entryName('')}>
                                <button type="button" class="cds--link" onClick={() => { setEntry(String(item.key)); void load(); }}><code>{String(item.key)}</code></button>
                              </Show>
                            </TableCell>
                            <TableCell>{n(item.attempts)}</TableCell>
                            <TableCell>{share(item)}%</TableCell>
                            <TableCell>{n(item.ips)}</TableCell>
                          </TableRow>
                        )}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Layer>
            </Column>

            <Column sm={4} md={8} lg={8} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="By country" description="Attempts, failed share and distinct IPs." />
                <TableContainer>
                  <Table size="sm" aria-label="Login attempts by country">
                    <TableHead><TableRow><TableHeader>Country</TableHeader><TableHeader>Attempts</TableHeader><TableHeader>Failed</TableHeader><TableHeader>IPs</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().byCountry}>
                        {(item) => (
                          <TableRow>
                            <TableCell><button type="button" class="cds--link" onClick={() => { setCountry(String(item.key)); void load(); }}>{countryName(String(item.key))}</button></TableCell>
                            <TableCell>{n(item.attempts)}</TableCell>
                            <TableCell>{share(item)}%</TableCell>
                            <TableCell>{n(item.ips)}</TableCell>
                          </TableRow>
                        )}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Layer>
            </Column>

            <Column sm={4} md={8} lg={8} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Top usernames" description="Accounts tried most often." />
                <TableContainer>
                  <Table size="sm" aria-label="Top usernames tried">
                    <TableHead><TableRow><TableHeader>Username</TableHeader><TableHeader>Attempts</TableHeader><TableHeader>Failed</TableHeader><TableHeader>IPs</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().topUsernames}>
                        {(item) => (
                          <TableRow>
                            <TableCell><strong>{String(item.key)}</strong></TableCell>
                            <TableCell>{n(item.attempts)}</TableCell>
                            <TableCell>{share(item)}%</TableCell>
                            <TableCell>{n(item.ips)}</TableCell>
                          </TableRow>
                        )}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Layer>
            </Column>

            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Top IP addresses" description="The 25 addresses with the most attempts." />
                <TableContainer>
                  <Table size="sm" aria-label="Top IP addresses">
                    <TableHead><TableRow><TableHeader>IP</TableHeader><TableHeader>Country</TableHeader><TableHeader>Services</TableHeader><TableHeader>Entry path</TableHeader><TableHeader>Attempts</TableHeader><TableHeader>State</TableHeader><TableHeader>Last seen</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().topIps}>
                        {(item) => (
                          <TableRow>
                            <TableCell><code>{String(item.key)}</code></TableCell>
                            <TableCell>{countryName(item.country)}</TableCell>
                            <TableCell>{String(item.services || '').split(', ').map(serviceName).join(', ')}</TableCell>
                            <TableCell>{item.entries || entryName('')}</TableCell>
                            <TableCell>{n(item.attempts)}</TableCell>
                            <TableCell>
                              <StatusDot status={item.failures === item.attempts ? 'failed only' : item.failures ? 'some failed' : 'succeeded'} tone={item.failures === item.attempts ? 'error' : item.failures ? 'warning' : 'success'} />
                            </TableCell>
                            <TableCell>{item.lastSeen ? new Date(item.lastSeen).toLocaleString() : ''}</TableCell>
                          </TableRow>
                        )}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Layer>
            </Column>
          </Grid>
        )}
      </Show>
    </>
  );
}
