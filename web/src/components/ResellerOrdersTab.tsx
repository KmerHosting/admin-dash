import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { Button, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput } from '@/carbon';
import { partnerProgramRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { StatusDot } from './StatusDot';
import { TableSkeleton } from './Skeletons';
import { createListFilter, EmptyList, ListBar } from './ListBar';

// Reseller orders (partner-program function: admin_reseller_orders, _activate, _cancel, _suspend,
// _reactivate, _end). An order stays pending, with its net amount held, until the admin puts the
// service in service. Active orders renew from the partner's credit (hourly SQL job): unpaid, they
// are suspended 7 days after the renewal date and end 14 days after the suspension. A Reseller VPS
// pool follows its order in LXC (VPS stopped when suspended or ended, deleted 30 days after the end).
type ResellerOrder = {
  id: string; product: 'da' | 'vps' | string; planCode: string; planName?: string | null; billingMonths: number;
  listUsd: number; discountPercent: number; netUsd: number; status: 'pending' | 'active' | 'suspended' | 'ended' | 'cancelled' | string;
  renewsAt?: string | null; autoRenew?: boolean; graceEndsAt?: string | null; suspendedAt?: string | null;
  suspensionSource?: 'billing' | 'partner' | 'admin' | null; endedAt?: string | null;
  subdomain?: string | null; serviceRef?: string | null; createdAt: string; activatedAt?: string | null; cancelledAt?: string | null;
  email?: string | null; userEmail?: string | null; customerEmail?: string | null;
  company?: string | null; companyName?: string | null; partnerCompany?: string | null;
};

const PRODUCT: Record<string, string> = { da: 'Reseller Hosting DirectAdmin', vps: 'Reseller VPS Server' };
const usd = (value: number | null | undefined) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value || 0));
const formatDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');

const FILTERS = [
  { value: 'pending', text: 'Pending' },
  { value: 'active', text: 'Active' },
  { value: 'suspended', text: 'Suspended' },
  { value: 'ended', text: 'Ended' },
  { value: 'cancelled', text: 'Cancelled' },
  { value: 'all', text: 'All statuses' },
];

