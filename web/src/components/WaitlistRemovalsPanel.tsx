import { createSignal, For, onMount, Show } from 'solid-js';
import { InlineNotification, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { TruncationNotice } from './ListTools';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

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
  const [data, setData] = createSignal<Answer | null>(null);
  const load = async () => {
    try {
      setData(await dataToolsRequest<Answer>('admin_waitlist_removals', {}));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the people removed automatically.');
      if (!data()) setData({ removals: [], total: 0 });
    }
  };
  onMount(() => { void load(); });

  return (
    <section class="free-vps-waitlist waitlist-removals" aria-labelledby="waitlist-removals-title">
      <div class="linked-group__head">
        <h2 id="waitlist-removals-title">Removed automatically{data() ? ` (${data()!.total})` : ''}</h2>
        <Refresh part="admin_waitlist_removals" label="the people removed automatically" onRefresh={load} />
      </div>
      <Show when={data()} fallback={<TableSkeleton columns={5} rows={2} label="Loading the people removed automatically" />}>
        {(list) => (
          <Show when={list().removals.length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="No suspended account was on a waitlist" />}>
            <TruncationNotice loaded={list().removals.length} total={list().total} limit={500} />
            <TableContainer>
              <Table aria-label="People removed automatically">
                <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Removed from</TableHeader><TableHeader>Joined</TableHeader><TableHeader>Removed</TableHeader><TableHeader>Reason</TableHeader></TableRow></TableHead>
                <TableBody>
                  <For each={list().removals}>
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
          </Show>
        )}
      </Show>
    </section>
  );
}
