import { createSignal, For, Show } from 'solid-js';
import { Add, Button, InlineNotification, Modal, Select, TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod, inPeriodText, periodText } from '@/lib/period';
import { useConfirm } from './ConfirmDialog';
import { createListFilter, createZone, EmptyList, ListBar, TextFilter, ZoneRows } from './ListBar';
import { ExportCsvButton } from './ListTools';
import { State } from './StatusDot';

// Admin tools backed by the admin-data-tools function (dash repo): debts, customer API keys,
// newsletter subscribers, donations and spending cashback.

type Notify = { onNotice: (message: string) => void; onError: (message: string) => void };

const usd = (micros: number | null | undefined) => `$${(Number(micros || 0) / 1_000_000).toFixed(2)}`;
const day = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(value)) : '—');
const TAG: Record<string, 'blue' | 'green' | 'red' | 'gray' | 'teal' | 'magenta' | 'purple'> = {
  open: 'red', pending: 'blue', overdue: 'magenta', disputed: 'purple', cleared: 'green', written_off: 'gray',
  active: 'green', unsubscribed: 'gray', completed: 'green', failed: 'red', cancelled: 'gray', created: 'blue',
};
const label = (value: string) => value.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());

const options = (values: string[], text: (value: string) => string = label) => values.map((value) => ({ value, text: text(value) }));

/* ---------------- Debts ---------------- */

type Debt = { id: string; user_id: string; email: string; balance_usd_micros: number; status: string; due_date: string | null; source_system: string; created_at: string; updated_at: string };

const DEBT_STATUSES = options(['open', 'pending', 'overdue', 'disputed', 'cleared', 'written_off', 'all'], (item) => (item === 'all' ? 'All statuses' : label(item)));

