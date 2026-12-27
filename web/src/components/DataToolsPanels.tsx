import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type JSX } from 'solid-js';
import { Add, Button, Download, InlineNotification, Modal, Select, TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { downloadCsv } from '@/lib/csv';
import { useConfirm } from './ConfirmDialog';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';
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

/** Loads data on mount, when the filters change and on demand. */
function createTool<T>(action: string, params: () => Record<string, unknown>, onError: (message: string) => void) {
  const [state, setState] = createSignal<{ key: string; data: T | null }>({ key: '', data: null });
  const [tick, setTick] = createSignal(0);
  const key = createMemo(() => `${tick()}:${JSON.stringify(params())}`);
  createEffect(on(key, (current) => {
    let active = true;
    dataToolsRequest<T>(action, JSON.parse(current.slice(current.indexOf(':') + 1)))
      .then((data) => { if (active) setState({ key: current, data }); })
      .catch((error) => {
        if (!active) return;
        setState({ key: current, data: null });
        onError(error instanceof Error ? error.message : 'Unable to load this section.');
      });
    onCleanup(() => { active = false; });
  }));
  const reload = async () => { setTick((value) => value + 1); };
  return { data: () => state().data, loading: () => state().key !== key(), reload };
}

function Toolbar(props: { children: JSX.Element }) {
  return <div class="admin-data-toolbar">{props.children}</div>;
}

function Busy(props: { loading: boolean }) {
  return <Show when={props.loading}><TableSkeleton columns={6} /></Show>;
}

const options = (values: string[], text: (value: string) => string = label) => values.map((value) => ({ value, text: text(value) }));

/* ---------------- Debts ---------------- */

type Debt = { id: string; user_id: string; email: string; balance_usd_micros: number; status: string; due_date: string | null; source_system: string; created_at: string; updated_at: string };

const DEBT_STATUSES = options(['open', 'pending', 'overdue', 'disputed', 'cleared', 'written_off', 'all'], (item) => (item === 'all' ? 'All' : label(item)));

export function DebtsPanel(props: Notify) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [status, setStatus] = createSignal('open');
  const [query, setQuery] = createSignal('');
  const [applied, setApplied] = createSignal('');
  const tool = createTool<{ debts: Debt[]; totals: { openMicros: number; count: number } }>('admin_debts', () => ({ status: status() === 'all' ? '' : status(), query: applied() }), (message) => props.onError(message));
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
      await tool.reload();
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
      await tool.reload();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to record the debt.');
    } finally {
      setSaving(false);
    }
  };

  const debts = () => tool.data()?.debts || [];
  return (
    <div>
      <Toolbar>
        <Select id="debt-status" size="sm" labelText="Status" value={status()} options={DEBT_STATUSES} onChange={(event) => setStatus(event.currentTarget.value)} />
        <TextInput id="debt-search" size="sm" labelText="Customer email" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') setApplied(query()); }} />
        <Button size="sm" kind="secondary" onClick={() => setApplied(query())}>Search</Button>
        <Refresh part="admin_debts" label="debts" onRefresh={tool.reload} />
        <Button size="sm" kind="ghost" renderIcon={Download} disabled={!debts().length} onClick={() => downloadCsv('debts', ['Customer', 'Balance USD', 'Status', 'Due', 'Source', 'Updated'], debts().map((d) => [d.email, Number(d.balance_usd_micros) / 1_000_000, d.status, d.due_date, d.source_system, d.updated_at]))}>Export CSV</Button>
        <Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={() => setCreating(true)}>Record a debt</Button></Show>
        <Busy loading={tool.loading() && !tool.data()} />
      </Toolbar>
      <p>Open balance shown: <strong>{usd(tool.data()?.totals.openMicros)}</strong> across {debts().filter((d) => d.status === 'open').length} open debts.</p>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Customer debts">
          <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Balance</TableHeader><TableHeader>Status</TableHeader><TableHeader>Due</TableHeader><TableHeader>Source</TableHeader><TableHeader /></TableRow></TableHead>
          <TableBody>
            <For each={debts()} fallback={<TableRow><TableCell colSpan={6}>{tool.loading() ? 'Loading' : 'No debts match.'}</TableCell></TableRow>}>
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
  const [applied, setApplied] = createSignal('');
  const [activeOnly, setActiveOnly] = createSignal(true);
  const tool = createTool<{ keys: ApiKey[] }>('admin_api_keys', () => ({ query: applied(), activeOnly: activeOnly() }), (message) => props.onError(message));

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
      await tool.reload();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to revoke the key.');
    }
  };

  const keys = () => tool.data()?.keys || [];
  return (
    <div>
      <Toolbar>
        <TextInput id="key-search" size="sm" labelText="Customer email" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') setApplied(query()); }} />
        <Select id="key-filter" size="sm" labelText="Show" value={activeOnly() ? 'active' : 'all'} options={KEY_FILTERS} onChange={(event) => setActiveOnly(event.currentTarget.value === 'active')} />
        <Button size="sm" kind="secondary" onClick={() => setApplied(query())}>Search</Button>
        <Refresh part="admin_api_keys" label="API keys" onRefresh={tool.reload} />
        <Busy loading={tool.loading() && !tool.data()} />
      </Toolbar>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Customer API keys">
          <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Key</TableHeader><TableHeader>Requests (30 days)</TableHeader><TableHeader>Spent (30 days)</TableHeader><TableHeader>Last used</TableHeader><TableHeader>Status</TableHeader><TableHeader /></TableRow></TableHead>
          <TableBody>
            <For each={keys()} fallback={<TableRow><TableCell colSpan={7}>{tool.loading() ? 'Loading' : 'No API keys match.'}</TableCell></TableRow>}>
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
    </div>
  );
}

