import { createSignal, For, Show } from 'solid-js';
import { Button, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, TextInput } from '@/carbon';
import { affiliateProgramRequest } from '@/lib/api';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { State } from './StatusDot';

// Payout requests of affiliates (dash repo, affiliate-program function, admin_payout_update).
export type PayoutRequest = {
  id: string; reference: string; affiliate_account_id: string; amount_usd_micros: number; status: string;
  method_kind: string; method_label: string; method_details: string; payout_reference: string | null;
  admin_note: string | null; requested_at: string; processed_at: string | null;
  // Referral payouts can belong to a user without an affiliate account.
  program?: 'affiliate' | 'referral'; user_id?: string | null; email?: string | null; customerEmail?: string | null; customerName?: string | null;
};
export type PayoutProgram = 'affiliate' | 'referral';

const TAG: Record<string, 'blue' | 'green' | 'red' | 'teal'> = { requested: 'blue', processing: 'teal', paid: 'green', rejected: 'red' };
const KIND: Record<string, string> = { bank: 'Bank transfer', paypal: 'PayPal', mobile_money: 'Mobile Money', stripe: 'Stripe' };
const usd = (micros: number) => `$${(Number(micros || 0) / 1_000_000).toFixed(2)}`;
const formatDate = (value: string | null) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(value)) : '—');

const FILTERS = [
  { value: 'open', text: 'Open' },
  { value: 'paid', text: 'Paid' },
  { value: 'rejected', text: 'Rejected' },
  { value: 'all', text: 'All statuses' },
];

