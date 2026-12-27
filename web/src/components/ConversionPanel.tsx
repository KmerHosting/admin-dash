import { createSignal, For, onMount, Show } from 'solid-js';
import { Column, Grid, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tile } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { mergePlans, periodStart, share, shareText, STEPS, type Conversion, type Side } from '@/lib/conversion';
import { SectionHeading } from './AdminShell';
import { CardsSkeleton, TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// From sign-up to paid orders for one audience against all other customers. Counted by the database
// (dashboard_admin_conversion) when the page is opened or a choice changes, never by a timer.

const AUDIENCES = [
  { value: 'chinese', text: 'Chinese users (language or country)' },
  { value: 'chinese-language', text: 'Chinese users, by account language' },
  { value: 'chinese-country', text: 'Chinese users, by country' },
  { value: 'language', text: 'Another language' },
  { value: 'country', text: 'Another country' },
];
const DEFINITIONS: Record<string, string> = {
  chinese: 'Account language Simplified or Traditional Chinese, or country China, Hong Kong, Macau or Taiwan.',
  'chinese-language': 'Account language Simplified or Traditional Chinese, in any country.',
  'chinese-country': 'Country China, Hong Kong, Macau or Taiwan, or their phone code when no country is given.',
  language: 'Accounts in the chosen language.',
  country: 'Accounts with the chosen country.',
};
/** Before this day payments were made on the old platforms and are not in the credit ledger. */
const RECORDED_SINCE = '2026-08-15T00:00:00.000Z';
const PERIODS = [
  { value: 'recorded', text: 'Since August 15, 2026' },
  { value: '90', text: 'Last 90 days' },
  { value: '30', text: 'Last 30 days' },
  { value: '7', text: 'Last 7 days' },
];

const n = (value: number) => value.toLocaleString('en-US');
const usd = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
const days = (value: number | null) => (value === null ? 'None yet' : value < 1 ? 'Same day' : `${value} ${value === 1 ? 'day' : 'days'}`);
const monthName = (month: string) => new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const languageName = (code: string) => {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; }
};

function Bar(props: { value: number; signups: number; other?: boolean }) {
  const width = () => { const percent = share(props.value, props.signups) ?? 0; return props.value ? Math.max(percent, 0.6) : 0; };
  return (
    <svg class={props.other ? 'admin-funnel__bar admin-funnel__bar--other' : 'admin-funnel__bar'} viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
      <rect class="admin-funnel__track" width="100" height="1" /><rect class="admin-funnel__fill" width={width()} height="1" />
    </svg>
  );
}

