import { createSignal, For, onMount, Show } from 'solid-js';
import { Add, Button, Edit, InlineNotification, Modal, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, TextInput, TrashCan } from '@/carbon';
import { customOffersRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { TableSkeleton } from './Skeletons';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { State } from './StatusDot';

// LXC plans built for one customer (dash repo: lxc_custom_offers and the dashboard-lxc-offers
// function). The customer sees the offer under "Custom plan" in the Dashboard and orders it once.
type Offer = {
  id: string; email: string; name: string; price: number; vcpu: number; ramMb: number; diskGb: number;
  trafficTb: number; snapshots: number; features: string[]; status: 'offered' | 'withdrawn';
  expiresAt: string | null; ordered: boolean;
};
type Response = { offers: Offer[]; capacity: { vcpu: number; ramMb: number; diskGb: number } | null };
type Draft = {
  id: string; email: string; name: string; price: string; vcpu: string; ramGb: string; diskGb: string;
  trafficTb: string; snapshots: string; features: string; expiresAt: string;
};

const emptyDraft: Draft = {
  id: '', email: '', name: 'Custom VPS', price: '', vcpu: '4', ramGb: '8', diskGb: '100', trafficTb: '8', snapshots: '5', features: '', expiresAt: '',
};

function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const value = new Date(iso);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const offerState = (offer: Offer) => (offer.ordered ? 'Ordered' : offer.status === 'withdrawn' ? 'Withdrawn' : offer.expiresAt && Date.parse(offer.expiresAt) <= Date.now() ? 'Expired' : 'Waiting for order');
function OfferState(props: { offer: Offer }) {
  return (
    <Show when={!props.offer.ordered} fallback={<State type="green">Ordered</State>}>
      <Show when={props.offer.status !== 'withdrawn'} fallback={<State type="gray">Withdrawn</State>}>
        <Show when={!(props.offer.expiresAt && Date.parse(props.offer.expiresAt) <= Date.now())} fallback={<State type="warm-gray">Expired</State>}>
          <State type="blue">Waiting for order</State>
        </Show>
      </Show>
    </Show>
  );
}

export function CustomPlansPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [data, setData] = createSignal<Response | null>(null);
  const [draft, setDraft] = createSignal<Draft | null>(null);
  const [withdrawing, setWithdrawing] = createSignal<Offer | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [formError, setFormError] = createSignal('');

  const load = () => customOffersRequest<Response>({ action: 'list' })
    .then(setData)
    .catch((error) => {
      setData((current) => current ?? { offers: [], capacity: null });
      props.onError(error instanceof Error ? error.message : 'Unable to load the custom plans.');
    });
  onMount(() => { void load(); });

  const open = (next: Draft) => { setFormError(''); setDraft(next); };
  const edit = (offer: Offer) => open({
    id: offer.id, email: offer.email, name: offer.name, price: String(offer.price), vcpu: String(offer.vcpu),
    ramGb: String(offer.ramMb / 1024), diskGb: String(offer.diskGb), trafficTb: String(offer.trafficTb),
    snapshots: String(offer.snapshots), features: offer.features.join('\n'), expiresAt: toLocalInput(offer.expiresAt),
  });

  const save = async () => {
    const current = draft();
    if (!current) return;
    setSaving(true);
    setFormError('');
    try {
      setData(await customOffersRequest<Response>({
        action: 'save',
        offer: {
          id: current.id || undefined, email: current.email, name: current.name, price: Number(current.price), vcpu: Number(current.vcpu),
          ramMb: Math.round(Number(current.ramGb) * 1024), diskGb: Number(current.diskGb), trafficTb: Number(current.trafficTb),
          snapshots: Number(current.snapshots), features: current.features.split('\n').map((line) => line.trim()).filter(Boolean),
          expiresAt: current.expiresAt ? new Date(current.expiresAt).toISOString() : null,
        },
      }));
      setDraft(null);
      props.onNotice(`Custom plan saved for ${current.email.trim()}.`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save this plan.');
    } finally {
      setSaving(false);
    }
  };

  const withdraw = async () => {
    const offer = withdrawing();
    if (!offer) return;
    setSaving(true);
    try {
      setData(await customOffersRequest<Response>({ action: 'withdraw', id: offer.id }));
      props.onNotice(`Offer withdrawn from ${offer.email}.`);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to withdraw this offer.');
    } finally {
      setSaving(false);
      setWithdrawing(null);
    }
  };

  const list = createListFilter(() => data()?.offers ?? [], {
    text: (offer) => `${offer.email} ${offer.name}`,
    facets: [{ id: 'state', all: 'All statuses', value: offerState, text: (value) => value }],
  });
  const room = () => data()?.capacity ?? null;
  const tooBig = () => {
    const current = draft();
    const capacity = room();
    return Boolean(current && capacity && (
      Number(current.diskGb) > capacity.diskGb || Number(current.ramGb) * 1024 > capacity.ramMb || Number(current.vcpu) > capacity.vcpu
    ));
  };
  const field = (key: keyof Draft, label: string, extra: { type?: string; min?: number; step?: number } = {}) => (
    <TextInput id={`custom-plan-${key}`} labelText={label} value={draft()?.[key] ?? ''} onInput={(event) => setDraft({ ...draft()!, [key]: event.currentTarget.value })} {...extra} />
  );

  return (
    <Show when={data()} fallback={<TableSkeleton columns={6} label="Loading custom plans" />}>
        <>
          <div class="admin-offers__toolbar">
            <p>
              An LXC server built for one customer. They order it from their Dashboard and pay from account credit.
              {room() ? ` Room left on the server host: ${room()!.diskGb} GB storage, ${Math.floor(room()!.ramMb / 1024)} GB RAM, ${room()!.vcpu} vCPU.` : ''}
            </p>
            <Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={() => open(emptyDraft)}>New custom plan</Button></Show>
          </div>
          <ListBar id="custom-plans" part="dashboard-lxc-offers:list" label="custom plans" list={list} search="Customer or plan" onRefresh={load} />
          <Show when={list.rows().length} fallback={<EmptyList label="custom plans" list={list} />}>
            <TableContainer>
              <Table size="lg">
                <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Plan</TableHeader><TableHeader>Size</TableHeader><TableHeader>Monthly</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(offer) => (
                      <TableRow>
                        <TableCell>{offer.email}</TableCell>
                        <TableCell>{offer.name}</TableCell>
                        <TableCell>{offer.vcpu} vCPU, {offer.ramMb / 1024} GB RAM, {offer.diskGb} GB, {offer.trafficTb} TB</TableCell>
                        <TableCell>${offer.price.toFixed(2)}</TableCell>
                        <TableCell><OfferState offer={offer} /></TableCell>
                        <TableCell>
                          <div class="admin-offers__actions">
                            <Show when={canWrite() && !offer.ordered}><Button size="sm" kind="ghost" renderIcon={Edit} onClick={() => edit(offer)}>Edit</Button></Show>
                            <Show when={canWrite() && !offer.ordered && offer.status === 'offered'}><Button size="sm" kind="danger--ghost" renderIcon={TrashCan} onClick={() => setWithdrawing(offer)}>Withdraw</Button></Show>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </Show>

          <Modal
            open={Boolean(draft())}
            modalHeading={draft()?.id ? 'Edit custom plan' : 'New custom plan'}
            primaryButtonText={saving() ? 'Saving…' : 'Save'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={saving()}
            onRequestClose={() => setDraft(null)}
            onRequestSubmit={() => void save()}
          >
            <Show when={draft()}>
              <div class="admin-offers__form">
                <Show when={formError()}><InlineNotification kind="error" lowContrast hideCloseButton title={formError()} /></Show>
                <Show when={tooBig()}><InlineNotification kind="warning" lowContrast hideCloseButton title="Bigger than the room left on the server host" subtitle="The offer can be saved, but the order will be refused until there is room." /></Show>
                {field('email', 'Customer email', { type: 'email' })}
                {field('name', 'Plan name')}
                {field('price', 'Price per month (USD)', { type: 'number', min: 1 })}
                {field('vcpu', 'vCPU', { type: 'number', min: 1 })}
                {field('ramGb', 'RAM (GB)', { type: 'number', min: 0.5, step: 0.5 })}
                {field('diskGb', 'Storage (GB)', { type: 'number', min: 5 })}
                {field('trafficTb', 'Traffic per month (TB)', { type: 'number', min: 1 })}
                {field('snapshots', 'Snapshots', { type: 'number', min: 0 })}
                <TextArea id="custom-plan-features" labelText="Extra features (one per line)" rows={4} value={draft()!.features} onInput={(event) => setDraft({ ...draft()!, features: event.currentTarget.value })} />
                {field('expiresAt', 'Offer ends (optional)', { type: 'datetime-local' })}
              </div>
            </Show>
          </Modal>

          <Modal
            open={Boolean(withdrawing())}
            danger
            modalHeading={withdrawing() ? `Withdraw the offer to ${withdrawing()!.email}?` : ''}
            primaryButtonText={saving() ? 'Withdrawing…' : 'Withdraw'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={saving()}
            onRequestClose={() => setWithdrawing(null)}
            onRequestSubmit={() => void withdraw()}
          >
            <p>The customer no longer sees it and cannot order it. Editing it later offers it again.</p>
          </Modal>
        </>
    </Show>
  );
}
