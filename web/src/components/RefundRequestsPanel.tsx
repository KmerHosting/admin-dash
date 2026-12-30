import { createSignal, For, Show } from 'solid-js';
import { Button, InlineNotification, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, View } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod } from '@/lib/period';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { State } from './StatusDot';

// Refund requests: 30 days for Shared Hosting, 72 hours for the first paid VPS of an account
// (admin-data-tools function). Approving credits the customer's KmerHosting account balance and
// cancels the service: the VPS portal stops a VPS within about 5 minutes. A refunded VPS is never
// deleted automatically: an administrator deletes it by hand.

type RefundServer = {
  id: string | null; hostname: string | null; lxdName: string | null; status: string | null; billingStatus: string | null;
  deleteAt: string | null; trafficGb: number | null; otherPaidUsd: number;
};
type RefundRequest = {
  id: string; reference: string; documentId: string; product?: string; server?: RefundServer | null; description: string; amountUsd: number; reason: string;
  status: 'requested' | 'approved' | 'rejected' | 'refunded'; adminNote: string | null; createdAt: string; decidedAt: string | null;
  customerEmail: string | null; customerName: string | null;
};

const STATUS_TAG: Record<string, 'blue' | 'green' | 'red' | 'gray'> = { requested: 'blue', approved: 'green', refunded: 'green', rejected: 'red' };
const STATUS_LABEL: Record<string, string> = { requested: 'In review', approved: 'Approved', refunded: 'Refunded to credit', rejected: 'Declined' };
const usd = (value: number) => `$${Number(value || 0).toFixed(2)}`;
const formatDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(value)) : '—');

const PRODUCT_LABEL: Record<string, string> = { hosting: 'Shared Hosting', lxc: 'VPS Hosting (LXC)' };
const productLabel = (row: RefundRequest) => PRODUCT_LABEL[row.product || 'hosting'] || row.product || '—';
const traffic = (server: RefundServer) => (server.trafficGb === null ? 'Not measured yet' : `${server.trafficGb} GB since the payment${server.trafficGb > 100 ? ' (over the 100 GB limit)' : ''}`);

const FILTERS = [
  { value: '', text: 'All statuses' },
  { value: 'requested', text: 'In review' },
  { value: 'refunded', text: 'Refunded to credit' },
  { value: 'rejected', text: 'Declined' },
];

