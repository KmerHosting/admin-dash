import { createSignal, For, Show } from 'solid-js';
import { Button, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tag } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { actionsFor, LxcActionDialog, LxcLogsModal, LxcState, LxcTerminalModal, type LxcAction, type LxcTarget } from './LxcServerTools';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { utcDay } from '@/lib/utc';

// Every customer LXC server on every host, with its owner. Admins can start, stop, restart,
// freeze/unfreeze, open a root terminal and read the logs. No delete or reinstall here.

export type LxcServer = {
  id: string; hostname: string; lxdName: string; status: string; planCode: string; planName: string;
  hostId: string; hostName: string; ipv4: string | null; sshHost: string | null; sshPort: number | null;
  renewsAt: string | null; billingStatus: string; trafficStatus: string | null; createdAt: string;
  owner: { id: string; email: string; name: string };
  metrics: { sampledAt: string; cpuPercent: number; memoryUsedBytes: number; memoryTotalBytes: number; rxBps: number; txBps: number } | null;
  openAlerts: number;
};
type Response = { servers: LxcServer[]; hosts: Array<{ id: string; name: string }>; plans: Array<{ code: string; name: string }> };

const STATES = ['running', 'stopped', 'frozen', 'provisioning', 'error'];

export function formatBps(bps: number) {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(1)} Gbit/s`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbit/s`;
  if (bps >= 1e3) return `${(bps / 1e3).toFixed(0)} kbit/s`;
  return `${Math.round(bps)} bit/s`;
}

export function formatMemory(used: number, total: number) {
  const gb = (n: number) => (n / 1024 ** 3).toFixed(1);
  return total > 0 ? `${gb(used)} / ${gb(total)} GB` : `${gb(used)} GB`;
}

export function toTarget(server: LxcServer): LxcTarget {
  return { id: server.id, hostname: server.hostname, lxdName: server.lxdName, status: server.status, ownerEmail: server.owner.email };
}

const ENDS: Record<string, string> = { past: 'Ended', week: 'Ends within 7 days', later: 'Ends later', none: 'No end date' };
function ends(value: string | null) {
  if (!value) return 'none';
  const left = Date.parse(value) - Date.now();
  return left <= 0 ? 'past' : left <= 7 * 86_400_000 ? 'week' : 'later';
}

