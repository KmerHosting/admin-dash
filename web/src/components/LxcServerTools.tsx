import { createEffect, createSignal, For, on, onCleanup, Show } from 'solid-js';
import { Button, InlineNotification, Modal, TextArea, Toggle } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { StatusDot } from './StatusDot';
import { LinesSkeleton } from './Skeletons';
import { Refresh } from './Refresh';
import { State } from './StatusDot';
import { utcDateTime, utcTime } from '@/lib/utc';

// Tools shared by the LXC servers page and the abuse alerts page: power actions (with an optional,
// off-by-default in-app notice to the customer), the admin terminal, logs and read-only live checks.
// Everything goes through admin-data-tools, which signs the call to the LXC portal and audits it.

export type LxcAction = 'start' | 'stop' | 'restart' | 'freeze' | 'unfreeze';
export type LxcTarget = { id: string; hostname: string; lxdName: string; status: string; ownerEmail?: string };

const ACTION_LABEL: Record<LxcAction, string> = { start: 'Start', stop: 'Stop', restart: 'Restart', freeze: 'Freeze', unfreeze: 'Unfreeze' };
const ACTION_DONE: Record<LxcAction, string> = { start: 'started', stop: 'stopped', restart: 'restarted', freeze: 'froze', unfreeze: 'unfroze' };

/** Which power actions make sense in a state (the portal checks again). */
export function actionsFor(status: string): LxcAction[] {
  if (status === 'running') return ['restart', 'freeze', 'stop'];
  if (status === 'frozen') return ['unfreeze', 'stop'];
  if (status === 'stopped') return ['start'];
  return [];
}

/** Stop, restart and freeze interrupt the customer: they need the confirm dialog's danger style. */
export const isDisruptive = (action: LxcAction) => action === 'stop' || action === 'restart' || action === 'freeze';

export function defaultNotice(action: LxcAction, hostname: string) {
  return `An administrator ${ACTION_DONE[action]} your LXC server ${hostname}. Contact support if you have questions.`;
}

export function lxcStatusTone(status: string): 'success' | 'warning' | 'error' | 'neutral' | 'info' {
  if (status === 'running') return 'success';
  if (status === 'frozen' || status === 'provisioning' || status === 'pending') return 'warning';
  if (status === 'stopped') return 'neutral';
  if (status === 'error' || status === 'failed') return 'error';
  return 'info';
}

export function LxcState(props: { status: string }) {
  return <StatusDot status={props.status || 'unknown'} tone={lxcStatusTone(props.status)} />;
}

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

