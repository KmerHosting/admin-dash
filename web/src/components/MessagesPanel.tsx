import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js';
import { Button, InlineNotification, Search, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, TextInput } from '@/carbon';
import {
  CHANNEL_LABELS, addressLabel, companyDomain, hasAddress, mailboxLabel, routeLabel, serviceLabel, splitQuote, STATE_LABELS, stateTone, waiting,
  type Channel, type Conversation, type ConversationDetail, type ConversationMessage, type ConversationPage, type ConversationState,
} from '@/lib/customer-messages';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod } from '@/lib/period';
import { Refresh } from './Refresh';
import { StatusDot } from './StatusDot';
import { SupportThreadModal } from './SupportThread';
import { createZone, EmptyList, ListBar, Pager, ZoneRows } from './ListBar';

// Every customer conversation: tickets, abuse reports and the emails of our mailboxes. This page only
// follows them. The answer is written in the ticket or in the mailbox and is recognised within a minute.

type Waiting = { waiting: number; overdue: number };
type Changed = ConversationDetail & Partial<Waiting>;
const WEBMAIL = 'https://mail.kmerhosting.com/webmail/';
const BREVO = 'https://conversations-app.brevo.com/';
const STATES: ConversationState[] = ['to_answer', 'answered', 'done', 'hidden'];
const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);
const dateTime = (value: string) => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function MessagesPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void; onOpenReports: () => void; onWaiting: (count: Waiting) => void }) {
  const [state, setState] = createSignal<ConversationState | ''>('to_answer');
  const [channel, setChannel] = createSignal<Channel | ''>('');
  const [text, setText] = createSignal('');
  const [query, setQuery] = createSignal('');
  const [page, setPage] = createSignal(1);
  const [busy, setBusy] = createSignal(false);
  const [detail, setDetail] = createSignal<ConversationDetail | null>(null);
  let typing: number | undefined;
  onCleanup(() => window.clearTimeout(typing));

  // Messages to answer of any date first, so that no customer who waits is hidden by the period.
  const period = createPeriod('messages', { start: ANY_TIME });
  const zone = createZone({
    read: () => dataToolsRequest<ConversationPage>('admin_messages', { state: state(), channel: channel(), query: query(), page: page(), ...period.range() }),
    when: () => JSON.stringify([state(), channel(), query(), page(), period.value()]), onError: props.onError, message: 'Unable to load the messages.',
  });
  const data = zone.data;
  const load = zone.load;
  createEffect(on(data, (next) => { if (next) props.onWaiting(next); }));
  createEffect(on(period.value, () => setPage(1), { defer: true }));
  /** One request when the typing stops, not one per letter. */
  const search = (value: string) => { setText(value); window.clearTimeout(typing); typing = window.setTimeout(() => batch(() => { setQuery(value.trim()); setPage(1); }), 350); };
  const filtered = () => Boolean(channel() || query());
  const clear = () => { window.clearTimeout(typing); batch(() => { setText(''); setQuery(''); setChannel(''); setPage(1); }); };
  const count = (value: ConversationState) => data()?.counts[value] ?? 0;
  const total = createMemo(() => { const c = data()?.counts; const s = state(); return !c ? 0 : s ? c[s] : c.to_answer + c.answered + c.done; });
  const pages = createMemo(() => Math.max(1, Math.ceil(total() / (data()?.pageSize || 50))));

  const open = async (c: Pick<Conversation, 'channel' | 'id'>) => {
    setBusy(true);
    try { setDetail(await dataToolsRequest<ConversationDetail>('admin_message', { channel: c.channel, id: c.id })); }
    catch (error) { props.onError(errorText(error, 'Unable to load the conversation.')); } finally { setBusy(false); }
  };

  return (
        <Show when={detail()} keyed fallback={
          <>
            <ListBar id="messages" part="admin_messages" label="messages" period={period} count={data() ? total() : null} onRefresh={load}>
              <Search id="messages-search" labelText="Search by name, email, subject or ticket number" placeholder="Name, email, subject or ticket number" size="sm" value={text()} onValue={search} />
              <Select id="messages-state" labelText="State" hideLabel size="sm" value={state()} options={[...STATES.map((value) => ({ value, text: `${STATE_LABELS[value]} (${count(value)})` })), { value: '', text: 'All states' }]} onChange={(event) => { const next = event.currentTarget.value as ConversationState | ''; batch(() => { setState(next); setPage(1); }); }} />
              <Select id="messages-channel" labelText="Source" hideLabel size="sm" value={channel()} options={[{ value: '', text: 'All sources' }, ...Object.entries(CHANNEL_LABELS).map(([value, text]) => ({ value, text }))]} onChange={(event) => { const next = event.currentTarget.value as Channel | ''; batch(() => { setChannel(next); setPage(1); }); }} />
            </ListBar>
            <Show when={state() === 'hidden'}><p class="table-secondary message-hint">Newsletters, spam and senders marked as "not a customer". Look here when an email seems to be missing.</p></Show>
            <ZoneRows zone={zone} columns={5} label="messages" empty={!data()?.conversations.length} emptyList={
              <Show when={state() === 'to_answer' && !filtered() && period.value() === ANY_TIME} fallback={<EmptyList label="messages" period={period} list={{ active: filtered, clear, total: () => (filtered() ? 1 : 0) }} />}>
                <InlineNotification kind="success" lowContrast hideCloseButton title="Every customer has an answer" />
              </Show>
            }>
              <TableContainer>
                <Table aria-label="Customer messages">
                  <TableHead>
                    <TableRow><TableHeader>Customer</TableHeader><TableHeader>Message</TableHeader><TableHeader>Source</TableHeader><TableHeader>State</TableHeader><TableHeader>Last message</TableHeader><TableHeader /></TableRow>
                  </TableHead>
                  <TableBody>
                    <For each={data()?.conversations}>
                      {(c) => (
                        <TableRow class={c.state === 'to_answer' ? 'abuse-row--unread' : undefined}>
                          <TableCell class="message-customer"><strong>{c.name || addressLabel(c.address)}</strong><Show when={c.name}><span class="table-secondary">{addressLabel(c.address)}</span></Show></TableCell>
                          <TableCell class="message-summary"><span class="message-subject">{c.subject || '(no subject)'}</span><span class="table-secondary message-preview">{c.preview || '(no text)'}</span></TableCell>
                          <TableCell class="message-source">{CHANNEL_LABELS[c.channel]}<span class="table-secondary">{c.reference || mailboxLabel(c.mailbox)}</span></TableCell>
                          <TableCell class="message-state"><ConversationStatus conversation={c} /></TableCell>
                          <TableCell>{dateTime(c.last_at)}</TableCell>
                          <TableCell><Button kind="ghost" size="sm" disabled={busy()} onClick={() => void open(c)}>Open</Button></TableCell>
                        </TableRow>
                      )}
                    </For>
                  </TableBody>
                </Table>
              </TableContainer>
            </ZoneRows>
            <Pager page={page()} pages={pages()} busy={zone.loading()} onPage={setPage} />
          </>
        }>
          {(shown) => (
            <Detail detail={shown} busy={busy()} onBack={() => { setDetail(null); void load(); }} onOpen={open} onError={props.onError} onOpenCustomer={props.onOpenCustomer} onOpenReports={props.onOpenReports}
              onChanged={(next, message) => { setDetail(next); if (next.waiting !== undefined) props.onWaiting({ waiting: next.waiting, overdue: next.overdue || 0 }); props.onNotice(message); }} />
          )}
        </Show>
  );
}

