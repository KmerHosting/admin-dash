import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { Button, Download, InlineNotification, Modal, NumberInput, Select, TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, TextInput, View } from '@/carbon';
import { affiliateProgramRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { downloadCsv } from '@/lib/csv';
import { useConfirm } from './ConfirmDialog';
import { AffiliatePayoutsTab, type PayoutRequest } from './AffiliatePayoutsTab';
import { TableSkeleton } from './Skeletons';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { State } from './StatusDot';

// Affiliate program for promoters (bloggers, creators, communities): dash repo, affiliate-program function.
// Applications from kmerhosting.com/affiliates/apply -> approval creates the affiliate account (code, rate)
// -> commissions are earned on referred customers' paid purchases -> payout is recorded here.
// The customer referral program (links, welcome credit) is a separate section: Referrals.

type Application = {
  id: string; reference: string; name: string; email: string; website: string | null; channel: string | null;
  audience: string | null; plan: string | null; country: string | null; status: string; note: string | null; created_at: string;
};
type AffiliateAccount = {
  id: string; code: string; name: string; email: string; user_id: string | null; commission_bps: number; recurring_months: number;
  status: string; approved_at: string | null; earnedMicros?: number; pendingMicros?: number; approvedMicros?: number; paidMicros?: number;
};
type Commission = {
  id: string; affiliate_account_id: string; source_product: string; gross_usd_micros: number; commission_usd_micros: number;
  status: string; earned_at: string; available_at: string; paid_at: string | null;
};
type Overview = { applications: Application[]; affiliates: AffiliateAccount[]; commissions: Commission[]; payouts?: PayoutRequest[] };

const STATUS_TAG: Record<string, 'blue' | 'green' | 'red' | 'gray' | 'teal' | 'magenta' | 'purple'> = {
  new: 'blue', approved: 'teal', rejected: 'red', active: 'green', suspended: 'magenta', ended: 'gray', pending: 'blue', paid: 'green', reversed: 'red',
};
const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);
const usd = (micros: number | null | undefined) => `$${(Number(micros || 0) / 1_000_000).toFixed(2)}`;
const percent = (bps: number) => `${(Number(bps || 0) / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
const formatDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(value)) : '—');

const APPLICATION_FILTERS = [{ value: 'new', text: 'New' }, { value: 'approved', text: 'Approved' }, { value: 'rejected', text: 'Rejected' }, { value: 'all', text: 'All statuses' }];
const COMMISSION_FILTERS = [{ value: 'approved', text: 'Ready to pay' }, { value: 'pending', text: 'Pending validation' }, { value: 'paid', text: 'Paid' }, { value: 'reversed', text: 'Reversed' }, { value: 'all', text: 'All statuses' }];

export function AffiliateProgramPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const confirm = useConfirm();
  const canWrite = useCanWrite();
  const [data, setData] = createSignal<Overview | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [busy, setBusy] = createSignal('');
  const [statusFilter, setStatusFilter] = createSignal('new');
  const [commissionFilter, setCommissionFilter] = createSignal('approved');
  const [viewing, setViewing] = createSignal<Application | null>(null);
  const [note, setNote] = createSignal('');
  const [editing, setEditing] = createSignal<AffiliateAccount | null>(null);
  const [rate, setRate] = createSignal(20);
  const [months, setMonths] = createSignal(12);
  const [code, setCode] = createSignal('');

  const load = async () => {
    try {
      setData(await affiliateProgramRequest<Overview>('admin_overview'));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the affiliate program.');
    } finally {
      setLoading(false);
    }
  };

  onMount(() => {
    affiliateProgramRequest<Overview>('admin_overview')
      .then(setData)
      .catch((error) => props.onError(error instanceof Error ? error.message : 'Unable to load the affiliate program.'))
      .finally(() => setLoading(false));
  });

  const affiliatesById = createMemo(() => new Map((data()?.affiliates || []).map((item) => [item.id, item])));
  const PART = 'affiliate-program:admin_overview';
  const applicationList = createListFilter(() => (data()?.applications || []).filter((item) => statusFilter() === 'all' || item.status === statusFilter()), {
    text: (item) => [item.reference, item.name, item.email, item.website, item.channel, item.audience].filter(Boolean).join(' '),
    facets: [{ id: 'country', all: 'All countries', value: (item) => item.country, text: (value) => value }],
  });
  const applications = applicationList.rows;
  const affiliateList = createListFilter(() => data()?.affiliates || [], {
    text: (item) => `${item.name} ${item.email} ${item.code}`,
    facets: [
      { id: 'state', all: 'All statuses', value: (item) => item.status },
      { id: 'due', all: 'Any balance', value: (item) => (Number(item.approvedMicros || 0) > 0 ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'Money to pay' : 'Nothing to pay') },
    ],
  });
  const commissionList = createListFilter(() => (data()?.commissions || []).filter((item) => commissionFilter() === 'all' || item.status === commissionFilter()), {
    text: (item) => { const owner = affiliatesById().get(item.affiliate_account_id); return `${owner?.name || ''} ${owner?.email || ''} ${owner?.code || ''} ${item.source_product}`; },
    facets: [
      { id: 'product', all: 'All products', value: (item) => item.source_product },
      { id: 'affiliate', all: 'All affiliates', value: (item) => item.affiliate_account_id, text: (value) => affiliatesById().get(value)?.name || value },
    ],
  });
  const commissions = commissionList.rows;
  const newCount = () => (data()?.applications || []).filter((item) => item.status === 'new').length;
  const toPay = createMemo(() => (data()?.commissions || []).filter((item) => item.status === 'approved'));
  const openPayouts = () => (data()?.payouts || []).filter((item) => (item.program || 'affiliate') === 'affiliate' && ['requested', 'processing'].includes(item.status)).length;
  const payoutNames = createMemo(() => new Map((data()?.affiliates || []).map((item) => [item.id, { name: item.name, code: item.code, email: item.email }])));
  const toPayTotal = () => toPay().reduce((sum, item) => sum + Number(item.commission_usd_micros || 0), 0);

  const run = async (key: string, action: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await action();
      props.onNotice(done);
      await load();
      return true;
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to complete this action.');
      return false;
    } finally {
      setBusy('');
    }
  };

  const decide = async (application: Application, status: 'approved' | 'rejected') => {
    const confirmed = await confirm({
      title: status === 'approved' ? `Approve ${application.name}?` : `Reject ${application.name}?`,
      body: <p>{status === 'approved' ? 'An affiliate account with a tracking code is created at the default rate and the applicant is emailed. You can change the rate afterwards.' : 'The application is closed. You can reopen it later.'}</p>,
      confirmLabel: status === 'approved' ? 'Approve' : 'Reject',
      danger: status === 'rejected',
    });
    if (!confirmed) return;
    const ok = await run(`app:${application.id}`, () => affiliateProgramRequest('admin_application_update', { id: application.id, status, note: note() }), status === 'approved' ? `${application.name} is now an affiliate.` : 'Application rejected.');
    if (ok) setViewing(null);
  };

  const setAffiliateStatus = async (affiliate: AffiliateAccount, status: 'active' | 'suspended' | 'ended') => {
    const confirmed = await confirm({
      title: status === 'active' ? `Reactivate ${affiliate.name}?` : status === 'suspended' ? `Suspend ${affiliate.name}?` : `End the affiliate account of ${affiliate.name}?`,
      body: <p>{status === 'active' ? 'New purchases earn commissions again.' : 'No new commissions are earned while the account is not active. Existing ones are kept.'}</p>,
      confirmLabel: status === 'active' ? 'Reactivate' : status === 'suspended' ? 'Suspend' : 'End account',
      danger: status !== 'active',
    });
    if (confirmed) await run(`aff:${affiliate.id}`, () => affiliateProgramRequest('admin_affiliate_update', { id: affiliate.id, status }), `${affiliate.name} updated.`);
  };

  const setCommissionStatus = async (item: Commission, status: 'paid' | 'reversed' | 'approved') => {
    const owner = affiliatesById().get(item.affiliate_account_id);
    const confirmed = await confirm({
      title: status === 'paid' ? `Mark ${usd(item.commission_usd_micros)} as paid?` : status === 'reversed' ? `Reverse ${usd(item.commission_usd_micros)}?` : 'Approve this commission now?',
      body: <p>{status === 'paid' ? `Record that ${owner?.name || 'the affiliate'} has been paid out.` : status === 'reversed' ? 'Use this for refunds or fraud. The commission stops counting.' : 'Skips the remaining validation period.'}</p>,
      confirmLabel: status === 'paid' ? 'Mark as paid' : status === 'reversed' ? 'Reverse' : 'Approve',
      danger: status === 'reversed',
    });
    if (confirmed) await run(`com:${item.id}`, () => affiliateProgramRequest('admin_commission_update', { id: item.id, status }), 'Commission updated.');
  };

  const saveAffiliate = async () => {
    const current = editing();
    if (!current) return;
    const trimmed = code().trim();
    const ok = await run(`aff:${current.id}`, () => affiliateProgramRequest('admin_affiliate_update', {
      id: current.id, commission_bps: Math.round(rate() * 100), recurring_months: months(), ...(trimmed && trimmed.toUpperCase() !== current.code ? { code: trimmed.toUpperCase() } : {}),
    }), `${current.name} updated.`);
    if (ok) setEditing(null);
  };

  const exportCommissions = () => downloadCsv('affiliate-commissions', ['Earned', 'Affiliate', 'Email', 'Code', 'Product', 'Gross USD', 'Commission USD', 'Status', 'Available', 'Paid'],
    commissions().map((item) => {
      const owner = affiliatesById().get(item.affiliate_account_id);
      return [item.earned_at, owner?.name, owner?.email, owner?.code, item.source_product, (item.gross_usd_micros / 1e6).toFixed(2), (item.commission_usd_micros / 1e6).toFixed(2), item.status, item.available_at, item.paid_at];
    }));

  return (
    <Show when={!(loading() && !data())} fallback={<TableSkeleton columns={6} label="Loading the affiliate program" />}>
      <Show when={data()}>
        {(overview) => (
          <div class="admin-offers admin-partners">
            <Show when={toPay().length}>
              <InlineNotification kind="info" lowContrast hideCloseButton role="status" title={`${toPay().length} commission${toPay().length === 1 ? '' : 's'} approved and ready to pay out, ${usd(toPayTotal())} in total.`} />
            </Show>
            <Tabs
              label="Affiliate program"
              class="hosting-manage__tabs"
              panelClass="hosting-manage__panel"
              titles={[
                `Applications${newCount() ? ` (${newCount()} new)` : ''}`,
                `Affiliates (${overview().affiliates.filter((item) => item.status === 'active').length})`,
                `Commissions${toPay().length ? ` (${toPay().length} to pay)` : ''}`,
                `Payouts${openPayouts() ? ` (${openPayouts()} open)` : ''}`,
              ]}
            >
              <TabPanel>
                <div class="admin-offers__toolbar">
                  <p>Applications from kmerhosting.com/affiliates/apply. Approving creates the affiliate account and emails the applicant.</p>
                </div>
                <ListBar id="affiliate-applications" part={PART} label="applications" list={applicationList} search="Applicant or channel" onRefresh={load}>
                  <Select id="affiliate-status-filter" size="sm" labelText="Status" hideLabel value={statusFilter()} options={APPLICATION_FILTERS} onChange={(event) => setStatusFilter(event.currentTarget.value)} />
                </ListBar>
                <Show when={applications().length} fallback={<EmptyList label="applications" list={applicationList} />}>
                  <TableContainer class="admin-table-container">
                    <Table size="lg" aria-label="Affiliate applications">
                      <TableHead><TableRow><TableHeader>Received</TableHeader><TableHeader>Applicant</TableHeader><TableHeader>Channel</TableHeader><TableHeader>Audience</TableHeader><TableHeader>Status</TableHeader><TableHeader /></TableRow></TableHead>
                      <TableBody>
                        <For each={applications()}>
                          {(application) => (
                            <TableRow>
                              <TableCell>{formatDate(application.created_at)}<br /><small>{application.reference}</small></TableCell>
                              <TableCell><strong>{application.name}</strong><br /><small>{application.email}{application.country ? `, ${application.country}` : ''}</small></TableCell>
                              <TableCell>{application.channel || '—'}</TableCell>
                              <TableCell>{application.audience || '—'}</TableCell>
                              <TableCell><State type={STATUS_TAG[application.status] || 'gray'}>{statusLabel(application.status)}</State></TableCell>
                              <TableCell><Button kind="ghost" size="sm" renderIcon={View} onClick={() => { setViewing(application); setNote(application.note || ''); }}>Open</Button></TableCell>
                            </TableRow>
                          )}
                        </For>
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Show>
              </TabPanel>

              <TabPanel>
                <ListBar id="affiliates" part={PART} label="affiliates" list={affiliateList} search="Name, email or code" onRefresh={load} />
                <Show when={affiliateList.rows().length} fallback={<EmptyList label="affiliates" list={affiliateList} />}>
                  <TableContainer class="admin-table-container">
                    <Table size="lg" aria-label="Affiliate accounts">
                      <TableHead><TableRow><TableHeader>Affiliate</TableHeader><TableHeader>Code</TableHeader><TableHeader>Rate</TableHeader><TableHeader>Pending</TableHeader><TableHeader>To pay</TableHeader><TableHeader>Paid</TableHeader><TableHeader>Status</TableHeader><TableHeader /></TableRow></TableHead>
                      <TableBody>
                        <For each={affiliateList.rows()}>
                          {(affiliate) => (
                            <TableRow>
                              <TableCell><strong>{affiliate.name}</strong><br /><small>{affiliate.email}{affiliate.user_id ? '' : ' (no dashboard account yet)'}</small></TableCell>
                              <TableCell>{affiliate.code}</TableCell>
                              <TableCell>{percent(affiliate.commission_bps)}<br /><small>{affiliate.recurring_months} months</small></TableCell>
                              <TableCell>{usd(affiliate.pendingMicros)}</TableCell>
                              <TableCell>{usd(affiliate.approvedMicros)}</TableCell>
                              <TableCell>{usd(affiliate.paidMicros)}</TableCell>
                              <TableCell><State type={STATUS_TAG[affiliate.status] || 'gray'}>{statusLabel(affiliate.status)}</State></TableCell>
                              <TableCell>
                                <Show when={canWrite()}>
                                  <div class="admin-offers__actions">
                                    <Button kind="ghost" size="sm" onClick={() => { setEditing(affiliate); setRate(affiliate.commission_bps / 100); setMonths(affiliate.recurring_months); setCode(affiliate.code); }}>Edit</Button>
                                    <Show
                                      when={affiliate.status === 'active'}
                                      fallback={<Button kind="ghost" size="sm" disabled={busy() === `aff:${affiliate.id}`} onClick={() => void setAffiliateStatus(affiliate, 'active')}>Reactivate</Button>}
                                    >
                                      <Button kind="ghost" size="sm" disabled={busy() === `aff:${affiliate.id}`} onClick={() => void setAffiliateStatus(affiliate, 'suspended')}>Suspend</Button>
                                    </Show>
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
                <div class="admin-offers__toolbar">
                  <p>Commissions on referred customers' paid purchases. Pay approved ones out, then mark them as paid.</p>
                </div>
                <ListBar id="affiliate-commissions" part={PART} label="commissions" list={commissionList} search="Affiliate or product" onRefresh={load}
                  tools={<Button kind="ghost" size="sm" renderIcon={Download} disabled={!commissions().length} onClick={() => exportCommissions()}>Export CSV</Button>}>
                  <Select id="affiliate-commission-filter" size="sm" labelText="Status" hideLabel value={commissionFilter()} options={COMMISSION_FILTERS} onChange={(event) => setCommissionFilter(event.currentTarget.value)} />
                </ListBar>
                <Show when={commissions().length} fallback={<EmptyList label="commissions" list={commissionList} />}>
                  <TableContainer class="admin-table-container">
                    <Table size="lg" aria-label="Affiliate commissions">
                      <TableHead><TableRow><TableHeader>Earned</TableHeader><TableHeader>Affiliate</TableHeader><TableHeader>Product</TableHeader><TableHeader>Purchase</TableHeader><TableHeader>Commission</TableHeader><TableHeader>Status</TableHeader><TableHeader /></TableRow></TableHead>
                      <TableBody>
                        <For each={commissions()}>
                          {(item) => {
                            const owner = () => affiliatesById().get(item.affiliate_account_id);
                            return (
                              <TableRow>
                                <TableCell>{formatDate(item.earned_at)}<br /><small>available {formatDate(item.available_at)}</small></TableCell>
                                <TableCell>{owner()?.name || '—'}<br /><small>{owner()?.code}</small></TableCell>
                                <TableCell>{item.source_product}</TableCell>
                                <TableCell>{usd(item.gross_usd_micros)}</TableCell>
                                <TableCell><strong>{usd(item.commission_usd_micros)}</strong></TableCell>
                                <TableCell><State type={STATUS_TAG[item.status] || 'gray'}>{statusLabel(item.status)}</State><Show when={item.paid_at}><br /><small>{formatDate(item.paid_at)}</small></Show></TableCell>
                                <TableCell>
                                  <Show when={canWrite()}>
                                    <div class="admin-offers__actions">
                                      <Show when={item.status === 'approved'}><Button size="sm" disabled={busy() === `com:${item.id}`} onClick={() => void setCommissionStatus(item, 'paid')}>Mark paid</Button></Show>
                                      <Show when={item.status === 'pending'}><Button kind="ghost" size="sm" disabled={busy() === `com:${item.id}`} onClick={() => void setCommissionStatus(item, 'approved')}>Approve</Button></Show>
                                      <Show when={item.status !== 'reversed' && item.status !== 'paid'}><Button kind="ghost" size="sm" disabled={busy() === `com:${item.id}`} onClick={() => void setCommissionStatus(item, 'reversed')}>Reverse</Button></Show>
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
              </TabPanel>

              <TabPanel>
                <AffiliatePayoutsTab program="affiliate" part={PART} onRefresh={load} payouts={(overview().payouts || []).filter((item) => (item.program || 'affiliate') === 'affiliate')} names={payoutNames()} canWrite={canWrite()} run={run} />
              </TabPanel>
            </Tabs>

            <Modal
              open={Boolean(viewing())}
              size="md"
              modalHeading={viewing() ? `Application from ${viewing()!.name}` : ''}
              passiveModal={!canWrite() || viewing()?.status === 'approved'}
              primaryButtonText="Approve"
              secondaryButtonText="Reject"
              primaryButtonDisabled={busy().startsWith('app:')}
              onRequestClose={() => setViewing(null)}
              onRequestSubmit={() => { const current = viewing(); if (current) void decide(current, 'approved'); }}
              onSecondarySubmit={() => { const current = viewing(); if (current) void decide(current, 'rejected'); }}
            >
              <Show when={viewing()}>
                {(current) => (
                  <div class="admin-partners__details">
                    <dl>
                      <div><dt>Reference</dt><dd>{current().reference}</dd></div>
                      <div><dt>Email</dt><dd><a href={`mailto:${current().email}`}>{current().email}</a></dd></div>
                      <div><dt>Country</dt><dd>{current().country || '—'}</dd></div>
                      <div><dt>Website</dt><dd><Show when={current().website} fallback="—">{(website) => <a href={website()} target="_blank" rel="noreferrer">{website()}</a>}</Show></dd></div>
                      <div><dt>Channel</dt><dd>{current().channel || '—'}</dd></div>
                      <div><dt>Audience</dt><dd>{current().audience || '—'}</dd></div>
                      <div><dt>Status</dt><dd><State type={STATUS_TAG[current().status] || 'gray'}>{statusLabel(current().status)}</State></dd></div>
                      <div class="admin-partners__wide"><dt>How they plan to promote KmerHosting</dt><dd class="admin-partners__message">{current().plan || '—'}</dd></div>
                    </dl>
                    <Show when={canWrite()}><TextArea id="affiliate-note" labelText="Internal note" value={note()} onInput={(event) => setNote(event.currentTarget.value)} rows={3} /></Show>
                  </div>
                )}
              </Show>
            </Modal>

            <Modal
              open={Boolean(editing())}
              size="sm"
              modalHeading={editing() ? `Edit ${editing()!.name}` : ''}
              primaryButtonText={busy().startsWith('aff:') ? 'Saving…' : 'Save'}
              secondaryButtonText="Cancel"
              primaryButtonDisabled={busy().startsWith('aff:')}
              onRequestClose={() => setEditing(null)}
              onSecondarySubmit={() => setEditing(null)}
              onRequestSubmit={() => void saveAffiliate()}
            >
              <div class="admin-partners__form">
                <TextInput id="affiliate-code" labelText="Tracking code" helperText="Letters and digits, 3 to 20 characters. Changing it breaks links already shared." value={code()} onInput={(event) => { const value = event.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); event.currentTarget.value = value; setCode(value); }} />
                <NumberInput id="affiliate-rate" label="Commission rate (%)" min={0} max={50} step={1} value={rate()} onValue={(value) => setRate(Number(value))} />
                <NumberInput id="affiliate-months" label="Commission period (months)" min={1} max={60} step={1} value={months()} onValue={(value) => setMonths(Number(value))} />
              </div>
            </Modal>
          </div>
        )}
      </Show>
    </Show>
  );
}