export function AffiliatePayoutsTab(props: {
  payouts: PayoutRequest[];
  names: Map<string, { name: string; code: string; email: string }>;
  canWrite: boolean;
  run: (key: string, action: () => Promise<unknown>, done: string) => Promise<boolean>;
  /** Its name in lib/parts.ts, and how to read it again. */
  part: string;
  onRefresh: () => unknown;
  /** Which program the requests belong to; sent with the admin payout actions. */
  program?: PayoutProgram;
}) {
  const program = () => props.program ?? 'affiliate';
  const noun = () => (program() === 'referral' ? 'referrer' : 'affiliate');
  const Noun = () => noun().charAt(0).toUpperCase() + noun().slice(1);
  const [filter, setFilter] = createSignal('open');
  const [dialog, setDialog] = createSignal<{ payout: PayoutRequest; status: 'paid' | 'rejected' } | null>(null);
  const [reference, setReference] = createSignal('');
  const [note, setNote] = createSignal('');
  const ownerOf = (item: PayoutRequest) => props.names.get(item.affiliate_account_id) || (item.user_id ? props.names.get(item.user_id) : undefined);
  const list = createListFilter(() => props.payouts.filter((item) => filter() === 'all' || (filter() === 'open' ? ['requested', 'processing'].includes(item.status) : item.status === filter())), {
    text: (item) => [item.reference, ownerOf(item)?.name, ownerOf(item)?.email, item.customerName, item.customerEmail, item.email, item.payout_reference].filter(Boolean).join(' '),
    facets: [{ id: 'method', all: 'All methods', value: (item) => item.method_kind, text: (value) => KIND[value] || value }],
  });
  const rows = list.rows;
  const openTotal = () => props.payouts.filter((item) => ['requested', 'processing'].includes(item.status)).reduce((sum, item) => sum + Number(item.amount_usd_micros || 0), 0);

  const submit = async () => {
    const current = dialog();
    if (!current) return;
    const ok = await props.run(`pay:${current.payout.id}`, () => affiliateProgramRequest('admin_payout_update', {
      id: current.payout.id, program: program(), status: current.status, payout_reference: reference().trim(), note: note().trim(),
    }), current.status === 'paid' ? 'Payout recorded as paid.' : 'Payout request rejected.');
    if (ok) setDialog(null);
  };

  const open = (payout: PayoutRequest, status: 'paid' | 'rejected') => { setReference(''); setNote(''); setDialog({ payout, status }); };

  return (
    <>
      <div class="admin-offers__toolbar">
        <p>{`Payout requests from ${noun()}s. ${openTotal() ? `${usd(openTotal())} waiting to be paid.` : 'Nothing waiting.'} Pay the amount with the method shown, then record the payment reference.`}</p>
      </div>
      <ListBar id={`${program()}-payouts`} part={props.part} label="payouts" list={list} search="Person or reference" onRefresh={props.onRefresh}>
        <Select id={`${program()}-payout-filter`} size="sm" labelText="Status" hideLabel value={filter()} options={FILTERS} onChange={(event) => setFilter(event.currentTarget.value)} />
      </ListBar>
      <Show when={rows().length} fallback={<EmptyList label={filter() === 'open' ? 'open payout requests' : 'payout requests'} list={list} />}>
        <TableContainer class="admin-table-container">
          <Table size="lg" aria-label={`${Noun()} payout requests`}>
            <TableHead><TableRow><TableHeader>Requested</TableHeader><TableHeader>{Noun()}</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Pay to</TableHeader><TableHeader>Status</TableHeader><TableHeader /></TableRow></TableHead>
            <TableBody>
              <For each={rows()}>
                {(item) => {
                  const owner = () => ownerOf(item);
                  const ownerEmail = () => owner()?.email || item.customerEmail || item.email || item.user_id || '';
                  const busyKey = `pay:${item.id}`;
                  return (
                    <TableRow>
                      <TableCell>{formatDate(item.requested_at)}<br /><small>{item.reference}</small></TableCell>
                      <TableCell>{owner()?.name || item.customerName || ownerEmail() || '—'}<br /><small>{owner()?.name || item.customerName ? ownerEmail() : ''}</small></TableCell>
                      <TableCell><strong>{usd(item.amount_usd_micros)}</strong></TableCell>
                      <TableCell>{KIND[item.method_kind] || item.method_kind}: {item.method_label}<br /><small class="admin-partners__message">{item.method_details}</small></TableCell>
                      <TableCell>
                        <State type={TAG[item.status] || 'blue'}>{item.status.charAt(0).toUpperCase() + item.status.slice(1)}</State>
                        <Show when={item.payout_reference}><br /><small>{item.payout_reference}</small></Show>
                      </TableCell>
                      <TableCell>
                        <Show when={props.canWrite && ['requested', 'processing'].includes(item.status)}>
                          <div class="admin-offers__actions">
                            <Show when={item.status === 'requested'}>
                              <Button kind="ghost" size="sm" onClick={() => void props.run(busyKey, () => affiliateProgramRequest('admin_payout_update', { id: item.id, program: program(), status: 'processing' }), 'Payout marked as processing.')}>Processing</Button>
                            </Show>
                            <Button size="sm" onClick={() => open(item, 'paid')}>Mark paid</Button>
                            <Button kind="ghost" size="sm" onClick={() => open(item, 'rejected')}>Reject</Button>
                          </div>
                        </Show>
                      </TableCell>
                    </TableRow>
                  );
                }}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </Show>

      <Modal
        open={Boolean(dialog())}
        size="sm"
        modalHeading={dialog() ? (dialog()!.status === 'paid' ? `Record the payment of ${usd(dialog()!.payout.amount_usd_micros)}` : 'Reject this payout request') : ''}
        primaryButtonText={dialog()?.status === 'paid' ? 'Mark as paid' : 'Reject'}
        secondaryButtonText="Cancel"
        danger={dialog()?.status === 'rejected'}
        primaryButtonDisabled={dialog()?.status === 'paid' && !reference().trim()}
        onRequestClose={() => setDialog(null)}
        onRequestSubmit={() => void submit()}
      >
        <div class="admin-partners__form">
          <p>Request {dialog()?.payout.reference}</p>
          <Show when={dialog()?.status === 'paid'} fallback={<p>The approved commissions are released and can be requested again. No email is sent.</p>}>
            <TextInput id={`${program()}-payout-reference`} labelText="Payment reference" helperText={`Transaction id or transfer reference. The ${noun()} receives it by email.`} value={reference()} maxLength={200} onInput={(event) => setReference(event.currentTarget.value)} />
          </Show>
          <TextArea id={`${program()}-payout-note`} labelText="Internal note" value={note()} maxLength={2000} rows={3} onInput={(event) => setNote(event.currentTarget.value)} />
        </div>
      </Modal>
    </>
  );
}
