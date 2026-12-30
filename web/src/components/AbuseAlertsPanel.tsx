import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { Button, InlineNotification, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, TextInput } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { needsNote, nextStatuses, severityTone, signalLabel, SIGNAL_LABELS, SIGNAL_UNITS, STATUS_LABELS, statusTone, type AbuseStatus } from '@/lib/abuse';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod } from '@/lib/period';
import { CarbonThresholdChart } from './CarbonDataVisualization';
import { LxcActionDialog, LxcLiveChecks, LxcLogsModal, LxcState, LxcTerminalModal, type LxcAction, type LxcTarget } from './LxcServerTools';
import { StatusDot } from './StatusDot';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';

// Abuse / suspicious-traffic alerts raised by ops/abuse-analyzer on the LXC hosts. Alerts never
// act by themselves and nothing reaches the customer unless the admin sends a notice. The admin
// verifies each alert (evidence, live checks, terminal, logs) before acting.

type Destination = { ip: string; port: number | null; country: string | null; connections: number };
type FeedHit = { feed: string; entry: string; url: string | null };
export type AbuseAlert = {
  id: string; host_id: string; lxd_name: string; instance_id: string | null; user_id: string | null;
  signal: string; severity: string; status: AbuseStatus; reason: string; value: number | null; threshold: number | null; baseline: number | null;
  ips: string[]; domains: string[]; occurrences: number; first_seen_at: string; last_seen_at: string; read_at: string | null;
  handled_at: string | null; handledByEmail: string; note: string | null; customer_notified_at: string | null; ownerEmail: string;
  evidence: { timeline?: Array<{ t: string; v: number }>; destinations?: Destination[]; feeds?: FeedHit[]; window?: string | null };
  instance: { id: string; hostname: string; ipv4: string | null; status: string } | null;
};
type AbuseException = { id: string; host_id: string; lxd_name: string | null; signal: string; destination: string | null; note: string; created_at: string };

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

function target(alert: AbuseAlert): LxcTarget | null {
  if (!alert.instance) return null;
  return { id: alert.instance.id, hostname: alert.instance.hostname, lxdName: alert.lxd_name, status: alert.instance.status, ownerEmail: alert.ownerEmail };
}

