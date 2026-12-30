import { createSignal, For, onMount, Show } from 'solid-js';
import { Add, Button, Checkbox, Edit, InlineNotification, Modal, Select, TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput, Toggle } from '@/carbon';
import { authRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { BannersPanel } from './BannersPanel';
import { TableSkeleton } from './Skeletons';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { createPeriod } from '@/lib/period';
import { State } from './StatusDot';

// Promo codes and free service grants (dash repo, 20261123090000_free_service_grants_and_promo_codes.sql).
// Support staff can read this page; only administrators can save (enforced by dashboard-auth).
type PromoCode = {
  code: string; percent: number; startsAt: string; endsAt: string; products: string[]; active: boolean;
  description: string | null; createdAt: string; minMonths: number; oncePerAccount: boolean; uses: number; discountMicros: number;
};
type Redemption = {
  id: string; code: string; product: string; orderRef: string; amountMicros: number; discountMicros: number;
  createdAt: string; userEmail: string | null; userName: string | null;
};
type Grant = {
  id: string; campaign: string; campaignTitle: string; email: string; fullName: string | null; product: string;
  planCode: string; freeMonths: number; claimDeadline: string; claimedAt: string | null; claimedRef: string | null;
  revokedAt: string | null; note: string | null; createdAt: string; claimedBy: string | null; accountReady: boolean;
};
type OffersResponse = { promoCodes: PromoCode[]; redemptions: Redemption[]; grants: Grant[] };

const PRODUCTS: Array<{ key: string; label: string }> = [
  { key: 'shared', label: 'Shared hosting (cPanel / DirectAdmin)' },
  { key: 'reseller', label: 'Reseller hosting' },
  { key: 'lxc', label: 'LXC VPS' },
  // No KVM order flow reads promo codes yet: kept so existing codes can be edited, off by default.
  { key: 'kvm', label: 'KVM VPS (no online orders yet)' },
  { key: 'domain', label: 'Domains' },
  { key: 'email', label: 'Professional email' },
];
const productLabel = (key: string) => PRODUCTS.find((item) => item.key === key)?.label || key;
const DEFAULT_PRODUCTS = PRODUCTS.map((item) => item.key).filter((key) => key !== 'kvm');

// Plans that can be given away; the server checks the code exists.
const GRANT_PLANS: Record<string, Array<{ code: string; label: string }>> = {
  shared: [
    { code: 'cp-starter', label: 'cPanel Starter' }, { code: 'cp-growth', label: 'cPanel Growth' },
    { code: 'cp-pro', label: 'cPanel Pro' }, { code: 'cp-business', label: 'cPanel Business' },
    { code: 'da-starter', label: 'DirectAdmin Starter' }, { code: 'da-growth', label: 'DirectAdmin Growth' },
    { code: 'da-pro', label: 'DirectAdmin Pro' }, { code: 'da-business', label: 'DirectAdmin Business' },
  ],
  lxc: [
    { code: 't512', label: 'Tiny 512' }, { code: 't1g', label: 'Tiny 1G' }, { code: 't2g', label: 'Tiny 2G' },
    { code: 't4g', label: 'Tiny 4G' }, { code: 't8g', label: 'Tiny 8G' }, { code: 't12g', label: 'Tiny 12G' }, { code: 't16g', label: 'Tiny 16G' },
  ],
};

const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;
const date = (value: string | null) => value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return '';
  // Keep the seconds, so an end time like 23:59:59 is not cut to 23:59:00 when a code is edited.
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}
// Dates are entered and shown in the browser's time zone.
const TIME_ZONE = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '';
const fromLocalInput = (value: string) => value ? new Date(value).toISOString() : '';

const PERIODS = [
  { months: 1, label: 'Any billing period' }, { months: 3, label: '3 months or more' },
  { months: 6, label: '6 months or more' }, { months: 12, label: '12 months only' },
];
const PERIOD_OPTIONS = PERIODS.map((item) => ({ value: String(item.months), text: item.label }));
const periodLabel = (months: number) => PERIODS.find((item) => item.months === months)?.label || `${months} months or more`;