export function RefundRequestsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [filter, setFilter] = createSignal('requested');
  const [viewing, setViewing] = createSignal<RefundRequest | null>(null);
  const [note, setNote] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  // Requests in review of any date first, so that nobody who waits is hidden by the period.
  const period = createPeriod('refunds', { start: ANY_TIME });
  const zone = createZone({
    read: async () => (await dataToolsRequest<{ requests: RefundRequest[] }>('admin_refunds', { ...(filter() ? { status: filter() } : {}), ...period.range() })).requests,
    when: () => `${filter()} ${period.value()}`, onError: props.onError, message: 'Unable to load refund requests.',
  });
  const load = zone.load;
  const list = createListFilter(() => zone.data() ?? [], {
    text: (row) => [row.reference, row.customerName, row.customerEmail, row.description, row.reason, row.server?.hostname, row.server?.lxdName].filter(Boolean).join(' '),
    facets: [{ id: 'product', all: 'All products', value: (row) => row.product || 'hosting', text: (value) => PRODUCT_LABEL[value] || value }],
  });

  const decide = async (decision: 'approve' | 'reject') => {
    const current = viewing();
    if (!current) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_refund_decide', { id: current.id, decision, note: note() });
      props.onNotice(decision === 'approve' ? `Refund ${current.reference} approved: ${usd(current.amountUsd)} added to the customer's credit.` : `Refund ${current.reference} declined.`);
      setViewing(null);
      setNote('');
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to save the decision.');
    } finally {
      setBusy(false);
    }
  };

  const open = () => viewing()?.status === 'requested' && canWrite();
  return (
        <>
          <InlineNotification kind="info" lowContrast hideCloseButton title="Refunds go to account credit only" subtitle="Approving adds the amount to the customer's balance, issues a credit note and cancels the service. A VPS is stopped within about 5 minutes and is never deleted automatically: an administrator deletes it later." />
          <ListBar id="refund" part="admin_refunds" label="refund requests" period={period} list={list} search="Reference, customer or server" onRefresh={load}>
            <Select id="refund-status" size="sm" labelText="Status" hideLabel value={filter()} options={FILTERS} onChange={(event) => setFilter(event.currentTarget.value)} />
          </ListBar>
          <ZoneRows zone={zone} columns={7} label="refund requests" empty={!list.rows().length} emptyList={<EmptyList label={filter() === 'requested' ? 'refund requests in review' : 'refund requests'} period={period} list={list} />}>
            <TableContainer>
              <Table aria-label="Refund requests">
                <TableHead>
                  <TableRow>
                    <TableHeader>Reference</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Purchase</TableHeader>
                    <TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader><TableHeader>Requested</TableHeader><TableHeader>Open</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(row) => (
                      <TableRow>
                        <TableCell><strong>{row.reference}</strong></TableCell>
                        <TableCell>{row.customerName || row.customerEmail || '—'}<Show when={row.customerName && row.customerEmail}><span class="table-secondary">{row.customerEmail}</span></Show></TableCell>
                        <TableCell>{row.description}<span class="table-secondary">{productLabel(row)}</span></TableCell>
                        <TableCell>{usd(row.amountUsd)}</TableCell>
                        <TableCell><State type={STATUS_TAG[row.status] || 'gray'}>{STATUS_LABEL[row.status] || row.status}</State></TableCell>
                        <TableCell>{formatDate(row.createdAt)}</TableCell>
                        <TableCell><Button kind="ghost" size="sm" hasIconOnly renderIcon={View} iconDescription="Open" tooltipPosition="left" onClick={() => { setViewing(row); setNote(row.adminNote || ''); }} /></TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </ZoneRows>

          <Modal
            open={Boolean(viewing())}
            modalHeading={viewing() ? `Refund ${viewing()!.reference}` : ''}
            passiveModal={!open()}
            primaryButtonText="Approve and credit"
            secondaryButtonText="Decline"
            primaryButtonDisabled={busy()}
            onRequestClose={() => setViewing(null)}
            onRequestSubmit={() => void decide('approve')}
            onSecondarySubmit={() => void decide('reject')}
            size="sm"
          >
            <Show when={viewing()}>
              {(current) => (
                <>
                  <p><strong>{current().description}</strong> ({usd(current().amountUsd)})</p>
                  <p>{current().customerName || ''} {current().customerEmail || ''}</p>
                  <p><strong>Product:</strong> {productLabel(current())}</p>
                  <p><strong>Customer reason:</strong> {current().reason}</p>
                  <Show when={current().product === 'lxc'}>
                    <Show when={current().server} fallback={<InlineNotification kind="warning" lowContrast hideCloseButton title="Server details are not available" subtitle="Check the server in LXC servers before you decide." />}>
                      {(server) => (
                        <>
                          <p><strong>Server:</strong> {server().hostname || '—'} ({server().lxdName || '—'}), {server().status || 'unknown'}</p>
                          <p><strong>Server ID:</strong> <code>{server().id || '—'}</code></p>
                          <p><strong>Traffic:</strong> {traffic(server())}</p>
                          <Show when={server().otherPaidUsd > 0}><p><strong>Other payments on this server:</strong> {usd(server().otherPaidUsd)} (not part of this refund)</p></Show>
                          <Show when={current().status === 'refunded'} fallback={<Show when={open()}>
                            <InlineNotification kind="warning" lowContrast hideCloseButton title="Approving stops this server" subtitle="It stops within about 5 minutes and the customer cannot start it again. It is not deleted: an administrator deletes it with its data later. Decline the request if the terms were abused or the traffic is over 100 GB." />
                          </Show>}>
                            <Show when={['running', 'frozen'].includes(server().status || '')} fallback={<p><strong>Deletion:</strong> {server().status === 'deleted' ? 'Deleted' : server().deleteAt ? formatDate(server().deleteAt) : 'Stopped, not deleted. An administrator must delete it by hand.'}</p>}>
                              <InlineNotification kind="warning" lowContrast hideCloseButton title="This server is still on" subtitle="It stops within about 5 minutes of the approval. If it is still on after that, stop it in LXC servers with the server ID above." />
                            </Show>
                          </Show>
                        </>
                      )}
                    </Show>
                  </Show>
                  <Show when={open()} fallback={<Show when={current().adminNote}><p><strong>Note:</strong> {current().adminNote}</p></Show>}>
                    <TextArea id="refund-note" labelText="Note for the customer (required to decline)" value={note()} onInput={(event) => setNote(event.currentTarget.value)} rows={3} />
                  </Show>
                </>
              )}
            </Show>
          </Modal>
        </>
  );
}
