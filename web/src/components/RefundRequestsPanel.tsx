import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { Button, InlineNotification, Loading, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tag, TextArea, View } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';

// Refund requests for the 30-day money-back guarantee (dash repo, admin-data-tools function).
// Approving credits the customer's KmerHosting account balance; it does not cancel the service.

type RefundRequest = {
  id: string; reference: string; documentId: string; description: string; amountUsd: number; reason: string;
  status: 'requested' | 'approved' | 'rejected' | 'refunded'; adminNote: string | null; createdAt: string; decidedAt: string | null;
  customerEmail: string | null; customerName: string | null;
};

const STATUS_TAG: Record<string, 'blue' | 'green' | 'red' | 'gray'> = { requested: 'blue', approved: 'green', refunded: 'green', rejected: 'red' };
const STATUS_LABEL: Record<string, string> = { requested: 'In review', approved: 'Approved', refunded: 'Refunded to credit', rejected: 'Declined' };
const usd = (value: number) => `$${Number(value || 0).toFixed(2)}`;
const formatDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(value)) : '—');

const FILTERS = [
  { value: '', text: 'All' },
  { value: 'requested', text: 'In review' },
  { value: 'refunded', text: 'Refunded to credit' },
  { value: 'rejected', text: 'Declined' },
];

export function RefundRequestsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [rows, setRows] = createSignal<RefundRequest[] | null>(null);
  const [filter, setFilter] = createSignal('requested');
  const [viewing, setViewing] = createSignal<RefundRequest | null>(null);
  const [note, setNote] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  const load = async () => {
    try {
      const result = await dataToolsRequest<{ requests: RefundRequest[] }>('admin_refunds', filter() ? { status: filter() } : {});
      setRows(result.requests);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load refund requests.');
      setRows([]);
    }
  };
  createEffect(on(filter, () => { void load(); }));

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
    <Show when={rows()} fallback={<Loading small withOverlay={false} description="Loading refund requests" />}>
      {(list) => (
        <>
          <InlineNotification kind="info" lowContrast hideCloseButton title="Refunds go to account credit only" subtitle="Approving adds the amount to the customer's balance and issues a credit note. Suspend or cancel the hosting service separately." />
          <div class="list-filters">
            <Select id="refund-status" size="sm" labelText="Status" value={filter()} options={FILTERS} onChange={(event) => setFilter(event.currentTarget.value)} />
          </div>
          <Show when={list().length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="No refund requests in this view" />}>
            <TableContainer>
              <Table aria-label="Refund requests">
                <TableHead>
                  <TableRow>
                    <TableHeader>Reference</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Purchase</TableHeader>
                    <TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader><TableHeader>Requested</TableHeader><TableHeader>Open</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list()}>
                    {(row) => (
                      <TableRow>
                        <TableCell><strong>{row.reference}</strong></TableCell>
                        <TableCell>{row.customerName || row.customerEmail || '—'}<Show when={row.customerName && row.customerEmail}><span class="table-secondary">{row.customerEmail}</span></Show></TableCell>
                        <TableCell>{row.description}</TableCell>
                        <TableCell>{usd(row.amountUsd)}</TableCell>
                        <TableCell><Tag type={STATUS_TAG[row.status] || 'gray'} size="sm">{STATUS_LABEL[row.status] || row.status}</Tag></TableCell>
                        <TableCell>{formatDate(row.createdAt)}</TableCell>
                        <TableCell><Button kind="ghost" size="sm" hasIconOnly renderIcon={View} iconDescription="Open" tooltipPosition="left" onClick={() => { setViewing(row); setNote(row.adminNote || ''); }} /></TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </Show>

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
                  <p><strong>Customer reason:</strong> {current().reason}</p>
                  <Show when={open()} fallback={<Show when={current().adminNote}><p><strong>Note:</strong> {current().adminNote}</p></Show>}>
                    <TextArea id="refund-note" labelText="Note for the customer (required to decline)" value={note()} onInput={(event) => setNote(event.currentTarget.value)} rows={3} />
                  </Show>
                </>
              )}
            </Show>
          </Modal>
        </>
      )}
    </Show>
  );
}