export function AbuseAlertsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void; onRead?: () => void }) {
  const canWrite = useCanWrite();
  const [status, setStatus] = createSignal('open');
  const [severity, setSeverity] = createSignal('');
  const [signal, setSignal] = createSignal('');
  const [host, setHost] = createSignal('');
  const [selectedId, setSelectedId] = createSignal<string | null>(null);

  // Open alerts of any date first, so that none is forgotten because of the period.
  const period = createPeriod('abuse-alerts', { start: ANY_TIME });
  const zone = createZone({
    read: async () => (await dataToolsRequest<{ alerts: AbuseAlert[] }>('admin_abuse_alerts', { status: status(), severity: severity(), signal: signal(), host: host(), ...period.range() })).alerts,
    when: () => [status(), severity(), signal(), host(), period.value()].join(' '), onError: props.onError, message: 'Unable to load the abuse alerts.',
  });
  const alerts = zone.data;
  const load = zone.load;
  const list = createListFilter(() => alerts() ?? [], {
    text: (a) => [signalLabel(a.signal), a.reason, a.lxd_name, a.instance?.hostname, a.instance?.ipv4, a.ownerEmail, a.host_id].filter(Boolean).join(' '),
    facets: [{ id: 'read', all: 'Read or not', value: (a) => (a.read_at ? 'read' : 'new'), text: (value) => (value === 'read' ? 'Read' : 'Not read') }],
  });
  const exceptions = createZone({
    read: async () => (await dataToolsRequest<{ exceptions: AbuseException[] }>('admin_abuse_alerts', { part: 'exceptions' })).exceptions,
    onError: props.onError, message: 'Unable to load the exceptions.',
  });
  const exceptionList = createListFilter(() => exceptions.data() ?? [], {
    text: (e) => [signalLabel(e.signal), e.host_id, e.lxd_name, e.destination, e.note].filter(Boolean).join(' '),
    facets: [{ id: 'signal', all: 'All signals', value: (e) => e.signal, text: signalLabel }, { id: 'host', all: 'All hosts', value: (e) => e.host_id, text: (value) => value }],
  });
  const selected = createMemo(() => alerts()?.find((a) => a.id === selectedId()) || null);
  // Opening an alert marks it read (bell count).
  createEffect(on(selected, (alert) => {
    if (alert && !alert.read_at && canWrite()) {
      void dataToolsRequest('admin_abuse_mark_read', { ids: [alert.id] }).then(() => { alert.read_at = new Date().toISOString(); props.onRead?.(); }).catch(() => undefined);
    }
  }));
  // A chosen host stays in the menu when the answer holds no other.
  const hosts = createMemo<string[]>((before) => [...new Set([...before, ...(alerts() || []).map((a) => a.host_id)])].sort(), []);
  const filter = (set: (value: string) => void) => (event: Event & { currentTarget: HTMLSelectElement }) => { set(event.currentTarget.value); };

  const removeException = async (id: string) => {
    try {
      await dataToolsRequest('admin_abuse_exception_remove', { id });
      props.onNotice('Exception removed: this pattern alerts again.');
      await exceptions.load();
    } catch (error) {
      props.onError(errorText(error, 'Unable to remove the exception.'));
    }
  };

  return (
        <Show when={selected()} fallback={
          <>
            <InlineNotification kind="info" lowContrast hideCloseButton title="Verify before acting" subtitle="Alerts never act on a server and never contact the customer. Open an alert to check its evidence, run live checks or open a terminal, then decide." />
            <ListBar id="abuse" part="admin_abuse_alerts" label="abuse alerts" period={period} list={list} search="Server, owner or reason" onRefresh={load}>
              <Select id="abuse-status" labelText="Status" hideLabel size="sm" value={status()} options={[{ value: 'open', text: 'Open (new and investigating)' }, { value: '', text: 'All statuses' }, ...Object.entries(STATUS_LABELS).map(([value, text]) => ({ value, text }))]} onChange={filter(setStatus)} />
              <Select id="abuse-severity" labelText="Severity" hideLabel size="sm" value={severity()} options={[{ value: '', text: 'All severities' }, { value: 'critical', text: 'Critical' }, { value: 'warning', text: 'Warning' }, { value: 'info', text: 'Info' }]} onChange={filter(setSeverity)} />
              <Select id="abuse-signal" labelText="Signal" hideLabel size="sm" value={signal()} options={[{ value: '', text: 'All signals' }, ...Object.entries(SIGNAL_LABELS).map(([value, text]) => ({ value, text }))]} onChange={filter(setSignal)} />
              <Select id="abuse-host" labelText="Host" hideLabel size="sm" value={host()} options={[{ value: '', text: 'All hosts' }, ...hosts().map((h) => ({ value: h, text: h }))]} onChange={filter(setHost)} />
            </ListBar>
            <ZoneRows zone={zone} columns={6} label="abuse alerts" empty={!list.rows().length} emptyList={<EmptyList label={status() === 'open' ? 'open alerts' : 'alerts'} good period={period} list={list} />}>
              <TableContainer>
                <Table aria-label="Abuse alerts">
                  <TableHead>
                    <TableRow><TableHeader>Alert</TableHeader><TableHeader>Server and owner</TableHeader><TableHeader>Severity</TableHeader><TableHeader>Status</TableHeader><TableHeader>Last seen</TableHeader><TableHeader /></TableRow>
                  </TableHead>
                  <TableBody>
                    <For each={list.rows()}>
                      {(a) => (
                        <TableRow class={a.read_at ? undefined : 'abuse-row--unread'}>
                          <TableCell><strong>{signalLabel(a.signal)}</strong><span class="table-secondary abuse-reason">{a.reason}</span></TableCell>
                          <TableCell>{a.instance?.hostname || a.lxd_name}<span class="table-secondary">{a.host_id} · {a.ownerEmail || 'no owner found'}</span></TableCell>
                          <TableCell><StatusDot status={a.severity} tone={severityTone(a.severity)} /></TableCell>
                          <TableCell><StatusDot status={STATUS_LABELS[a.status]} tone={statusTone(a.status)} /><Show when={a.occurrences > 1}><span class="table-secondary">Seen {a.occurrences} times</span></Show></TableCell>
                          <TableCell>{new Date(a.last_seen_at).toLocaleString()}</TableCell>
                          <TableCell><Button kind="ghost" size="sm" onClick={() => setSelectedId(a.id)}>Investigate</Button></TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </ZoneRows>
            <section class="lxc-tools__block">
              <h3>Exceptions</h3>
              <p class="table-secondary">Patterns marked as false positives. Matching alerts are ignored until the exception is removed.</p>
              <ListBar id="abuse-exceptions" part="admin_abuse_alerts#exceptions" label="exceptions" list={exceptionList} search="Server, destination or note" onRefresh={exceptions.load} />
              <ZoneRows zone={exceptions} columns={5} rows={2} label="exceptions" empty={!exceptionList.rows().length} emptyList={<EmptyList label="exceptions" list={exceptionList} />}>
                <TableContainer>
                  <Table aria-label="Abuse exceptions" size="sm">
                    <TableHead><TableRow><TableHeader>Signal</TableHeader><TableHeader>Scope</TableHeader><TableHeader>Note</TableHeader><TableHeader>Added</TableHeader><TableHeader /></TableRow></TableHead>
                    <TableBody>
                      <For each={exceptionList.rows()}>
                        {(e) => (
                          <TableRow>
                            <TableCell>{signalLabel(e.signal)}</TableCell>
                            <TableCell>{e.host_id} · {e.lxd_name || 'every container'} · {e.destination || 'any destination'}</TableCell>
                            <TableCell>{e.note}</TableCell>
                            <TableCell>{new Date(e.created_at).toLocaleDateString()}</TableCell>
                            <TableCell><Button kind="danger--ghost" size="sm" disabled={!canWrite()} onClick={() => void removeException(e.id)}>Remove</Button></TableCell>
                          </TableRow>
                        )}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </ZoneRows>
            </section>
          </>
        }>
          {(alert) => <AlertDetail alert={alert()} canWrite={canWrite()} onBack={() => setSelectedId(null)} onChanged={() => { void load(); void exceptions.load(); }} onNotice={props.onNotice} onError={props.onError} onOpenCustomer={props.onOpenCustomer} />}
        </Show>
  );
}

function AlertDetail(props: { alert: AbuseAlert; canWrite: boolean; onBack: () => void; onChanged: () => void; onNotice: (m: string) => void; onError: (m: string) => void; onOpenCustomer: (userId: string) => void }) {
  const [decision, setDecision] = createSignal<AbuseStatus | null>(null);
  const [action, setAction] = createSignal<LxcAction | null>(null);
  const [terminal, setTerminal] = createSignal<LxcTarget | null>(null);
  const [logs, setLogs] = createSignal<LxcTarget | null>(null);
  const [notice, setNotice] = createSignal(false);
  const a = () => props.alert;
  const server = () => target(a());
  const markInvestigating = async () => {
    try {
      await dataToolsRequest('admin_abuse_update', { id: a().id, status: 'investigating' });
      props.onNotice('Alert marked as investigating.');
      props.onChanged();
    } catch (error) { props.onError(errorText(error, 'Unable to update the alert.')); }
  };
  return (
    <div class="abuse-detail">
      <Button kind="ghost" size="sm" onClick={props.onBack}>Back to alerts</Button>
      <div class="abuse-detail__head">
        <div>
          <h3>{signalLabel(a().signal)}</h3>
          <p>{a().reason}</p>
          <div class="abuse-detail__meta">
            <StatusDot status={a().severity} tone={severityTone(a().severity)} />
            <StatusDot status={STATUS_LABELS[a().status]} tone={statusTone(a().status)} />
            <span class="table-secondary">First seen {new Date(a().first_seen_at).toLocaleString()} · last seen {new Date(a().last_seen_at).toLocaleString()} · {a().occurrences} time{a().occurrences > 1 ? 's' : ''}</span>
          </div>
          <Show when={a().note}><p class="table-secondary">Note: {a().note}{a().handledByEmail ? ` (${a().handledByEmail})` : ''}</p></Show>
          <Show when={a().customer_notified_at}><p class="table-secondary">Customer notified {new Date(String(a().customer_notified_at)).toLocaleString()}</p></Show>
        </div>
        <div class="abuse-detail__server">
          <strong>{a().instance?.hostname || a().lxd_name}</strong>
          <span class="table-secondary">{a().host_id} · {a().lxd_name} · {a().instance?.ipv4 || 'no IP'}</span>
          <Show when={a().instance}><LxcState status={a().instance!.status} /></Show>
          <Show when={a().user_id}><Button kind="ghost" size="sm" onClick={() => props.onOpenCustomer(String(a().user_id))}>Open customer {a().ownerEmail}</Button></Show>
        </div>
      </div>

      <h3 class="abuse-detail__section">Evidence</h3>
      <Show when={(a().evidence.timeline || []).length}>
        <div class="home-charts__grid">
          <CarbonThresholdChart title="Measured vs threshold" description={`${SIGNAL_UNITS[a().signal] || 'value'}, ${a().evidence.window || '5 min'} samples over the last hours`} points={a().evidence.timeline || []} threshold={a().threshold} baseline={a().baseline} unit={SIGNAL_UNITS[a().signal]} />
        </div>
      </Show>
      <p class="table-secondary">Value {a().value ?? '—'} · threshold {a().threshold ?? '—'} · usual level {a().baseline ?? 'not learned yet'}</p>
      <Show when={(a().evidence.destinations || []).length}>
        <TableContainer>
          <Table aria-label="Top destinations" size="sm">
            <TableHead><TableRow><TableHeader>Destination IP</TableHeader><TableHeader>Port</TableHeader><TableHeader>Country</TableHeader><TableHeader>Connections</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={a().evidence.destinations}>{(d) => <TableRow><TableCell>{d.ip}</TableCell><TableCell>{d.port ?? '—'}</TableCell><TableCell>{d.country || '—'}</TableCell><TableCell>{d.connections}</TableCell></TableRow>}</For>
            </TableBody>
          </Table>
        </TableContainer>
      </Show>
      <Show when={(a().evidence.feeds || []).length}>
        <TableContainer>
          <Table aria-label="Feed matches" size="sm">
            <TableHead><TableRow><TableHeader>Feed</TableHeader><TableHeader>Entry</TableHeader><TableHeader>Public listing</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={a().evidence.feeds}>{(f) => <TableRow><TableCell>{f.feed}</TableCell><TableCell>{f.entry}</TableCell><TableCell><Show when={f.url} fallback="—"><a href={String(f.url)} target="_blank" rel="noreferrer noopener">Open</a></Show></TableCell></TableRow>}</For>
            </TableBody>
          </Table>
        </TableContainer>
      </Show>

      <h3 class="abuse-detail__section">Investigate</h3>
      <Show when={server()} fallback={<p class="table-secondary">The server is not linked to a customer LXC (deleted or unknown).</p>}>
        {(s) => (
          <>
            <p class="table-secondary">Read-only checks run inside the server with fixed commands; each run is recorded.</p>
            <Show when={props.canWrite} fallback={<p class="table-secondary">Read-only access: checks are disabled.</p>}>
              <LxcLiveChecks instanceId={s().id} alertId={a().id} />
            </Show>
            <div class="lxc-tools__buttons">
              <Button kind="tertiary" size="sm" disabled={!props.canWrite || s().status !== 'running'} onClick={() => setTerminal(s())}>Open terminal</Button>
              <Button kind="tertiary" size="sm" onClick={() => setLogs(s())}>Show logs</Button>
            </div>
          </>
        )}
      </Show>

      <h3 class="abuse-detail__section">Decide</h3>
      <div class="lxc-tools__buttons">
        <Show when={a().status === 'new'}><Button size="sm" kind="secondary" disabled={!props.canWrite} onClick={() => void markInvestigating()}>Mark investigating</Button></Show>
        <Show when={nextStatuses(a().status).includes('confirmed')}><Button size="sm" kind="danger--tertiary" disabled={!props.canWrite} onClick={() => setDecision('confirmed')}>Confirm abuse</Button></Show>
        <Show when={nextStatuses(a().status).includes('false_positive')}><Button size="sm" kind="tertiary" disabled={!props.canWrite} onClick={() => setDecision('false_positive')}>False positive</Button></Show>
        <Show when={server()?.status === 'running'}><Button size="sm" kind="danger--ghost" disabled={!props.canWrite} onClick={() => setAction('freeze')}>Freeze server</Button></Show>
        <Show when={server() && ['running', 'frozen'].includes(server()!.status)}><Button size="sm" kind="danger--ghost" disabled={!props.canWrite} onClick={() => setAction('stop')}>Stop server</Button></Show>
        <Show when={a().user_id}><Button size="sm" kind="ghost" disabled={!props.canWrite} onClick={() => setNotice(true)}>Send a notice to the customer</Button></Show>
        {/* TODO(bans): link "Ban IP" to the bans feature once it ships (security_* bans, separate PR). */}
      </div>

      <DecisionDialog alert={a()} status={decision()} onClose={() => setDecision(null)} onDone={(m) => { props.onNotice(m); props.onChanged(); }} onError={props.onError} />
      <NoticeDialog alert={a()} open={notice()} onClose={() => setNotice(false)} onDone={(m) => { props.onNotice(m); props.onChanged(); }} onError={props.onError} />
      <LxcActionDialog target={server()} action={action()} alertId={a().id} onClose={() => setAction(null)} onDone={(m) => { props.onNotice(m); props.onChanged(); }} onError={props.onError} />
      <LxcTerminalModal target={terminal()} onClose={() => setTerminal(null)} />
      <LxcLogsModal target={logs()} onClose={() => setLogs(null)} />
    </div>
  );
}

function DecisionDialog(props: { alert: AbuseAlert; status: AbuseStatus | null; onClose: () => void; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [note, setNote] = createSignal('');
  const [scope, setScope] = createSignal('');
  const [destination, setDestination] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  createEffect(on(() => props.status, () => { setNote(''); setScope(''); setDestination(''); }));
  const destinations = () => [...props.alert.ips, ...props.alert.domains];
  const submit = async () => {
    if (!props.status) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_abuse_update', { id: props.alert.id, status: props.status, note: note(), exception: props.status === 'false_positive' ? scope() : '', destination: destination() });
      props.onDone(props.status === 'confirmed' ? 'Alert confirmed. No action was taken on the server.' : `Marked as false positive${scope() ? ', exception added' : ''}.`);
      props.onClose();
    } catch (error) { props.onError(errorText(error, 'Unable to update the alert.')); } finally { setBusy(false); }
  };
  const destinationNeeded = () => scope() === 'destination' || scope() === 'container_destination';
  return (
    <Modal open={Boolean(props.status)} modalHeading={props.status === 'confirmed' ? 'Confirm abuse' : 'Mark as false positive'}
      primaryButtonText={busy() ? 'Saving…' : 'Save'} secondaryButtonText="Cancel"
      primaryButtonDisabled={busy() || (props.status ? needsNote(props.status) && note().trim().length < 3 : true) || (destinationNeeded() && !destination())}
      onRequestClose={() => { if (!busy()) props.onClose(); }} onRequestSubmit={() => void submit()}>
      <TextArea id="abuse-note" labelText="Note (required)" rows={3} maxCount={2000} enableCounter value={note()} onInput={(e) => setNote(e.currentTarget.value)} />
      <Show when={props.status === 'false_positive'}>
        <Select id="abuse-exception" labelText="Stop alerting on this pattern" value={scope()} onChange={(e) => setScope(e.currentTarget.value)} options={[
          { value: '', text: 'No exception' },
          { value: 'container', text: `This signal for ${props.alert.lxd_name}` },
          { value: 'destination', text: 'This signal to one destination, any container of the host', disabled: !destinations().length },
          { value: 'container_destination', text: `This signal for ${props.alert.lxd_name} to one destination`, disabled: !destinations().length },
        ]} />
        <Show when={destinationNeeded()}>
          <Select id="abuse-exception-destination" labelText="Destination" value={destination()} onChange={(e) => setDestination(e.currentTarget.value)} options={[{ value: '', text: 'Choose' }, ...destinations().map((d) => ({ value: d, text: d }))]} />
        </Show>
      </Show>
    </Modal>
  );
}

function NoticeDialog(props: { alert: AbuseAlert; open: boolean; onClose: () => void; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [title, setTitle] = createSignal('Unusual activity on your LXC server');
  const [message, setMessage] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  createEffect(on(() => props.open, (open) => {
    if (open) setMessage(`We noticed unusual activity on your server ${props.alert.instance?.hostname || props.alert.lxd_name}: ${signalLabel(props.alert.signal).toLowerCase()}. Please check it and contact support if you need help.`);
  }));
  const submit = async () => {
    setBusy(true);
    try {
      await dataToolsRequest('admin_abuse_notify_customer', { id: props.alert.id, title: title(), message: message() });
      props.onDone('Notice sent to the customer dashboard.');
      props.onClose();
    } catch (error) { props.onError(errorText(error, 'Unable to send the notice.')); } finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} modalHeading="Send a notice to the customer" primaryButtonText={busy() ? 'Sending…' : 'Send notice'} secondaryButtonText="Cancel"
      primaryButtonDisabled={busy() || message().trim().length < 10} onRequestClose={() => { if (!busy()) props.onClose(); }} onRequestSubmit={() => void submit()}>
      <p class="lxc-tools__text">Shown in the customer's dashboard notifications. No email is sent. The alert's internal details are not included unless you write them.</p>
      <TextInput id="abuse-notice-title" labelText="Title" maxLength={180} value={title()} onInput={(e) => setTitle(e.currentTarget.value)} />
      <TextArea id="abuse-notice-message" labelText="Message" rows={4} maxCount={2000} enableCounter value={message()} onInput={(e) => setMessage(e.currentTarget.value)} />
    </Modal>
  );
}