function ConversationStatus(props: { conversation: Conversation }) {
  const wait = () => waiting(props.conversation);
  return (
    <>
      <StatusDot status={STATE_LABELS[props.conversation.state]} tone={stateTone(props.conversation.state)} />
      <Show when={props.conversation.state === 'to_answer' && wait()}>{(w) => <span class={`table-secondary${w().overdue ? ' message-late' : ''}`}>Waiting for {w().since}. {w().detail}.</span>}</Show>
      <Show when={props.conversation.refused}><span class="table-secondary message-late">Our last email was refused.</span></Show>
    </>
  );
}

function MessageItem(props: { message: ConversationMessage; customer: string }) {
  const m = () => props.message;
  const parts = createMemo(() => splitQuote(m().body || ''));
  const [older, setOlder] = createSignal(false);
  return (
    <li class={`message-item${m().direction === 'out' ? ' message-item--ours' : ''}`}>
      <p class="message-item__head"><strong>{m().direction === 'out' ? m().author || 'KmerHosting' : m().author || props.customer}</strong><span class="table-secondary">{dateTime(m().sent_at)} · {routeLabel(m().route)}{m().automatic ? ' · Automatic' : ''}</span></p>
      <p class="report-text">{parts().text || '(no text)'}</p>
      <Show when={parts().quoted}>
        <Button kind="ghost" size="sm" aria-expanded={older()} onClick={() => setOlder(!older())}>{older() ? 'Hide earlier messages' : 'Show earlier messages'}</Button>
        <Show when={older()}><p class="report-text table-secondary">{parts().quoted}</p></Show>
      </Show>
      <Show when={m().attachments.length}><p class="table-secondary">Attached: {m().attachments.join(', ')}. Open them in {m().route === 'brevo' ? 'Brevo' : 'the mailbox'}.</p></Show>
      <Show when={m().delivery === 'refused'}><p class="table-secondary message-late">Refused by the recipient's server: {m().delivery_detail}</p></Show>
    </li>
  );
}

