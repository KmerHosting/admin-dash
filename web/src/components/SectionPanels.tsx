import { createSignal, For, Show } from 'solid-js';
import { Button, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tag } from '@/carbon';
import type { AdminActivity, AdminAffiliate, AdminAuthSession, AdminPayment, AdminProductEvent, AdminSupportTicket, OAuthClient, OAuthConnection, Renewal } from '@/lib/admin-types';
import { authRequest } from '@/lib/api';
import { formatDate, formatUsdMicros, statusTag } from '@/lib/format';
import { ANY_TIME, createPeriod, customPeriod, periodLength, UNITS } from '@/lib/period';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { ExportCsvButton, TruncationNotice } from './ListTools';
import { McpConnectionsPanel } from './McpConnectionsPanel';
import { EventsPanel, PaymentsPanel, ReferralsPanel, SessionsPanel, SupportPanel } from './OperationsPanels';
import { State } from './StatusDot';
import { supportPriority, supportStatuses, supportStatusLabel } from './SupportThread';

// The lists of the console read from dashboard-auth. Each one loads by itself, for its own period
// (one hour first), with its own search, filters and refresh button.

type Notify = { onNotice: (message: string) => void; onError: (message: string) => void };
const LIMIT = 1000;
const words = (...values: unknown[]) => values.filter(Boolean).join(' ');