/* ---------------- Newsletter ---------------- */

type Subscriber = { id: string; email: string; user_id: string | null; status: string; source: string; subscribed_at: string; unsubscribed_at: string | null };

const NEWSLETTER_STATUSES = [{ value: 'active', text: 'Active' }, { value: 'unsubscribed', text: 'Unsubscribed' }, { value: 'all', text: 'All' }];

export function NewsletterPanel(props: Notify) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [status, setStatus] = createSignal('active');
  const [query, setQuery] = createSignal('');
  const [applied, setApplied] = createSignal('');
  const tool = createTool<{ subscribers: Subscriber[]; total: number }>('admin_newsletter', () => ({ status: status() === 'all' ? '' : status(), query: applied() }), (message) => props.onError(message));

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
      await tool.reload();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to unsubscribe this address.');
    }
  };

  const rows = () => tool.data()?.subscribers || [];
  return (
    <div>
      <Toolbar>
        <Select id="news-status" size="sm" labelText="Status" value={status()} options={NEWSLETTER_STATUSES} onChange={(event) => setStatus(event.currentTarget.value)} />
        <TextInput id="news-search" size="sm" labelText="Email contains" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') setApplied(query()); }} />
        <Refresh part="admin_newsletter" label="newsletter subscribers" onRefresh={tool.reload} />
        <Button size="sm" kind="secondary" onClick={() => setApplied(query())}>Search</Button>
        <Button size="sm" kind="ghost" renderIcon={Download} disabled={!rows().length} onClick={() => downloadCsv('newsletter-subscribers', ['Email', 'Status', 'Source', 'Subscribed', 'Unsubscribed'], rows().map((r) => [r.email, r.status, r.source, r.subscribed_at, r.unsubscribed_at]))}>Export CSV</Button>
        <Busy loading={tool.loading() && !tool.data()} />
      </Toolbar>
      <p>{tool.data()?.total ?? 0} subscribers match.</p>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Newsletter subscribers">
          <TableHead><TableRow><TableHeader>Email</TableHeader><TableHeader>Status</TableHeader><TableHeader>Source</TableHeader><TableHeader>Subscribed</TableHeader><TableHeader /></TableRow></TableHead>
          <TableBody>
            <For each={rows().slice(0, 500)} fallback={<TableRow><TableCell colSpan={5}>{tool.loading() ? 'Loading' : 'No subscribers match.'}</TableCell></TableRow>}>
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
      <Show when={rows().length > 500}><InlineNotification lowContrast hideCloseButton kind="info" title="Showing the first 500" subtitle="Export the CSV for the full list." /></Show>
    </div>
  );
}

/* ---------------- Donations ---------------- */

type Donation = { id: string; reference: string; gateway: string; amount_usd_micros: number; status: string; failure_reason: string | null; created_at: string };

const DONATION_STATUSES = options(['completed', 'pending', 'created', 'failed', 'cancelled', 'all']);

