import { createSignal, For, onMount, Show } from 'solid-js';
import { InlineNotification, Loading, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { StatusDot } from './StatusDot';

// Customers waiting for the Free VPS to open again, first come first. Read only: no email leaves from here.

type WaitlistEntry = { id: string; email: string; locale: string; notified_at: string | null; created_at: string; signupAt: string | null; country: string | null };

const formatDate = (value: string | null) => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');
function displayName(type: 'region' | 'language', code: string | null) {
  if (!code) return '—';
  try { return new Intl.DisplayNames(['en'], { type }).of(code) || code; } catch { return code; }
}

export function FreeVpsWaitlistPanel(props: { onError: (message: string) => void }) {
  const [data, setData] = createSignal<{ total: number; entries: WaitlistEntry[] } | null>(null);

  onMount(async () => {
    try {
      setData(await dataToolsRequest<{ total: number; entries: WaitlistEntry[] }>('admin_free_vps_waitlist', {}));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the Free VPS waitlist.');
      setData({ total: 0, entries: [] });
    }
  });

  return (
    <section class="free-vps-waitlist" aria-labelledby="free-vps-waitlist-title">
      <h2 id="free-vps-waitlist-title">Waitlist{data() ? ` (${data()!.total})` : ''}</h2>
      <Show when={data()} fallback={<Loading small withOverlay={false} description="Loading the waitlist" />}>
        {(list) => (
          <Show when={list().entries.length} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="Nobody is on the waitlist" />}>
            <TableContainer>
              <Table aria-label="Free VPS waitlist">
                <TableHead>
                  <TableRow>
                    <TableHeader>Customer</TableHeader><TableHeader>Joined the list</TableHeader><TableHeader>Signed up</TableHeader>
                    <TableHeader>Country</TableHeader><TableHeader>Language</TableHeader><TableHeader>Status</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <For each={list().entries}>
                    {(row) => (
                      <TableRow>
                        <TableCell>{row.email}</TableCell>
                        <TableCell>{formatDate(row.created_at)}</TableCell>
                        <TableCell>{formatDate(row.signupAt)}</TableCell>
                        <TableCell>{displayName('region', row.country)}</TableCell>
                        <TableCell>{displayName('language', row.locale)}</TableCell>
                        <TableCell>
                          <StatusDot status={row.notified_at ? 'told' : 'waiting'} tone={row.notified_at ? 'success' : 'warning'} />
                          <Show when={row.notified_at}><span class="table-secondary">{formatDate(row.notified_at)}</span></Show>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </Show>
        )}
      </Show>
    </section>
  );
}
