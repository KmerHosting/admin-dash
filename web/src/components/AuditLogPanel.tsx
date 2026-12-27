import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { Button, ChevronDown, ChevronRight, InlineNotification, Search, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { authRequest } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { redactMetadata } from '@/lib/redact';
import { ExportCsvButton } from './ListTools';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

type AuditItem = { id: string; actor: string | null; action: string; target: string | null; metadata: unknown; created_at: string };
type AuditResponse = { items: AuditItem[]; total: number };
const PAGE_SIZE = 50;

export function AuditLogPanel(props: { onError: (message: string) => void }) {
  const [data, setData] = createSignal<AuditResponse | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [offset, setOffset] = createSignal(0);
  const [filters, setFilters] = createSignal({ query: '', action: '', actor: '' });
  const [applied, setApplied] = createSignal(filters());
  const [open, setOpen] = createSignal<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const current = applied();
      const body: Record<string, unknown> = { limit: PAGE_SIZE, offset: offset() };
      if (current.query.trim()) body.query = current.query.trim();
      if (current.action.trim()) body.action = current.action.trim();
      if (current.actor.trim()) body.actor = current.actor.trim();
      setData(await authRequest<AuditResponse>('/admin/audit', body));
    } catch (reason) {
      props.onError(reason instanceof Error ? reason.message : 'Unable to load the audit log.');
    } finally {
      setLoading(false);
    }
  };

  // Reload whenever the applied filters or the page change.
  createEffect(on([applied, offset], () => { void load(); }));

  const total = () => data()?.total ?? 0;
  const items = () => data()?.items ?? [];
  const submit = () => { setOffset(0); setApplied(filters()); };
  const safeJson = (metadata: unknown) => JSON.stringify(redactMetadata(metadata ?? {}), null, 2);

  return (
    <div class="admin-audit">
      <form class="list-filters" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Search size="sm" labelText="Search the audit log" placeholder="Search target or details" value={filters().query} onValue={(value) => setFilters({ ...filters(), query: value })} />
        <Search size="sm" labelText="Filter by action" placeholder="Action, for example admin.service.renewed" value={filters().action} onValue={(value) => setFilters({ ...filters(), action: value })} />
        <Search size="sm" labelText="Filter by actor" placeholder="Actor email or ID" value={filters().actor} onValue={(value) => setFilters({ ...filters(), actor: value })} />
        <Button size="sm" type="submit">Apply filters</Button>
        <Refresh part="/admin/audit" label="the audit log" onRefresh={load} />
        <ExportCsvButton filename="audit-log" disabled={!items().length} headers={['Date', 'Actor', 'Action', 'Target', 'Metadata']} rows={() => items().map((item) => [item.created_at, item.actor, item.action, item.target, JSON.stringify(redactMetadata(item.metadata ?? {}))])} />
      </form>
      <Show when={loading() && !data()}><TableSkeleton columns={5} label="Loading audit log" /></Show>
      <Show when={data() && !items().length}><InlineNotification kind="info" lowContrast hideCloseButton title="No audit entries" subtitle="No entry matches these filters." /></Show>
      <Show when={items().length}>
        <TableContainer class="admin-table-container">
          <Table size="lg" aria-label="Audit log">
            <TableHead><TableRow><TableHeader aria-label="Details" /><TableHeader>Date</TableHeader><TableHeader>Actor</TableHeader><TableHeader>Action</TableHeader><TableHeader>Target</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={items()}>
                {(item) => (
                  <>
                    <TableRow>
                      <TableCell><Button size="sm" kind="ghost" hasIconOnly renderIcon={open() === item.id ? ChevronDown : ChevronRight} iconDescription={open() === item.id ? 'Hide details' : 'Show details'} aria-expanded={open() === item.id} onClick={() => setOpen(open() === item.id ? null : item.id)} /></TableCell>
                      <TableCell>{formatDate(item.created_at, true)}</TableCell><TableCell>{item.actor || '—'}</TableCell><TableCell>{item.action}</TableCell><TableCell>{item.target || '—'}</TableCell>
                    </TableRow>
                    <Show when={open() === item.id}><TableRow><TableCell colSpan={5}><pre class="admin-audit__metadata">{safeJson(item.metadata)}</pre></TableCell></TableRow></Show>
                  </>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </Show>
      <div class="list-filters">
        <span class="list-count">{total() ? `${offset() + 1}-${Math.min(offset() + PAGE_SIZE, total())} of ${total().toLocaleString('en-US')}` : '0 entries'}</span>
        <Button size="sm" kind="secondary" disabled={offset() === 0 || loading()} onClick={() => setOffset(Math.max(0, offset() - PAGE_SIZE))}>Previous</Button>
        <Button size="sm" kind="secondary" renderIcon={ChevronRight} disabled={offset() + PAGE_SIZE >= total() || loading()} onClick={() => setOffset(offset() + PAGE_SIZE)}>Next</Button>
      </div>
    </div>
  );
}