export function DonationsPanel(props: Pick<Notify, 'onError'>) {
  const [status, setStatus] = createSignal('completed');
  const tool = createTool<{ donations: Donation[]; totals: { completedCount: number; completedUsdMicros: number } }>('admin_donations', () => ({ status: status() === 'all' ? '' : status() }), (message) => props.onError(message));
  const rows = () => tool.data()?.donations || [];
  return (
    <div>
      <Toolbar>
        <Select id="don-status" size="sm" labelText="Status" value={status()} options={DONATION_STATUSES} onChange={(event) => setStatus(event.currentTarget.value)} />
        <Refresh part="admin_donations" label="donations" onRefresh={tool.reload} />
        <Button size="sm" kind="ghost" renderIcon={Download} disabled={!rows().length} onClick={() => downloadCsv('donations', ['Reference', 'Gateway', 'Amount USD', 'Status', 'Created', 'Failure'], rows().map((r) => [r.reference, r.gateway, Number(r.amount_usd_micros) / 1_000_000, r.status, r.created_at, r.failure_reason]))}>Export CSV</Button>
        <Busy loading={tool.loading() && !tool.data()} />
      </Toolbar>
      <p>Completed: <strong>{usd(tool.data()?.totals.completedUsdMicros)}</strong> from {tool.data()?.totals.completedCount ?? 0} donations (latest 2000 rows).</p>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Donations">
          <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Reference</TableHeader><TableHeader>Gateway</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader></TableRow></TableHead>
          <TableBody>
            <For each={rows().slice(0, 500)} fallback={<TableRow><TableCell colSpan={5}>{tool.loading() ? 'Loading' : 'No donations match.'}</TableCell></TableRow>}>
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

export function CashbackPanel(props: Pick<Notify, 'onError'>) {
  const tool = createTool<CashbackData>('admin_cashback', () => ({}), (message) => props.onError(message));
  const data = tool.data;
  return (
    <div>
      <Toolbar>
        <Refresh part="admin_cashback" label="cashback" onRefresh={tool.reload} />
        <Button size="sm" kind="ghost" renderIcon={Download} disabled={!data()?.awards.length} onClick={() => downloadCsv('cashback-awards', ['Customer', 'Spent USD', 'Cashback USD', 'Awarded'], (data()?.awards || []).map((a) => [a.email, Number(a.spent_micros) / 1_000_000, Number(a.cashback_micros) / 1_000_000, a.awarded_at]))}>Export awards CSV</Button>
        <Busy loading={tool.loading() && !tool.data()} />
      </Toolbar>
      <p>
        Paid so far: <strong>{usd(data()?.totals.awardedMicros)}</strong> in {data()?.totals.awardCount ?? 0} awards. Cashback due on cycles already above {usd(data()?.thresholdMicros)}: <strong>{usd(data()?.totals.pendingLiabilityMicros)}</strong>. Cycles in progress: {data()?.totals.activeCycles ?? 0}.
      </p>
      <Tabs label="Spending cashback" titles={['Cycles in progress', 'Awards']} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
        <TabPanel>
          <TableContainer class="admin-table-container">
            <Table size="md" aria-label="Cashback cycles in progress">
              <TableHead><TableRow><TableHeader>Customer</TableHeader><TableHeader>Spent in cycle</TableHeader><TableHeader>Started</TableHeader><TableHeader>Progress</TableHeader></TableRow></TableHead>
              <TableBody>
                <For each={(data()?.cycles || []).slice(0, 200)} fallback={<TableRow><TableCell colSpan={4}>{tool.loading() ? 'Loading' : 'No cycle in progress.'}</TableCell></TableRow>}>
                  {(row) => (
                    <TableRow>
                      <TableCell>{row.email || row.user_id}</TableCell>
                      <TableCell>{usd(row.spent_micros)}</TableCell>
                      <TableCell>{day(row.cycle_started_at)}</TableCell>
                      <TableCell>{Math.min(100, Math.round((Number(row.spent_micros) / Number(data()?.thresholdMicros)) * 100))}%</TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </TableContainer>
        </TabPanel>
        <TabPanel>
          <TableContainer class="admin-table-container">
            <Table size="md" aria-label="Cashback awards">
              <TableHead><TableRow><TableHeader>Awarded</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Spent</TableHeader><TableHeader>Cashback</TableHeader></TableRow></TableHead>
              <TableBody>
                <For each={(data()?.awards || []).slice(0, 200)} fallback={<TableRow><TableCell colSpan={4}>{tool.loading() ? 'Loading' : 'No award yet.'}</TableCell></TableRow>}>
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
        </TabPanel>
      </Tabs>
    </div>
  );
}
