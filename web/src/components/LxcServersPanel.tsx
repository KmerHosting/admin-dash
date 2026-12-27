import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { Button, InlineNotification, Search, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tag } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { actionsFor, LxcActionDialog, LxcLogsModal, LxcState, LxcTerminalModal, type LxcAction, type LxcTarget } from './LxcServerTools';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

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

export function LxcServersPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void; onOpenAlerts?: () => void }) {
  const canWrite = useCanWrite();
  const [data, setData] = createSignal<Response | null>(null);
  const [query, setQuery] = createSignal('');
  const [host, setHost] = createSignal('');
  const [state, setState] = createSignal('');
  const [plan, setPlan] = createSignal('');
  const [action, setAction] = createSignal<{ target: LxcTarget; action: LxcAction } | null>(null);
  const [terminal, setTerminal] = createSignal<LxcTarget | null>(null);
  const [logs, setLogs] = createSignal<LxcTarget | null>(null);

  const load = async () => {
    try {
      setData(await dataToolsRequest<Response>('admin_lxc_servers', { host: host(), state: state(), plan: plan() }));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the LXC servers.');
      setData({ servers: [], hosts: [], plans: [] });
    }
  };
  onMount(() => { void load(); });

  const visible = createMemo(() => {
    const q = query().trim().toLowerCase();
    const list = data()?.servers || [];
    if (!q) return list;
    return list.filter((s) => [s.hostname, s.lxdName, s.ipv4, s.owner.email, s.owner.name, s.id].some((v) => String(v || '').toLowerCase().includes(q)));
  });
  const filter = (set: (value: string) => void) => (event: Event & { currentTarget: HTMLSelectElement }) => { set(event.currentTarget.value); void load(); };

  return (
    <Show when={data()} fallback={<TableSkeleton columns={7} label="Loading LXC servers" />}>
      {(d) => (
        <>
          <div class="admin-filters lxc-filters">
            <Search labelText="Search servers" placeholder="Hostname, IP, customer email or name" value={query()} onValue={setQuery} size="md" />
            <Select id="lxc-filter-host" labelText="Host" size="md" value={host()} options={[{ value: '', text: 'All hosts' }, ...d().hosts.map((h) => ({ value: h.id, text: h.name }))]} onChange={filter(setHost)} />
            <Select id="lxc-filter-state" labelText="State" size="md" value={state()} options={[{ value: '', text: 'All states' }, ...STATES.map((s) => ({ value: s, text: s.charAt(0).toUpperCase() + s.slice(1) }))]} onChange={filter(setState)} />
            <Select id="lxc-filter-plan" labelText="Plan" size="md" value={plan()} options={[{ value: '', text: 'All plans' }, ...d().plans.map((p) => ({ value: p.code, text: p.name }))]} onChange={filter(setPlan)} />
            <Refresh part="admin_lxc_servers" label="LXC servers" onRefresh={load} />
          </div>
          <p class="table-secondary">{visible().length} of {d().servers.length} servers</p>
          <Show when={visible().length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="No LXC server matches" />}>
            <TableContainer>
              <Table aria-label="LXC servers">
                <TableHead>
                  <TableRow>
                    <TableHeader>Server</TableHeader><TableHeader>Owner</TableHeader><TableHeader>Plan and host</TableHeader>
                    <TableHeader>State</TableHeader><TableHeader>Usage</TableHeader><TableHeader>Expires</TableHeader><TableHeader>Actions</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={visible()}>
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
                        <TableCell>{s.renewsAt ? new Date(s.renewsAt).toLocaleDateString() : '—'}</TableCell>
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
          </Show>
          <LxcActionDialog target={action()?.target || null} action={action()?.action || null} onClose={() => setAction(null)} onDone={(m) => { props.onNotice(m); void load(); }} onError={props.onError} />
          <LxcTerminalModal target={terminal()} onClose={() => setTerminal(null)} />
          <LxcLogsModal target={logs()} onClose={() => setLogs(null)} />
        </>
      )}
    </Show>
  );
}
