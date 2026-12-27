import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { Button, InlineNotification, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { failureStatus, failureTone, SOURCE_LABELS, STATUS_LABELS, type FailedOperation } from '@/lib/failed-operations';
import { useCanWrite } from '@/lib/permissions';
import { StatusDot } from './StatusDot';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// What still failed after its automatic retry: actions on the sites, emails, jobs. Kept 90 days.
export function FailedOperationsPanel(props: { onError: (message: string) => void; onRead: () => void }) {
  const canWrite = useCanWrite();
  const [rows, setRows] = createSignal<FailedOperation[] | null>(null);
  const [status, setStatus] = createSignal('open');
  const [source, setSource] = createSignal('');
  const unread = createMemo(() => (rows() || []).filter((row) => !row.read_at && row.status !== 'recovered').map((row) => row.id));

  const load = async () => {
    try {
      setRows((await dataToolsRequest<{ failures: FailedOperation[] }>('admin_ops_failures', { status: status(), source: source() })).failures);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the failed operations.');
      setRows([]);
    }
  };
  onMount(() => { void load(); });
  const filter = (set: (value: string) => void) => (event: Event & { currentTarget: HTMLSelectElement }) => { set(event.currentTarget.value); void load(); };

  const markRead = async (ids: string[]) => {
    try {
      await dataToolsRequest('admin_ops_mark_read', { ids });
      props.onRead();
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to update the failed operations.');
    }
  };

  return (
    <Show when={rows()} fallback={<TableSkeleton columns={6} label="Loading failed operations" />}>
      {(list) => (
        <>
          <div class="admin-filters lxc-filters">
            <Select id="failures-status" labelText="Status" size="md" value={status()} options={[{ value: 'open', text: 'Not recovered' }, { value: '', text: 'All' }, ...Object.entries(STATUS_LABELS).map(([value, text]) => ({ value, text }))]} onChange={filter(setStatus)} />
            <Select id="failures-source" labelText="Where" size="md" value={source()} options={[{ value: '', text: 'Everywhere' }, ...Object.entries(SOURCE_LABELS).map(([value, text]) => ({ value, text }))]} onChange={filter(setSource)} />
            <Refresh part="admin_ops_failures" label="failed operations" onRefresh={load} />
            <Button kind="ghost" size="md" disabled={!canWrite() || !unread().length} onClick={() => void markRead(unread())}>Mark all as read</Button>
          </div>
          <Show when={list().length} fallback={<InlineNotification kind="success" lowContrast hideCloseButton title="No failed operation" />}>
            <TableContainer>
              <Table aria-label="Failed operations">
                <TableHead>
                  <TableRow><TableHeader>What failed</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Status</TableHeader><TableHeader>Tried</TableHeader><TableHeader>Last time</TableHeader><TableHeader /></TableRow>
                </TableHead>
                <TableBody>
                  <For each={list()}>
                    {(row) => (
                      <TableRow class={row.read_at || row.status === 'recovered' ? undefined : 'abuse-row--unread'}>
                        <TableCell><strong>{row.action}</strong><span class="table-secondary abuse-reason">{[SOURCE_LABELS[row.source], row.code, row.message].filter(Boolean).join(' · ')}</span></TableCell>
                        <TableCell>{row.email || 'Unknown'}</TableCell>
                        <TableCell><StatusDot status={failureStatus(row)} tone={failureTone(row)} /></TableCell>
                        <TableCell>{row.attempts}<Show when={row.occurrences > 1}><span class="table-secondary">Seen {row.occurrences} times</span></Show></TableCell>
                        <TableCell>{new Date(row.last_at).toLocaleString()}</TableCell>
                        <TableCell><Show when={!row.read_at && row.status !== 'recovered'}><Button kind="ghost" size="sm" disabled={!canWrite()} onClick={() => void markRead([row.id])}>Mark as read</Button></Show></TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </Show>
        </>
      )}
    </Show>
  );
}
