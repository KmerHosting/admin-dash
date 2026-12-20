import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { Button, Column, Grid, Layer, Loading, Renew, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput, Tile } from '@/carbon';
import { blockedDomainUsers, type BlockedDomainUser } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { SectionHeading } from './AdminShell';
import { StatusDot } from './StatusDot';

// Accounts created before their email domain was blocked (KmerHosting/kmerhosting-supabase#54).
// Policy: accounts are kept; this list is for review only, nothing happens automatically.

const REASONS = [
  { value: '', text: 'All reasons' },
  { value: 'disposable', text: 'Disposable domain' },
  { value: 'not_accepted', text: 'Refused provider' },
];
const reasonName = (key: string) => (key === 'not_accepted' ? 'Refused provider' : 'Disposable domain');
const date = (value: string | null) => (value ? new Date(value).toLocaleDateString() : 'Never');

export function BlockedDomainUsersPanel(props: { onError: (message: string) => void }) {
  const [rows, setRows] = createSignal<BlockedDomainUser[] | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [reason, setReason] = createSignal('');
  const [search, setSearch] = createSignal('');
  const [withServices, setWithServices] = createSignal('');

  const load = async () => {
    setLoading(true);
    try {
      setRows((await blockedDomainUsers()).rows);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the accounts on blocked domains.');
    } finally {
      setLoading(false);
    }
  };
  onMount(() => { void load(); });

  const shown = createMemo(() => {
    const q = search().trim().toLowerCase();
    return (rows() || []).filter((row) =>
      (!reason() || row.reason === reason()) &&
      (!withServices() || row.active_services > 0) &&
      (!q || row.email.toLowerCase().includes(q)));
  });
  const total = (pick: (row: BlockedDomainUser) => number) => (rows() || []).reduce((sum, row) => sum + pick(row), 0);

  const exportCsv = () => downloadCsv('accounts-on-blocked-domains',
    ['User ID', 'Email', 'Domain', 'Reason', 'Created (UTC)', 'Last sign-in (UTC)', 'Active services', 'Free services', 'Services'],
    shown().map((row) => [row.user_id, row.email, row.domain, row.reason, row.created_at, row.last_sign_in_at || '', String(row.active_services), String(row.free_services), row.service_names || '']));

  return (
    <>
      <form class="admin-offers__toolbar" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <Select id="bdu-reason" size="sm" labelText="Reason" value={reason()} options={REASONS} onChange={(event) => setReason(event.currentTarget.value)} />
        <Select id="bdu-services" size="sm" labelText="Services" value={withServices()} options={[{ value: '', text: 'All accounts' }, { value: '1', text: 'With active services' }]} onChange={(event) => setWithServices(event.currentTarget.value)} />
        <TextInput id="bdu-search" size="sm" labelText="Email" placeholder="name@domain" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} />
        <Button type="submit" size="sm" renderIcon={Renew} disabled={loading()}>Refresh</Button>
        <Button kind="tertiary" size="sm" disabled={!shown().length} onClick={exportCsv}>Export CSV</Button>
      </form>
      <Show when={rows()} fallback={<Loading small withOverlay={false} description="Loading accounts" />}>
        <Grid class="home admin-overview">
          <For each={[
            { label: 'Accounts', value: rows()!.length, hint: 'Email domain now blocked' },
            { label: 'Refused providers', value: rows()!.filter((row) => row.reason === 'not_accepted').length, hint: 'Proton, Tuta, Mailfence...' },
            { label: 'Active services', value: total((row) => row.active_services), hint: 'Held by these accounts' },
            { label: 'Free services', value: total((row) => row.free_services), hint: 'Active, renewal price 0' },
          ]}>
            {(kpi) => (
              <Column sm={2} md={4} lg={4} class="home-cell">
                <Tile class="home-kpi">
                  <span class="home-kpi__top"><span class="home-kpi__label">{kpi.label}</span></span>
                  <strong class="home-kpi__value">{kpi.value.toLocaleString()}</strong>
                  <span class="home-kpi__hint">{kpi.hint}</span>
                </Tile>
              </Column>
            )}
          </For>
          <Column sm={4} md={8} lg={16} class="home-cell">
            <Layer withBackground class="dash-section home-panel">
              <SectionHeading title="Accounts to review" description="Created before their domain was blocked. Accounts are kept; nothing happens automatically." />
              <TableContainer>
                <Table size="sm" aria-label="Accounts on blocked domains">
                  <TableHead><TableRow><TableHeader>Email</TableHeader><TableHeader>Reason</TableHeader><TableHeader>Created</TableHeader><TableHeader>Last sign-in</TableHeader><TableHeader>Active services</TableHeader><TableHeader>Services</TableHeader></TableRow></TableHead>
                  <TableBody>
                    <For each={shown()} fallback={<TableRow><TableCell colSpan={6}>No account matches.</TableCell></TableRow>}>
                      {(row) => (
                        <TableRow>
                          <TableCell><strong>{row.email}</strong><br /><code>{row.user_id}</code></TableCell>
                          <TableCell><StatusDot status={reasonName(row.reason)} tone={row.reason === 'disposable' ? 'error' : 'warning'} /></TableCell>
                          <TableCell>{date(row.created_at)}</TableCell>
                          <TableCell>{date(row.last_sign_in_at)}</TableCell>
                          <TableCell>{row.active_services}{row.free_services ? ` (${row.free_services} free)` : ''}</TableCell>
                          <TableCell>{row.service_names || 'None'}</TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </Layer>
          </Column>
        </Grid>
      </Show>
    </>
  );
}