type PromoDraft = { minMonths: string; oncePerAccount: boolean; code: string; percent: string; startsAt: string; endsAt: string; products: string[]; active: boolean; description: string; existing: boolean };
type GrantDraft = { id: string; campaign: string; campaignTitle: string; email: string; fullName: string; product: string; planCode: string; freeMonths: string; claimDeadline: string; note: string };

const promoState = (code: PromoCode) => (!code.active ? 'Off' : Date.now() < Date.parse(code.startsAt) ? 'Scheduled' : Date.now() > Date.parse(code.endsAt) ? 'Expired' : 'Active');
const grantState = (grant: Grant) => (grant.revokedAt ? 'Revoked' : grant.claimedAt ? 'Claimed' : Date.now() > Date.parse(grant.claimDeadline) ? 'Expired' : 'Waiting');
function PromoStatus(props: { code: PromoCode }) {
  const now = Date.now();
  return (
    <Show when={props.code.active} fallback={<State type="gray">Off</State>}>
      <Show when={!(now < Date.parse(props.code.startsAt))} fallback={<State type="blue">Scheduled</State>}>
        <Show when={!(now > Date.parse(props.code.endsAt))} fallback={<State type="warm-gray">Expired</State>}>
          <State type="green">Active</State>
        </Show>
      </Show>
    </Show>
  );
}

function GrantStatus(props: { grant: Grant }) {
  return (
    <Show when={!props.grant.revokedAt} fallback={<State type="red">Revoked</State>}>
      <Show when={!props.grant.claimedAt} fallback={<State type="green">Claimed</State>}>
        <Show when={!(Date.now() > Date.parse(props.grant.claimDeadline))} fallback={<State type="warm-gray">Expired</State>}>
          <State type="blue">Waiting</State>
        </Show>
      </Show>
    </Show>
  );
}

const GRANT_PRODUCTS = [{ value: 'shared', text: 'Shared hosting' }, { value: 'lxc', text: 'LXC VPS' }];
const GRANT_MONTHS = [1, 3, 6, 12].map((months) => ({ value: String(months), text: `${months} month${months === 1 ? '' : 's'}` }));