export function LxcServersPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void; onOpenAlerts?: () => void }) {
  const canWrite = useCanWrite();
  const [host, setHost] = createSignal('');
  const [state, setState] = createSignal('');
  const [plan, setPlan] = createSignal('');
  const [action, setAction] = createSignal<{ target: LxcTarget; action: LxcAction } | null>(null);
  const [terminal, setTerminal] = createSignal<LxcTarget | null>(null);
  const [logs, setLogs] = createSignal<LxcTarget | null>(null);

  const zone = createZone({
    read: () => dataToolsRequest<Response>('admin_lxc_servers', { host: host(), state: state(), plan: plan() }),
    when: () => `${host()} ${state()} ${plan()}`, onError: props.onError, message: 'Unable to load the LXC servers.',
  });
  const load = zone.load;
  const list = createListFilter(() => zone.data()?.servers ?? [], {
    text: (s) => [s.hostname, s.lxdName, s.ipv4, s.owner.email, s.owner.name, s.id].filter(Boolean).join(' '),
    facets: [
      { id: 'billing', all: 'All billing states', value: (s) => s.billingStatus },
      { id: 'expires', all: 'Any end date', value: (s) => ends(s.renewsAt), text: (value) => ENDS[value] },
      { id: 'attention', all: 'With or without alerts', value: (s) => (s.openAlerts || s.trafficStatus === 'blocked' ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'Alert or traffic blocked' : 'Nothing to check') },
    ],
  });
  const filter = (set: (value: string) => void) => (event: Event & { currentTarget: HTMLSelectElement }) => { set(event.currentTarget.value); };

  return (
        <>
          <ListBar id="lxc" part="admin_lxc_servers" label="LXC servers" list={list} search="Hostname, IP, customer email or name" onRefresh={load}>
            <Select id="lxc-filter-host" labelText="Host" hideLabel size="sm" value={host()} options={[{ value: '', text: 'All hosts' }, ...(zone.data()?.hosts ?? []).map((h) => ({ value: h.id, text: h.name }))]} onChange={filter(setHost)} />
            <Select id="lxc-filter-state" labelText="State" hideLabel size="sm" value={state()} options={[{ value: '', text: 'All states' }, ...STATES.map((s) => ({ value: s, text: s.charAt(0).toUpperCase() + s.slice(1) }))]} onChange={filter(setState)} />
            <Select id="lxc-filter-plan" labelText="Plan" hideLabel size="sm" value={plan()} options={[{ value: '', text: 'All plans' }, ...(zone.data()?.plans ?? []).map((p) => ({ value: p.code, text: p.name }))]} onChange={filter(setPlan)} />
          </ListBar>
          <ZoneRows zone={zone} columns={7} label="LXC servers" empty={!list.rows().length} emptyList={<EmptyList label="LXC servers" list={{ active: () => list.active() || Boolean(host() || state() || plan()), total: () => 1, clear: () => { list.clear(); setHost(''); setState(''); setPlan(''); } }} />}>
            <TableContainer>
              <Table aria-label="LXC servers">
                <TableHead>
                  <TableRow>
                    <TableHeader>Server</TableHeader><TableHeader>Owner</TableHeader><TableHeader>Plan and host</TableHeader>
                    <TableHeader>State</TableHeader><TableHeader>Usage</TableHeader><TableHeader>Expires</TableHeader><TableHeader>Actions</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(s) => (
                      <TableRow>
                        <TableCell>
                          <strong>{s.hostname || s.lxdName}</strong>
                          <span class="table-secondary">{s.lxdName} · {s.ipv4 || 'no IP'}{s.sshPort ? ` · SSH ${s.sshHost}:${s.sshPort}` : ''}</span>
                          <Show when={s.openAlerts}><button type="button" class="lxc-alert-link" onClick={() => props.onOpenAlerts?.()}><Tag size="sm" type="red">{s.openAlerts} open abuse alert{s.openAlerts > 1 ? 's' : ''}</Tag></button></Show>
                        </TableCell>
                        <TableCell>
                          <Button kind="ghost" size="sm" class="lxc-owner" onClick={() => props.onOpenCustomer(s.owner.id)}>{s.owner.name || s.owner.email || s.owner.id}</Button>
                          <span class="table-secondary">{s.owner.email}</span>
                        </TableCell>
                        <TableCell>{s.planName}<span class="table-secondary">{s.hostName}</span></TableCell>
                        <TableCell>
                          <LxcState status={s.status} />
                          <Show when={s.billingStatus && s.billingStatus !== 'active'}><span class="table-secondary">Billing: {s.billingStatus}</span></Show>
                          <Show when={s.trafficStatus === 'blocked'}><span class="table-secondary">Traffic blocked</span></Show>
                        </TableCell>
                        <TableCell>
                          <Show when={s.metrics} fallback={<span class="table-secondary">No recent sample</span>}>
                            {(m) => (
                              <>
                                <span>CPU {m().cpuPercent.toFixed(0)}% · RAM {formatMemory(m().memoryUsedBytes, m().memoryTotalBytes)}</span>
                                <span class="table-secondary">In {formatBps(m().rxBps)} · Out {formatBps(m().txBps)}</span>
                              </>
                            )}
                          </Show>
                        </TableCell>
                        <TableCell>{s.renewsAt ? utcDay(s.renewsAt) : '—'}</TableCell>
                        <TableCell>
                          <div class="lxc-actions">
                            <For each={actionsFor(s.status)}>
                              {(a) => <Button kind={a === 'stop' ? 'danger--ghost' : 'ghost'} size="sm" disabled={!canWrite()} onClick={() => setAction({ target: toTarget(s), action: a })}>{a.charAt(0).toUpperCase() + a.slice(1)}</Button>}
                            </For>
                            <Button kind="ghost" size="sm" disabled={!canWrite() || s.status !== 'running'} onClick={() => setTerminal(toTarget(s))}>Terminal</Button>
                            <Button kind="ghost" size="sm" onClick={() => setLogs(toTarget(s))}>Logs</Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </ZoneRows>
          <LxcActionDialog target={action()?.target || null} action={action()?.action || null} onClose={() => setAction(null)} onDone={(m) => { props.onNotice(m); void load(); }} onError={props.onError} />
          <LxcTerminalModal target={terminal()} onClose={() => setTerminal(null)} />
          <LxcLogsModal target={logs()} onClose={() => setLogs(null)} />
        </>
  );
}
