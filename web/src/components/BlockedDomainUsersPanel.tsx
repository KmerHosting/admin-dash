import { For, Show } from 'solid-js';
import { Button, Column, Grid, Layer, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tile } from '@/carbon';
import { blockedDomainUsers, type BlockedDomainUser } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { SectionHeading } from './AdminShell';
import { StatusDot } from './StatusDot';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { utcDay } from '@/lib/utc';

// Accounts created before their email domain was blocked (KmerHosting/kmerhosting-supabase#54).
// Policy: accounts are kept; this list is for review only, nothing happens automatically.

const reasonName = (key: string) => (key === 'not_accepted' ? 'Refused provider' : 'Disposable domain');
const date = (value: string | null) => (value ? utcDay(value) : 'Never');

export function BlockedDomainUsersPanel(props: { onError: (message: string) => void }) {
  const zone = createZone({ read: async () => (await blockedDomainUsers()).rows, onError: props.onError, message: 'Unable to load the accounts on blocked domains.' });
  const rows = zone.data;
  const list = createListFilter(() => rows() ?? [], {
    text: (row) => `${row.email} ${row.user_id} ${row.service_names || ''}`,
    facets: [
      { id: 'reason', all: 'All reasons', value: (row) => row.reason, text: reasonName },
      { id: 'domain', all: 'All domains', value: (row) => row.domain, text: (value) => value },
      { id: 'services', all: 'With or without services', value: (row) => (row.active_services > 0 ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'With active services' : 'Without service') },
    ],
  });
  const shown = list.rows;
  const total = (pick: (row: BlockedDomainUser) => number) => (rows() || []).reduce((sum, row) => sum + pick(row), 0);

  const exportCsv = () => downloadCsv('accounts-on-blocked-domains',
    ['User ID', 'Email', 'Domain', 'Reason', 'Created (UTC)', 'Last sign-in (UTC)', 'Active services', 'Free services', 'Services'],
    shown().map((row) => [row.user_id, row.email, row.domain, row.reason, row.created_at, row.last_sign_in_at || '', String(row.active_services), String(row.free_services), row.service_names || '']));

  return (
    <>
      <ListBar id="bdu" part="/admin/security/blocked-domain-users" label="accounts" list={list} search="Email, ID or service" onRefresh={zone.load}
        tools={<Button kind="ghost" size="sm" disabled={!shown().length} onClick={exportCsv}>Export CSV</Button>} />
      <ZoneRows zone={zone} columns={6} label="accounts" empty={!shown().length} emptyList={<EmptyList label="accounts" list={list} />}>
      <Show when={rows()}>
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
                    <For each={shown()}>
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
      </ZoneRows>
    </>
  );
}