export function DebtsPanel(props: Notify) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [status, setStatus] = createSignal('open');
  const [query, setQuery] = createSignal('');
  // What is still owed counts whatever its date: the period is the last change of the debt.
  const period = createPeriod('debts', { start: ANY_TIME });
  const zone = createZone({
    read: () => dataToolsRequest<{ debts: Debt[]; totals: { openMicros: number; count: number } }>('admin_debts', { status: status() === 'all' ? '' : status(), query: query(), ...period.range() }),
    when: () => JSON.stringify([status(), query(), period.value()]), onError: props.onError, message: 'Unable to load the debts.',
  });
  const list = createListFilter(() => zone.data()?.debts ?? [], {
    text: (debt) => `${debt.email} ${debt.user_id}`,
    facets: [
      { id: 'source', all: 'All sources', value: (debt) => debt.source_system, text: (value) => (value === 'admin_manual' ? 'Manual' : 'Legacy import') },
      { id: 'due', all: 'Any due date', value: (debt) => (!debt.due_date ? 'none' : Date.parse(debt.due_date) < Date.now() ? 'past' : 'later'), text: (value) => ({ none: 'No due date', past: 'Due date passed', later: 'Due later' })[value] ?? value },
    ],
  });
  const [creating, setCreating] = createSignal(false);
  const [email, setEmail] = createSignal('');
  const [amount, setAmount] = createSignal('');
  const [dueDate, setDueDate] = createSignal('');
  const [note, setNote] = createSignal('');
  const [saving, setSaving] = createSignal(false);

  const change = async (debt: Debt, next: 'cleared' | 'written_off' | 'open') => {
    const confirmed = await confirm({
      title: next === 'cleared' ? `Mark ${usd(debt.balance_usd_micros)} as settled?` : next === 'written_off' ? `Forgive ${usd(debt.balance_usd_micros)}?` : 'Reopen this debt?',
      body: <p>{next === 'open' ? 'The balance counts again and can block renewals.' : `${debt.email}: the balance stops blocking renewals. The change is recorded in the audit log.`}</p>,
      confirmLabel: next === 'cleared' ? 'Settle' : next === 'written_off' ? 'Forgive' : 'Reopen',
      danger: next === 'written_off',
    });
    if (!confirmed) return;
    try {
      await dataToolsRequest('admin_debt_update', { id: debt.id, status: next });
      props.onNotice('Debt updated.');
      await zone.load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to update the debt.');
    }
  };

  const create = async () => {
    setSaving(true);
    try {
      await dataToolsRequest('admin_debt_create', { email: email(), amountUsd: Number(amount()), dueDate: dueDate() || undefined, note: note() });
      props.onNotice('Debt recorded.');
      setCreating(false); setEmail(''); setAmount(''); setDueDate(''); setNote('');
      await zone.load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to record the debt.');
    } finally {
      setSaving(false);
    }
  };

  const debts = list.rows;
  return (
    <div>
      <ListBar id="debts" part="admin_debts" label="debts" period={period} list={list} onRefresh={zone.load} tools={<>
        <ExportCsvButton filename="debts" disabled={!debts().length} headers={['Customer', 'Balance USD', 'Status', 'Due', 'Source', 'Updated']} rows={() => debts().map((d) => [d.email, Number(d.balance_usd_micros) / 1_000_000, d.status, d.due_date, d.source_system, d.updated_at])} />
        <Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={() => setCreating(true)}>Record a debt</Button></Show>
      </>}>
        <TextFilter id="debt-search" label="Customer email" value={query()} onApply={setQuery} />
        <Select id="debt-status" size="sm" labelText="Status" hideLabel value={status()} options={DEBT_STATUSES} onChange={(event) => setStatus(event.currentTarget.value)} />
      </ListBar>
      <p>Open balance shown: <strong>{usd(debts().filter((d) => d.status === 'open').reduce((sum, d) => sum + Number(d.balance_usd_micros || 0), 0))}</strong> across {debts().filter((d) => d.status === 'open').length} open debts.</p>
      <ZoneRows zone={zone} columns={6} label="debts" empty={!debts().length} emptyList={<EmptyList label="debts" period={period} list={{ active: () => list.active() || Boolean(query()), total: () => 1, clear: () => { list.clear(); setQuery(''); } }} />}>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Customer debts">
          <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Balance</TableHeader><TableHeader>Status</TableHeader><TableHeader>Due</TableHeader><TableHeader>Source</TableHeader><TableHeader /></TableRow></TableHead>
          <TableBody>
            <For each={debts()}>
              {(debt) => (
                <TableRow>
                  <TableCell>{debt.email || debt.user_id}</TableCell>
                  <TableCell>{usd(debt.balance_usd_micros)}</TableCell>
                  <TableCell><State type={TAG[debt.status] || 'gray'}>{label(debt.status)}</State></TableCell>
                  <TableCell>{day(debt.due_date)}</TableCell>
                  <TableCell>{debt.source_system === 'admin_manual' ? 'Manual' : 'Legacy import'}</TableCell>
                  <TableCell>
                    <Show when={canWrite() && debt.status !== 'cleared' && debt.status !== 'written_off'}><Button size="sm" kind="tertiary" onClick={() => void change(debt, 'cleared')}>Settle</Button>{' '}<Button size="sm" kind="danger--ghost" onClick={() => void change(debt, 'written_off')}>Forgive</Button></Show>
                    <Show when={canWrite() && (debt.status === 'cleared' || debt.status === 'written_off')}><Button size="sm" kind="ghost" onClick={() => void change(debt, 'open')}>Reopen</Button></Show>
                  </TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
      </ZoneRows>
      <Modal open={creating()} modalHeading="Record a debt" primaryButtonText="Save" secondaryButtonText="Cancel" primaryButtonDisabled={saving() || !email() || !(Number(amount()) > 0)} onRequestClose={() => setCreating(false)} onRequestSubmit={() => void create()}>
        <p class="admin-modal-intro">Adds an amount owed to an existing customer. Open debts block renewals until settled or forgiven.</p>
        <div class="admin-form-stack">
          <TextInput id="debt-email" labelText="Customer email" value={email()} onInput={(event) => setEmail(event.currentTarget.value)} />
          <TextInput id="debt-amount" labelText="Amount (USD)" type="number" value={amount()} onInput={(event) => setAmount(event.currentTarget.value)} />
          <TextInput id="debt-due" labelText="Due date (optional)" type="date" value={dueDate()} onInput={(event) => setDueDate(event.currentTarget.value)} />
          <TextInput id="debt-note" labelText="Internal note" value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
        </div>
      </Modal>
    </div>
  );
}

/* ---------------- API keys ---------------- */

type ApiKey = { id: string; user_id: string; email: string; name: string; key_prefix: string; last_used_at: string | null; expires_at: string | null; revoked_at: string | null; created_at: string; requests30d: number; costUsdMicros30d: number };

const KEY_FILTERS = [{ value: 'active', text: 'Active keys' }, { value: 'all', text: 'All keys' }];

function KeyStatus(props: { apiKey: ApiKey }) {
  return (
    <Show when={!props.apiKey.revoked_at} fallback={<State type="gray">Revoked</State>}>
      <Show when={!(props.apiKey.expires_at && new Date(props.apiKey.expires_at) < new Date())} fallback={<State type="magenta">Expired</State>}>
        <State type="green">Active</State>
      </Show>
    </Show>
  );
}

export function ApiKeysPanel(props: Notify) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [query, setQuery] = createSignal('');
  const [activeOnly, setActiveOnly] = createSignal(true);
  // The keys are all listed; the period is the one of the requests and of the money spent.
  const period = createPeriod('api-keys', { anyTime: false });
  const zone = createZone({
    read: () => dataToolsRequest<{ keys: ApiKey[] }>('admin_api_keys', { query: query(), activeOnly: activeOnly(), ...period.range() }),
    when: () => JSON.stringify([query(), activeOnly(), period.value()]), onError: props.onError, message: 'Unable to load the API keys.',
  });
  const list = createListFilter(() => zone.data()?.keys ?? [], {
    text: (key) => `${key.email} ${key.name} ${key.key_prefix}`,
    facets: [{ id: 'use', all: 'Used or not', value: (key) => (key.requests30d ? 'yes' : 'no'), text: (value) => `${value === 'yes' ? 'Used' : 'Not used'} ${inPeriodText(period.value())}` }],
  });

  const revoke = async (key: ApiKey) => {
    const confirmed = await confirm({
      title: `Revoke key ${key.key_prefix}?`,
      body: <p>{key.email}: the key stops working immediately. This cannot be undone; the customer can create a new key.</p>,
      confirmLabel: 'Revoke key', danger: true,
    });
    if (!confirmed) return;
    try {
      await dataToolsRequest('admin_api_key_revoke', { id: key.id });
      props.onNotice('API key revoked.');
      await zone.load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to revoke the key.');
    }
  };

  const keys = list.rows;
  return (
    <div>
      <ListBar id="keys" part="admin_api_keys" label="API keys" period={period} list={list} onRefresh={zone.load}>
        <TextFilter id="key-search" label="Customer email" value={query()} onApply={setQuery} />
        <Select id="key-filter" size="sm" labelText="Show" hideLabel value={activeOnly() ? 'active' : 'all'} options={KEY_FILTERS} onChange={(event) => setActiveOnly(event.currentTarget.value === 'active')} />
      </ListBar>
      <ZoneRows zone={zone} columns={7} label="API keys" empty={!keys().length} emptyList={<EmptyList label="API keys" list={{ active: () => list.active() || Boolean(query()), total: () => 1, clear: () => { list.clear(); setQuery(''); } }} />}>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Customer API keys">
          <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Key</TableHeader><TableHeader>Requests, {periodText(period.value()).toLowerCase()}</TableHeader><TableHeader>Spent, {periodText(period.value()).toLowerCase()}</TableHeader><TableHeader>Last used</TableHeader><TableHeader>Status</TableHeader><TableHeader /></TableRow></TableHead>
          <TableBody>
            <For each={keys()}>
              {(key) => (
                <TableRow>
                  <TableCell>{key.email || key.user_id}</TableCell>
                  <TableCell><strong>{key.name}</strong><br /><small>{key.key_prefix}</small></TableCell>
                  <TableCell>{key.requests30d}</TableCell>
                  <TableCell>{usd(key.costUsdMicros30d)}</TableCell>
                  <TableCell>{day(key.last_used_at)}</TableCell>
                  <TableCell><KeyStatus apiKey={key} /></TableCell>
                  <TableCell><Show when={canWrite() && !key.revoked_at}><Button size="sm" kind="danger--ghost" onClick={() => void revoke(key)}>Revoke</Button></Show></TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
      </ZoneRows>
    </div>
  );
}

/* ---------------- Newsletter ---------------- */

type Subscriber = { id: string; email: string; user_id: string | null; status: string; source: string; subscribed_at: string; unsubscribed_at: string | null };

const NEWSLETTER_STATUSES = [{ value: 'active', text: 'Active' }, { value: 'unsubscribed', text: 'Unsubscribed' }, { value: 'all', text: 'All statuses' }];

export function NewsletterPanel(props: Notify) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [status, setStatus] = createSignal('active');
  const [query, setQuery] = createSignal('');
  const period = createPeriod('newsletter');
  const zone = createZone({
    read: () => dataToolsRequest<{ subscribers: Subscriber[]; total: number }>('admin_newsletter', { status: status() === 'all' ? '' : status(), query: query(), ...period.range() }),
    when: () => JSON.stringify([status(), query(), period.value()]), onError: props.onError, message: 'Unable to load the subscribers.',
  });
  const list = createListFilter(() => zone.data()?.subscribers ?? [], {
    text: (row) => row.email,
    facets: [{ id: 'source', all: 'All sources', value: (row) => row.source }, { id: 'account', all: 'With or without account', value: (row) => (row.user_id ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'Has an account' : 'No account') }],
  });

  const unsubscribe = async (subscriber: Subscriber) => {
    const confirmed = await confirm({
      title: `Unsubscribe ${subscriber.email}?`,
      body: <p>The address stops receiving the newsletter. Use this for removal requests. The change is recorded in the audit log.</p>,
      confirmLabel: 'Unsubscribe', danger: true,
    });
    if (!confirmed) return;
    try {
      await dataToolsRequest('admin_newsletter_unsubscribe', { id: subscriber.id });
      props.onNotice('Subscriber removed from the newsletter.');
      await zone.load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to unsubscribe this address.');
    }
  };

  const rows = list.rows;
  return (
    <div>
      <ListBar id="news" part="admin_newsletter" label="newsletter subscribers" period={period} list={list} onRefresh={zone.load}
        tools={<ExportCsvButton filename="newsletter-subscribers" disabled={!rows().length} headers={['Email', 'Status', 'Source', 'Subscribed', 'Unsubscribed']} rows={() => rows().map((r) => [r.email, r.status, r.source, r.subscribed_at, r.unsubscribed_at])} />}>
        <TextFilter id="news-search" label="Email contains" value={query()} onApply={setQuery} />
        <Select id="news-status" size="sm" labelText="Status" hideLabel value={status()} options={NEWSLETTER_STATUSES} onChange={(event) => setStatus(event.currentTarget.value)} />
      </ListBar>
      <ZoneRows zone={zone} columns={5} label="subscribers" empty={!rows().length} emptyList={<EmptyList label="subscribers" period={period} list={{ active: () => list.active() || Boolean(query()), total: () => (list.total() || query() ? 1 : 0), clear: () => { list.clear(); setQuery(''); } }} />}>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Newsletter subscribers">
          <TableHead><TableRow><TableHeader>Email</TableHeader><TableHeader>Status</TableHeader><TableHeader>Source</TableHeader><TableHeader>Subscribed</TableHeader><TableHeader /></TableRow></TableHead>
          <TableBody>
            <For each={rows().slice(0, 500)}>
              {(row) => (
                <TableRow>
                  <TableCell>{row.email}</TableCell>
                  <TableCell><State type={TAG[row.status] || 'gray'}>{label(row.status)}</State></TableCell>
                  <TableCell>{row.source}</TableCell>
                  <TableCell>{day(row.subscribed_at)}</TableCell>
                  <TableCell><Show when={canWrite() && row.status === 'active'}><Button size="sm" kind="danger--ghost" onClick={() => void unsubscribe(row)}>Unsubscribe</Button></Show></TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
      </ZoneRows>
      <Show when={rows().length > 500}><InlineNotification lowContrast hideCloseButton kind="info" title="Showing the first 500" subtitle="Export the CSV for the full list." /></Show>
    </div>
  );
}

/* ---------------- Donations ---------------- */

type Donation = { id: string; reference: string; gateway: string; amount_usd_micros: number; status: string; failure_reason: string | null; created_at: string };

const DONATION_STATUSES = options(['completed', 'pending', 'created', 'failed', 'cancelled', 'all'], (item) => (item === 'all' ? 'All statuses' : label(item)));

export function DonationsPanel(props: Pick<Notify, 'onError'>) {
  const [status, setStatus] = createSignal('completed');
  const period = createPeriod('donations');
  const zone = createZone({
    read: () => dataToolsRequest<{ donations: Donation[]; totals: { completedCount: number; completedUsdMicros: number } }>('admin_donations', { status: status() === 'all' ? '' : status(), ...period.range() }),
    when: () => `${status()} ${period.value()}`, onError: props.onError, message: 'Unable to load the donations.',
  });
  const list = createListFilter(() => zone.data()?.donations ?? [], { text: (row) => `${row.reference} ${row.gateway} ${row.failure_reason || ''}`, facets: [{ id: 'gateway', all: 'All gateways', value: (row) => row.gateway }] });
  const rows = list.rows;
  return (
    <div>
      <ListBar id="donations" part="admin_donations" label="donations" period={period} list={list} search="Reference or gateway" onRefresh={zone.load}
        tools={<ExportCsvButton filename="donations" disabled={!rows().length} headers={['Reference', 'Gateway', 'Amount USD', 'Status', 'Created', 'Failure']} rows={() => rows().map((r) => [r.reference, r.gateway, Number(r.amount_usd_micros) / 1_000_000, r.status, r.created_at, r.failure_reason])} />}>
        <Select id="don-status" size="sm" labelText="Status" hideLabel value={status()} options={DONATION_STATUSES} onChange={(event) => setStatus(event.currentTarget.value)} />
      </ListBar>
      <p>Completed {inPeriodText(period.value())}: <strong>{usd(zone.data()?.totals.completedUsdMicros)}</strong> from {zone.data()?.totals.completedCount ?? 0} donations.</p>
      <ZoneRows zone={zone} columns={5} label="donations" empty={!rows().length} emptyList={<EmptyList label="donations" period={period} list={list} />}>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Donations">
          <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Reference</TableHeader><TableHeader>Gateway</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader></TableRow></TableHead>
          <TableBody>
            <For each={rows().slice(0, 500)}>
              {(row) => (
                <TableRow>
                  <TableCell>{day(row.created_at)}</TableCell>
                  <TableCell>{row.reference}</TableCell>
                  <TableCell>{label(row.gateway)}</TableCell>
                  <TableCell>{usd(row.amount_usd_micros)}</TableCell>
                  <TableCell><State type={TAG[row.status] || 'gray'}>{label(row.status)}</State><Show when={row.failure_reason}><br /><small>{row.failure_reason}</small></Show></TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
      </ZoneRows>
    </div>
  );
}

/* ---------------- Spending cashback ---------------- */

type CashbackData = {
  thresholdMicros: number;
  cycles: Array<{ user_id: string; email: string; cycle_started_at: string | null; spent_micros: number; updated_at: string }>;
  awards: Array<{ id: string; user_id: string; email: string; spent_micros: number; cashback_micros: number; awarded_at: string }>;
  totals: { awardedMicros: number; awardCount: number; pendingLiabilityMicros: number; activeCycles: number };
};

type CashbackCycles = Pick<CashbackData, 'thresholdMicros' | 'cycles'> & { totals: Pick<CashbackData['totals'], 'pendingLiabilityMicros' | 'activeCycles'> };
type CashbackAwards = Pick<CashbackData, 'awards'> & { totals: Pick<CashbackData['totals'], 'awardedMicros' | 'awardCount'> };

function CashbackCyclesTab(props: Pick<Notify, 'onError'>) {
  const zone = createZone({ read: () => dataToolsRequest<CashbackCycles>('admin_cashback', { part: 'cycles' }), onError: props.onError, message: 'Unable to load the cashback cycles.' });
  const threshold = () => Number(zone.data()?.thresholdMicros || 0);
  const list = createListFilter(() => zone.data()?.cycles ?? [], {
    text: (row) => `${row.email} ${row.user_id}`,
    facets: [{ id: 'reached', all: 'Any progress', value: (row) => (Number(row.spent_micros) >= threshold() ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'Cashback due' : 'Not reached yet') }],
  });
  return (
    <>
      <ListBar id="cashback-cycles" part="admin_cashback#cycles" label="the cycles in progress" list={list} search="Customer email" onRefresh={zone.load} />
      <Show when={zone.data()}>{(data) => <p>Cashback due on cycles already above {usd(data().thresholdMicros)}: <strong>{usd(data().totals.pendingLiabilityMicros)}</strong>. Cycles in progress: {data().totals.activeCycles}.</p>}</Show>
      <ZoneRows zone={zone} columns={4} label="the cycles in progress" empty={!list.rows().length} emptyList={<EmptyList label="cycles in progress" list={list} />}>
        <TableContainer class="admin-table-container">
          <Table size="md" aria-label="Cashback cycles in progress">
            <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Spent in cycle</TableHeader><TableHeader>Started</TableHeader><TableHeader>Progress</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={list.rows().slice(0, 200)}>
                {(row) => (
                  <TableRow>
                    <TableCell>{row.email || row.user_id}</TableCell>
                    <TableCell>{usd(row.spent_micros)}</TableCell>
                    <TableCell>{day(row.cycle_started_at)}</TableCell>
                    <TableCell>{Math.min(100, Math.round((Number(row.spent_micros) / threshold()) * 100))}%</TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </ZoneRows>
      <Show when={list.rows().length > 200}><InlineNotification lowContrast hideCloseButton kind="info" title="Showing the first 200" subtitle="Search a customer to find the others." /></Show>
    </>
  );
}

function CashbackAwardsTab(props: Pick<Notify, 'onError'>) {
  const period = createPeriod('cashback-awards');
  const zone = createZone({ read: () => dataToolsRequest<CashbackAwards>('admin_cashback', { part: 'awards', ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load the cashback awards.' });
  const list = createListFilter(() => zone.data()?.awards ?? [], { text: (row) => `${row.email} ${row.user_id}` });
  return (
    <>
      <ListBar id="cashback-awards" part="admin_cashback#awards" label="the awards" period={period} list={list} search="Customer email" onRefresh={zone.load}
        tools={<ExportCsvButton filename="cashback-awards" disabled={!list.rows().length} headers={['Customer', 'Spent USD', 'Cashback USD', 'Awarded']} rows={() => list.rows().map((a) => [a.email, Number(a.spent_micros) / 1_000_000, Number(a.cashback_micros) / 1_000_000, a.awarded_at])} />} />
      <Show when={zone.data()}>{(data) => <p>Paid {inPeriodText(period.value())}: <strong>{usd(data().totals.awardedMicros)}</strong> in {data().totals.awardCount} awards.</p>}</Show>
      <ZoneRows zone={zone} columns={4} label="the awards" empty={!list.rows().length} emptyList={<EmptyList label="awards" period={period} list={list} />}>
        <TableContainer class="admin-table-container">
          <Table size="md" aria-label="Cashback awards">
            <TableHead><TableRow><TableHeader>Awarded</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Spent</TableHeader><TableHeader>Cashback</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={list.rows()}>
                {(row) => (
                  <TableRow>
                    <TableCell>{day(row.awarded_at)}</TableCell>
                    <TableCell>{row.email || row.user_id}</TableCell>
                    <TableCell>{usd(row.spent_micros)}</TableCell>
                    <TableCell>{usd(row.cashback_micros)}</TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </ZoneRows>
    </>
  );
}

export function CashbackPanel(props: Pick<Notify, 'onError'>) {
  return (
    <Tabs label="Spending cashback" titles={['Cycles in progress', 'Awards']} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
      <TabPanel><CashbackCyclesTab onError={props.onError} /></TabPanel>
      <TabPanel><CashbackAwardsTab onError={props.onError} /></TabPanel>
    </Tabs>
  );
}
