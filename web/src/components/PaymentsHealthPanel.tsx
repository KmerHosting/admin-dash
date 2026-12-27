import { createSignal, For, onMount, Show } from 'solid-js';
import { InlineNotification, TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { authRequest } from '@/lib/api';
import { formatDate, statusTag } from '@/lib/format';
import { ExportCsvButton, TruncationNotice } from './ListTools';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';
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

export function PaymentsHealthPanel(props: { onError: (message: string) => void }) {
  const [failed, setFailed] = createSignal<Page<FailedPayment> | null>(null);
  const [deletions, setDeletions] = createSignal<Page<Deletion> | null>(null);

  const report = (reason: unknown, fallback: string) => props.onError(reason instanceof Error ? reason.message : fallback);
  const loadFailed = () => authRequest<Page<FailedPayment>>('/admin/failed-payments', { limit: LIMIT, offset: 0 }).then(setFailed)
    .catch((reason) => { report(reason, 'Unable to load failed payments.'); setFailed((current) => current ?? { items: [], total: 0 }); });
  const loadDeletions = () => authRequest<Page<Deletion>>('/admin/account-deletions', { limit: LIMIT, offset: 0 }).then(setDeletions)
    .catch((reason) => { report(reason, 'Unable to load account deletion requests.'); setDeletions((current) => current ?? { items: [], total: 0 }); });

  onMount(() => { void loadFailed(); void loadDeletions(); });

  const titles = () => [
    `Failed payments and top-ups${failed()?.total ? ` (${failed()!.total.toLocaleString('en-US')})` : ''}`,
    `Account deletion requests${deletions()?.total ? ` (${deletions()!.total.toLocaleString('en-US')})` : ''}`,
  ];

  return (
      <div class="admin-payments-health">
        {/* Failed payments first; deletion requests in the next tab, as the dash splits its pages. */}
        <Tabs label="Payments health" titles={titles()} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
          <TabPanel>
            <div class="list-filters">
              <Refresh part="/admin/failed-payments" label="failed payments" onRefresh={loadFailed} />
              <span class="list-count">{failed() ? `${failed()!.total.toLocaleString('en-US')} failed` : ''}</span>
              <ExportCsvButton filename="failed-payments" disabled={!failed()?.items.length} headers={['Date', 'Provider', 'Status', 'Amount', 'Currency', 'Customer', 'Error']} rows={() => (failed()?.items ?? []).map((item) => [item.created_at, item.provider, item.status, item.amount, item.currency, item.user_email, item.error])} />
            </div>
            <Show when={failed()} fallback={<TableSkeleton columns={6} label="Loading failed payments" />}>
              {(page) => (
                <>
                  <TruncationNotice loaded={page().items.length} total={page().total} limit={LIMIT} />
                  <Show when={!page().items.length}><InlineNotification kind="success" lowContrast hideCloseButton title="No failed payments" /></Show>
                  <Show when={page().items.length}>
                    <TableContainer class="admin-table-container">
                      <Table size="lg" aria-label="Failed payments">
                        <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Provider</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader><TableHeader>Error</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={page().items}>
                            {(item) => <TableRow><TableCell>{formatDate(item.created_at, true)}</TableCell><TableCell>{item.user_email || '—'}</TableCell><TableCell>{item.provider || '—'}</TableCell><TableCell>{money(item.amount, item.currency)}</TableCell><TableCell><State type={statusTag(item.status)}>{item.status}</State></TableCell><TableCell>{item.error || '—'}</TableCell></TableRow>}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                </>
              )}
            </Show>
          </TabPanel>
          <TabPanel>
            <div class="list-filters">
              <Refresh part="/admin/account-deletions" label="deletion requests" onRefresh={loadDeletions} />
              <span class="list-count">{deletions() ? `${deletions()!.total.toLocaleString('en-US')} request${deletions()!.total === 1 ? '' : 's'}` : ''}</span>
              <ExportCsvButton filename="account-deletions" disabled={!deletions()?.items.length} headers={['Customer', 'Status', 'Requested', 'Completed']} rows={() => (deletions()?.items ?? []).map((item) => [item.user_email, item.status, item.requested_at, item.completed_at])} />
            </div>
            <Show when={deletions()} fallback={<TableSkeleton columns={4} label="Loading account deletion requests" />}>
              {(page) => (
                <>
                  <TruncationNotice loaded={page().items.length} total={page().total} limit={LIMIT} />
                  <Show when={!page().items.length}><InlineNotification kind="info" lowContrast hideCloseButton title="No account deletion requests" /></Show>
                  <Show when={page().items.length}>
                    <TableContainer class="admin-table-container">
                      <Table size="lg" aria-label="Account deletion requests">
                        <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Status</TableHeader><TableHeader>Requested</TableHeader><TableHeader>Completed</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={page().items}>
                            {(item) => <TableRow><TableCell>{item.user_email || '—'}</TableCell><TableCell><State type={statusTag(item.status)}>{item.status}</State></TableCell><TableCell>{formatDate(item.requested_at, true)}</TableCell><TableCell>{formatDate(item.completed_at, true)}</TableCell></TableRow>}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                </>
              )}
            </Show>
          </TabPanel>
        </Tabs>
      </div>
  );
}
