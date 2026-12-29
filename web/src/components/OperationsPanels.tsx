import { createSignal, For, onMount, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import {
  Add,
  Application,
  Button,
  ChartBar,
  ClickableTile,
  Column,
  ContainedList,
  ContainedListItem,
  Email,
  Grid,
  InlineNotification,
  Layer,
  Locked,
  Logout,
  Receipt,
  Renew,
  TabPanel,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  Tag,
  UserMultiple,
  Wallet,
  Warning,
} from '@/carbon';
import type {
  AdminAffiliate,
  AdminAuthSession,
  AdminOverviewResponse,
  AdminPayment,
  AdminProductEvent,
  AdminSupportTicket,
} from '@/lib/admin-types';
import { affiliateProgramRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { AffiliatePayoutsTab, type PayoutRequest } from './AffiliatePayoutsTab';
import { CarbonBarChart, CarbonDonutChart, CarbonLineChart } from './CarbonDataVisualization';
import { SectionHeading } from './AdminShell';
import { SupportRatingMark, SupportThreadModal, supportPriority, supportStatusLabel, supportStatusTag } from './SupportThread';
import { State } from './StatusDot';
import { Refresh } from './Refresh';
import { OverviewSkeleton, TableSkeleton } from './Skeletons';

function date(value: string | null | undefined, withTime = true) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(parsed);
}

function usd(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

function usdMicros(value: number | null | undefined) {
  return usd(Number(value || 0) / 1_000_000);
}

function statusType(status: string) {
  const value = String(status || '').toLowerCase();
  if (['active', 'completed', 'paid', 'sent', 'success', 'available'].includes(value)) return 'green' as const;
  if (['failed', 'error', 'suspended', 'cancelled', 'expired'].includes(value)) return 'red' as const;
  if (['pending', 'queued', 'warning', 'processing'].includes(value)) return 'warm-gray' as const;
  return 'cool-gray' as const;
}

function label(value: string) {
  return value.replaceAll('_', ' ').replace(/^./, (character) => character.toUpperCase());
}

/** The parts of the overview that can be read alone. */
export type OverviewPart = 'figures' | 'signups' | 'topups' | 'services';

export function OperationsOverview(props: {
  data: AdminOverviewResponse | null;
  loading: boolean;
  onRefresh: () => unknown;
  onRefreshPart: (part: OverviewPart) => unknown;
  onCreateCustomer?: () => void;
  onNavigate: (section: string) => void;
}) {
  return (
    <Show
      when={props.data}
      fallback={
        <Show when={props.loading} fallback={<InlineNotification kind="error" lowContrast hideCloseButton title="Operations overview unavailable" />}>
          <OverviewSkeleton />
        </Show>
      }
    >
      {(data) => {
        const overview = () => data().overview;
        // Same cards as the customer Dashboard home: label and icon, value, then where it leads.
        const summary = () => [
          { label: 'Customers', value: overview().customers.toLocaleString(), hint: `+${overview().newCustomers14d} in 14 days`, icon: UserMultiple, section: 'users' },
          { label: 'Active services', value: overview().activeServices.toLocaleString(), hint: `${overview().services} total`, icon: Application, section: 'services' },
          { label: 'Account credit', value: usd(overview().availableCreditUsd), hint: 'Across customer balances', icon: Wallet, section: 'debts' },
          { label: 'Top-ups · 30 days', value: usd(overview().completedTopupUsd30d), hint: `${overview().completedTopups30d} completed`, icon: Receipt, section: 'payments' },
          { label: 'Renewals · 30 days', value: overview().renewals30d.toLocaleString(), hint: 'Upcoming paid renewals', icon: Renew, section: 'renewals' },
          { label: 'Active sessions', value: overview().activeSessions.toLocaleString(), hint: 'Signed-in customers', icon: Locked, section: 'security' },
          { label: 'Support queue', value: overview().openSupportTickets.toLocaleString(), hint: 'Requests not closed', icon: Email, section: 'support' },
          { label: 'Referral liability', value: usd(overview().affiliateLiabilityUsd), hint: `${overview().activeAffiliates} active referrer${overview().activeAffiliates === 1 ? '' : 's'}`, icon: ChartBar, section: 'referrals' },
        ];

        const attention = () => [
          { label: 'Open support requests', hint: 'Waiting for an answer or not closed', value: overview().openSupportTickets, section: 'support' },
          { label: 'Failed top-ups', hint: 'Last 30 days', value: overview().failedTopups30d, section: 'paymentsHealth' },
          { label: 'Warning events', hint: 'Last 30 days', value: overview().warningEvents30d, section: 'events' },
          { label: 'Suspended customers', hint: 'Cannot use their services', value: overview().suspendedCustomers, section: 'users' },
        ];
        const balances = () => [
          { label: 'Customer credit', hint: 'Across all customer balances', value: usd(overview().availableCreditUsd), section: 'users' },
          { label: 'Outstanding debt', hint: 'Open debts block renewals', value: usd(overview().outstandingDebtUsd), section: 'debts' },
          { label: 'Referral liability', hint: `${overview().activeAffiliates} active referrer${overview().activeAffiliates === 1 ? '' : 's'}`, value: usd(overview().affiliateLiabilityUsd), section: 'referrals' },
        ];

        const part = (name: OverviewPart, label: string) => <Refresh part={`/admin/overview#${name}`} label={label} hideTime onRefresh={() => props.onRefreshPart(name)} />;
        return (
          <Grid class="home admin-overview">
            <Column sm={4} md={8} lg={16} class="home-cell">
              <div class="home-hero">
                <div>
                  <h2 class="home-hero__title">Central platform overview</h2>
                  <p class="home-hero__summary">{overview().activeCustomers.toLocaleString()} active customers, {overview().activeServices.toLocaleString()} active services and {overview().openSupportTickets} open support request{overview().openSupportTickets === 1 ? '' : 's'}.</p>
                </div>
                <div class="home-hero__actions">
                  <Show when={props.onCreateCustomer}>{(create) => <Button size="sm" renderIcon={Add} onClick={() => create()()}>Create customer</Button>}</Show>
                  <Refresh part="/admin/overview" label="the whole overview" onRefresh={() => props.onRefresh()} />
                </div>
              </div>
            </Column>

            <For each={summary()}>
              {(kpi) => (
                <Column sm={2} md={4} lg={4} class="home-cell">
                  <ClickableTile class="home-kpi" onClick={() => props.onNavigate(kpi.section)}>
                    <span class="home-kpi__top">
                      <span class="home-kpi__label">{kpi.label}</span>
                      <Dynamic component={kpi.icon} size={20} class="home-kpi__icon" />
                    </span>
                    <strong class="home-kpi__value">{kpi.value}</strong>
                    <span class="home-kpi__hint">{kpi.hint}</span>
                  </ClickableTile>
                </Column>
              )}
            </For>

            {/* Like the dash home: the figures in a panel of charts, and the short lists on the side. */}
            <Column sm={4} md={8} lg={10} class="home-cell">
              <Layer withBackground class="dash-section home-panel">
                <SectionHeading title="Platform activity" description="Registrations, payments and the service inventory, from the live central database." />
                <div class="home-charts">
                  <div class="home-charts__grid">
                    <CarbonLineChart wide action={part('signups', 'new customers')} title="New customers" description="Registrations during the last 14 days." items={data().charts.signups} />
                    <CarbonLineChart wide action={part('topups', 'completed top-ups')} title="Completed top-ups" description="USD account-credit payments completed." items={data().charts.topups.map((item) => ({ label: item.label, value: item.valueUsd }))} valueFormatter={usd} />
                    <CarbonDonutChart action={part('services', 'services by type')} title="Services by type" description="Current service inventory." items={data().charts.servicesByType.map((item) => ({ label: label(item.label), value: item.value }))} centerLabel="Services" centerValue={overview().services} />
                    <CarbonBarChart action={part('figures', 'the figures')} title="Needs attention" description="Signals that may require a review." items={attention().map((item) => ({ label: item.label, value: item.value }))} />
                  </div>
                </div>
              </Layer>
            </Column>
            <Column sm={4} md={8} lg={6} class="home-cell home-side-column">
              <Layer withBackground class="dash-section home-side">
                <div class="admin-side-refresh">{part('figures', 'needs attention')}</div>
                <ContainedList label="Needs attention" kind="disclosed" class="home-list">
                  <For each={attention()}>
                    {(item) => (
                      <ContainedListItem onClick={() => props.onNavigate(item.section)} action={<Tag size="sm" type={item.value ? 'red' : 'cool-gray'}>{item.value.toLocaleString()}</Tag>}>
                        <span class="home-list__text"><strong>{item.label}</strong><span>{item.hint}</span></span>
                      </ContainedListItem>
                    )}
                  </For>
                </ContainedList>
                <Button kind="ghost" size="sm" renderIcon={Warning} onClick={() => props.onNavigate('paymentsHealth')}>Payments health</Button>
              </Layer>
              <Layer withBackground class="dash-section home-side">
                <div class="admin-side-refresh">{part('figures', 'balances')}</div>
                <ContainedList label="Balances" kind="disclosed" class="home-list">
                  <For each={balances()}>
                    {(item) => (
                      <ContainedListItem onClick={() => props.onNavigate(item.section)} action={<Tag size="sm" type="cool-gray">{item.value}</Tag>}>
                        <span class="home-list__text"><strong>{item.label}</strong><span>{item.hint}</span></span>
                      </ContainedListItem>
                    )}
                  </For>
                </ContainedList>
              </Layer>
            </Column>
          </Grid>
        );
      }}
    </Show>
  );
}

export function PaymentsPanel(props: { payments: AdminPayment[] }) {
  return (
    <TableContainer class="admin-table-container">
      <Table size="lg" aria-label="Account credit payments">
        <TableHead><TableRow>
          <TableHeader>Date</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Gateway</TableHeader><TableHeader>Method</TableHeader><TableHeader>Status</TableHeader><TableHeader>Reference</TableHeader>
        </TableRow></TableHead>
        <TableBody>
          <For each={props.payments}>
            {(item) => (
              <TableRow>
                <TableCell>{date(item.completed_at || item.created_at)}</TableCell>
                <TableCell><strong>{item.customerEmail || 'Unlinked'}</strong><Show when={item.customerName}><br /><small>{item.customerName}</small></Show></TableCell>
                <TableCell>{usdMicros(item.requested_usd_micros)}<br /><small>{Number(item.amount_xaf || 0).toLocaleString()} XAF</small></TableCell>
                <TableCell>{item.gateway || '—'}</TableCell><TableCell>{item.payment_method || '—'}</TableCell>
                <TableCell><State type={statusType(item.status)}>{item.status}</State><Show when={item.failure_reason}><br /><small>{item.failure_reason}</small></Show></TableCell>
                <TableCell><small>{item.invoice_id || item.transaction_uuid || item.id}</small></TableCell>
              </TableRow>
            )}
          </For>
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function SupportPanel(props: { tickets: AdminSupportTicket[]; onChanged: () => void }) {
  const [openTicket, setOpenTicket] = createSignal<AdminSupportTicket | null>(null);
  return (
    <>
      <TableContainer class="admin-table-container">
        <Table size="lg" aria-label="Support requests">
          <TableHead><TableRow>
            <TableHeader>Last update</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Subject</TableHeader><TableHeader>Department</TableHeader><TableHeader>Priority</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader>
          </TableRow></TableHead>
          <TableBody>
            <For each={props.tickets}>
              {(item) => (
                <TableRow>
                  <TableCell>{date(item.last_reply_at || item.updated_at || item.submitted_at || item.created_at)}<Show when={item.last_reply_by}><br /><small>by {item.last_reply_by === 'staff' ? 'support' : 'customer'}</small></Show></TableCell>
                  <TableCell>{item.customerEmail || 'Unlinked'}<Show when={item.customerName}><br /><small>{item.customerName}</small></Show></TableCell>
                  <TableCell><strong>{item.subject}</strong><br /><small>{item.reference || item.id.slice(0, 8)} · {item.message.slice(0, 120)}{item.message.length > 120 ? '…' : ''}</small></TableCell>
                  <TableCell>{item.recipient}</TableCell>
                  <TableCell><State type={supportPriority(item.priority).type}>{supportPriority(item.priority).label}</State></TableCell>
                  <TableCell>
                    <State type={supportStatusTag(item.status)}>{supportStatusLabel(item.status)}</State>
                    <Show when={item.last_error}><br /><small>{item.last_error}</small></Show>
                    <Show when={item.customer_rating}>{(rating) => <SupportRatingMark rating={rating()} comment={item.customer_rating_comment} />}</Show>
                  </TableCell>
                  <TableCell><Button size="sm" kind="ghost" onClick={() => setOpenTicket(item)}>Open</Button></TableCell>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </TableContainer>
      <SupportThreadModal ticketId={openTicket()?.id || null} customer={openTicket()?.customerName || openTicket()?.customerEmail || 'Customer'} onClose={() => setOpenTicket(null)} onChanged={() => props.onChanged()} />
    </>
  );
}

// Referral program: referrers, then their payout requests (affiliate-program function, program 'referral').
function ReferralPayouts(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [payouts, setPayouts] = createSignal<PayoutRequest[] | null>(null);

  const fetchPayouts = async () => {
    const result = await affiliateProgramRequest<{ payouts?: PayoutRequest[] } | PayoutRequest[]>('admin_payouts', { program: 'referral' });
    return (Array.isArray(result) ? result : result.payouts || []).filter((item) => (item.program || 'referral') === 'referral');
  };
  const failed = (error: unknown) => {
    props.onError(error instanceof Error ? error.message : 'Unable to load the referral payouts.');
    setPayouts((current) => current || []);
  };
  const load = () => fetchPayouts().then(setPayouts).catch(failed);

  onMount(() => { void load(); });

  const run = async (_key: string, action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      props.onNotice(done);
      await load();
      return true;
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to complete this action.');
      return false;
    }
  };

  const names = new Map<string, { name: string; code: string; email: string }>();
  return (
    <Show when={payouts()} fallback={<TableSkeleton columns={6} rows={3} label="Loading the payouts" />}>
      {(list) => <><div class="admin-panel-tools"><Refresh part="admin_payouts" label="payouts" onRefresh={load} /></div><AffiliatePayoutsTab program="referral" payouts={list()} names={names} canWrite={canWrite()} run={run} /></>}
    </Show>
  );
}

export function ReferralsPanel(props: { affiliates: AdminAffiliate[]; onNotice: (message: string) => void; onError: (message: string) => void }) {
  return (
    <Tabs label="Referral program" titles={['Referrers', 'Payouts']} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
      <TabPanel>
        <TableContainer class="admin-table-container">
          <Table size="lg" aria-label="Referral accounts">
            <TableHead><TableRow>
              <TableHeader>Referrer</TableHeader><TableHeader>Code</TableHeader><TableHeader>Rate</TableHeader><TableHeader>Referrals</TableHeader><TableHeader>Pending</TableHeader><TableHeader>Available</TableHeader><TableHeader>Paid</TableHeader><TableHeader>Status</TableHeader>
            </TableRow></TableHead>
            <TableBody>
              <For each={props.affiliates}>
                {(item) => (
                  <TableRow>
                    <TableCell><strong>{item.customerEmail || item.user_id}</strong><Show when={item.customerName}><br /><small>{item.customerName}</small></Show></TableCell>
                    <TableCell>{item.referral_code}</TableCell><TableCell>{(Number(item.commission_bps || 0) / 100).toFixed(2)}%</TableCell>
                    <TableCell>{item.referrals}</TableCell><TableCell>{usdMicros(item.pendingMicros)}</TableCell><TableCell>{usdMicros(item.availableMicros)}</TableCell><TableCell>{usdMicros(item.paidMicros)}</TableCell>
                    <TableCell><State type={statusType(item.status)}>{item.status}</State></TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </TabPanel>
      <TabPanel>
        <ReferralPayouts onNotice={props.onNotice} onError={props.onError} />
      </TabPanel>
    </Tabs>
  );
}

export function EventsPanel(props: { events: AdminProductEvent[] }) {
  return (
    <TableContainer class="admin-table-container">
      <Table size="lg" aria-label="Customer product events">
        <TableHead><TableRow>
          <TableHeader>Date</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Product</TableHeader><TableHeader>Event</TableHeader><TableHeader>Message</TableHeader><TableHeader>Severity</TableHeader>
        </TableRow></TableHead>
        <TableBody>
          <For each={props.events}>
            {(item) => (
              <TableRow>
                <TableCell>{date(item.occurred_at)}</TableCell><TableCell>{item.customerEmail || 'Unlinked'}</TableCell><TableCell>{item.product}</TableCell>
                <TableCell><strong>{item.title}</strong><br /><small>{label(item.event_type)}</small></TableCell><TableCell><small>{item.message}</small></TableCell>
                <TableCell><State type={statusType(item.severity)}>{item.severity}</State></TableCell>
              </TableRow>
            )}
          </For>
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function clientLabel(userAgent: string | null) {
  const value = userAgent || '';
  const browser = /Edg\//.test(value) ? 'Edge' : /Firefox\//.test(value) ? 'Firefox' : /Chrome\//.test(value) ? 'Chrome' : /Safari\//.test(value) ? 'Safari' : 'Browser';
  const os = /Windows/i.test(value) ? 'Windows' : /Android/i.test(value) ? 'Android' : /iPhone|iPad/i.test(value) ? 'iOS / iPadOS' : /Mac/i.test(value) ? 'macOS' : /Linux/i.test(value) ? 'Linux' : 'Unknown OS';
  return `${browser} · ${os}`;
}

export function SessionsPanel(props: {
  sessions: AdminAuthSession[];
  revokingId: string | null;
  onRevoke: (session: AdminAuthSession) => void;
}) {
  const canWrite = useCanWrite();
  return (
    <TableContainer class="admin-table-container">
      <Table size="lg" aria-label="Active customer sessions">
        <TableHead><TableRow>
          <TableHeader>Customer</TableHeader><TableHeader>Client</TableHeader><TableHeader>IP</TableHeader><TableHeader>Last active</TableHeader><TableHeader>Expires</TableHeader><TableHeader>AAL</TableHeader><TableHeader>Action</TableHeader>
        </TableRow></TableHead>
        <TableBody>
          <For each={props.sessions}>
            {(item) => (
              <TableRow>
                <TableCell><strong>{item.email}</strong><Show when={item.full_name}><br /><small>{item.full_name}</small></Show></TableCell>
                <TableCell>{clientLabel(item.user_agent)}<br /><small>{item.session_id}</small></TableCell><TableCell>{item.ip_address || '—'}</TableCell>
                <TableCell>{date(item.last_seen_at)}</TableCell><TableCell>{date(item.expires_at)}</TableCell><TableCell>{String(item.aal || 'aal1').toUpperCase()}</TableCell>
                <TableCell>
                  <Show when={canWrite()} fallback="—">
                    <Button size="sm" kind="danger--ghost" renderIcon={Logout} disabled={Boolean(props.revokingId)} onClick={() => props.onRevoke(item)}>{props.revokingId === item.session_id ? 'Revoking…' : 'Log out'}</Button>
                  </Show>
                </TableCell>
              </TableRow>
            )}
          </For>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