/** Confirm dialog of one action: what happens, and an optional notice to the customer (off by default). */
export function LxcActionDialog(props: {
  target: LxcTarget | null;
  action: LxcAction | null;
  alertId?: string;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [notify, setNotify] = createSignal(false);
  const [message, setMessage] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  createEffect(on(() => [props.target, props.action], () => {
    setNotify(false);
    if (props.target && props.action) setMessage(defaultNotice(props.action, props.target.hostname || props.target.lxdName));
  }));
  const submit = async () => {
    const target = props.target;
    const action = props.action;
    if (!target || !action) return;
    setBusy(true);
    try {
      const result = await dataToolsRequest<{ status: string; notified: boolean }>('admin_lxc_action', {
        id: target.id, action, notify: notify(), message: notify() ? message() : '', alertId: props.alertId,
      });
      props.onDone(`${target.hostname || target.lxdName}: ${ACTION_DONE[action]} (now ${result.status})${result.notified ? ', customer notified' : ''}.`);
      props.onClose();
    } catch (error) {
      props.onError(errorText(error, `Unable to ${action} the server.`));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={Boolean(props.target && props.action)}
      danger={props.action ? isDisruptive(props.action) : false}
      modalHeading={props.action && props.target ? `${ACTION_LABEL[props.action]} ${props.target.hostname || props.target.lxdName}?` : ''}
      primaryButtonText={busy() ? 'Working…' : props.action ? ACTION_LABEL[props.action] : 'Confirm'}
      primaryButtonDisabled={busy() || (notify() && message().trim().length < 10)}
      secondaryButtonText="Cancel"
      onRequestClose={() => { if (!busy()) props.onClose(); }}
      onRequestSubmit={() => void submit()}
    >
      <p class="lxc-tools__text">
        <Show when={props.action === 'stop'}>The server stops at once; the customer's sites and services go offline until it is started again.</Show>
        <Show when={props.action === 'restart'}>The server restarts; its services are down for a short time.</Show>
        <Show when={props.action === 'freeze'}>Every process is paused; the server keeps its memory and resumes where it was when unfrozen.</Show>
        <Show when={props.action === 'start' || props.action === 'unfreeze'}>The server runs again.</Show>
        {' '}The action is recorded with your name in the audit log and the server's history.
      </p>
      <Show when={props.target?.ownerEmail}><p class="lxc-tools__text">Owner: {props.target?.ownerEmail}</p></Show>
      <Toggle id="lxc-action-notify" labelText="Notify the customer" toggled={notify()} labelA="Do not notify the customer" labelB="Notify the customer (dashboard notification, no email)" onToggle={setNotify} />
      <Show when={notify()}>
        <TextArea id="lxc-action-message" labelText="Message to the customer" rows={3} maxCount={2000} enableCounter value={message()} onInput={(event) => setMessage(event.currentTarget.value)} />
      </Show>
    </Modal>
  );
}

/** One-time root terminal in the admin console (ticket valid 60 s, one session per server). */
export function LxcTerminalModal(props: { target: LxcTarget | null; onClose: () => void }) {
  const [state, setState] = createSignal<'connecting' | 'connected' | 'closed' | 'error'>('connecting');
  const [error, setError] = createSignal('');
  let holder: HTMLDivElement | undefined;
  let cleanup: (() => void) | null = null;

  createEffect(on(() => props.target, (target) => {
    cleanup?.();
    cleanup = null;
    if (!target) return;
    setState('connecting');
    setError('');
    let disposed = false;
    cleanup = () => { disposed = true; };
    void (async () => {
      try {
        const ticket = await dataToolsRequest<{ ticket: string; wsUrl: string }>('admin_lxc_terminal', { id: target.id });
        const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);
        await import('@xterm/xterm/css/xterm.css');
        if (disposed || !holder) return;
        const term = new Terminal({ cursorBlink: true, convertEol: true, scrollback: 5000, fontFamily: 'Roboto Mono, monospace', fontSize: 14 });
        const fit = new FitAddon();
        term.loadAddon(fit);
        term.open(holder);
        fit.fit();
        term.focus();
        const socket = new WebSocket(ticket.wsUrl, ticket.ticket);
        const send = (value: Record<string, unknown>) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value)); };
        const resize = () => { fit.fit(); send({ type: 'resize', cols: term.cols, rows: term.rows }); };
        socket.addEventListener('open', () => { setState('connected'); resize(); });
        socket.addEventListener('message', (event) => {
          try {
            const message = JSON.parse(String(event.data));
            if (message.type === 'output') term.write(message.data);
          } catch { /* not a terminal frame */ }
        });
        socket.addEventListener('close', () => { if (!disposed) { setState('closed'); term.write('\r\n[session ended]\r\n'); } });
        socket.addEventListener('error', () => { if (!disposed) { setState('error'); setError('The terminal connection failed.'); } });
        // The gateway limits message size: send long pastes in pieces.
        const input = term.onData((data) => { for (let i = 0; i < data.length; i += 4096) send({ type: 'input', data: data.slice(i, i + 4096) }); });
        const observer = new ResizeObserver(resize);
        observer.observe(holder);
        cleanup = () => { disposed = true; observer.disconnect(); input.dispose(); socket.close(); term.dispose(); };
      } catch (reason) {
        if (!disposed) { setState('error'); setError(errorText(reason, 'Unable to open the terminal.')); }
      }
    })();
  }));
  onCleanup(() => cleanup?.());

  return (
    <Modal open={Boolean(props.target)} passiveModal size="lg" modalHeading={props.target ? `Root terminal, ${props.target.hostname || props.target.lxdName}` : ''} onRequestClose={() => { cleanup?.(); cleanup = null; props.onClose(); }}>
      <div class="lxc-tools__status"><StatusDot status={state()} tone={state() === 'connected' ? 'success' : state() === 'error' ? 'error' : state() === 'closed' ? 'neutral' : 'warning'} /><span class="table-secondary">Opened as root. Recorded in the server's history.</span></div>
      <Show when={error()}><InlineNotification kind="error" lowContrast hideCloseButton title={error()} /></Show>
      <div class="lxc-terminal" ref={holder} />
    </Modal>
  );
}

type LogsResponse = {
  lxdLog: string; console: string; errors: string; boots: string;
  history: { events?: Array<{ level: string; message: string; createdAt?: string; created_at?: string }> } | Array<{ level: string; message: string; createdAt?: string; created_at?: string }>;
  adminActions: Array<{ action: string; created_at: string; adminEmail: string; metadata: Record<string, unknown> }>;
};

function Block(props: { title: string; text: string }) {
  return (
    <section class="lxc-tools__block">
      <h3>{props.title}</h3>
      <pre class="lxc-tools__pre">{props.text.trim() || 'Nothing recorded.'}</pre>
    </section>
  );
}