export function ConversionPanel(props: { onError: (message: string) => void }) {
  const [audience, setAudience] = createSignal('chinese');
  const [value, setValue] = createSignal('');
  const [period, setPeriod] = createSignal('recorded');
  const [data, setData] = createSignal<Conversion | null>(null);
  let latest = 0;

  const needsValue = () => audience() === 'language' || audience() === 'country';
  const load = async () => {
    if (needsValue() && !value()) return;
    const id = ++latest;
    try {
      const { conversion } = await dataToolsRequest<{ conversion: Conversion }>('admin_conversion', {
        audience: audience(), value: needsValue() ? value() : undefined, from: period() === 'recorded' ? RECORDED_SINCE : periodStart(Number(period())),
      });
      if (id === latest) setData(conversion);
    } catch (error) {
      if (id === latest) props.onError(error instanceof Error ? error.message : 'Unable to load the conversion figures.');
    }
  };
  onMount(() => { void load(); });

  const values = () => (audience() === 'language'
    ? (data()?.languages ?? []).filter((item) => !item.key.startsWith('zh')).map((item) => ({ value: item.key, text: `${languageName(item.key)} (${n(item.n)})` }))
    : (data()?.countries ?? []).map((item) => ({ value: item.key, text: `${item.key} (${n(item.n)})` })));
  const chooseAudience = (next: string) => {
    setAudience(next);
    if (needsValue()) setValue(values()[0]?.value ?? '');
    void load();
  };
  const name = () => (audience() === 'language' ? languageName(value()) : audience() === 'country' ? value() : 'Chinese users');
  const compared = (side: Side, label: string) => `${label}: ${shareText(side.paid, side.signups) || 'no sign-ups'}`;

  return (
    <>
      <div class="admin-data-toolbar">
        <Select id="conversion-audience" size="sm" labelText="Audience" value={audience()} options={AUDIENCES} onChange={(event) => chooseAudience(event.currentTarget.value)} />
        <Show when={needsValue()}>
          <Select id="conversion-value" size="sm" labelText={audience() === 'language' ? 'Language' : 'Country'} value={value()} options={values()} onChange={(event) => { setValue(event.currentTarget.value); void load(); }} />
        </Show>
        <Select id="conversion-period" size="sm" labelText="Sign-ups" value={period()} options={PERIODS} onChange={(event) => { setPeriod(event.currentTarget.value); void load(); }} />
        <Refresh part="admin_conversion" label="conversion" onRefresh={load} />
      </div>
      <p class="admin-funnel__note">{DEFINITIONS[audience()]} Compared with all other customers.</p>
      <Show when={data()} fallback={<><CardsSkeleton count={4} lines={1} label="Loading conversion" /><TableSkeleton columns={3} rows={7} label="Loading the steps" /></>}>
        {(current) => {
          const a = () => current().audience;
          const o = () => current().others;
          return (
            <Grid class="home admin-overview">
              <For each={[
                { label: 'Became paying customers', value: () => shareText(a().paid, a().signups) || 'No sign-ups', hint: () => compared(o(), 'Others') },
                { label: 'Paying customers', value: () => n(a().paid), hint: () => `Others: ${n(o().paid)}` },
                { label: 'Money received', value: () => usd(a().usd), hint: () => `Others: ${usd(o().usd)}` },
                { label: 'Median time to first payment', value: () => days(a().medianDays), hint: () => `Others: ${days(o().medianDays).toLowerCase()}` },
              ]}>
                {(kpi) => (
                  <Column sm={2} md={4} lg={4} class="home-cell">
                    <Tile class="home-kpi">
                      <span class="home-kpi__top"><span class="home-kpi__label">{kpi.label}</span></span>
                      <strong class="home-kpi__value">{kpi.value()}</strong>
                      <span class="home-kpi__hint">{kpi.hint()}</span>
                    </Tile>
                  </Column>
                )}
              </For>
              <Column sm={4} md={8} lg={16} class="home-cell">
                <Layer withBackground class="dash-section home-panel">
                  <SectionHeading title="From sign-up to paid orders" description="Shares are of the sign-ups of each group." />
                  <div class="admin-funnel" role="table" aria-label="Steps from sign-up to paid orders">
                    <div class="admin-funnel__row admin-funnel__row--head" role="row"><span role="columnheader">Step</span><span role="columnheader">{name()}</span><span role="columnheader">All other customers</span></div>
                    <For each={STEPS}>
                      {(step) => (
                        <div class="admin-funnel__row" role="row">
                          <div role="rowheader"><strong>{step.label}</strong><Show when={step.hint}><span class="table-secondary">{step.hint}</span></Show></div>
                          <For each={[{ side: a, other: false }, { side: o, other: true }]}>
                            {(group) => (
                              <div role="cell">
                                <span class="admin-funnel__figures"><strong>{n(group.side()[step.key])}</strong><span>{shareText(group.side()[step.key], group.side().signups)}</span></span>
                                <Bar value={group.side()[step.key]} signups={group.side().signups} other={group.other} />
                              </div>
                            )}
                          </For>
                        </div>
                      )}
                    </For>
                  </div>
                </Layer>
              </Column>
              <Column sm={4} md={8} lg={16} class="home-cell">
                <Layer withBackground class="dash-section home-panel">
                  <SectionHeading title="By sign-up month" description="What the people who signed up that month did since." />
                  <Show when={current().months.length} fallback={<p>No sign-ups in this period.</p>}>
                    <TableContainer>
                      <Table size="sm" aria-label="Conversion by sign-up month">
                        <TableHead><TableRow><TableHeader>Month</TableHeader><TableHeader>{name()}</TableHeader><TableHeader>Paid</TableHeader><TableHeader>Received</TableHeader><TableHeader>Others</TableHeader><TableHeader>Paid</TableHeader><TableHeader>Received</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={current().months}>
                            {(row) => (
                              <TableRow>
                                <TableCell>{monthName(row.month)}</TableCell>
                                <TableCell>{n(row.signups)}</TableCell><TableCell>{n(row.paid)}</TableCell><TableCell>{usd(row.usd)}</TableCell>
                                <TableCell>{n(row.otherSignups)}</TableCell><TableCell>{n(row.otherPaid)}</TableCell><TableCell>{usd(row.otherUsd)}</TableCell>
                              </TableRow>
                            )}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                </Layer>
              </Column>
              <Column sm={4} md={8} lg={16} class="home-cell">
                <Layer withBackground class="dash-section home-panel">
                  <SectionHeading title="By plan bought" description="Orders and renewals paid with real money." />
                  <Show when={a().plans.length + o().plans.length} fallback={<p>No paid order in this period.</p>}>
                    <TableContainer>
                      <Table size="sm" aria-label="Paid orders by plan">
                        <TableHead><TableRow><TableHeader>Plan</TableHeader><TableHeader>{name()}</TableHeader><TableHeader>Spent</TableHeader><TableHeader>Others</TableHeader><TableHeader>Spent</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={mergePlans(a().plans, o().plans)}>
                            {(row) => (
                              <TableRow>
                                <TableCell>{row.plan}</TableCell>
                                <TableCell>{n(row.audience.customers)}</TableCell><TableCell>{usd(row.audience.usd)}</TableCell>
                                <TableCell>{n(row.others.customers)}</TableCell><TableCell>{usd(row.others.usd)}</TableCell>
                              </TableRow>
                            )}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                </Layer>
              </Column>
              <Column sm={4} md={8} lg={16} class="home-cell">
                <Layer withBackground class="dash-section home-panel">
                  <SectionHeading title="How it is counted" />
                  <ul class="admin-funnel__notes">
                    <li>Only real money counts: top-ups completed by a payment gateway, and mobile money or card payments an admin recorded as such, minus money paid back.</li>
                    <li>Gifts, promotions, cashback and free plans never count as paid. Credit added by an admin without a payment in its text is left out: {usd(current().otherCredit.usd)} for {n(current().otherCredit.customers)} customers.</li>
                    <li>Staff and our own accounts are left out. So are suspended accounts: {n(a().suspended)} in this audience ({n(a().suspendedPaid)} had paid) and {n(o().suspended)} among the others ({n(o().suspendedPaid)} had paid).</li>
                    <li>{n(current().withoutCountry)} accounts gave no country, so the account language finds more Chinese users than the country does.</li>
                    <Show when={current().visitsSince}>
                      {(since) => <li>Website visits from China, Hong Kong, Macau and Taiwan: {n(current().chinaVisits)}, recorded since {new Date(since()).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}. Visits are not linked to accounts.</li>}
                    </Show>
                  </ul>
                </Layer>
              </Column>
            </Grid>
          );
        }}
      </Show>
    </>
  );
}
