import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { Button, InlineNotification, Search, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Signup email guard: domains refused at signup (disposable and temporary email services).
// The rule runs in the Supabase Auth "before user created" hook; subdomains match too.

type Domain = { domain: string; reason: string; added_at: string };
type Page = { domains: Domain[]; total: number; page: number; pageSize: number };

export function BlockedDomainsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [data, setData] = createSignal<Page | null>(null);
  const [search, setSearch] = createSignal('');
  const [page, setPage] = createSignal(0);
  const [domain, setDomain] = createSignal('');
  const [reason, setReason] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  const load = async () => {
    try {
      setData(await dataToolsRequest<Page>('admin_blocked_domains', { search: search(), page: page() }));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load blocked domains.');
      setData({ domains: [], total: 0, page: 0, pageSize: 50 });
    }
  };
  onMount(() => { void load(); });
  // One request when the typing stops, not one per letter.
  let typing: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(typing));

  const run = async (action: string, body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await dataToolsRequest(action, body);
      props.onNotice(done);
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to save the change.');
    } finally {
      setBusy(false);
    }
  };

  const add = (event: Event) => {
    event.preventDefault();
    const value = domain().trim().toLowerCase();
    if (!value) return;
    void run('admin_blocked_domain_add', { domain: value, reason: reason().trim() || 'manual' }, `${value} is now refused at signup.`).then(() => { setDomain(''); setReason(''); });
  };

  const pages = () => Math.max(1, Math.ceil((data()?.total || 0) / (data()?.pageSize || 50)));
  return (
    <>
      <InlineNotification kind="info" lowContrast hideCloseButton title="Applies to new signups only" subtitle="Addresses on these domains (and their subdomains) cannot create an account. Existing customers are not affected. Gmail, Outlook, Yahoo, iCloud, Proton, Yandex, QQ and 163 are never blocked." />
      <Show when={canWrite()}>
        <form class="admin-offers__toolbar" onSubmit={add}>
          <TextInput id="blocked-domain-new" size="sm" labelText="Domain" placeholder="example.com" value={domain()} onInput={(event) => setDomain(event.currentTarget.value)} />
          <TextInput id="blocked-domain-reason" size="sm" labelText="Reason (optional)" placeholder="disposable" value={reason()} onInput={(event) => setReason(event.currentTarget.value)} />
          <Button type="submit" size="sm" disabled={busy() || !domain().trim()}>Block domain</Button>
        </form>
      </Show>
      <div class="list-filters">
        <Search labelText="Search domains" placeholder="Search domains" size="sm" value={search()} onValue={(value) => { setSearch(value); setPage(0); clearTimeout(typing); typing = setTimeout(() => void load(), 350); }} />
        <Refresh part="admin_blocked_domains" label="blocked domains" onRefresh={load} />
      </div>
      <Show when={data()} fallback={<TableSkeleton columns={4} label="Loading blocked domains" />}>
        {(current) => (
          <>
            <p class="table-secondary">{current().total} blocked domain{current().total === 1 ? '' : 's'}</p>
            <TableContainer>
              <Table aria-label="Blocked signup domains">
                <TableHead>
                  <TableRow><TableHeader>Domain</TableHeader><TableHeader>Reason</TableHeader><TableHeader>Added</TableHeader><TableHeader>Action</TableHeader></TableRow>
                </TableHead>
                <TableBody>
                  <For each={current().domains}>
                    {(row) => (
                      <TableRow>
                        <TableCell><strong>{row.domain}</strong></TableCell>
                        <TableCell>{row.reason}</TableCell>
                        <TableCell>{new Date(row.added_at).toLocaleDateString()}</TableCell>
                        <TableCell>
                          <Button kind="ghost" size="sm" disabled={busy() || !canWrite()} onClick={() => void run('admin_blocked_domain_remove', { domain: row.domain }, `${row.domain} is allowed again.`)}>Remove</Button>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
            <Show when={pages() > 1}>
              <div class="admin-offers__toolbar">
                <Button kind="ghost" size="sm" disabled={page() === 0} onClick={() => { setPage(page() - 1); void load(); }}>Previous</Button>
                <span>Page {page() + 1} of {pages()}</span>
                <Button kind="ghost" size="sm" disabled={page() + 1 >= pages()} onClick={() => { setPage(page() + 1); void load(); }}>Next</Button>
              </div>
            </Show>
          </>
        )}
      </Show>
    </>
  );
}
