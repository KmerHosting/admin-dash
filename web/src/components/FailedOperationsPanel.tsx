import { createMemo, createSignal, For, Show } from 'solid-js';
import { Button, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { failureStatus, failureTone, SOURCE_LABELS, STATUS_LABELS, type FailedOperation } from '@/lib/failed-operations';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod } from '@/lib/period';
import { StatusDot } from './StatusDot';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { utcDateTime } from '@/lib/utc';

// What still failed after its automatic retry: actions on the sites, emails, jobs. Kept 90 days.
export function FailedOperationsPanel(props: { onError: (message: string) => void; onRead: () => void }) {
  const canWrite = useCanWrite();
  const [status, setStatus] = createSignal('open');
  const [source, setSource] = createSignal('');
  // Not recovered, of any date first: nothing left to do is hidden by the period.
  const period = createPeriod('failed-operations', { start: ANY_TIME });
  const zone = createZone({
    read: async () => (await dataToolsRequest<{ failures: FailedOperation[] }>('admin_ops_failures', { status: status(), source: source(), ...period.range() })).failures,
    when: () => `${status()} ${source()} ${period.value()}`, onError: props.onError, message: 'Unable to load the failed operations.',
  });
  const load = zone.load;
  const list = createListFilter(() => zone.data() ?? [], {
    text: (row) => [row.action, row.code, row.message, row.email].filter(Boolean).join(' '),
    facets: [{ id: 'read', all: 'Read or not', value: (row) => (row.read_at || row.status === 'recovered' ? 'read' : 'new'), text: (value) => (value === 'read' ? 'Read' : 'Not read') }],
  });
  const unread = createMemo(() => list.rows().filter((row) => !row.read_at && row.status !== 'recovered').map((row) => row.id));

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
        <>
          <ListBar id="failures" part="admin_ops_failures" label="failed operations" period={period} list={list} search="Action, customer or message" onRefresh={load}
            tools={<Button kind="ghost" size="sm" disabled={!canWrite() || !unread().length} onClick={() => void markRead(unread())}>Mark all as read</Button>}>
            <Select id="failures-status" labelText="Status" hideLabel size="sm" value={status()} options={[{ value: 'open', text: 'Not recovered' }, { value: '', text: 'All statuses' }, ...Object.entries(STATUS_LABELS).map(([value, text]) => ({ value, text }))]} onChange={(event) => setStatus(event.currentTarget.value)} />
            <Select id="failures-source" labelText="Where" hideLabel size="sm" value={source()} options={[{ value: '', text: 'Everywhere' }, ...Object.entries(SOURCE_LABELS).map(([value, text]) => ({ value, text }))]} onChange={(event) => setSource(event.currentTarget.value)} />
          </ListBar>
          <ZoneRows zone={zone} columns={6} label="failed operations" empty={!list.rows().length} emptyList={<EmptyList label="failed operations" good period={period} list={list} />}>
            <TableContainer>
              <Table aria-label="Failed operations">
                <TableHead>
                  <TableRow><TableHeader>What failed</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Status</TableHeader><TableHeader>Tried</TableHeader><TableHeader>Last time</TableHeader><TableHeader /></TableRow>
                </TableHead>
                <TableBody>
                  <For each={list.rows()}>
                    {(row) => (
                      <TableRow class={row.read_at || row.status === 'recovered' ? undefined : 'abuse-row--unread'}>
                        <TableCell><strong>{row.action}</strong><span class="table-secondary abuse-reason">{[SOURCE_LABELS[row.source], row.code, row.message].filter(Boolean).join(' · ')}</span></TableCell>
                        <TableCell>{row.email || 'Unknown'}</TableCell>
                        <TableCell><StatusDot status={failureStatus(row)} tone={failureTone(row)} /></TableCell>
                        <TableCell>{row.attempts}<Show when={row.occurrences > 1}><span class="table-secondary">Seen {row.occurrences} times</span></Show></TableCell>
                        <TableCell>{utcDateTime(row.last_at)}</TableCell>
                        <TableCell><Show when={!row.read_at && row.status !== 'recovered'}><Button kind="ghost" size="sm" disabled={!canWrite()} onClick={() => void markRead([row.id])}>Mark as read</Button></Show></TableCell>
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
