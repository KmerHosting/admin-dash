import { createEffect, createSignal, For, on, onCleanup, Show } from 'solid-js';
import { Button, InlineNotification, Loading, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { appName, approvalStopped, LINK_LIFETIME_MS, type FreeVpsRequest } from '@/lib/free-vps';
import { KIND_LABELS } from '@/lib/linked-accounts';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { StatusDot } from './StatusDot';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { forgetPart, partState } from '@/lib/parts';
import { ANY_TIME, createPeriod } from '@/lib/period';

// Free VPS requests: an administrator reviews them here. The free server only depends on this approval.
// Approving only marks the request; the LXC portal creates the free server afterwards (admin-data-tools function).
// The portal checks the domain of the app again at that moment: when it no longer points to the server, the
// request comes back as pending with the reason. Screenshots are private links that expire after 10 minutes.

const APPROVAL_CHECK_MS = 30_000;
const PART = 'admin_free_vps_requests';

function countryName(code?: string | null) {
  if (!code) return '';
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch { return code; }
}

const TONE = { pending: 'warning', approved: 'success', rejected: 'error', cancelled: 'neutral' } as const;
const FILTERS = [
  { value: '', text: 'All statuses' },
  { value: 'pending', text: 'Pending' },
  { value: 'approved', text: 'Approved' },
  { value: 'rejected', text: 'Rejected' },
  { value: 'cancelled', text: 'Cancelled' },
];
const formatDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');

export function FreeVpsRequestsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [filter, setFilter] = createSignal('pending');
  // Pending requests of any date first, so that nobody who waits is hidden by the period.
  const period = createPeriod('free-vps-requests', { start: ANY_TIME });
  const [rejecting, setRejecting] = createSignal<FreeVpsRequest | null>(null);
  const [reason, setReason] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [viewing, setViewing] = createSignal<{ id: string; index: number } | null>(null);
  const [broken, setBroken] = createSignal<ReadonlySet<string>>(new Set());
  const [renewing, setRenewing] = createSignal(false);
  let locked = false;
  let linksAt = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  onCleanup(() => timers.forEach(clearTimeout));

  const zone = createZone({
    read: async () => (await dataToolsRequest<{ requests: FreeVpsRequest[] }>(PART, { ...(filter() ? { status: filter() } : {}), ...period.range() })).requests,
    when: () => `${filter()} ${period.value()}`, onError: props.onError, message: 'Unable to load the Free VPS requests.',
  });
  const rows = zone.data;
  const load = zone.load;
  createEffect(on(rows, () => { linksAt = partState(PART).at ?? Date.now(); setBroken(new Set<string>()); }));
  const list = createListFilter(() => rows() ?? [], {
    text: (row) => [row.email, row.hostname, row.appSlug, row.appDomain, row.request_ip, countryName(row.profileCountry), countryName(row.request_country)].filter(Boolean).join(' '),
    facets: [
      { id: 'host', all: 'All hosts', value: (row) => row.host_id, text: (value) => value },
      { id: 'app', all: 'All apps', value: (row) => row.appSlug || 'none', text: (value) => (value === 'none' ? 'No app' : appName(value)) },
      { id: 'country', all: 'All countries', value: (row) => row.request_country, text: countryName },
      { id: 'linked', all: 'Linked or not', value: (row) => (row.linkedToSuspended ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'Linked to a suspended account' : 'Not linked') },
    ],
  });

  // ---- Screenshots ---- (only requests sent before December 27, 2026 have some)
  const withScreenshots = () => Boolean(rows()?.some((row) => row.screenshots?.length));
  const renewLinks = async () => {
    if (renewing()) return;
    setRenewing(true);
    forgetPart(PART);
    try { await load(); } finally { setRenewing(false); }
  };
  const linksOld = () => Date.now() - linksAt > LINK_LIFETIME_MS;
  const view = (id: string, index: number) => {
    if (linksOld()) void renewLinks();
    setViewing({ id, index });
  };
  /** An image that does not load: new links when they are old, otherwise the file is not available. */
  const imageFailed = (url: string) => {
    if (linksOld()) void renewLinks();
    else setBroken((before) => new Set(before).add(url));
  };
  const viewed = () => rows()?.find((row) => row.id === viewing()?.id);
  const viewedUrl = () => viewed()?.screenshots?.[viewing()?.index ?? 0];

  /** One decision at a time, also when a button is clicked twice. */
  const once = async (action: () => Promise<void>) => {
    if (locked) return;
    locked = true;
    try { await action(); } finally { locked = false; }
  };

  /** The portal creates the VPS a little later: look once whether it stopped. */
  const checkLater = (row: FreeVpsRequest) => {
    const timer = setTimeout(async () => {
      timers.delete(timer);
      forgetPart(PART);
      await load();
      const now = rows()?.find((item) => item.id === row.id);
      if (now && approvalStopped(now)) props.onError(`${row.email}: ${now.provision_error}`);
    }, APPROVAL_CHECK_MS);
    timers.add(timer);
  };

  const approve = (row: FreeVpsRequest) => once(async () => {
    const ok = await confirm({
      title: 'Approve this Free VPS?',
      body: (
        <>
          <p>{row.email} will get a free server on {row.host_id} ({row.distribution}, {row.hostname}). The account can only have one.</p>
          <Show when={row.appSlug}><p>App: {appName(row.appSlug!)} on {row.appDomain}. The domain must still point to the server, otherwise the request stays open.</p></Show>
          <Show when={row.screenshots?.length}><p>The screenshots are deleted after the decision.</p></Show>
        </>
      ),
      confirmLabel: 'Approve',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_free_vps_approve', { id: row.id });
      props.onNotice(`Free VPS request from ${row.email} approved. The server is created shortly.`);
      checkLater(row);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to approve this request.');
    }
    // After an error too: the request may have changed, or show why the approval stopped.
    await load();
    setBusy(false);
  });

  const reject = () => once(async () => {
    const row = rejecting();
    if (!row) return;
    if (!reason().trim()) { props.onError('Give a reason: the customer sees it.'); return; }
    const ok = await confirm({ title: 'Reject this request?', body: <><p>{row.email} will be told: {reason().trim()}</p><Show when={row.screenshots?.length}><p>The screenshots are deleted after the decision.</p></Show></>, confirmLabel: 'Reject', danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_free_vps_reject', { id: row.id, reason: reason().trim() });
      props.onNotice(`Free VPS request from ${row.email} rejected.`);
      setRejecting(null);
      setReason('');
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to reject this request.');
    } finally {
      setBusy(false);
    }
  });

  return (
        <>
          <InlineNotification kind="info" lowContrast hideCloseButton title="Approving creates the free server on the chosen host" subtitle="A rejected request shows its reason to the customer, who has 7 days to send a new one." />
          <ListBar id="free-vps-requests" part={PART} label="Free VPS requests" period={period} list={list} search="Email, domain, host name or IP" onRefresh={renewLinks}>
            <Select id="free-vps-status" size="sm" labelText="Status" hideLabel value={filter()} options={FILTERS} onChange={(event) => setFilter(event.currentTarget.value)} />
          </ListBar>
          <ZoneRows zone={zone} columns={6} label="Free VPS requests" empty={!list.rows().length} emptyList={<EmptyList label={filter() ? `${filter()} requests` : 'Free VPS requests'} period={period} list={list} />}>
            <TableContainer>
              <Table aria-label="Free VPS requests">
                <TableHead>
                  <TableRow>
                    <TableHeader>Customer</TableHeader><TableHeader>Country and IP</TableHeader><TableHeader>Server and app</TableHeader><Show when={withScreenshots()}><TableHeader>Screenshots</TableHeader></Show>
                    <TableHeader>Requested</TableHeader><TableHeader>Status</TableHeader><TableHeader>Decision</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(row) => (
                      <TableRow>
                        <TableCell>{row.email || row.user_id}<span class="table-secondary">Signed up {formatDate(row.signupAt)}</span><span class="table-secondary">Last sign-in {formatDate(row.lastSignInAt)}</span><Show when={row.linkedToSuspended}>{(link) => <span class="linked-flag"><StatusDot status="Linked to a suspended account" tone="error" /><span class="table-secondary">{link().email}: {link().kinds.map((kind) => KIND_LABELS[kind] ?? kind).join(', ')}</span></span>}</Show></TableCell>
                        <TableCell>{countryName(row.profileCountry) || countryName(row.request_country) || '—'}<span class="table-secondary">{[row.request_ip, row.request_country].filter(Boolean).join(' · ')}</span></TableCell>
                        <TableCell>
                          {row.host_id}<span class="table-secondary">{row.hostname} · {row.distribution}</span>
                          <span class="table-secondary">{row.appSlug ? `App: ${appName(row.appSlug)}` : 'No app'}</span>
                          <Show when={row.appDomain}><span class="table-secondary free-vps-domain">{row.appDomain}</span></Show>
                        </TableCell>
                        <Show when={withScreenshots()}>
                          <TableCell>
                            <Show when={row.screenshots?.length} fallback="—">
                              {/* The images load only when they are opened. */}
                              <Button kind="ghost" size="sm" onClick={() => view(row.id, 0)}>View {row.screenshots!.length === 1 ? '1 image' : `${row.screenshots!.length} images`}</Button>
                            </Show>
                          </TableCell>
                        </Show>
                        <TableCell>{formatDate(row.created_at)}</TableCell>
                        <TableCell>
                          <StatusDot status={row.status} tone={TONE[row.status]} />
                          <Show when={row.reject_reason}><span class="table-secondary">{row.reject_reason}</span></Show>
                          <Show when={row.status === 'cancelled' && row.cancel_reason}><span class="table-secondary">Why cancelled: {row.cancel_reason}</span></Show>
                          <Show when={row.provision_error}>
                            <span class={approvalStopped(row) ? 'table-secondary free-vps-stopped' : 'table-secondary'}>{row.provision_error}</span>
                          </Show>
                        </TableCell>
                        <TableCell>
                          <Show when={row.status === 'pending' && canWrite()} fallback={formatDate(row.reviewed_at)}>
                            <Button kind="primary" size="sm" disabled={busy()} onClick={() => void approve(row)}>Approve</Button>
                            <Button kind="danger--ghost" size="sm" disabled={busy()} onClick={() => { setRejecting(row); setReason(''); }}>Reject</Button>
                          </Show>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </ZoneRows>

          <Modal
            open={Boolean(viewing())}
            passiveModal
            size="lg"
            modalHeading={viewing() ? `Screenshot ${viewing()!.index + 1} of ${viewed()?.screenshots?.length || 1}` : ''}
            onRequestClose={() => setViewing(null)}
          >
            <Show when={viewing()}>
              {(open) => (
                <div class="free-vps-viewer">
                  <div class="lxc-tools__status">
                    <Button kind="ghost" size="sm" disabled={open().index === 0} onClick={() => view(open().id, open().index - 1)}>Previous</Button>
                    <Button kind="ghost" size="sm" disabled={open().index + 1 >= (viewed()?.screenshots?.length || 0)} onClick={() => view(open().id, open().index + 1)}>Next</Button>
                    <span>{viewed()?.email}</span>
                  </div>
                  <Show when={!renewing()} fallback={<Loading small withOverlay={false} description="Loading the screenshot" />}>
                    <Show when={!broken().has(viewedUrl() ?? '') && viewedUrl()} keyed fallback={<><p>This screenshot is not available.</p><Button kind="tertiary" size="sm" onClick={() => void renewLinks()}>Load again</Button></>}>
                      {/* Keyed: a late error of an expired link must not mark the new link as broken. */}
                      {(url) => <img src={url} alt={`Screenshot ${open().index + 1}`} referrerpolicy="no-referrer" onError={() => imageFailed(url)} />}
                    </Show>
                  </Show>
                </div>
              )}
            </Show>
          </Modal>

          <Modal
            open={Boolean(rejecting())}
            modalHeading={rejecting() ? `Reject request from ${rejecting()!.email}` : ''}
            primaryButtonText="Reject"
            secondaryButtonText="Cancel"
            danger
            primaryButtonDisabled={busy() || !reason().trim()}
            onRequestClose={() => setRejecting(null)}
            onSecondarySubmit={() => setRejecting(null)}
            onRequestSubmit={() => void reject()}
            size="sm"
          >
            <TextArea id="free-vps-reject-reason" labelText="Reason shown to the customer (required, 500 characters at most)" value={reason()} maxCount={500} onInput={(event) => setReason(event.currentTarget.value.slice(0, 500))} rows={4} />
          </Modal>
        </>
  );
}
