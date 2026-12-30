import { batch, createSignal, For, Show } from 'solid-js';
import { Button, Column, Grid, InlineNotification, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tile } from '@/carbon';
import { loginAttemptsRows, loginAttemptsSummary, type LoginAttemptFilters, type LoginBucket, type LoginSummary } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { createPeriod, MAX_REPORT, timePoints } from '@/lib/period';
import { CarbonBarChart, CarbonLineChart } from './CarbonDataVisualization';
import { SectionHeading } from './AdminShell';
import { StatusDot } from './StatusDot';
import { createParts, EmptyList, ListBar, TextFilter, ZoneRefresh, ZoneRows } from './ListBar';

// Login attempts (KmerHosting/kmerhosting-supabase#44): SSH, mail, databases and the LXC panel come
// from the per-host collectors as hourly counters; Dashboard and Admin Console sign-ins one by one.
// Hour of day is Douala time.

const PAGE = '/admin/security/logins';
const DAY = 1440;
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
  const period = createPeriod('logins', { anyTime: false, max: MAX_REPORT });
  const [host, setHost] = createSignal('');
  const [service, setService] = createSignal('');
  const [result, setResult] = createSignal('');
  const [country, setCountry] = createSignal('');
  const [entry, setEntry] = createSignal('');
  const [exporting, setExporting] = createSignal(false);

  const chosen = () => ({ host: host() || undefined, service: service() || undefined, result: result() || undefined, country: country().toUpperCase() || undefined, entry: entry() || undefined });
  const filters = (): LoginAttemptFilters => ({ ...period.range() as { from: string; to: string }, ...chosen() });
  const parts = createParts<LoginSummary>({
    read: async (part) => (await loginAttemptsSummary({ ...filters(), ...(part ? { part } : {}) })).summary,
    when: () => JSON.stringify([period.value(), chosen()]), onError: props.onError, message: 'Unable to load the login attempts.',
  });
  const summary = parts.data;
  const filtered = () => Boolean(host() || service() || result() || country() || entry());
  const clear = () => batch(() => { setHost(''); setService(''); setResult(''); setCountry(''); setEntry(''); });
  /** The refresh button of one zone. */
  const again = (zone: string, label: string) => <ZoneRefresh page={PAGE} zone={zone} label={label} parts={parts} />;
  const short = () => period.value() <= 3 * DAY;
  const over = (data: LoginSummary) => short()
    ? timePoints(data.byTime ?? [], period.value(), 60).map(({ label, row }) => ({ label, value: Number(row?.attempts || 0) }))
    : data.byDay.map((item) => ({ label: String(item.key), value: item.attempts }));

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

  const hostOptions = () => [{ value: '', text: 'All hosts' }, ...[...new Set([...(summary()?.hosts || []), ...(host() ? [host()] : []), 'dash.kmerhosting.com', 'admin.dash.kmerhosting.com'])].sort().map((value) => ({ value, text: value }))];
  const serviceOptions = () => [{ value: '', text: 'All services' }, ...[...new Set([...(summary()?.services || []), ...(service() ? [service()] : [])])].sort().map((value) => ({ value, text: serviceName(value) }))];
  const entryOptions = () => [{ value: '', text: 'All entry paths' }, ...[...new Set([...(summary()?.entries || []), ...(entry() ? [entry()] : [])])].sort().map((value) => ({ value, text: value }))];
  const hours = () => {
    const byHour = new Map((summary()?.byHourOfDay || []).map((item) => [Number(item.key), item]));
    return Array.from({ length: 24 }, (_, hour) => ({ label: `${String(hour).padStart(2, '0')}:00`, value: Number(byHour.get(hour)?.attempts || 0) }));
  };
  const share = (item: LoginBucket) => (item.attempts ? Math.round((item.failures / item.attempts) * 100) : 0);

  return (
    <>
      <ListBar id="login" part={PAGE} label="login attempts" period={period} onRefresh={parts.load}
        tools={<Button kind="ghost" size="sm" disabled={exporting() || !summary()?.totals.attempts} onClick={() => void exportCsv()}>{exporting() ? 'Exporting...' : 'Export CSV'}</Button>}>
        <Select id="login-host" size="sm" labelText="Host" hideLabel value={host()} options={hostOptions()} onChange={(event) => setHost(event.currentTarget.value)} />
        <Select id="login-service" size="sm" labelText="Service" hideLabel value={service()} options={serviceOptions()} onChange={(event) => setService(event.currentTarget.value)} />
        <Select id="login-entry" size="sm" labelText="Entry path" hideLabel value={entry()} options={entryOptions()} onChange={(event) => setEntry(event.currentTarget.value)} />
        <Select id="login-result" size="sm" labelText="Result" hideLabel value={result()} options={RESULTS} onChange={(event) => setResult(event.currentTarget.value)} />
        <TextFilter id="login-country" label="Country code" maxLength={2} short value={country()} onApply={setCountry} />
        <Show when={filtered()}><Button kind="ghost" size="sm" onClick={clear}>Clear the filters</Button></Show>
      </ListBar>

      <ZoneRows zone={parts} columns={5} label="login attempts" empty={!summary()?.totals.attempts && !Number(summary()?.olderDaily?.attempts || 0)}
        emptyList={<EmptyList label="login attempts" period={period} list={{ active: filtered, clear, total: () => (filtered() ? 1 : 0) }} />}>
        <Show when={summary()}>
        {(data) => (
          <Grid class="home admin-overview">
            <Column sm={4} md={8} lg={16} class="home-cell"><div class="zone-head"><span class="admin-muted">Figures</span>{again('totals+olderDaily', 'the figures')}</div></Column>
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
                <SectionHeading title="When and where" description="Attempts over the period, per hour of the day (Douala time), per service and per host." />
                <div class="home-charts">
                  <div class="home-charts__grid">
                    <CarbonLineChart wide title={short() ? 'Attempts per hour' : 'Attempts per day'} description="All results in the period." items={over(data())} action={again(short() ? 'byTime' : 'byDay', 'the attempts chart')} />
                    <CarbonBarChart title="Hour of the day" description="Douala time (UTC+1)." items={hours()} action={again('byHourOfDay', 'the hours of the day')} />
                    <CarbonBarChart title="By service" description="SSH, mail ports, databases, panels." action={again('byService', 'the services')} items={data().byService.map((item) => ({ label: serviceName(String(item.key)), value: item.attempts }))} />
                    <CarbonBarChart title="By entry path" description="Port and protocol, or method and page." action={again('byEntry', 'the entry paths')} items={(data().byEntry || []).slice(0, 12).map((item) => ({ label: entryName(String(item.key)), value: item.attempts }))} />
                    <CarbonBarChart title="By host" description="Servers and portals." action={again('byHost', 'the hosts')} items={data().byHost.map((item) => ({ label: String(item.key), value: item.attempts }))} />
                    <CarbonBarChart title="Top countries" description="From DB-IP Lite or Cloudflare." action={again('byCountry', 'the countries')} items={data().byCountry.slice(0, 10).map((item) => ({ label: countryName(String(item.key)), value: item.attempts }))} />
                  </div>
                </div>
              </Layer>
            </Column>

            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="By entry path" description="By which port, protocol or page the attempts came in. Click one to filter." action={again('byEntry', 'the entry paths')} />
                <TableContainer>
                  <Table size="sm" aria-label="Login attempts by entry path">
                    <TableHead><TableRow><TableHeader>Entry path</TableHeader><TableHeader>Attempts</TableHeader><TableHeader>Failed</TableHeader><TableHeader>IPs</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().byEntry || []}>
                        {(item) => (
                          <TableRow>
                            <TableCell>
                              <Show when={item.key} fallback={entryName('')}>
                                <button type="button" class="cds--link" onClick={() => setEntry(String(item.key))}><code>{String(item.key)}</code></button>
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
                <SectionHeading title="By country" description="Attempts, failed share and distinct IPs. Click one to filter." action={again('byCountry', 'the countries')} />
                <TableContainer>
                  <Table size="sm" aria-label="Login attempts by country">
                    <TableHead><TableRow><TableHeader>Country</TableHeader><TableHeader>Attempts</TableHeader><TableHeader>Failed</TableHeader><TableHeader>IPs</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().byCountry}>
                        {(item) => (
                          <TableRow>
                            <TableCell><button type="button" class="cds--link" onClick={() => setCountry(String(item.key))}>{countryName(String(item.key))}</button></TableCell>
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
                <SectionHeading title="Top usernames" description="Accounts tried most often." action={again('topUsernames', 'the usernames')} />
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
                <SectionHeading title="Top IP addresses" description="The 25 addresses with the most attempts." action={again('topIps', 'the IP addresses')} />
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
      </ZoneRows>
    </>
  );
}
