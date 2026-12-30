import { createMemo, createSignal, For, Show } from 'solid-js';
import { Button, Search, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { filterGroups, groupReasons, type LinkedAccounts, type LinkedGroup, type LinkedMember } from '@/lib/linked-accounts';
import { useCanWrite } from '@/lib/permissions';
import { countryName } from './LoginAttemptsPanel';
import { createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { StatusDot } from './StatusDot';

// Accounts that probably belong to one person. Compared by the database when this page is opened.
// Nothing happens automatically: the administrator decides, and can open the customer to act.

const DECISIONS = { separate: 'Different people', same_person: 'Same person' } as const;
const date = (value: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(value));
const has = (member: LinkedMember) => [
  member.services ? `${member.services} active ${member.services === 1 ? 'service' : 'services'}` : '', member.freeVps ? 'Free VPS' : '', member.waitlist ? 'On the waitlist' : '',
].filter(Boolean).join(', ') || 'None';

export function LinkedAccountsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void }) {
  const canWrite = useCanWrite();
  const zone = createZone({ read: () => dataToolsRequest<LinkedAccounts>('admin_linked_accounts', {}), onError: props.onError, message: 'Unable to compare the accounts.' });
  const data = zone.data;
  const [strength, setStrength] = createSignal('');
  const [review, setReview] = createSignal('todo');
  const [query, setQuery] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  const decide = async (group: LinkedGroup, decision: 'separate' | 'same_person' | 'clear') => {
    if (busy()) return;
    setBusy(true);
    try {
      await dataToolsRequest('admin_linked_accounts_review', { key: group.key, members: group.members.map((member) => member.id), decision });
      // Changed here: comparing every account again is not needed for one decision.
      const next = decision === 'clear' ? null : { decision, note: null, at: new Date().toISOString() };
      zone.set((all) => ({ ...all, groups: all.groups.map((item) => (item.key === group.key ? { ...item, review: next } : item)) }));
      props.onNotice(decision === 'clear' ? 'Back in the groups to review.' : `Saved: ${DECISIONS[decision].toLowerCase()}. No account was changed.`);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to save the decision.');
    } finally {
      setBusy(false);
    }
  };

  const groups = () => data()?.groups ?? [];
  const shown = createMemo(() => filterGroups(groups(), strength(), review(), query()));
  const count = (test: (group: LinkedGroup) => boolean) => groups().filter(test).length;

  return (
    <>
      <ListBar id="linked" part="admin_linked_accounts" label="linked accounts" count={data() ? shown().length : null} onRefresh={zone.load}>
        <Search id="linked-search" labelText="Search by email or name" placeholder="Search by email or name" size="sm" value={query()} onValue={setQuery} />
        <Select id="linked-strength" size="sm" labelText="Link" hideLabel value={strength()} onChange={(event) => setStrength(event.currentTarget.value)}
          options={[{ value: '', text: `All links (${groups().length})` }, { value: 'strong', text: `Strong (${count((group) => group.strength === 'strong')})` }, { value: 'medium', text: `Medium (${count((group) => group.strength === 'medium')})` }]} />
        <Select id="linked-review" size="sm" labelText="Review" hideLabel value={review()} onChange={(event) => setReview(event.currentTarget.value)}
          options={[{ value: 'todo', text: `To review (${count((group) => !group.review)})` }, { value: 'same_person', text: `Same person (${count((group) => group.review?.decision === 'same_person')})` },
            { value: 'separate', text: `Different people (${count((group) => group.review?.decision === 'separate')})` }, { value: '', text: 'All reviews' }]} />
      </ListBar>
      <ZoneRows zone={zone} columns={5} label="the linked accounts" empty={!shown().length} emptyList={<EmptyList label="linked accounts" list={{ active: () => Boolean(query() || strength() || review()), total: () => groups().length, clear: () => { setQuery(''); setStrength(''); setReview(''); } }} />}>
        <div class="linked-groups">
          <For each={shown()}>
            {(group) => (
              <section class="linked-group" aria-label={`${group.members.length} linked accounts`}>
                <div class="linked-group__head">
                  <div class="linked-group__states">
                    <strong>{group.members.length} accounts</strong>
                    <StatusDot status={group.strength === 'strong' ? 'Strong link' : 'Medium link'} tone={group.strength === 'strong' ? 'error' : 'warning'} />
                    <Show when={group.suspended}><StatusDot status={`${group.suspended} suspended`} tone="error" /></Show>
                    <Show when={group.review}>{(done) => <StatusDot status={`${DECISIONS[done().decision]}, ${date(done().at)}`} tone="neutral" />}</Show>
                  </div>
                  <Show when={canWrite()}>
                    <div class="lxc-actions">
                      <Show when={!group.review} fallback={<Button kind="ghost" size="sm" disabled={busy()} onClick={() => void decide(group, 'clear')}>Review again</Button>}>
                        <Button kind="tertiary" size="sm" disabled={busy()} onClick={() => void decide(group, 'same_person')}>Same person</Button>
                        <Button kind="ghost" size="sm" disabled={busy()} onClick={() => void decide(group, 'separate')}>Different people</Button>
                      </Show>
                    </div>
                  </Show>
                </div>
                <ul class="linked-group__reasons"><For each={groupReasons(group)}>{(reason) => <li>{reason}</li>}</For></ul>
                <TableContainer>
                  <Table size="sm" aria-label="Accounts of this group">
                    <TableHead><TableRow><TableHeader>Account</TableHeader><TableHeader>Status</TableHeader><TableHeader>Country</TableHeader><TableHeader>Signed up</TableHeader><TableHeader>Has</TableHeader></TableRow></TableHead>
                    <TableBody>
                      <For each={group.members}>
                        {(member) => (
                          <TableRow>
                            <TableCell><button type="button" class="linked-open" onClick={() => props.onOpenCustomer(member.id)}>{member.email}</button><span class="table-secondary">{member.name || ''}</span></TableCell>
                            <TableCell><StatusDot status={member.status} tone={member.status === 'active' ? 'success' : 'error'} /></TableCell>
                            <TableCell>{member.country ? (/^[A-Z]{2}$/i.test(member.country) ? countryName(member.country.toUpperCase()) : member.country) : '—'}</TableCell>
                            <TableCell>{date(member.createdAt)}</TableCell>
                            <TableCell>{has(member)}</TableCell>
                          </TableRow>
                        )}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </section>
            )}
          </For>
        </div>
      </ZoneRows>
      <p class="linked-note">
        A network used by five accounts or more, such as a mobile operator or a VPN, never makes a link by itself. {(data()?.weakLinks || 0).toLocaleString()} weak links are not listed.
      </p>
    </>
  );
}
