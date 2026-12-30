import { For } from 'solid-js';
import { TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { authRequest } from '@/lib/api';
import { formatDate, statusTag } from '@/lib/format';
import { createPeriod } from '@/lib/period';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { ExportCsvButton, TruncationNotice } from './ListTools';
import { State } from './StatusDot';

type FailedPayment = { id: string; provider: string | null; status: string; amount: number | null; currency: string | null; user_email: string | null; error: string | null; created_at: string };
type Deletion = { id: string; user_email: string | null; status: string; requested_at: string; completed_at: string | null };
type Page<T> = { items: T[]; total: number };
const LIMIT = 200;

export function money(amount: number | null, currency: string | null) {
  if (amount === null || amount === undefined) return '—';
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(Number(amount)); }
  catch { return `${amount} ${currency || ''}`.trim(); }
}

type PanelProps = { onError: (message: string) => void };

function FailedPayments(props: PanelProps) {
  const period = createPeriod('failed-payments');
  const zone = createZone({ read: () => authRequest<Page<FailedPayment>>('/admin/failed-payments', { limit: LIMIT, offset: 0, ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load failed payments.' });
  const rows = () => zone.data()?.items ?? [];
  const list = createListFilter(rows, {
    text: (item) => [item.user_email, item.provider, item.error, item.status].filter(Boolean).join(' '),
    facets: [{ id: 'provider', all: 'All providers', value: (item) => item.provider }, { id: 'status', all: 'All statuses', value: (item) => item.status }, { id: 'currency', all: 'All currencies', value: (item) => item.currency, text: (value) => value }],
  });
  return (
    <>
      <ListBar id="failed-payments" part="/admin/failed-payments" label="failed payments" period={period} list={list} search="Customer, provider or error" onRefresh={zone.load}
        tools={<ExportCsvButton filename="failed-payments" disabled={!list.rows().length} headers={['Date', 'Provider', 'Status', 'Amount', 'Currency', 'Customer', 'Error']} rows={() => list.rows().map((item) => [item.created_at, item.provider, item.status, item.amount, item.currency, item.user_email, item.error])} />} />
      <TruncationNotice loaded={rows().length} total={zone.data()?.total ?? null} limit={LIMIT} />
      <ZoneRows zone={zone} columns={6} label="failed payments" empty={!list.rows().length} emptyList={<EmptyList label="failed payments" good period={period} list={list} />}>
        <TableContainer class="admin-table-container">
          <Table size="lg" aria-label="Failed payments">
            <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Provider</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader><TableHeader>Error</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={list.rows()}>
                {(item) => <TableRow><TableCell>{formatDate(item.created_at, true)}</TableCell><TableCell>{item.user_email || '—'}</TableCell><TableCell>{item.provider || '—'}</TableCell><TableCell>{money(item.amount, item.currency)}</TableCell><TableCell><State type={statusTag(item.status)}>{item.status}</State></TableCell><TableCell>{item.error || '—'}</TableCell></TableRow>}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </ZoneRows>
    </>
  );
}

function Deletions(props: PanelProps) {
  const period = createPeriod('account-deletions');
  const zone = createZone({ read: () => authRequest<Page<Deletion>>('/admin/account-deletions', { limit: LIMIT, offset: 0, ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load account deletion requests.' });
  const rows = () => zone.data()?.items ?? [];
  const list = createListFilter(rows, { text: (item) => `${item.user_email || ''} ${item.status}`, facets: [{ id: 'status', all: 'All statuses', value: (item) => item.status }] });
  return (
    <>
      <ListBar id="deletions" part="/admin/account-deletions" label="deletion requests" period={period} list={list} search="Customer" onRefresh={zone.load}
        tools={<ExportCsvButton filename="account-deletions" disabled={!list.rows().length} headers={['Customer', 'Status', 'Requested', 'Completed']} rows={() => list.rows().map((item) => [item.user_email, item.status, item.requested_at, item.completed_at])} />} />
      <TruncationNotice loaded={rows().length} total={zone.data()?.total ?? null} limit={LIMIT} />
      <ZoneRows zone={zone} columns={4} label="account deletion requests" empty={!list.rows().length} emptyList={<EmptyList label="account deletion requests" period={period} list={list} />}>
        <TableContainer class="admin-table-container">
          <Table size="lg" aria-label="Account deletion requests">
            <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Status</TableHeader><TableHeader>Requested</TableHeader><TableHeader>Completed</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={list.rows()}>
                {(item) => <TableRow><TableCell>{item.user_email || '—'}</TableCell><TableCell><State type={statusTag(item.status)}>{item.status}</State></TableCell><TableCell>{formatDate(item.requested_at, true)}</TableCell><TableCell>{formatDate(item.completed_at, true)}</TableCell></TableRow>}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </ZoneRows>
    </>
  );
}

export function PaymentsHealthPanel(props: PanelProps) {
  return (
    <div class="admin-payments-health">
      {/* Failed payments first; deletion requests in the next tab, as the dash splits its pages. */}
      <Tabs label="Payments health" titles={['Failed payments and top-ups', 'Account deletion requests']} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
        <TabPanel><FailedPayments onError={props.onError} /></TabPanel>
        <TabPanel><Deletions onError={props.onError} /></TabPanel>
      </Tabs>
    </div>
  );
}