export function PaymentsSection(props: Pick<Notify, 'onError'>) {
  const period = createPeriod('payments');
  const zone = createZone({ read: () => authRequest<{ payments: AdminPayment[]; total?: number }>('/admin/payments', { limit: LIMIT, ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load the payments.' });
  const rows = () => zone.data()?.payments ?? [];
  const list = createListFilter(rows, {
    text: (item) => words(item.customerEmail, item.customerName, item.gateway, item.payment_method, item.status, item.invoice_id, item.transaction_uuid, item.failure_reason),
    facets: [{ id: 'status', all: 'All statuses', value: (item) => item.status }, { id: 'gateway', all: 'All gateways', value: (item) => item.gateway }, { id: 'method', all: 'All methods', value: (item) => item.payment_method }],
  });
  return <>
    <ListBar id="payments" part="/admin/payments" label="payments" period={period} list={list} search="Customer, invoice or failure" onRefresh={zone.load}
      tools={<ExportCsvButton filename="payments" disabled={!list.rows().length} headers={['Date', 'Customer', 'Gateway', 'Method', 'Status', 'Requested USD', 'Amount XAF', 'Invoice', 'Failure']} rows={() => list.rows().map((item) => [item.created_at, item.customerEmail, item.gateway, item.payment_method, item.status, Number(item.requested_usd_micros) / 1_000_000, item.amount_xaf, item.invoice_id, item.failure_reason])} />} />
    <TruncationNotice loaded={rows().length} total={zone.data()?.total ?? null} limit={LIMIT} />
    <ZoneRows zone={zone} columns={7} label="payments" empty={!list.rows().length} emptyList={<EmptyList label="payments" period={period} list={list} />}><PaymentsPanel payments={list.rows()} /></ZoneRows>
  </>;
}

/* ---- Renewals look ahead: due in the next hours or days, or overdue ---- */

const OVERDUE = 'overdue';
const DUE = [60, 360, 1440, 7 * 1440, 30 * 1440, 90 * 1440];
let lastDue = '1440';

function DueSelect(props: { value: string; onChange: (value: string) => void }) {
  const [typing, setTyping] = createSignal(false);
  const [amount, setAmount] = createSignal('2');
  const [unit, setUnit] = createSignal('1440');
  const options = () => {
    const known = [...DUE];
    const minutes = Number(props.value);
    if (minutes > 0 && !known.includes(minutes)) known.push(minutes);
    return [{ value: OVERDUE, text: 'Overdue' }, ...known.sort((a, b) => a - b).map((value) => ({ value: String(value), text: `Due in the next ${periodLength(value)}` })), { value: String(ANY_TIME), text: 'Any date' }, { value: 'custom', text: 'Custom time' }];
  };
  const minutes = () => customPeriod(amount(), unit());
  const apply = () => { const next = minutes(); if (next) { props.onChange(String(next)); setTyping(false); } };
  return (
    <span class="list-period">
      <Select id="renewals-due" size="sm" labelText="Due" hideLabel value={typing() ? 'custom' : props.value} options={options()} onChange={(event) => { const next = event.currentTarget.value; if (next === 'custom') setTyping(true); else { setTyping(false); props.onChange(next); } }} />
      <Show when={typing()}>
        <input id="renewals-due-amount" class="cds--text-input cds--text-input--sm list-period__amount" aria-label="Length" type="number" min="1" step="any" value={amount()} onInput={(event) => setAmount(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') apply(); }} />
        <Select id="renewals-due-unit" size="sm" labelText="Unit" hideLabel value={unit()} options={UNITS} onChange={(event) => setUnit(event.currentTarget.value)} />
        <Button size="sm" kind="tertiary" disabled={minutes() === null} onClick={apply}>Apply</Button>
      </Show>
    </span>
  );
}

export function RenewalsSection(props: Pick<Notify, 'onError'> & { onRemind: (renewal: Renewal) => void }) {
  const canWrite = useCanWrite();
  const [due, setDue] = createSignal(lastDue);
  const body = () => due() === OVERDUE ? { overdue: true } : Number(due()) === ANY_TIME ? {} : { dueTo: new Date(Math.ceil(Date.now() / 300_000) * 300_000 + Number(due()) * 60_000).toISOString() };
  const zone = createZone({ read: () => authRequest<{ renewals: Renewal[] }>('/admin/renewals', { limit: LIMIT, ...body() }), when: due, onError: props.onError, message: 'Unable to load the renewals.' });
  const rows = () => zone.data()?.renewals ?? [];
  const list = createListFilter(rows, {
    text: (item) => words(item.customerEmail, item.customerName, item.name, item.plan, item.product),
    facets: [{ id: 'product', all: 'All products', value: (item) => item.product }, { id: 'status', all: 'All statuses', value: (item) => item.status }, { id: 'auto', all: 'Auto-renew on or off', value: (item) => (item.autoRenew ? 'on' : 'off'), text: (value) => `Auto-renew ${value}` }],
  });
  const choose = (value: string) => { lastDue = value; setDue(value); };
  return <>
    <ListBar id="renewals" part="/admin/renewals" label="renewals" list={list} search="Customer, service or plan" onRefresh={zone.load}
      tools={<ExportCsvButton filename="renewals" disabled={!list.rows().length} headers={['Due', 'Customer', 'Service', 'Plan', 'Product', 'Amount USD', 'Status']} rows={() => list.rows().map((item) => [item.renewsAt, item.customerEmail, item.name, item.plan, item.product, item.amountMicros === null || item.amountMicros === undefined ? '' : Number(item.amountMicros) / 1_000_000, item.status])} />}>
      <DueSelect value={due()} onChange={choose} />
    </ListBar>
    <TruncationNotice loaded={rows().length} limit={LIMIT} />
    <ZoneRows zone={zone} columns={7} label="renewals" empty={!list.rows().length} emptyList={<EmptyList label={due() === OVERDUE ? 'overdue renewals' : Number(due()) ? `renewals due in the next ${periodLength(Number(due()))}` : 'renewals'} list={list} />}>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Renewals">
          <TableHead><TableRow><TableHeader>Due</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Service</TableHeader><TableHeader>Product</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
          <TableBody>
            <For each={list.rows()}>
              {(renewal) => (
                <TableRow>
                  <TableCell>{formatDate(renewal.renewsAt, true)}</TableCell><TableCell>{renewal.customerEmail || 'Unlinked'}</TableCell><TableCell><strong>{renewal.name}</strong><br /><small>{renewal.plan || renewal.product}</small></TableCell><TableCell><Tag size="sm" type="blue">{renewal.product}</Tag></TableCell><TableCell>{formatUsdMicros(renewal.amountMicros)}</TableCell><TableCell><State type={statusTag(renewal.status)}>{renewal.status}</State></TableCell>
                  <TableCell><Show when={canWrite()} fallback="—"><Button size="sm" kind="ghost" disabled={!renewal.userId} onClick={() => props.onRemind(renewal)}>Remind</Button></Show></TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
    </ZoneRows>
  </>;
}

/* ---- Support: what is not closed first, however old it is ---- */

const isClosed = (status: string) => ['closed', 'completed', 'sent'].includes(status);

export function SupportSection(props: Pick<Notify, 'onError'>) {
  const period = createPeriod('support', { start: ANY_TIME });
  const [status, setStatus] = createSignal('open_all');
  const zone = createZone({ read: () => authRequest<{ tickets: AdminSupportTicket[]; total?: number }>('/admin/support', { limit: 500, ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load the support requests.' });
  const all = () => zone.data()?.tickets ?? [];
  const rows = () => all().filter((item) => status() === '' || (status() === 'open_all' ? !isClosed(item.status) : item.status === status()));
  const list = createListFilter(rows, {
    text: (item) => words(item.customerEmail, item.customerName, item.reference, item.subject, item.message),
    facets: [{ id: 'priority', all: 'All priorities', value: (item) => supportPriority(item.priority).label }, { id: 'department', all: 'All departments', value: (item) => item.recipient, text: (value) => value }],
  });
  const statuses = () => [{ value: 'open_all', text: `Not closed (${all().filter((item) => !isClosed(item.status)).length})` }, { value: '', text: `All statuses (${all().length})` }, ...supportStatuses.map(([value]) => ({ value, text: `${supportStatusLabel(value)} (${all().filter((item) => item.status === value).length})` }))];
  return <>
    <ListBar id="support" part="/admin/support" label="support requests" period={period} list={list} search="Customer, subject or number" onRefresh={zone.load}>
      <Select id="support-status" size="sm" labelText="Status" hideLabel value={status()} options={statuses()} onChange={(event) => setStatus(event.currentTarget.value)} />
    </ListBar>
    <TruncationNotice loaded={all().length} total={zone.data()?.total ?? null} limit={500} />
    <ZoneRows zone={zone} columns={7} label="support requests" empty={!list.rows().length} emptyList={<EmptyList label={status() === 'open_all' ? 'open support requests' : 'support requests'} period={period} list={list} good={status() === 'open_all'} />}><SupportPanel tickets={list.rows()} onChanged={() => void zone.load()} /></ZoneRows>
  </>;
}

export function EventsSection(props: Pick<Notify, 'onError'>) {
  const period = createPeriod('events');
  const zone = createZone({ read: () => authRequest<{ events: AdminProductEvent[]; total?: number }>('/admin/events', { limit: LIMIT, ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load the customer events.' });
  const rows = () => zone.data()?.events ?? [];
  const list = createListFilter(rows, {
    text: (item) => words(item.customerEmail, item.customerName, item.product, item.event_type, item.title, item.message),
    facets: [{ id: 'product', all: 'All products', value: (item) => item.product, text: (value) => value }, { id: 'type', all: 'All events', value: (item) => item.event_type }, { id: 'severity', all: 'All severities', value: (item) => item.severity }],
  });
  return <>
    <ListBar id="events" part="/admin/events" label="customer events" period={period} list={list} search="Customer or message" onRefresh={zone.load} />
    <TruncationNotice loaded={rows().length} total={zone.data()?.total ?? null} limit={LIMIT} />
    <ZoneRows zone={zone} columns={6} label="customer events" empty={!list.rows().length} emptyList={<EmptyList label="customer events" period={period} list={list} />}><EventsPanel events={list.rows()} /></ZoneRows>
  </>;
}

export function ActivitySection(props: Pick<Notify, 'onError'>) {
  const period = createPeriod('activity', { anyTime: false });
  const zone = createZone({ read: () => authRequest<{ activity: AdminActivity[] }>('/admin/activity', { limit: LIMIT, ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load the delivery activity.' });
  const rows = () => zone.data()?.activity ?? [];
  const list = createListFilter(rows, {
    text: (item) => words(item.customerEmail, item.customerName, item.title, item.source, item.error),
    facets: [{ id: 'type', all: 'Reminders and emails', value: (item) => item.type }, { id: 'source', all: 'All products', value: (item) => item.source, text: (value) => value }, { id: 'status', all: 'All statuses', value: (item) => item.status }],
  });
  return <>
    <ListBar id="activity" part="/admin/activity" label="delivery activity" period={period} list={list} search="Customer or subject" onRefresh={zone.load}
      tools={<ExportCsvButton filename="delivery-activity" disabled={!list.rows().length} headers={['Date', 'Type', 'Customer', 'Subject', 'Product', 'Status', 'Error']} rows={() => list.rows().map((item) => [item.occurredAt, item.type, item.customerEmail, item.title, item.source, item.status, item.error])} />} />
    <TruncationNotice loaded={rows().length} limit={LIMIT} />
    <ZoneRows zone={zone} columns={6} label="delivery activity" empty={!list.rows().length} emptyList={<EmptyList label="reminders or emails" period={period} list={list} />}>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Reminder and email activity">
          <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Type</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Subject</TableHeader><TableHeader>Product</TableHeader><TableHeader>Status</TableHeader></TableRow></TableHead>
          <TableBody>
            <For each={list.rows()}>
              {(item) => (
                <TableRow>
                  <TableCell>{formatDate(item.occurredAt, true)}</TableCell><TableCell>{item.type}</TableCell><TableCell>{item.customerEmail || 'Unlinked'}</TableCell><TableCell><strong>{item.title}</strong><Show when={item.error}><br /><small>{item.error}</small></Show></TableCell><TableCell>{item.source}</TableCell><TableCell><State type={statusTag(item.status)}>{item.status}</State></TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
    </ZoneRows>
  </>;
}

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

export function SessionsSection(props: Notify) {
  const confirm = useConfirm();
  const period = createPeriod('sessions');
  const [revokingId, setRevokingId] = createSignal<string | null>(null);
  const zone = createZone({ read: () => authRequest<{ sessions: AdminAuthSession[] }>('/admin/sessions', period.range()), when: period.value, onError: props.onError, message: 'Unable to load the active sessions.' });
  const list = createListFilter(() => zone.data()?.sessions ?? [], {
    text: (item) => words(item.email, item.full_name, item.ip_address, item.user_agent, item.session_id),
    facets: [{ id: 'aal', all: 'All sign-in levels', value: (item) => String(item.aal || 'aal1'), text: (value) => (value === 'aal2' ? 'Two steps' : 'One step') }],
  });
  const revoke = async (session: AdminAuthSession) => {
    const confirmed = await confirm({ title: `Log out ${session.email}?`, body: <><p>This ends the active session immediately.</p><p>{session.ip_address || 'Unknown IP'} · {session.session_id}</p></>, confirmLabel: 'Log out session', danger: true });
    if (!confirmed) return;
    setRevokingId(session.session_id);
    try {
      await authRequest('/admin/sessions/revoke', { sessionId: session.session_id });
      zone.set((data) => ({ ...data, sessions: data.sessions.filter((item) => item.session_id !== session.session_id) }));
      props.onNotice(`Customer session revoked for ${session.email}.`);
    } catch (reason) {
      props.onError(errorText(reason, 'Unable to revoke the customer session.'));
    } finally { setRevokingId(null); }
  };
  return <>
    <ListBar id="sessions" part="/admin/sessions" label="active sessions" period={period} list={list} search="Customer, IP or browser" onRefresh={zone.load} />
    <ZoneRows zone={zone} columns={7} label="active sessions" empty={!list.rows().length} emptyList={<EmptyList label="sessions used" period={period} list={list} />}><SessionsPanel sessions={list.rows()} revokingId={revokingId()} onRevoke={(session) => void revoke(session)} /></ZoneRows>
  </>;
}

export function ReferralsSection(props: Notify) {
  const zone = createZone({ read: () => authRequest<{ affiliates: AdminAffiliate[] }>('/admin/affiliates', {}), onError: props.onError, message: 'Unable to load the referrals.' });
  const list = createListFilter(() => zone.data()?.affiliates ?? [], {
    text: (item) => words(item.customerEmail, item.customerName, item.referral_code),
    facets: [
      { id: 'status', all: 'All statuses', value: (item) => item.status },
      { id: 'referrals', all: 'With or without referrals', value: (item) => (item.referrals ? 'with' : 'without'), text: (value) => (value === 'with' ? 'With referrals' : 'Without referrals') },
      { id: 'money', all: 'All balances', value: (item) => (item.availableMicros ? 'available' : item.pendingMicros ? 'pending' : null), text: (value) => (value === 'available' ? 'Commission to pay' : 'Commission pending') },
    ],
  });
  return <ReferralsPanel affiliates={list.rows()} onNotice={props.onNotice} onError={props.onError}
    bar={<ListBar id="referrals" part="/admin/affiliates" label="referrers" list={list} search="Referrer or code" onRefresh={zone.load} />}
    rows={(table) => <ZoneRows zone={zone} columns={8} label="referrers" empty={!list.rows().length} emptyList={<EmptyList label="referrers" list={list} />}>{table()}</ZoneRows>} />;
}

export function OAuthSection(props: Pick<Notify, 'onError'>) {
  const period = createPeriod('oauth', { start: ANY_TIME });
  const zone = createZone({ read: () => authRequest<{ clients: OAuthClient[]; tokens: OAuthConnection[] }>('/admin/oauth/connections', {}), onError: props.onError, message: 'Unable to load the MCP connections.' });
  const clientName = (id: string) => zone.data()?.clients.find((client) => client.client_id === id)?.client_name || id;
  // Read at once by the server, so the period is applied here: last use, or creation of the client.
  const recent = (value: string | null | undefined) => period.value() === ANY_TIME || Date.parse(value || '') >= Date.now() - period.value() * 60_000;
  const connections = createListFilter(() => (zone.data()?.tokens ?? []).filter((item) => recent(item.last_used_at)), {
    text: (item) => words(item.user_id, item.client_id, clientName(item.client_id), item.scopes.join(' ')),
    facets: [{ id: 'client', all: 'All clients', value: (item) => item.client_id, text: clientName }, { id: 'state', all: 'Active and revoked', value: (item) => (item.revoked_at ? 'revoked' : 'active') }],
  });
  const clients = () => (zone.data()?.clients ?? []).filter((item) => recent(item.created_at) && words(item.client_name, item.client_id, item.redirect_uris.join(' ')).toLowerCase().includes(connections.query().trim().toLowerCase()));
  return <>
    <ListBar id="oauth" part="/admin/oauth/connections" label="MCP connections" period={period} list={connections} search="User, client or scope" onRefresh={zone.load} />
    <ZoneRows zone={zone} columns={6} label="MCP connections" empty={!clients().length && !connections.rows().length} emptyList={<EmptyList label="MCP connections" period={period} list={connections} />}><McpConnectionsPanel clients={clients()} connections={connections.rows()} loading={false} onRefresh={zone.load} /></ZoneRows>
  </>;
}