export function OffersPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [data, setData] = createSignal<OffersResponse | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [saving, setSaving] = createSignal(false);
  const [promoDraft, setPromoDraft] = createSignal<PromoDraft | null>(null);
  const [grantDraft, setGrantDraft] = createSignal<GrantDraft | null>(null);
  const [formError, setFormError] = createSignal('');

  const load = () => authRequest<OffersResponse>('/admin/offers', {})
    .then(setData)
    .catch((error) => props.onError(error instanceof Error ? error.message : 'Unable to load promo codes and free offers.'))
    .finally(() => setLoading(false));
  onMount(() => { void load(); });

  const same = (value: string) => value;
  const promos = createListFilter(() => data()?.promoCodes ?? [], { text: (code) => `${code.code} ${code.description || ''} ${code.products.map(productLabel).join(' ')}`, facets: [{ id: 'state', all: 'All statuses', value: promoState, text: same }] });
  const grants = createListFilter(() => data()?.grants ?? [], {
    text: (grant) => `${grant.fullName || ''} ${grant.email} ${grant.campaignTitle} ${grant.campaign} ${grant.planCode}`,
    facets: [
      { id: 'state', all: 'All statuses', value: grantState, text: same },
      { id: 'campaign', all: 'All campaigns', value: (grant) => grant.campaign, text: (value) => data()?.grants.find((grant) => grant.campaign === value)?.campaignTitle || value },
      { id: 'product', all: 'All services', value: (grant) => grant.product, text: productLabel },
    ],
  });
  // The uses are loaded with the codes: the period is applied here.
  const period = createPeriod('code-uses');
  const uses = createListFilter(() => { const { from } = period.range(); return (data()?.redemptions ?? []).filter((row) => !from || row.createdAt >= from); }, {
    text: (row) => `${row.userName || ''} ${row.userEmail || ''} ${row.code} ${row.orderRef}`,
    facets: [{ id: 'code', all: 'All codes', value: (row) => row.code, text: same }, { id: 'product', all: 'All services', value: (row) => row.product, text: productLabel }],
  });

  const save = async (path: string, body: Record<string, unknown>, done: string) => {
    setSaving(true);
    setFormError('');
    try {
      setData(await authRequest<OffersResponse>(path, body));
      setPromoDraft(null);
      setGrantDraft(null);
      props.onNotice(done);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (grant: Grant, revoked: boolean) => {
    try {
      setData(await authRequest<OffersResponse>('/admin/offers/grant/revoke', { id: grant.id, revoked }));
      props.onNotice(revoked ? `Offer for ${grant.email} revoked.` : `Offer for ${grant.email} restored.`);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to update this offer.');
    }
  };

  const newPromo = () => {
    const start = new Date();
    const end = new Date(start.getTime() + 30 * 86_400_000);
    setFormError('');
    setPromoDraft({ code: '', percent: '10', startsAt: toLocalInput(start.toISOString()), endsAt: toLocalInput(end.toISOString()), products: DEFAULT_PRODUCTS, active: true, description: '', minMonths: '1', oncePerAccount: true, existing: false });
  };
  const editPromo = (code: PromoCode) => {
    setFormError('');
    setPromoDraft({ code: code.code, percent: String(code.percent), startsAt: toLocalInput(code.startsAt), endsAt: toLocalInput(code.endsAt), products: code.products, active: code.active, description: code.description || '', minMonths: String(code.minMonths || 1), oncePerAccount: code.oncePerAccount !== false, existing: true });
  };
  const newGrant = () => {
    const deadline = new Date(Date.now() + 365 * 86_400_000);
    setFormError('');
    setGrantDraft({ id: '', campaign: '', campaignTitle: '', email: '', fullName: '', product: 'shared', planCode: 'cp-pro', freeMonths: '12', claimDeadline: toLocalInput(deadline.toISOString()), note: '' });
  };
  const editGrant = (grant: Grant) => {
    setFormError('');
    setGrantDraft({ id: grant.id, campaign: grant.campaign, campaignTitle: grant.campaignTitle, email: grant.email, fullName: grant.fullName || '', product: grant.product, planCode: grant.planCode, freeMonths: String(grant.freeMonths), claimDeadline: toLocalInput(grant.claimDeadline), note: grant.note || '' });
  };

  const submitPromo = () => {
    const current = promoDraft();
    if (!current) return;
    const code = current.code.trim().toUpperCase();
    const percent = Number(current.percent);
    let problem = '';
    if (!/^[A-Z0-9-]{4,40}$/.test(code)) problem = 'Use 4 to 40 letters, digits or dashes for the code.';
    else if (!current.existing && data()?.promoCodes.some((item) => item.code === code)) problem = 'This code already exists.';
    else if (!Number.isInteger(percent) || percent < 1 || percent > 100) problem = 'Enter a whole discount from 1 to 100%.';
    else if (!current.products.length) problem = 'Choose at least one service.';
    else if (!current.startsAt || !current.endsAt) problem = 'Enter both dates.';
    else if (Date.parse(fromLocalInput(current.endsAt)) <= Date.parse(fromLocalInput(current.startsAt))) problem = 'The end date must be after the start date.';
    if (problem) { setFormError(problem); return; }
    void save('/admin/offers/promo/save', {
      code, percent, startsAt: fromLocalInput(current.startsAt), endsAt: fromLocalInput(current.endsAt),
      products: current.products, active: current.active, description: current.description,
      minMonths: Number(current.minMonths), oncePerAccount: current.oncePerAccount,
    }, `Promo code ${code} saved.`);
  };

  const submitGrant = () => {
    const current = grantDraft();
    if (!current) return;
    void save('/admin/offers/grant/save', {
      id: current.id || undefined, campaign: current.campaign, campaignTitle: current.campaignTitle, email: current.email,
      fullName: current.fullName, product: current.product, planCode: current.planCode, freeMonths: Number(current.freeMonths),
      claimDeadline: fromLocalInput(current.claimDeadline), note: current.note,
    }, `Free offer for ${current.email.trim().toLowerCase()} saved.`);
  };

  return (
    <Show when={!(loading() && !data())} fallback={<TableSkeleton columns={6} label="Loading promo codes and free offers" />}>
      <div class="admin-offers">
        <Tabs label="Promo codes, offers and banners" titles={['Promo codes', 'Free offers', 'Code uses', 'Banners']} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
          <TabPanel>
            <div class="admin-offers__toolbar">
              <p>A percentage off the order being placed, on the services you choose, between two dates. Renewals are charged at the normal price.</p>
              <Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={newPromo}>New promo code</Button></Show>
            </div>
            <ListBar id="promos" part="/admin/offers" label="promo codes" list={promos} search="Code, text or service" onRefresh={load} />
            <Show when={promos.rows().length} fallback={<EmptyList label="promo codes" list={promos} />}>
              <TableContainer>
                <Table size="lg">
                  <TableHead><TableRow><TableHeader>Code</TableHeader><TableHeader>Discount</TableHeader><TableHeader>Services</TableHeader><TableHeader>Valid</TableHeader><TableHeader>Uses</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
                  <TableBody>
                    <For each={promos.rows()}>
                      {(code) => (
                        <TableRow>
                          <TableCell><strong>{code.code}</strong><Show when={code.description}><br /><small>{code.description}</small></Show></TableCell>
                          <TableCell>{code.percent}%<br /><small>{periodLabel(code.minMonths || 1)}</small></TableCell>
                          <TableCell>{code.products.map(productLabel).join(', ')}</TableCell>
                          <TableCell>{date(code.startsAt)}<br /><small>to {date(code.endsAt)}</small></TableCell>
                          <TableCell>{code.uses}<br /><small>{code.oncePerAccount === false ? 'Several uses per customer' : 'One use per customer'}</small><br /><small>{usd(code.discountMicros)} off in total</small></TableCell>
                          <TableCell><PromoStatus code={code} /></TableCell>
                          <TableCell><Show when={canWrite()}><Button size="sm" kind="ghost" renderIcon={Edit} onClick={() => editPromo(code)}>Edit</Button></Show></TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </Show>
          </TabPanel>

          <TabPanel>
            <div class="admin-offers__toolbar">
              <p>Give a plan free for some months to a person, by the email they use on KmerHosting. They see a pop-up after signing in and claim it once, before the deadline. Auto-renew stays off.</p>
              <Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={newGrant}>Give a free plan</Button></Show>
            </div>
            <ListBar id="grants" part="/admin/offers" label="free offers" list={grants} search="Person, email or campaign" onRefresh={load} />
            <Show when={grants.rows().length} fallback={<EmptyList label="free offers" list={grants} />}>
              <TableContainer>
                <Table size="lg">
                  <TableHead><TableRow><TableHeader>Person</TableHeader><TableHeader>Offer</TableHeader><TableHeader>Campaign</TableHeader><TableHeader>Claim before</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
                  <TableBody>
                    <For each={grants.rows()}>
                      {(grant) => (
                        <TableRow>
                          <TableCell>
                            <strong>{grant.fullName || grant.email}</strong><br /><small>{grant.email}</small><br />
                            <small>{grant.accountReady ? 'Has a verified account' : 'No verified account yet'}</small>
                          </TableCell>
                          <TableCell>{productLabel(grant.product)}<br /><small>{grant.planCode} · {grant.freeMonths} months free</small></TableCell>
                          <TableCell>{grant.campaignTitle}<br /><small>{grant.campaign}</small></TableCell>
                          <TableCell>{date(grant.claimDeadline)}</TableCell>
                          <TableCell><GrantStatus grant={grant} /><Show when={grant.claimedAt}><br /><small>{date(grant.claimedAt)}{grant.claimedBy ? ` · ${grant.claimedBy}` : ''}</small></Show></TableCell>
                          <TableCell>
                            <Show when={!grant.claimedAt} fallback="—">
                              <div class="admin-offers__actions">
                                <Show when={canWrite() && !grant.revokedAt}><Button size="sm" kind="ghost" renderIcon={Edit} onClick={() => editGrant(grant)}>Edit</Button></Show>
                                <Show when={canWrite()}><Button size="sm" kind={grant.revokedAt ? 'tertiary' : 'danger--tertiary'} onClick={() => void revoke(grant, !grant.revokedAt)}>{grant.revokedAt ? 'Restore' : 'Revoke'}</Button></Show>
                              </div>
                            </Show>
                          </TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </Show>
          </TabPanel>

          <TabPanel>
            <ListBar id="uses" part="/admin/offers" label="code uses" period={period} list={uses} search="Customer, code or order" onRefresh={load} />
            <Show when={uses.rows().length} fallback={<EmptyList label="code uses" period={period} list={uses} />}>
              <TableContainer title="Latest orders placed with a promo code">
                <Table size="lg">
                  <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Code</TableHeader><TableHeader>Service</TableHeader><TableHeader>Full price</TableHeader><TableHeader>Discount</TableHeader><TableHeader>Order</TableHeader></TableRow></TableHead>
                  <TableBody>
                    <For each={uses.rows()}>
                      {(row) => (
                        <TableRow>
                          <TableCell>{date(row.createdAt)}</TableCell>
                          <TableCell>{row.userName || row.userEmail || '—'}<Show when={row.userName && row.userEmail}><br /><small>{row.userEmail}</small></Show></TableCell>
                          <TableCell>{row.code}</TableCell>
                          <TableCell>{productLabel(row.product)}</TableCell>
                          <TableCell>{usd(row.amountMicros)}</TableCell>
                          <TableCell>−{usd(row.discountMicros)}</TableCell>
                          <TableCell><small>{row.orderRef}</small></TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </Show>
          </TabPanel>

          <TabPanel>
            <BannersPanel onNotice={props.onNotice} onError={props.onError} />
          </TabPanel>
        </Tabs>

        <Modal
          open={Boolean(promoDraft())}
          modalHeading={promoDraft()?.existing ? `Edit ${promoDraft()!.code}` : 'New promo code'}
          primaryButtonText={saving() ? 'Saving…' : 'Save'}
          secondaryButtonText="Cancel"
          primaryButtonDisabled={saving()}
          onRequestClose={() => setPromoDraft(null)}
          onRequestSubmit={submitPromo}
        >
          <Show when={promoDraft()}>
            {(draft) => (
              <div class="admin-offers__form">
                <Show when={formError()}><InlineNotification kind="error" lowContrast hideCloseButton title={formError()} /></Show>
                <TextInput id="promo-code" labelText="Code" helperText="4 to 40 letters, digits or dashes." value={draft().code} disabled={draft().existing} onInput={(event) => { const value = event.currentTarget.value.toUpperCase(); event.currentTarget.value = value; setPromoDraft({ ...draft(), code: value }); }} />
                <TextInput id="promo-percent" labelText="Discount (%)" type="number" min={1} max={100} step={1} value={draft().percent} onInput={(event) => setPromoDraft({ ...draft(), percent: event.currentTarget.value })} />
                <TextInput id="promo-starts" labelText="Valid from" helperText={TIME_ZONE ? `Your time zone: ${TIME_ZONE}.` : undefined} type="datetime-local" step={1} value={draft().startsAt} onInput={(event) => setPromoDraft({ ...draft(), startsAt: event.currentTarget.value })} />
                <TextInput id="promo-ends" labelText="Valid until" helperText="The code stops working after this time." type="datetime-local" step={1} value={draft().endsAt} onInput={(event) => setPromoDraft({ ...draft(), endsAt: event.currentTarget.value })} />
                <fieldset class="admin-offers__products">
                  <legend>Services</legend>
                  <For each={PRODUCTS}>
                    {(product) => (
                      <Checkbox
                        id={`promo-product-${product.key}`}
                        labelText={product.label}
                        checked={draft().products.includes(product.key)}
                        onChange={(checked) => setPromoDraft({ ...draft(), products: checked ? [...draft().products, product.key] : draft().products.filter((key) => key !== product.key) })}
                      />
                    )}
                  </For>
                </fieldset>
                <Select id="promo-min-months" labelText="Billing period" helperText="The code works only on orders of this length." value={draft().minMonths} options={PERIOD_OPTIONS} onChange={(event) => setPromoDraft({ ...draft(), minMonths: event.currentTarget.value })} />
                <Toggle id="promo-once" labelText="One use per customer" labelA="No, every order" labelB="Yes" toggled={draft().oncePerAccount} onToggle={(oncePerAccount) => setPromoDraft({ ...draft(), oncePerAccount })} />
                <TextInput id="promo-description" labelText="Internal note (optional)" value={draft().description} onInput={(event) => setPromoDraft({ ...draft(), description: event.currentTarget.value })} />
                <Toggle id="promo-active" labelText="Code accepted" labelA="Off" labelB="On" toggled={draft().active} onToggle={(active) => setPromoDraft({ ...draft(), active })} />
              </div>
            )}
          </Show>
        </Modal>

        <Modal
          open={Boolean(grantDraft())}
          modalHeading={grantDraft()?.id ? 'Edit free offer' : 'Give a free plan'}
          primaryButtonText={saving() ? 'Saving…' : 'Save'}
          secondaryButtonText="Cancel"
          primaryButtonDisabled={saving()}
          onRequestClose={() => setGrantDraft(null)}
          onRequestSubmit={submitGrant}
        >
          <Show when={grantDraft()}>
            {(draft) => (
              <div class="admin-offers__form">
                <Show when={formError()}><InlineNotification kind="error" lowContrast hideCloseButton title={formError()} /></Show>
                <TextInput id="grant-email" labelText="Email on KmerHosting" helperText="The offer is matched on this email, not on the name." value={draft().email} onInput={(event) => setGrantDraft({ ...draft(), email: event.currentTarget.value })} />
                <TextInput id="grant-name" labelText="Name (for your reference)" value={draft().fullName} onInput={(event) => setGrantDraft({ ...draft(), fullName: event.currentTarget.value })} />
                <Select id="grant-product" labelText="Service" value={draft().product} options={GRANT_PRODUCTS} onChange={(event) => { const product = event.currentTarget.value; setGrantDraft({ ...draft(), product, planCode: GRANT_PLANS[product]?.[0]?.code || '' }); }} />
                <Select id="grant-plan" labelText="Plan" value={draft().planCode} options={(GRANT_PLANS[draft().product] || []).map((plan) => ({ value: plan.code, text: `${plan.label} (${plan.code})` }))} onChange={(event) => setGrantDraft({ ...draft(), planCode: event.currentTarget.value })} />
                <Select id="grant-months" labelText="Free months" value={draft().freeMonths} options={GRANT_MONTHS} onChange={(event) => setGrantDraft({ ...draft(), freeMonths: event.currentTarget.value })} />
                <TextInput id="grant-campaign-title" labelText="Campaign shown to the customer" placeholder="Grok Bot Meetup Douala" value={draft().campaignTitle} onInput={(event) => setGrantDraft({ ...draft(), campaignTitle: event.currentTarget.value, campaign: draft().id ? draft().campaign : event.currentTarget.value })} />
                <TextInput id="grant-campaign" labelText="Campaign key" helperText="Lower case and dashes. One offer per email in a campaign." value={draft().campaign} onInput={(event) => setGrantDraft({ ...draft(), campaign: event.currentTarget.value })} />
                <TextInput id="grant-deadline" labelText="Claim before" type="datetime-local" step={1} value={draft().claimDeadline} onInput={(event) => setGrantDraft({ ...draft(), claimDeadline: event.currentTarget.value })} />
                <TextInput id="grant-note" labelText="Internal note (optional)" value={draft().note} onInput={(event) => setGrantDraft({ ...draft(), note: event.currentTarget.value })} />
              </div>
            )}
          </Show>
        </Modal>
      </div>
    </Show>
  );
}
