import { For, Show } from 'solid-js';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { createPeriod } from '@/lib/period';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { TruncationNotice } from './ListTools';

// Suspended accounts leave every waitlist by themselves (database rule). This is the trace that stays.

type Removal = {
  id: string; kind: 'waitlist' | 'request'; product: string; email: string; user_id: string | null; reason: 'suspended_when_joining' | 'suspended_later';
  joined_at: string | null; place: number | null; was_invited: boolean; attempts: number; removed_at: string;
};
type Answer = { removals: Removal[]; total: number };

const PRODUCTS: Record<string, string> = {
  'free-vps': 'Free VPS', 'kvm-vps-hosting': 'KVM VPS', 'database-hosting': 'Database Hosting', 'ssl-certificates': 'SSL certificates', 'bare-metal-server': 'Bare metal server',
};
const formatDate = (value: string | null) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');
const why = (row: Removal) => (row.reason === 'suspended_later' ? 'Account suspended while waiting' : `Suspended account tried to ${row.kind === 'request' ? 'send a request' : 'join'}`);

export function WaitlistRemovalsPanel(props: { onError: (message: string) => void; onOpenCustomer: (userId: string) => void }) {
  const period = createPeriod('waitlist-removals');
  const zone = createZone<Answer>({ read: () => dataToolsRequest<Answer>('admin_waitlist_removals', period.range()), when: period.value, onError: props.onError, message: 'Unable to load the people removed automatically.' });
  const rows = () => zone.data()?.removals ?? [];
  const list = createListFilter(rows, {
    text: (row) => `${row.email} ${PRODUCTS[row.product] || row.product} ${why(row)}`,
    facets: [
      { id: 'product', all: 'All products', value: (row) => row.product, text: (value) => PRODUCTS[value] || value },
      { id: 'kind', all: 'Waitlist and requests', value: (row) => row.kind, text: (value) => (value === 'request' ? 'Request closed' : 'Waitlist') },
      { id: 'reason', all: 'All reasons', value: (row) => row.reason, text: (value) => (value === 'suspended_later' ? 'Suspended while waiting' : 'Suspended when joining') },
    ],
  });

  return (
    <section class="free-vps-waitlist waitlist-removals" aria-labelledby="waitlist-removals-title">
      <h2 id="waitlist-removals-title">Removed automatically</h2>
      <ListBar id="removals" part="admin_waitlist_removals" label="the people removed automatically" period={period} list={list} search="Customer or product" onRefresh={zone.load} />
      <TruncationNotice loaded={rows().length} total={zone.data()?.total ?? null} limit={500} />
      <ZoneRows zone={zone} columns={5} rows={2} label="the people removed automatically" empty={!list.rows().length} emptyList={<EmptyList label="people removed automatically" period={period} list={list} />}>
            <TableContainer>
              <Table aria-label="People removed automatically">
                <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Removed from</TableHeader><TableHeader>Joined</TableHeader><TableHeader>Removed</TableHeader><TableHeader>Reason</TableHeader></TableRow></TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(row) => (
                      <TableRow>
                        <TableCell><Show when={row.user_id} fallback={row.email}>{(id) => <button type="button" class="linked-open" onClick={() => props.onOpenCustomer(id())}>{row.email}</button>}</Show></TableCell>
                        <TableCell>{PRODUCTS[row.product] || row.product}<span class="table-secondary">{row.kind === 'request' ? 'Request closed' : 'Waitlist'}</span></TableCell>
                        <TableCell>{formatDate(row.joined_at)}<span class="table-secondary">{[row.place ? `Place ${row.place}` : '', row.was_invited ? 'was invited' : ''].filter(Boolean).join(', ')}</span></TableCell>
                        <TableCell>{formatDate(row.removed_at)}</TableCell>
                        <TableCell>{why(row)}<Show when={row.attempts > 1}><span class="table-secondary">{row.attempts} attempts</span></Show></TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
      </ZoneRows>
    </section>
  );
}
