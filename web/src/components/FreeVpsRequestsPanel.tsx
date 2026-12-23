import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { Button, InlineNotification, Loading, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { StatusDot } from './StatusDot';

// Free VPS requests: sharing the offer is optional, with up to three screenshots (an administrator deletes them by hand after the review), an administrator reviews it here.
// Approving only marks the request; the LXC portal creates the free server afterwards (admin-data-tools function).

function countryName(code?: string | null) {
  if (!code) return '';
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch { return code; }
}

type FreeVpsRequest = {
  id: string; user_id: string; host_id: string; distribution: string; hostname: string; share_note: string | null; heard_from?: string | null; screenshot_path?: string | null; screenshot_path_2?: string | null; screenshot_path_3?: string | null; share_count?: number | null; user_country?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'; reject_reason: string | null; cancel_reason?: string | null; request_ip: string | null; request_country: string | null;
  provision_error: string | null; created_at: string; reviewed_at: string | null;
  email: string; signupAt: string | null; profileCountry: string | null; lastSignInAt: string | null;
};

const TONE = { pending: 'warning', approved: 'success', rejected: 'error', cancelled: 'neutral' } as const;
const FILTERS = [
  { value: '', text: 'All' },
  { value: 'pending', text: 'Pending' },
  { value: 'approved', text: 'Approved' },
  { value: 'rejected', text: 'Rejected' },
  { value: 'cancelled', text: 'Cancelled' },
];
const formatDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');

export function FreeVpsRequestsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [rows, setRows] = createSignal<FreeVpsRequest[] | null>(null);
  const [filter, setFilter] = createSignal('pending');
  const [rejecting, setRejecting] = createSignal<FreeVpsRequest | null>(null);
  const [reason, setReason] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  const load = async () => {
    try {
      const result = await dataToolsRequest<{ requests: FreeVpsRequest[] }>('admin_free_vps_requests', filter() ? { status: filter() } : {});
      setRows(result.requests);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the Free VPS requests.');
      setRows([]);
    }
  };
  createEffect(on(filter, () => { void load(); }));

  const openProof = async (row: FreeVpsRequest, index: 1 | 2 | 3) => {
    // Open the window first so the browser does not block it, then point it at the 10-minute signed link.
    const win = window.open('', '_blank');
    try {
      const result = await dataToolsRequest<{ url: string }>('admin_free_vps_proof_url', { id: row.id, index });
      if (win) { win.opener = null; win.location.href = result.url; }
    } catch (error) {
      win?.close();
      props.onError(error instanceof Error ? error.message : 'Unable to open the screenshot.');
    }
  };

  const approve = async (row: FreeVpsRequest) => {
    const ok = await confirm({
      title: 'Approve this Free VPS?',
      body: <p>{row.email} will get a free server on {row.host_id} ({row.distribution}, {row.hostname}). The account can only have one.</p>,
      confirmLabel: 'Approve',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_free_vps_approve', { id: row.id });
      props.onNotice(`Free VPS request from ${row.email} approved. The server is created shortly.`);
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to approve this request.');
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    const row = rejecting();
    if (!row) return;
    if (!reason().trim()) { props.onError('Give a reason: the customer sees it.'); return; }
    const ok = await confirm({ title: 'Reject this request?', body: <p>{row.email} will be told: {reason().trim()}</p>, confirmLabel: 'Reject', danger: true });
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
  };

  const hasScreenshots = (row: FreeVpsRequest) => Boolean(row.screenshot_path || row.screenshot_path_2 || row.screenshot_path_3);

  // Kept by the server when the screenshots are deleted; counted from the paths until it is there.
  const shares = (row: FreeVpsRequest) => row.share_count ?? [row.screenshot_path, row.screenshot_path_2, row.screenshot_path_3].filter(Boolean).length;

  const deleteScreenshots = async (row: FreeVpsRequest) => {
    const ok = await confirm({
      title: 'Delete the screenshots?',
      body: <p>The screenshots uploaded by {row.email || row.user_id} are deleted for good. This cannot be undone.</p>,
      confirmLabel: 'Delete screenshots',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_free_vps_delete_screenshots', { id: row.id });
      props.onNotice(`Screenshots of the request from ${row.email || row.user_id} deleted.`);
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to delete the screenshots.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={rows()} fallback={<Loading small withOverlay={false} description="Loading Free VPS requests" />}>
      {(list) => (
        <>
          <InlineNotification kind="info" lowContrast hideCloseButton title="Sharing is optional" subtitle="Do not reject a request because it has no screenshot. Approving creates the free server on the chosen host." />
          <Show when={list().length}><p>{list().filter((row) => shares(row) > 0).length} of {list().length} requests in this view shared our link.</p></Show>
          <div class="list-filters">
            <Select id="free-vps-status" size="sm" labelText="Status" value={filter()} options={FILTERS} onChange={(event) => setFilter(event.currentTarget.value)} />
          </div>
          <Show when={list().length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="No Free VPS requests in this view" />}>
            <TableContainer>
              <Table aria-label="Free VPS requests">
                <TableHead>
                  <TableRow>
                    <TableHeader>Customer</TableHeader><TableHeader>Signed up</TableHeader><TableHeader>Country</TableHeader><TableHeader>IP</TableHeader><TableHeader>Host</TableHeader>
                    <TableHeader>Requested</TableHeader><TableHeader>Note</TableHeader><TableHeader>Heard about us</TableHeader><TableHeader>Shares</TableHeader><TableHeader>Status</TableHeader><TableHeader>Decision</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list()}>
                    {(row) => (
                      <TableRow>
                        <TableCell>{row.email || row.user_id}<span class="table-secondary">{row.hostname} · {row.distribution}</span></TableCell>
                        <TableCell>{formatDate(row.signupAt)}<span class="table-secondary">Last sign-in {formatDate(row.lastSignInAt)}</span></TableCell>
                        <TableCell>{countryName(row.user_country) || row.profileCountry || row.request_country || '—'}</TableCell>
                        <TableCell>{row.request_ip || '—'}<span class="table-secondary">{row.request_country || ''}</span></TableCell>
                        <TableCell>{row.host_id}</TableCell>
                        <TableCell>{formatDate(row.created_at)}</TableCell>
                        <TableCell>{row.share_note || '—'}</TableCell>
                        <TableCell>{row.heard_from || '—'}</TableCell>
                        <TableCell>
                          {shares(row) ? `${shares(row)} of 3` : 'Not shared'}
                          <Show when={shares(row) > 0 && !hasScreenshots(row)}><span class="table-secondary">Screenshots deleted</span></Show>
                          <Show when={row.screenshot_path}><Button kind="ghost" size="sm" onClick={() => void openProof(row, 1)}>Screenshot 1</Button></Show>
                          <Show when={row.screenshot_path_2}><Button kind="ghost" size="sm" onClick={() => void openProof(row, 2)}>Screenshot 2</Button></Show>
                          <Show when={row.screenshot_path_3}><Button kind="ghost" size="sm" onClick={() => void openProof(row, 3)}>Screenshot 3</Button></Show>
                          <Show when={row.status !== 'pending' && hasScreenshots(row) && canWrite()}><Button kind="danger--ghost" size="sm" disabled={busy()} onClick={() => void deleteScreenshots(row)}>Delete screenshots</Button></Show></TableCell>
                        <TableCell>
                          <StatusDot status={row.status} tone={TONE[row.status]} />
                          <Show when={row.reject_reason}><span class="table-secondary">{row.reject_reason}</span></Show>
                          <Show when={row.status === 'cancelled' && row.cancel_reason}><span class="table-secondary">Why cancelled: {row.cancel_reason}</span></Show>
                          <Show when={row.provision_error}><span class="table-secondary">{row.provision_error}</span></Show>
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
          </Show>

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
      )}
    </Show>
  );
}
