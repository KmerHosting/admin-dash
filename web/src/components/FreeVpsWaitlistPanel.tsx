import { createEffect, createMemo, createSignal, For, on, onMount, Show } from 'solid-js';
import { Button, Checkbox, InlineNotification, Search, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import {
  canInvite, capacityWarning, clearInviteResult, filterWaitlist, hostLoadText, invitedWithoutEmail, inviteProgress, inviteResult, LEVEL_LABELS, LEVEL_TONES, startInvites, STATE_LABELS, STATE_TONES,
  type Waitlist, type WaitlistEntry, type WaitlistState,
} from '@/lib/free-vps';
import { KIND_LABELS } from '@/lib/linked-accounts';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { TruncationNotice } from './ListTools';
import { StatusDot } from './StatusDot';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Customers waiting for a Free VPS, first come first. "Allow order" invites them for 7 days (email and
// dashboard notification). There is no limit, only a warning when the servers are loaded.

const PAGE_SIZE = 50;
const SERVER_LIMIT = 1000;
const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
const formatDate = (value: string | null) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');
const people = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`;
function displayName(type: 'region' | 'language', code: string | null) {
  if (!code) return '';
  try { return new Intl.DisplayNames(['en'], { type }).of(code) || code; } catch { return code; }
}

export function FreeVpsWaitlistPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const confirm = useConfirm();
  const [data, setData] = createSignal<Waitlist | null>(null);
  const [query, setQuery] = createSignal('');
  const [state, setState] = createSignal('');
  const [page, setPage] = createSignal(1);
  const [selected, setSelected] = createSignal<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = createSignal(false);
  let locked = false;

  const load = async () => {
    try {
      const next = await dataToolsRequest<Waitlist>('admin_free_vps_waitlist', {});
      setData(next);
      const open = new Set(next.entries.filter(canInvite).map((entry) => entry.id));
      setSelected((current) => new Set([...current].filter((id) => open.has(id))));
      return true;
    } catch (error) {
      props.onError(errorText(error, 'Unable to load the Free VPS waitlist.'));
      if (!data()) setData({ total: 0, entries: [] });
      return false;
    }
  };
  /** One action at a time: a second click does nothing while the first one is not finished. */
  const once = async (action: () => Promise<void>) => {
    if (locked || inviteProgress()) return;
    locked = true;
    setBusy(true);
    try { await action(); } finally { locked = false; setBusy(false); }
  };
  onMount(() => { void load(); });
  // The end of a run, started here or before leaving this page: show the new states.
  createEffect(on(() => Boolean(inviteProgress()), (running, before) => { if (before && !running) void load(); }));

  const entries = () => data()?.entries ?? [];
  const counts = createMemo(() => entries().reduce<Partial<Record<WaitlistState, number>>>((all, entry) => ({ ...all, [entry.state]: (all[entry.state] || 0) + 1 }), {}));
  const filtered = createMemo(() => filterWaitlist(entries(), query(), state()));
  const pages = () => Math.max(1, Math.ceil(filtered().length / PAGE_SIZE));
  const current = () => Math.min(page(), pages());
  const shown = createMemo(() => filtered().slice((current() - 1) * PAGE_SIZE, current() * PAGE_SIZE));
  const shownOpen = () => shown().filter(canInvite);
  const matchOpen = createMemo(() => filtered().filter(canInvite));
  const allShown = () => shownOpen().length > 0 && shownOpen().every((entry) => selected().has(entry.id));
  const disabled = () => busy() || Boolean(inviteProgress());

  const mark = (rows: WaitlistEntry[], checked: boolean) => setSelected((before) => {
    const next = new Set(before);
    for (const row of rows) { if (checked) next.add(row.id); else next.delete(row.id); }
    return next;
  });

  const allow = (ids: string[]) => once(async () => {
    // Fresh states and server load first: somebody may have been invited since the page was opened.
    if (!await load()) return;
    const chosen = filterWaitlist(entries(), '', '').filter((entry) => ids.includes(entry.id) && canInvite(entry));
    if (!chosen.length) { props.onError('Nobody left to invite in this selection. The list is now up to date.'); return; }
    const capacity = data()?.capacity;
    const ok = await confirm({
      title: `Allow ${people(chosen.length)} to order a Free VPS?`,
      body: (
        <>
          <p>{chosen.length === 1 ? chosen[0].email : `${chosen.slice(0, 3).map((entry) => entry.email).join(', ')}${chosen.length > 3 ? ` and ${chosen.length - 3} more` : ''}`}</p>
          <p>Each person gets an email and a dashboard notification, and has 7 days to send a request. You still approve each request.</p>
          <Show when={capacity}>
            {(load) => (
              <div class="free-vps-load">
                <p>{load().freeVpsUsed} of {load().freeVpsMax} Free VPS in use</p>
                <For each={load().hosts}>
                  {(host) => <div class="free-vps-load__host"><strong>{host.name}</strong><StatusDot status={LEVEL_LABELS[host.level]} tone={LEVEL_TONES[host.level]} /><span>{hostLoadText(host)}</span></div>}
                </For>
              </div>
            )}
          </Show>
        </>
      ),
      warning: capacityWarning(capacity, chosen.length),
      confirmLabel: 'Allow order',
    });
    if (!ok) return;
    // Not awaited: the progress of the run now keeps every button off. Only the people not sent stay selected.
    void startInvites(chosen.map((entry) => entry.id)).then((result) => { if (result) setSelected(new Set(result.notSent)); });
  });

  const rowAction = (row: WaitlistEntry, action: string, options: { title: string; text: string; label: string; danger?: boolean; done: string; failed: string }) => once(async () => {
    if (!await confirm({ title: options.title, body: <p>{options.text}</p>, confirmLabel: options.label, cancelLabel: 'Close', danger: options.danger })) return;
    try {
      await dataToolsRequest(action, { id: row.id });
      props.onNotice(options.done);
    } catch (error) {
      props.onError(errorText(error, options.failed));
    }
    await load();
  });
  const cancel = (row: WaitlistEntry) => rowAction(row, 'admin_free_vps_invite_cancel', {
    title: 'Cancel this invitation?', text: `${row.email} can no longer send a request and goes back to the waitlist. No email is sent.`, label: 'Cancel invitation', danger: true,
    done: `Invitation of ${row.email} cancelled.`, failed: 'Unable to cancel this invitation.',
  });
  const resend = (row: WaitlistEntry) => rowAction(row, 'admin_free_vps_invite_resend', {
    title: 'Send the email again?', text: `${row.email} gets the invitation email again.`, label: 'Send again',
    done: `Email sent again to ${row.email}.`, failed: 'Unable to send the email again.',
  });

  return (
    <section class="free-vps-waitlist" aria-labelledby="free-vps-waitlist-title">
      <h2 id="free-vps-waitlist-title">Waitlist{data() ? ` (${data()!.total})` : ''}</h2>
      <Show when={inviteProgress()}>
        {(run) => (
          <div class="free-vps-run" role="status">
            <progress max={run().total} value={run().done} aria-label="Invitations sent" />
            <span>Sending invitations: {run().done} of {run().total}. Keep this tab open.</span>
          </div>
        )}
      </Show>
      <Show when={inviteResult()} keyed>
        {(result) => {
          // Read from the list, which is loaded again after the run.
          const noEmail = createMemo(() => new Set(entries().filter(invitedWithoutEmail).map((entry) => entry.id)));
          const withoutEmail = () => result.failed.filter((item) => noEmail().has(item.id)).length;
          const missed = () => [
            withoutEmail() ? `${withoutEmail()} invited but the email was not sent` : '',
            result.failed.length > withoutEmail() ? `${result.failed.length - withoutEmail()} failed` : '',
            result.unconfirmed.length ? `${result.unconfirmed.length} not confirmed` : '',
            result.notSent.length ? `${result.notSent.length} not sent` : '',
          ].filter(Boolean);
          return (
            <InlineNotification
              kind={missed().length ? 'warning' : 'success'} lowContrast class="free-vps-result" onClose={clearInviteResult}
              title={[`${people(result.invited)} invited`, ...missed()].join(', ')}
            >
              <Show when={result.unconfirmed.length}>
                <p>No clear answer for {people(result.unconfirmed.length)}: {result.error} Some of them may be invited. Wait a few minutes and refresh the list before you try again.</p>
              </Show>
              <Show when={result.notSent.length}><p>The sending stopped there. {people(result.notSent.length)} not sent {result.notSent.length === 1 ? 'is' : 'are'} still selected.</p></Show>
              <Show when={result.failed.length}>
                <ul><For each={result.failed}>{(item) => <li>{item.email || item.id}: {noEmail().has(item.id) ? 'invited, but the email was not sent' : item.reason}</li>}</For></ul>
              </Show>
            </InlineNotification>
          );
        }}
      </Show>
      <Show when={data()} fallback={<TableSkeleton columns={5} label="Loading the waitlist" />}>
        {(list) => (
          <Show when={list().entries.length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="Nobody is on the waitlist" />}>
            <TruncationNotice loaded={list().entries.length} total={list().total} limit={SERVER_LIMIT} />
            <div class="list-filters lxc-filters">
              <Search id="free-vps-search" labelText="Search by email" placeholder="Search by email" size="md" value={query()} onValue={(value) => { setQuery(value); setPage(1); }} />
              <Select
                id="free-vps-state" size="md" labelText="Status" value={state()} onChange={(event) => { setState(event.currentTarget.value); setPage(1); }}
                options={[{ value: '', text: `All (${list().entries.length})` }, ...(Object.keys(STATE_LABELS) as WaitlistState[]).map((value) => ({ value, text: `${STATE_LABELS[value]} (${counts()[value] || 0})` }))]}
              />
              <Refresh part="admin_free_vps_waitlist" label="the waitlist" onRefresh={() => once(async () => { await load(); })} />
            </div>
            <Show when={canWrite()}>
              <div class="free-vps-selection">
                <span aria-live="polite">{selected().size} selected</span>
                <Button size="sm" disabled={disabled() || !selected().size} onClick={() => void allow([...selected()])}>Allow order</Button>
                <Show when={matchOpen().length > shownOpen().length}>
                  <Button kind="ghost" size="sm" disabled={disabled()} onClick={() => mark(matchOpen(), true)}>Select all {matchOpen().length} on every page</Button>
                </Show>
                <Show when={selected().size}><Button kind="ghost" size="sm" disabled={disabled()} onClick={() => setSelected(new Set<string>())}>Clear selection</Button></Show>
              </div>
            </Show>
            <Show when={shown().length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="Nobody matches this search" />}>
              <TableContainer>
                <Table aria-label="Free VPS waitlist">
                  <TableHead>
                    <TableRow>
                      <Show when={canWrite()}>
                        <TableHeader class="free-vps-check">
                          <Checkbox id="free-vps-select-all" labelText={<span class="cds--visually-hidden">Select everybody shown</span>} checked={allShown()} disabled={disabled() || !shownOpen().length} onChange={(checked) => mark(shownOpen(), checked)} />
                        </TableHeader>
                      </Show>
                      <TableHeader>Customer</TableHeader><TableHeader>Joined the list</TableHeader><TableHeader>Status</TableHeader><TableHeader>Email</TableHeader>
                      <Show when={canWrite()}><TableHeader>Actions</TableHeader></Show>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    <For each={shown()}>
                      {(row) => (
                        <TableRow>
                          <Show when={canWrite()}>
                            <TableCell class="free-vps-check">
                              <Show when={canInvite(row)}>
                                <Checkbox id={`free-vps-select-${row.id}`} labelText={<span class="cds--visually-hidden">Select {row.email}</span>} checked={selected().has(row.id)} disabled={disabled()} onChange={(checked) => mark([row], checked)} />
                              </Show>
                            </TableCell>
                          </Show>
                          <TableCell>{row.email}<span class="table-secondary">{[displayName('region', row.country), displayName('language', row.locale)].filter(Boolean).join(' · ')}</span><Show when={row.linkedToSuspended}>{(link) => <span class="linked-flag"><StatusDot status="Linked to a suspended account" tone="error" /><span class="table-secondary">{link().email}: {link().kinds.map((kind) => KIND_LABELS[kind] ?? kind).join(', ')}</span></span>}</Show></TableCell>
                          <TableCell>{formatDate(row.created_at)}<span class="table-secondary">Signed up {formatDate(row.signupAt)}</span></TableCell>
                          <TableCell>
                            <StatusDot status={STATE_LABELS[row.state] || row.state} tone={STATE_TONES[row.state]} />
                            <Show when={row.state === 'invited'}><span class="table-secondary">Until {formatDate(row.invite_expires_at)}</span></Show>
                            <Show when={row.state === 'expired'}><span class="table-secondary">Ended {formatDate(row.invite_expires_at)}</span></Show>
                          </TableCell>
                          <TableCell>
                            <Show when={row.invited_at} fallback="—">
                              <StatusDot
                                status={row.invite_email_status === 'sent' ? 'Sent' : row.invite_email_status === 'failed' ? 'Failed' : 'Not confirmed'}
                                tone={row.invite_email_status === 'sent' ? 'success' : row.invite_email_status === 'failed' ? 'error' : 'neutral'}
                              />
                              <Show when={row.invite_email_status === 'sent' && row.notified_at}><span class="table-secondary">{formatDate(row.notified_at)}</span></Show>
                            </Show>
                          </TableCell>
                          <Show when={canWrite()}>
                            <TableCell>
                              <div class="lxc-actions">
                                <Show when={canInvite(row)}><Button kind="tertiary" size="sm" disabled={disabled()} onClick={() => void allow([row.id])}>Allow order</Button></Show>
                                <Show when={row.state === 'invited'}>
                                  <Button kind="ghost" size="sm" disabled={disabled()} onClick={() => void resend(row)}>Send the email again</Button>
                                  <Button kind="danger--ghost" size="sm" disabled={disabled()} onClick={() => void cancel(row)}>Cancel invitation</Button>
                                </Show>
                              </div>
                            </TableCell>
                          </Show>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </Show>
            <Show when={pages() > 1}>
              <div class="lxc-tools__status free-vps-pages">
                <Button kind="ghost" size="sm" disabled={current() <= 1} onClick={() => setPage(current() - 1)}>Previous</Button>
                <span>Page {current()} of {pages()}</span>
                <Button kind="ghost" size="sm" disabled={current() >= pages()} onClick={() => setPage(current() + 1)}>Next</Button>
              </div>
            </Show>
          </Show>
        )}
      </Show>
    </section>
  );
}
