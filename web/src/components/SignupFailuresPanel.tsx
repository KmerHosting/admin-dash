import { batch, createSignal, For, Show } from 'solid-js';
import { Button, Column, Grid, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tile } from '@/carbon';
import { signupFailuresRows, signupFailuresSummary, type SignupFailureFilters, type SignupFailureSummary } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { createPeriod, MAX_REPORT } from '@/lib/period';
import { CarbonBarChart } from './CarbonDataVisualization';
import { SectionHeading } from './AdminShell';
import { countryName } from './LoginAttemptsPanel';
import { StatusDot } from './StatusDot';
import { createListFilter, createParts, EmptyList, ListBar, TextFilter, ZoneRefresh, ZoneRows } from './ListBar';
import { utcDateTime } from '@/lib/utc';

// Failed sign-ups (KmerHosting/kmerhosting-supabase#44): addresses refused by the Auth hook
// (blocked domain, invalid) and sign-up errors reported by the Dashboard (rate limit, captcha, other).

const PAGE = '/admin/security/signups';

const REASONS: Record<string, string> = {
  disposable: 'Blocked domain', invalid: 'Invalid address', captcha_failed: 'Captcha failed',
  over_request_rate_limit: 'Rate limited', over_email_send_rate_limit: 'Email rate limited', user_already_exists: 'Already registered',
  weak_password: 'Weak password', email_address_invalid: 'Address refused by Auth', signup_disabled: 'Sign-up disabled',
};

export function reasonName(key: string) {
  return REASONS[key] || key.replaceAll('_', ' ');
}

const n = (value: unknown) => Number(value || 0).toLocaleString();