function Detail(props: {
  detail: ConversationDetail; busy: boolean; onBack: () => void; onOpen: (c: Pick<Conversation, 'channel' | 'id'>) => Promise<void>; onError: (m: string) => void;
  onOpenCustomer: (userId: string) => void; onOpenReports: () => void; onChanged: (detail: Changed, message: string) => void;
}) {
  const canWrite = useCanWrite();
  const c = () => props.detail.conversation;
  const [note, setNote] = createSignal(props.detail.conversation.note || '');
  const [email, setEmail] = createSignal('');
  const [ticket, setTicket] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);
  let ticketChanged = false;
  const locked = () => !canWrite() || saving() || props.busy;
  const act = async (action: string, body: Record<string, unknown>, message: string) => {
    setSaving(true);
    try { props.onChanged(await dataToolsRequest<Changed>(action, { channel: c().channel, id: c().id, ...body }), message); }
    catch (error) { props.onError(errorText(error, 'Unable to save the change.')); } finally { setSaving(false); }
  };
  const ignored = () => c().state === 'hidden';
  const domain = () => companyDomain(c().address);
  // Answered where the customer last wrote: the chat and some mailboxes are in Brevo.
  const inBrevo = () => props.detail.messages.findLast((m) => m.direction === 'in')?.route === 'brevo';
  return (
    <div class="abuse-detail message-detail">
      <div><Button kind="ghost" size="sm" onClick={props.onBack}>Back to messages</Button></div>
      <section class="report-panel">
        <h3>{c().subject || '(no subject)'}</h3>
        <div class="abuse-detail__meta">
          <div><ConversationStatus conversation={c()} /></div>
          <span class="table-secondary">{[CHANNEL_LABELS[c().channel], c().reference || mailboxLabel(c().mailbox, 'kmerhosting.com')].join(' · ')}</span>
        </div>
        <div class="lxc-tools__buttons">
          <Show when={c().channel === 'ticket'}><Button size="sm" onClick={() => setTicket(c().id)}>Open the ticket</Button></Show>
          <Show when={c().channel === 'abuse'}><Button size="sm" onClick={props.onOpenReports}>Open abuse reports</Button></Show>
          <Show when={c().channel === 'email'}><Button size="sm" onClick={() => window.open(inBrevo() ? BREVO : WEBMAIL, '_blank', 'noopener,noreferrer')}>{inBrevo() ? 'Answer in Brevo' : 'Answer in the mailbox'}</Button></Show>
          <Show when={c().state === 'to_answer'}><Button kind="tertiary" size="sm" disabled={locked()} onClick={() => void act('admin_message_update', { done: true }, 'Marked as done.')}>No reply needed</Button></Show>
          <Show when={c().done_at && c().state === 'done'}><Button kind="tertiary" size="sm" disabled={locked()} onClick={() => void act('admin_message_update', { done: false }, 'Conversation opened again.')}>Open again</Button></Show>
          <Refresh part="admin_message" label="this conversation" hideTime onRefresh={() => props.onOpen(c())} />
        </div>
      </section>

      <section class="report-panel">
        <h3>Conversation</h3>
        <ul class="message-list"><For each={props.detail.messages}>{(m) => <MessageItem message={m} customer={c().name || addressLabel(c().address)} />}</For></ul>
      </section>

      <section class="report-panel">
        <h3>Internal note</h3>
        <TextArea id="message-note" labelText="Note (the customer never sees it)" rows={3} maxCount={2000} enableCounter disabled={!canWrite()} value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
        <Show when={note().trim() !== (c().note || '')}><div class="lxc-tools__buttons"><Button size="sm" disabled={locked()} onClick={() => void act('admin_message_update', { note: note() }, 'Note saved.')}>Save note</Button></div></Show>
      </section>

      <section class="report-panel">
        <h3>Customer</h3>
        <Show when={props.detail.account} fallback={<p class="table-secondary">{hasAddress(c().address) ? `No account uses ${c().address}.` : 'This visitor left no email address.'}</p>}>
          {(account) => (
            <>
              <dl class="report-fields">
                <dt>Account</dt><dd>{[account().full_name, account().email].filter(Boolean).join(', ')}<Show when={c().address && c().address !== account().email.toLowerCase()}><span class="table-secondary">Writes from {addressLabel(c().address)}</span></Show></dd>
                <dt>State</dt><dd><StatusDot status={account().status} /></dd>
                <dt>Services</dt>
                <dd><Show when={props.detail.services.length} fallback="None"><ul class="message-services"><For each={props.detail.services}>{(s) => <li>{serviceLabel(s.service_type)}: {s.display_name || s.plan_name || 'no name'} <span class="table-secondary">{[s.status, s.renews_at ? `until ${dateTime(s.renews_at)}` : ''].filter(Boolean).join(', ')}</span></li>}</For></ul></Show></dd>
              </dl>
              <div class="lxc-tools__buttons">
                <Button kind="tertiary" size="sm" onClick={() => props.onOpenCustomer(account().id)}>Open customer</Button>
                <Show when={c().linked}><Button kind="ghost" size="sm" disabled={locked()} onClick={() => void act('admin_message_link', { email: '' }, 'Link removed.')}>Remove the link</Button></Show>
              </div>
            </>
          )}
        </Show>
        <Show when={c().channel === 'email'}>
          <Show when={!props.detail.account && canWrite()}>
            <div class="message-link">
              <TextInput id="message-link" labelText="Link to the account of" placeholder="customer@example.com" size="md" value={email()} onInput={(event) => setEmail(event.currentTarget.value)} />
              <Button kind="tertiary" size="md" disabled={locked() || !email().includes('@')} onClick={() => void act('admin_message_link', { email: email() }, 'Linked to the account.')}>Link</Button>
            </div>
          </Show>
          <Show when={hasAddress(c().address)}><div class="lxc-tools__buttons">
            <Show when={!ignored()} fallback={<Button kind="ghost" size="sm" disabled={locked()} onClick={() => void act('admin_message_ignore', { sender: c().address, ignored: false }, 'This sender is no longer ignored.')}>Stop ignoring this sender</Button>}>
              <Button kind="ghost" size="sm" disabled={locked()} onClick={() => void act('admin_message_ignore', { sender: c().address }, `${c().address} is now ignored.`)}>Not a customer: ignore this address</Button>
              <Show when={!props.detail.account && domain()}>{(d) => <Button kind="ghost" size="sm" disabled={locked()} onClick={() => void act('admin_message_ignore', { sender: d() }, `${d()} is now ignored.`)}>Ignore all of {d()}</Button>}</Show>
            </Show>
          </div></Show>
        </Show>
      </section>

      <Show when={props.detail.others.length}>
        <section class="report-panel">
          <h3>Other conversations of this customer</h3>
          <ul class="message-services"><For each={props.detail.others}>{(o) => (
            <li class="message-other"><Button kind="ghost" size="sm" disabled={props.busy} onClick={() => void props.onOpen(o)}>{o.subject || '(no subject)'}</Button><StatusDot status={STATE_LABELS[o.state]} tone={stateTone(o.state)} /><span class="table-secondary">{[CHANNEL_LABELS[o.channel], o.reference, dateTime(o.last_at)].filter(Boolean).join(' · ')}</span></li>
          )}</For></ul>
        </section>
      </Show>

      <Show when={props.detail.automatic.length}>
        <section class="report-panel">
          <h3>Automatic emails sent to this customer</h3>
          <p class="table-secondary">Kept 90 days. They never count as an answer.</p>
          <ul class="message-services"><For each={props.detail.automatic}>{(a) => (
            <li>{a.subject || (a.category || 'Email').replaceAll('-', ' ')}<span class={`table-secondary${a.delivery === 'refused' ? ' message-late' : ''}`}>{[dateTime(a.sent_at), routeLabel(a.route), a.delivery === 'refused' ? `refused: ${a.delivery_detail}` : a.delivery].filter(Boolean).join(' · ')}</span></li>
          )}</For></ul>
        </section>
      </Show>

      <SupportThreadModal ticketId={ticket()} customer={c().address} onChanged={() => { ticketChanged = true; }} onClose={() => { setTicket(null); if (ticketChanged) void props.onOpen(c()); }} />
    </div>
  );
}
