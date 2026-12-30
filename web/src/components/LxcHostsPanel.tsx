import { createSignal, For } from 'solid-js';
import { InlineNotification, NumberInput, RadioButton, RadioButtonGroup, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Toggle } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';

// LXC hosts: which servers customers can order on, their order in the picker and how full they are.
// Changes apply to the LXC portal within about 30 seconds (admin-data-tools function).

type Usage = { vcpu: number; ramMb: number; diskGb: number; sshSlots: number };
type Host = {
  id: string; name: string; publicIpv4: string; enabled: boolean; status: 'recommended' | 'high_demand' | 'maintenance';
  sortOrder: number; isDefault: boolean; freeDomain: string | null; limits: Usage; usage: Usage;
};

const STATUS_OPTIONS = [
  { value: 'recommended', text: 'Recommended' },
  { value: 'high_demand', text: 'High demand' },
  { value: 'maintenance', text: 'Maintenance' },
];

function Bar(props: { label: string; used: number; max: number; unit?: string }) {
  const pct = () => Math.min(100, props.max ? Math.round((props.used / props.max) * 100) : 0);
  return (
    <div class="host-usage">
      <div class="host-usage__label"><span>{props.label}</span><span>{props.used}{props.unit || ''} / {props.max}{props.unit || ''} ({pct()}%)</span></div>
      <div class="host-usage__track" role="progressbar" aria-label={props.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct()}>
        <div class={`host-usage__fill host-usage__fill--p${Math.round(pct() / 5) * 5}${pct() >= 90 ? ' host-usage__fill--high' : ''}`} />
      </div>
    </div>
  );
}

export function LxcHostsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [busy, setBusy] = createSignal(false);

  const zone = createZone({ read: async () => (await dataToolsRequest<{ hosts: Host[] }>('admin_lxc_hosts')).hosts, onError: props.onError, message: 'Unable to load the hosts.' });
  const load = zone.load;
  const list = createListFilter(() => zone.data() ?? [], {
    text: (host) => `${host.name} ${host.id} ${host.publicIpv4}`,
    facets: [
      { id: 'status', all: 'All statuses', value: (host) => host.status, text: (value) => STATUS_OPTIONS.find((item) => item.value === value)?.text ?? value },
      { id: 'enabled', all: 'Enabled or not', value: (host) => (host.enabled ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'Enabled' : 'Disabled') },
    ],
  });

  const update = async (host: Host, change: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await dataToolsRequest('admin_lxc_host_update', { id: host.id, ...change });
      props.onNotice(`${host.name}: ${done}.`);
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to update the host.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const locked = () => busy() || !canWrite();
  return (
        <>
          <InlineNotification kind="info" lowContrast hideCloseButton title="Orders never move to another host" subtitle="Customers pick a host when ordering. The default host is preselected. A host in maintenance cannot be chosen; a disabled host is hidden." />
          <ListBar id="hosts" part="admin_lxc_hosts" label="LXC hosts" list={list} search="Name, ID or IP" onRefresh={load} />
          <ZoneRows zone={zone} columns={6} label="hosts" empty={!list.rows().length} emptyList={<EmptyList label="LXC hosts" list={list} />}>
            <TableContainer>
              <Table aria-label="LXC hosts">
                <TableHead>
                  <TableRow>
                    <TableHeader>Host</TableHeader><TableHeader>Usage</TableHeader><TableHeader>Status</TableHeader>
                    <TableHeader>Enabled</TableHeader><TableHeader>Order</TableHeader><TableHeader>Default</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(host) => (
                      <TableRow>
                        <TableCell><strong>{host.name}</strong><span class="table-secondary">{host.id} · {host.publicIpv4}</span></TableCell>
                        <TableCell>
                          <Bar label="vCPU" used={host.usage.vcpu} max={host.limits.vcpu} />
                          <Bar label="RAM" used={Math.round(host.usage.ramMb / 1024)} max={Math.round(host.limits.ramMb / 1024)} unit=" GB" />
                          <Bar label="Disk" used={host.usage.diskGb} max={host.limits.diskGb} unit=" GB" />
                          <Bar label="SSH slots" used={host.usage.sshSlots} max={host.limits.sshSlots} />
                        </TableCell>
                        <TableCell>
                          <Select id={`host-status-${host.id}`} size="sm" hideLabel labelText={`Status of ${host.name}`} value={host.status} options={STATUS_OPTIONS} disabled={locked()} onChange={(event) => void update(host, { status: event.currentTarget.value }, 'status updated')} />
                        </TableCell>
                        <TableCell>
                          <Toggle id={`host-enabled-${host.id}`} size="sm" hideLabel labelText={`Enable ${host.name}`} toggled={host.enabled} disabled={locked() || host.isDefault} labelA="Disabled" labelB="Enabled" onToggle={(checked) => void update(host, { enabled: checked }, checked ? 'enabled' : 'disabled')} />
                        </TableCell>
                        <TableCell>
                          <NumberInput id={`host-order-${host.id}`} label={`Order of ${host.name}`} hideLabel size="sm" min={0} max={10000} value={host.sortOrder} disabled={locked()} onValue={(value) => { const next = Number(value); if (Number.isInteger(next) && next !== host.sortOrder) void update(host, { sortOrder: next }, 'order updated'); }} />
                        </TableCell>
                        <TableCell>
                          <RadioButtonGroup name="lxc-default-host" legendText="Default host" class="host-default" valueSelected={(zone.data() ?? []).find((item) => item.isDefault)?.id} onChange={(value) => { if (value === host.id && !locked()) void update(host, { isDefault: true }, 'now the default host'); }}>
                            <RadioButton id={`host-default-${host.id}`} value={host.id} labelText={host.isDefault ? 'Default' : 'Make default'} disabled={locked() || !host.enabled} />
                          </RadioButtonGroup>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </ZoneRows>
        </>
  );
}
