import { createSignal, For, onMount, Show } from 'solid-js';
import { Button, Column, Grid, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput, Tile } from '@/carbon';
import { signupFailuresRows, signupFailuresSummary, type SignupFailureFilters, type SignupFailureSummary } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { CarbonBarChart } from './CarbonDataVisualization';
import { SectionHeading } from './AdminShell';
import { countryName } from './LoginAttemptsPanel';
import { StatusDot } from './StatusDot';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Failed sign-ups (KmerHosting/kmerhosting-supabase#44): addresses refused by the Auth hook
// (blocked domain, invalid) and sign-up errors reported by the Dashboard (rate limit, captcha, other).

const PERIODS = [
  { value: '1', text: 'Last 24 hours' },
  { value: '7', text: 'Last 7 days' },
  { value: '30', text: 'Last 30 days' },
  { value: '90', text: 'Last 90 days' },
];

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
  const [period, setPeriod] = createSignal('7');
  const [reason, setReason] = createSignal('');
  const [country, setCountry] = createSignal('');
  const [domain, setDomain] = createSignal('');
  const [entry, setEntry] = createSignal('');
  const [summary, setSummary] = createSignal<SignupFailureSummary | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [exporting, setExporting] = createSignal(false);

  const filters = (): SignupFailureFilters => {
    const to = new Date();
    return {
      from: new Date(to.getTime() - Number(period()) * 86_400_000).toISOString(), to: to.toISOString(),
      reason: reason() || undefined, country: country().trim().toUpperCase() || undefined, domain: domain().trim().toLowerCase() || undefined, entry: entry() || undefined,
    };
  };
  const load = async () => {
    setLoading(true);
    try {
      setSummary((await signupFailuresSummary(filters())).summary);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the failed sign-ups.');
    } finally {
      setLoading(false);
    }
  };
  onMount(() => { void load(); });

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
  const reasonOptions = () => [{ value: '', text: 'All reasons' }, ...[...new Set([...(summary()?.byReason || []).map((item) => item.key), 'disposable', 'invalid'])].map((value) => ({ value, text: reasonName(value) }))];

  return (
    <>
      <form class="admin-offers__toolbar" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <Select id="signup-period" size="sm" labelText="Period" value={period()} options={PERIODS} onChange={(event) => setPeriod(event.currentTarget.value)} />
        <Select id="signup-reason" size="sm" labelText="Reason" value={reason()} options={reasonOptions()} onChange={(event) => setReason(event.currentTarget.value)} />
        <Select id="signup-entry" size="sm" labelText="Entry path" value={entry()} options={entryOptions()} onChange={(event) => setEntry(event.currentTarget.value)} />
        <TextInput id="signup-domain" size="sm" labelText="Domain" placeholder="example.com" value={domain()} onInput={(event) => setDomain(event.currentTarget.value)} />
        <TextInput id="signup-country" size="sm" labelText="Country (ISO code)" placeholder="CM" maxLength={2} value={country()} onInput={(event) => setCountry(event.currentTarget.value)} />
        <Button type="submit" size="sm" disabled={loading()}>Apply</Button>
        <Refresh part="/admin/security/signups" label="failed sign-ups" onRefresh={load} />
        <Button kind="tertiary" size="sm" disabled={exporting() || !summary()?.totals.attempts} onClick={() => void exportCsv()}>{exporting() ? 'Exporting...' : 'Export CSV'}</Button>
      </form>
      <Show when={summary()} fallback={<TableSkeleton columns={5} label="Loading failed sign-ups" />}>
        {(data) => (
          <Grid class="home admin-overview">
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
                    <CarbonBarChart title="By reason" description="Auth hook and Dashboard errors." items={data().byReason.map((item) => ({ label: reasonName(item.key), value: item.attempts }))} />
                    <CarbonBarChart title="By entry path" description="Provider and page of the sign-up." items={(data().byEntry || []).map((item) => ({ label: item.key || 'Not recorded', value: item.attempts }))} />
                    <CarbonBarChart title="Top domains" description="Email domains tried." items={data().byDomain.slice(0, 10).map((item) => ({ label: item.key, value: item.attempts }))} />
                    <CarbonBarChart title="Top countries" description="Known for Dashboard reports." items={data().byCountry.slice(0, 10).map((item) => ({ label: countryName(item.key), value: item.attempts }))} />
                  </div>
                </div>
              </Layer>
            </Column>
            <Column sm={4} md={8} lg={16} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Latest failed sign-ups" description="The 200 most recent; export the CSV for all of them." />
                <TableContainer>
                  <Table size="sm" aria-label="Latest failed sign-ups">
                    <TableHead><TableRow><TableHeader>Time</TableHeader><TableHeader>Email</TableHeader><TableHeader>Reason</TableHeader><TableHeader>Source</TableHeader><TableHeader>Entry path</TableHeader><TableHeader>IP</TableHeader><TableHeader>Country</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={data().recent}>
                        {(row) => (
                          <TableRow>
                            <TableCell>{new Date(row.occurredAt).toLocaleString()}</TableCell>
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
    </>
  );
}