export function SignupFailuresPanel(props: { onError: (message: string) => void }) {
  const period = createPeriod('signups', { anyTime: false, max: MAX_REPORT });
  const [reason, setReason] = createSignal('');
  const [country, setCountry] = createSignal('');
  const [domain, setDomain] = createSignal('');
  const [entry, setEntry] = createSignal('');
  const [exporting, setExporting] = createSignal(false);

  const chosen = () => ({ reason: reason() || undefined, country: country().toUpperCase() || undefined, domain: domain().toLowerCase() || undefined, entry: entry() || undefined });
  const filters = (): SignupFailureFilters => ({ ...period.range() as { from: string; to: string }, ...chosen() });
  const parts = createParts<SignupFailureSummary>({
    read: async (part) => (await signupFailuresSummary({ ...filters(), ...(part ? { part } : {}) })).summary,
    when: () => JSON.stringify([period.value(), chosen()]), onError: props.onError, message: 'Unable to load the failed sign-ups.',
  });
  const summary = parts.data;
  const filtered = () => Boolean(reason() || country() || domain() || entry());
  const clear = () => batch(() => { setReason(''); setCountry(''); setDomain(''); setEntry(''); });
  /** The refresh button of one zone. */
  const again = (zone: string, label: string) => <ZoneRefresh page={PAGE} zone={zone} label={label} parts={parts} />;
  const recent = createListFilter(() => summary()?.recent ?? [], {
    text: (row) => [row.email, reasonName(row.reason), row.entry, row.ip, countryName(row.country)].filter(Boolean).join(' '),
    facets: [{ id: 'source', all: 'All sources', value: (row) => row.source, text: (value) => (value === 'auth_hook' ? 'Auth hook' : 'Dashboard') }],
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { rows } = await signupFailuresRows(filters());
      downloadCsv('failed-signups', ['Time (UTC)', 'Email', 'Domain', 'Reason', 'Source', 'Entry path', 'IP', 'Country', 'User agent'],
        rows.map((row) => [row.occurred_at, row.email, row.domain, row.reason, row.source, row.entry || '', row.ip || '', row.country || '', row.user_agent || '']));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to export the failed sign-ups.');
    } finally {
      setExporting(false);
    }
  };

  const entryOptions = () => [{ value: '', text: 'All entry paths' }, ...[...new Set([...(summary()?.byEntry || []).map((item) => item.key).filter(Boolean), ...(entry() ? [entry()] : [])])].sort().map((value) => ({ value, text: value }))];
  const reasonOptions = () => [{ value: '', text: 'All reasons' }, ...[...new Set([...(summary()?.byReason || []).map((item) => item.key), 'disposable', 'invalid', ...(reason() ? [reason()] : [])])].map((value) => ({ value, text: reasonName(value) }))];

  return (
    <>
      <ListBar id="signup" part={PAGE} label="failed sign-ups" period={period} onRefresh={parts.load}
        tools={<Button kind="ghost" size="sm" disabled={exporting() || !summary()?.totals.attempts} onClick={() => void exportCsv()}>{exporting() ? 'Exporting...' : 'Export CSV'}</Button>}>
        <Select id="signup-reason" size="sm" labelText="Reason" hideLabel value={reason()} options={reasonOptions()} onChange={(event) => setReason(event.currentTarget.value)} />
        <Select id="signup-entry" size="sm" labelText="Entry path" hideLabel value={entry()} options={entryOptions()} onChange={(event) => setEntry(event.currentTarget.value)} />
        <TextFilter id="signup-domain" label="Email domain" value={domain()} onApply={setDomain} />
        <TextFilter id="signup-country" label="Country code" maxLength={2} short value={country()} onApply={setCountry} />
        <Show when={filtered()}><Button kind="ghost" size="sm" onClick={clear}>Clear the filters</Button></Show>
      </ListBar>
      <ZoneRows zone={parts} columns={5} label="failed sign-ups" empty={!summary()?.totals.attempts}
        emptyList={<EmptyList label="failed sign-ups" good period={period} list={{ active: filtered, clear, total: () => (filtered() ? 1 : 0) }} />}>
        <Show when={summary()}>
        {(data) => (
          <Grid class="home admin-overview">
            <Column sm={4} md={8} lg={16} class="home-cell"><div class="zone-head"><span class="admin-muted">Figures</span>{again('totals', 'the figures')}</div></Column>
            <For each={[
              { label: 'Failed sign-ups', value: n(data().totals.attempts), hint: 'In the period' },
              { label: 'Email addresses', value: n(data().totals.emails), hint: 'Distinct' },
              { label: 'Domains', value: n(data().totals.domains), hint: 'Distinct' },
              { label: 'IP addresses', value: n(data().totals.ips), hint: 'Distinct, when known' },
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
                <SectionHeading title="Why and from where" description="Counts by reason, email domain and country." />
                <div class="home-charts">
                  <div class="home-charts__grid">
                    <CarbonBarChart title="By reason" description="Auth hook and Dashboard errors." action={again('byReason', 'the reasons')} items={data().byReason.map((item) => ({ label: reasonName(item.key), value: item.attempts }))} />
                    <CarbonBarChart title="By entry path" description="Provider and page of the sign-up." action={again('byEntry', 'the entry paths')} items={(data().byEntry || []).map((item) => ({ label: item.key || 'Not recorded', value: item.attempts }))} />
                    <CarbonBarChart title="Top domains" description="Email domains tried." action={again('byDomain', 'the domains')} items={data().byDomain.slice(0, 10).map((item) => ({ label: item.key, value: item.attempts }))} />
                    <CarbonBarChart title="Top countries" description="Known for Dashboard reports." action={again('byCountry', 'the countries')} items={data().byCountry.slice(0, 10).map((item) => ({ label: countryName(item.key), value: item.attempts }))} />
                  </div>
                </div>
              </Layer>
            </Column>
            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Latest failed sign-ups" description="The 200 most recent; export the CSV for all of them." />
                <ListBar id="signup-recent" part={`${PAGE}#recent`} label="the latest failed sign-ups" list={recent} search="Email, IP or entry path" onRefresh={() => parts.reload('recent')} />
                <TableContainer>
                  <Table size="sm" aria-label="Latest failed sign-ups">
                    <TableHead><TableRow><TableHeader>Time</TableHeader><TableHeader>Email</TableHeader><TableHeader>Reason</TableHeader><TableHeader>Source</TableHeader><TableHeader>Entry path</TableHeader><TableHeader>IP</TableHeader><TableHeader>Country</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={recent.rows()} fallback={<TableRow><TableCell colSpan={7}>No failed sign-up matches.</TableCell></TableRow>}>
                        {(row) => (
                          <TableRow>
                            <TableCell>{utcDateTime(row.occurredAt)}</TableCell>
                            <TableCell><strong>{row.email}</strong></TableCell>
                            <TableCell><StatusDot status={reasonName(row.reason)} tone={row.reason === 'disposable' || row.reason === 'invalid' ? 'error' : 'warning'} /></TableCell>
                            <TableCell>{row.source === 'auth_hook' ? 'Auth hook' : 'Dashboard'}</TableCell>
                            <TableCell>{row.entry ? <code>{row.entry}</code> : 'Not recorded'}</TableCell>
                            <TableCell><code>{row.ip || ''}</code></TableCell>
                            <TableCell>{countryName(row.country)}</TableCell>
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