export function ResellerOrdersTab(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const confirm = useConfirm();
  const canWrite = useCanWrite();
  const [orders, setOrders] = createSignal<ResellerOrder[] | null>(null);
  const [filter, setFilter] = createSignal('pending');
  const [busy, setBusy] = createSignal('');
  const [activating, setActivating] = createSignal<ResellerOrder | null>(null);
  const [serviceRef, setServiceRef] = createSignal('');

  const fetchOrders = async (status: string) => {
    const result = await partnerProgramRequest<{ orders: ResellerOrder[] }>('admin_reseller_orders', status === 'all' ? {} : { status });
    return result.orders || [];
  };
  const failed = (error: unknown) => {
    props.onError(error instanceof Error ? error.message : 'Unable to load the reseller orders.');
    setOrders((current) => current || []);
  };
  const load = (status: string) => fetchOrders(status).then(setOrders).catch(failed);

  createEffect(on(filter, (status) => { void load(status); }));

  const run = async (key: string, action: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await action();
      props.onNotice(done);
      await load(filter());
      return true;
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to complete this action.');
      return false;
    } finally {
      setBusy('');
    }
  };

  const list = createListFilter(() => orders() ?? [], {
    text: (order) => [order.company || order.companyName || order.partnerCompany, order.email || order.userEmail || order.customerEmail, order.planName, order.planCode, order.serviceRef, order.subdomain].filter(Boolean).join(' '),
    facets: [
      { id: 'product', all: 'All products', value: (order) => order.product, text: (value) => PRODUCT[value] || value },
      { id: 'auto', all: 'Auto-renew on or off', value: (order) => (order.autoRenew === false ? 'off' : 'on'), text: (value) => `Auto-renew ${value}` },
    ],
  });
  const describe = (order: ResellerOrder) => `${order.planName || order.planCode} (${PRODUCT[order.product] || order.product}), ${order.billingMonths} month${order.billingMonths === 1 ? '' : 's'}`;

  const cancel = async (order: ResellerOrder) => {
    const confirmed = await confirm({
      title: 'Cancel this order?',
      body: <p>{describe(order)}. The hold of {usd(order.netUsd)} is released and nothing is debited.</p>,
      confirmLabel: 'Cancel order',
      cancelLabel: 'Keep order',
      danger: true,
    });
    if (confirmed) await run(`cancel:${order.id}`, () => partnerProgramRequest('admin_reseller_order_cancel', { orderId: order.id }), 'Order cancelled, hold released.');
  };

  const suspend = async (order: ResellerOrder) => {
    const confirmed = await confirm({
      title: 'Suspend this order?',
      body: <p>{describe(order)}. {order.product === 'vps' ? 'The VPS of the pool are stopped and the partner cannot use them.' : 'Suspend the DirectAdmin reseller account on the server by hand.'} The partner gets an email. Renewal does not lift an admin suspension.</p>,
      confirmLabel: 'Suspend',
      cancelLabel: 'Keep active',
      danger: true,
    });
    if (confirmed) await run(`suspend:${order.id}`, () => partnerProgramRequest('admin_reseller_order_suspend', { orderId: order.id }), 'Order suspended.');
  };

  const reactivate = async (order: ResellerOrder) => {
    const confirmed = await confirm({
      title: 'Reactivate this order?',
      body: <p>{describe(order)}. Possible only while the order is paid (renewal date {formatDate(order.renewsAt)}, plus 7 days of grace). {order.product === 'vps' ? 'Stopped VPS are not started; the partner starts them.' : 'Unsuspend the DirectAdmin reseller account on the server by hand.'}</p>,
      confirmLabel: 'Reactivate',
      cancelLabel: 'Keep suspended',
    });
    if (confirmed) await run(`reactivate:${order.id}`, () => partnerProgramRequest('admin_reseller_order_reactivate', { orderId: order.id }), 'Order reactivated.');
  };

  const end = async (order: ResellerOrder) => {
    const confirmed = await confirm({
      title: 'End this order?',
      body: <p>{describe(order)}. This is final and nothing is refunded. {order.product === 'vps' ? 'The VPS of the pool are stopped now and deleted in 30 days.' : 'Remove the DirectAdmin reseller account on the server by hand.'} The partner gets an email.</p>,
      confirmLabel: 'End order',
      cancelLabel: 'Keep order',
      danger: true,
    });
    if (confirmed) await run(`end:${order.id}`, () => partnerProgramRequest('admin_reseller_order_end', { orderId: order.id }), 'Order ended.');
  };

  const activate = async () => {
    const order = activating();
    if (!order) return;
    const ok = await run(`activate:${order.id}`, () => partnerProgramRequest('admin_reseller_order_activate', {
      orderId: order.id, ...(serviceRef().trim() ? { serviceRef: serviceRef().trim() } : {}),
    }), 'Order activated, partner debited.');
    if (ok) setActivating(null);
  };

  return (
    <Show when={orders()} fallback={<TableSkeleton columns={6} label="Loading reseller orders" />}>
        <>
          <div class="admin-offers__toolbar">
            <p>Orders placed by partners. A pending order holds its net amount; the partner is debited when you activate it.</p>
          </div>
          <ListBar id="reseller-orders" part="admin_reseller_orders" label="reseller orders" list={list} search="Partner, plan or reference" onRefresh={() => load(filter())}>
            <Select id="reseller-order-filter" size="sm" labelText="Status" hideLabel value={filter()} options={FILTERS} onChange={(event) => setFilter(event.currentTarget.value)} />
          </ListBar>
          <Show when={list.rows().length} fallback={<EmptyList label={filter() === 'all' ? 'reseller orders' : `${filter()} reseller orders`} list={list} />}>
            <TableContainer class="admin-table-container">
              <Table size="lg" aria-label="Reseller orders">
                <TableHead><TableRow><TableHeader>Ordered</TableHeader><TableHeader>Partner</TableHeader><TableHeader>Plan</TableHeader><TableHeader>Price</TableHeader><TableHeader>Status</TableHeader><TableHeader>Renews</TableHeader><TableHeader /></TableRow></TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(order) => {
                      const email = order.email || order.userEmail || order.customerEmail;
                      const company = order.company || order.companyName || order.partnerCompany;
                      return (
                        <TableRow>
                          <TableCell>{formatDate(order.createdAt)}</TableCell>
                          <TableCell><strong>{company || email || '—'}</strong><Show when={company && email}><br /><small>{email}</small></Show></TableCell>
                          <TableCell>{order.planName || order.planCode}<br /><small>{PRODUCT[order.product] || order.product}, {order.billingMonths} month{order.billingMonths === 1 ? '' : 's'}{order.subdomain ? `, ${order.subdomain}` : ''}</small></TableCell>
                          <TableCell><strong>{usd(order.netUsd)}</strong><br /><small>List {usd(order.listUsd)}, discount {Number(order.discountPercent || 0)}%</small></TableCell>
                          <TableCell>
                            <StatusDot status={order.status} />
                            <Show when={order.activatedAt}><br /><small>Activated {formatDate(order.activatedAt)}{order.serviceRef ? `, ${order.serviceRef}` : ''}</small></Show>
                            <Show when={order.cancelledAt}><br /><small>Cancelled {formatDate(order.cancelledAt)}</small></Show>
                            <Show when={order.suspendedAt && order.status === 'suspended'}><br /><small>Suspended {formatDate(order.suspendedAt)} ({order.suspensionSource || 'billing'})</small></Show>
                            <Show when={order.endedAt}><br /><small>Ended {formatDate(order.endedAt)}</small></Show>
                          </TableCell>
                          <TableCell>
                            <Show when={order.status === 'active' || order.status === 'suspended'} fallback="—">
                              {formatDate(order.renewsAt)}
                              <br /><small>Auto-renew {order.autoRenew === false ? 'off' : 'on'}{order.graceEndsAt && order.status === 'active' ? `, unpaid, suspension ${formatDate(order.graceEndsAt)}` : ''}</small>
                            </Show>
                          </TableCell>
                          <TableCell>
                            <Show when={canWrite() && order.status === 'pending'}>
                              <div class="admin-offers__actions">
                                <Button size="sm" disabled={busy() === `activate:${order.id}`} onClick={() => { setServiceRef(''); setActivating(order); }}>Activate</Button>
                                <Button kind="ghost" size="sm" disabled={busy() === `cancel:${order.id}`} onClick={() => void cancel(order)}>Cancel</Button>
                              </div>
                            </Show>
                            <Show when={canWrite() && (order.status === 'active' || order.status === 'suspended')}>
                              <div class="admin-offers__actions">
                                <Show
                                  when={order.status === 'active'}
                                  fallback={<Button kind="ghost" size="sm" disabled={busy() === `reactivate:${order.id}`} onClick={() => void reactivate(order)}>Reactivate</Button>}
                                >
                                  <Button kind="ghost" size="sm" disabled={busy() === `suspend:${order.id}`} onClick={() => void suspend(order)}>Suspend</Button>
                                </Show>
                                <Button kind="danger--ghost" size="sm" disabled={busy() === `end:${order.id}`} onClick={() => void end(order)}>End</Button>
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
            open={Boolean(activating())}
            size="sm"
            modalHeading={activating() ? `Activate ${activating()!.planName || activating()!.planCode}` : ''}
            primaryButtonText={busy().startsWith('activate:') ? 'Activating…' : 'Activate'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={busy().startsWith('activate:')}
            onRequestClose={() => setActivating(null)}
            onSecondarySubmit={() => setActivating(null)}
            onRequestSubmit={() => void activate()}
          >
            <Show when={activating()}>
              {(order) => (
                <div class="admin-partners__form">
                  <p>{describe(order())}. The hold is released and {usd(order().netUsd)} is debited from the partner, with a receipt.</p>
                  <TextInput id="reseller-order-service-ref" labelText="Service reference (optional)" helperText="Account or pool identifier created on the server." value={serviceRef()} maxLength={200} onInput={(event) => setServiceRef(event.currentTarget.value)} />
                </div>
              )}
            </Show>
          </Modal>
        </>
    </Show>
  );
}
