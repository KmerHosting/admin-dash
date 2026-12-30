import { batch, createEffect, createSignal, For, on, Show } from 'solid-js';
import { Button, ChevronDown, ChevronRight, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { authRequest } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { createPeriod } from '@/lib/period';
import { redactMetadata } from '@/lib/redact';
import { createZone, EmptyList, ListBar, Pager, TextFilter, ZoneRows } from './ListBar';
import { ExportCsvButton } from './ListTools';

type AuditItem = { id: string; actor: string | null; action: string; target: string | null; metadata: unknown; created_at: string };
type AuditResponse = { items: AuditItem[]; total: number };
const PAGE_SIZE = 50;

export function AuditLogPanel(props: { onError: (message: string) => void }) {
  const period = createPeriod('audit');
  const [page, setPage] = createSignal(1);
  const [query, setQuery] = createSignal('');
  const [action, setAction] = createSignal('');
  const [actor, setActor] = createSignal('');
  const [open, setOpen] = createSignal<string | null>(null);

  const zone = createZone({
    read: () => authRequest<AuditResponse>('/admin/audit', {
      limit: PAGE_SIZE, offset: (page() - 1) * PAGE_SIZE, ...(query() ? { query: query() } : {}), ...(action() ? { action: action() } : {}), ...(actor() ? { actor: actor() } : {}), ...period.range(),
    }),
    when: () => JSON.stringify([page(), query(), action(), actor(), period.value()]), onError: props.onError, message: 'Unable to load the audit log.',
  });
  const data = zone.data;
  createEffect(on(period.value, () => setPage(1), { defer: true }));
  const choose = (set: (value: string) => void) => (value: string) => batch(() => { set(value); setPage(1); });
  const filtered = () => Boolean(query() || action() || actor());
  const clear = () => batch(() => { setQuery(''); setAction(''); setActor(''); setPage(1); });

  const total = () => data()?.total ?? 0;
  const items = () => data()?.items ?? [];
  const safeJson = (metadata: unknown) => JSON.stringify(redactMetadata(metadata ?? {}), null, 2);

  return (
    <div class="admin-audit">
      <ListBar id="audit" part="/admin/audit" label="the audit log" period={period} count={data() ? total() : null} onRefresh={zone.load}
        tools={<ExportCsvButton filename="audit-log" disabled={!items().length} headers={['Date', 'Actor', 'Action', 'Target', 'Metadata']} rows={() => items().map((item) => [item.created_at, item.actor, item.action, item.target, JSON.stringify(redactMetadata(item.metadata ?? {}))])} />}>
        <TextFilter id="audit-query" label="Target or details" value={query()} onApply={choose(setQuery)} />
        <TextFilter id="audit-action" label="Action" value={action()} onApply={choose(setAction)} />
        <TextFilter id="audit-actor" label="Actor email or ID" value={actor()} onApply={choose(setActor)} />
        <Show when={filtered()}><Button kind="ghost" size="sm" onClick={clear}>Clear the filters</Button></Show>
      </ListBar>
      <ZoneRows zone={zone} columns={5} label="the audit log" empty={!items().length} emptyList={<EmptyList label="audit entries" period={period} list={{ active: filtered, clear, total: () => (filtered() ? 1 : 0) }} />}>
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
      </ZoneRows>
      <Pager page={page()} pages={Math.max(1, Math.ceil(total() / PAGE_SIZE))} busy={zone.loading()} onPage={setPage} />
    </div>
  );
}
