import { batch, createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { Button, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { describeSites, migrationTone, MIGRATION_STATES, needsNote, PANELS, type MigrationDetail, type MigrationRequest, type MigrationState } from '@/lib/migration-requests';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod } from '@/lib/period';
import { utcDateTime } from '@/lib/utc';
import { createZone, EmptyList, ListBar, Pager, TextFilter, ZoneRows } from './ListBar';
import { StatusDot } from './StatusDot';

// Requests sent with kmerhosting.com/migrate. A change of state starts nothing and sends no email: the
// visitor reads the state on the follow-up page, with the reference and the key of the request.

type Page = { requests: MigrationRequest[]; total: number; page: number; pageSize: number; newCount: number };
const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);
const STATE_OPTIONS = Object.entries(MIGRATION_STATES).map(([value, text]) => ({ value, text }));

export function MigrationRequestsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void; onNewCount: (count: number) => void }) {
  const [state, setState] = createSignal('open');
  const [panel, setPanel] = createSignal('');
  const [query, setQuery] = createSignal('');
  const [page, setPage] = createSignal(1);
  const [busy, setBusy] = createSignal(false);
  const [detail, setDetail] = createSignal<MigrationDetail | null>(null);
  let changed = false;

  // Open requests of any date first, so that none is forgotten because of the period.
  const period = createPeriod('migration-requests', { start: ANY_TIME });
  const zone = createZone({
    read: () => dataToolsRequest<Page>('admin_migration_requests', { state: state(), panel: panel(), query: query(), page: page(), ...period.range() }),
    when: () => `${state()} ${panel()} ${query()} ${page()} ${period.value()}`, onError: props.onError, message: 'Unable to load the migration requests.',
  });
  const data = zone.data;
  createEffect(on(data, (next) => { if (next) props.onNewCount(next.newCount); }));
  createEffect(on(period.value, () => setPage(1), { defer: true }));
  const pages = createMemo(() => Math.max(1, Math.ceil((data()?.total || 0) / (data()?.pageSize || 50))));
  const choose = (set: (value: string) => void, value: string) => batch(() => { set(value); setPage(1); });
  const filters = { active: () => Boolean(query() || panel()), total: () => 1, clear: () => batch(() => { setQuery(''); setPanel(''); setPage(1); }) };

  const open = async (id: string) => {
    setBusy(true);
    try { setDetail((await dataToolsRequest<{ request: MigrationDetail }>('admin_migration_request', { id })).request); } catch (error) { props.onError(errorText(error, 'Unable to load the request.')); } finally { setBusy(false); }
  };
  const back = () => {
    setDetail(null);
    if (changed) { changed = false; void zone.load(); }
  };

  return (
    <Show when={detail()} keyed fallback={
      <>
        <ListBar id="migrations" part="admin_migration_requests" label="migration requests" period={period} count={data()?.total ?? null} onRefresh={zone.load}>
          <TextFilter id="migrations-query" label="Reference or email" maxLength={120} value={query()} onApply={(value) => choose(setQuery, value)} />
          <Select id="migrations-state" labelText="State" hideLabel size="sm" value={state()} options={[{ value: 'open', text: 'Open requests' }, { value: '', text: 'All states' }, ...STATE_OPTIONS]} onChange={(event) => choose(setState, event.currentTarget.value)} />
          <Select id="migrations-panel" labelText="Current panel" hideLabel size="sm" value={panel()} options={[{ value: '', text: 'All panels' }, ...Object.entries(PANELS).map(([value, text]) => ({ value, text }))]} onChange={(event) => choose(setPanel, event.currentTarget.value)} />
        </ListBar>
        <ZoneRows zone={zone} columns={6} label="migration requests" empty={!data()?.requests.length} emptyList={<EmptyList label={state() === 'open' ? 'open requests' : 'requests'} good period={period} list={filters} />}>
          <TableContainer>
            <Table aria-label="Migration requests">
              <TableHead><TableRow><TableHeader>Request</TableHeader><TableHeader>Sites</TableHeader><TableHeader>Contact</TableHeader><TableHeader>State</TableHeader><TableHeader>Received</TableHeader><TableHeader /></TableRow></TableHead>
              <TableBody>
                <For each={data()?.requests}>
                  {(r) => (
                    <TableRow class={r.state === 'received' ? 'abuse-row--unread' : undefined}>
                      <TableCell><strong>{r.reference}</strong><span class="table-secondary">From {PANELS[r.panel] ?? r.panel}</span></TableCell>
                      <TableCell>{describeSites(r)}</TableCell>
                      <TableCell>{r.email}<Show when={r.name}><span class="table-secondary">{r.name}</span></Show></TableCell>
                      <TableCell><StatusDot status={MIGRATION_STATES[r.state]} tone={migrationTone(r.state)} /></TableCell>
                      <TableCell>{utcDateTime(r.created_at)}</TableCell>
                      <TableCell><Button kind="ghost" size="sm" disabled={busy()} onClick={() => void open(r.id)}>Open</Button></TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </TableContainer>
        </ZoneRows>
        <Pager page={page()} pages={pages()} busy={zone.loading()} onPage={setPage} />
      </>
    }>
      {(request) => <RequestDetail request={request} onBack={back} onError={props.onError} onOpenCustomer={props.onOpenCustomer}
        onSaved={(next, newCount, message) => { changed = true; setDetail(next); props.onNewCount(newCount); props.onNotice(message); }} />}
    </Show>
  );
}

function RequestDetail(props: { request: MigrationDetail; onBack: () => void; onError: (m: string) => void; onOpenCustomer: (userId: string) => void; onSaved: (request: MigrationDetail, newCount: number, message: string) => void }) {
  const canWrite = useCanWrite();
  const r = () => props.request;
  const [state, setState] = createSignal<MigrationState>(props.request.state);
  const [note, setNote] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const missing = () => needsNote(r().state, state()) && !note().trim();
  const save = async () => {
    setBusy(true);
    try {
      const from = r().state;
      const result = await dataToolsRequest<{ request: MigrationDetail; newCount: number }>('admin_migration_request_update', { id: r().id, from, state: state(), note: note().trim() });
      props.onSaved(result.request, result.newCount, from === result.request.state ? 'Note saved.' : `Request ${r().reference}: ${MIGRATION_STATES[result.request.state].toLowerCase()}.`);
    } catch (error) { props.onError(errorText(error, 'Unable to update the request.')); } finally { setBusy(false); }
  };
  const yes = (value: boolean) => (value ? 'Yes' : 'No');
  return (
    <div class="abuse-detail">
      <div><Button kind="ghost" size="sm" onClick={props.onBack}>Back to requests</Button></div>
      <section class="report-panel">
        <h3>{r().reference}</h3>
        <div class="abuse-detail__meta">
          <StatusDot status={MIGRATION_STATES[r().state]} tone={migrationTone(r().state)} />
          <span class="table-secondary">Received {utcDateTime(r().created_at)}</span>
        </div>
        <dl class="report-fields">
          <dt>Current panel</dt><dd>{PANELS[r().panel] ?? r().panel}</dd>
          <dt>Sites</dt><dd>{describeSites(r())}</dd>
          <dt>Databases</dt><dd>{yes(r().has_databases)}</dd>
          <dt>Mailboxes</dt><dd>{yes(r().has_mailboxes)}</dd>
          <dt>Contact</dt><dd>{[r().name, r().email].filter(Boolean).join(', ')} (language {r().locale})</dd>
          <dt>Message</dt><dd class="report-text">{r().message || 'None'}</dd>
        </dl>
        <Show when={r().accountId} fallback={<p class="table-secondary">No customer account has this address.</p>}>
          {(userId) => <>
            <p class="table-secondary">A customer account has this address. It was typed in a public form: check who is asking before any work.</p>
            <div class="lxc-tools__buttons"><Button kind="tertiary" size="sm" onClick={() => props.onOpenCustomer(userId())}>Open the customer</Button></div>
          </>}
        </Show>
      </section>

      <section class="report-panel">
        <h3>State</h3>
        <Select id="migration-state" labelText="New state" size="sm" disabled={!canWrite()} value={state()} options={STATE_OPTIONS} onChange={(event) => setState(event.currentTarget.value as MigrationState)} />
        <TextArea id="migration-note" labelText="Note (only visible here)" helperText="Never write a password or an access here." rows={3} maxCount={2000} enableCounter disabled={!canWrite()} value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
        <div class="lxc-tools__buttons"><Button size="sm" disabled={!canWrite() || busy() || missing()} onClick={() => void save()}>{state() === r().state ? 'Save the note' : 'Change the state'}</Button></div>
        <p class="table-secondary">The visitor sees the state on the follow-up page. No transfer starts and no email is sent.</p>
      </section>

      <section class="report-panel">
        <h3>History</h3>
        <Show when={r().changes.length} fallback={<p class="table-secondary">No change yet.</p>}>
          <dl class="report-fields">
            <For each={r().changes}>
              {(c) => <><dt>{utcDateTime(c.at)}</dt><dd>{c.from_state === c.to_state ? 'Note' : `${MIGRATION_STATES[c.from_state]} to ${MIGRATION_STATES[c.to_state]}`}<Show when={c.by}><span class="table-secondary">{c.by}</span></Show><Show when={c.note}><div class="report-text">{c.note}</div></Show></dd></>}
            </For>
          </dl>
        </Show>
      </section>
    </div>
  );
}