export function LxcLogsModal(props: { target: LxcTarget | null; onClose: () => void }) {
  const [logs, setLogs] = createSignal<LogsResponse | null>(null);
  const [error, setError] = createSignal('');
  const load = () => {
    const target = props.target;
    setLogs(null);
    setError('');
    if (target) dataToolsRequest<LogsResponse>('admin_lxc_logs', { id: target.id }).then(setLogs).catch((reason) => setError(errorText(reason, 'Unable to load the logs.')));
  };
  createEffect(on(() => props.target, load));
  const events = () => {
    const h = logs()?.history;
    return (Array.isArray(h) ? h : h?.events) || [];
  };
  return (
    <Modal open={Boolean(props.target)} passiveModal size="lg" hasScrollingContent modalHeading={props.target ? `Logs, ${props.target.hostname || props.target.lxdName}` : ''} onRequestClose={props.onClose}>
      <Show when={error()}><InlineNotification kind="error" lowContrast hideCloseButton title={error()} /></Show>
      <Show when={logs()} fallback={<Show when={!error()}><LinesSkeleton lines={6} label="Loading logs" /></Show>}>
        {(data) => (
          <>
            <div class="admin-panel-tools"><Refresh part="admin_lxc_logs" label="the logs" onRefresh={load} /></div>
            <section class="lxc-tools__block">
              <h3>Admin actions</h3>
              <Show when={data().adminActions.length} fallback={<p class="table-secondary">No admin action on this server.</p>}>
                <ul class="lxc-tools__list">
                  <For each={data().adminActions}>{(a) => <li><span>{utcDateTime(a.created_at)}</span> <strong>{a.action.replace('admin.lxc.', '')}</strong> <span class="table-secondary">{a.adminEmail}</span></li>}</For>
                </ul>
              </Show>
            </section>
            <section class="lxc-tools__block">
              <h3>Server history</h3>
              <ul class="lxc-tools__list">
                <For each={events()}>{(e) => <li><span>{utcDateTime(String(e.createdAt || e.created_at))}</span> <State type={e.level === 'error' ? 'red' : e.level === 'warning' ? 'warm-gray' : 'gray'}>{e.level}</State> {e.message}</li>}</For>
              </ul>
            </section>
            <Block title="Recent errors (journal)" text={data().errors} />
            <Block title="Recent boots" text={data().boots} />
            <Block title="Console log" text={data().console} />
            <Block title="LXD log" text={data().lxdLog} />
          </>
        )}
      </Show>
    </Modal>
  );
}

export const LIVE_CHECKS = [
  { key: 'connections', label: 'Open connections' },
  { key: 'listening', label: 'Listening ports' },
  { key: 'processes', label: 'Top processes' },
  { key: 'mailqueue', label: 'Mail queue' },
  { key: 'traffic', label: 'Traffic counters' },
] as const;

/** Read-only checks run on demand inside the server (fixed commands, time-limited, audited). */
export function LxcLiveChecks(props: { instanceId: string; alertId?: string }) {
  const [results, setResults] = createSignal<Record<string, { output: string; ranAt: string } | { error: string }>>({});
  const [running, setRunning] = createSignal<string | null>(null);
  const run = async (check: string) => {
    setRunning(check);
    try {
      const result = await dataToolsRequest<{ output: string; ranAt: string }>('admin_lxc_check', { id: props.instanceId, check, alertId: props.alertId });
      setResults({ ...results(), [check]: result });
    } catch (error) {
      setResults({ ...results(), [check]: { error: errorText(error, 'The check failed.') } });
    } finally {
      setRunning(null);
    }
  };
  return (
    <div class="lxc-tools__checks">
      <div class="lxc-tools__buttons">
        <For each={LIVE_CHECKS}>{(c) => <Button size="sm" kind="tertiary" disabled={Boolean(running())} onClick={() => void run(c.key)}>{running() === c.key ? 'Running…' : c.label}</Button>}</For>
      </div>
      <For each={LIVE_CHECKS.filter((c) => results()[c.key])}>
        {(c) => {
          const r = () => results()[c.key];
          return (
            <section class="lxc-tools__block">
              <h3>{c.label} <Show when={r() && 'ranAt' in r()!}><span class="table-secondary">{utcTime((r() as { ranAt: string }).ranAt)}</span></Show></h3>
              <Show when={r() && 'error' in r()!} fallback={<pre class="lxc-tools__pre">{(r() as { output: string }).output || 'No output.'}</pre>}>
                <InlineNotification kind="error" lowContrast hideCloseButton title={(r() as { error: string }).error} />
              </Show>
            </section>
          );
        }}
      </For>
    </div>
  );
}
