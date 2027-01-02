import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { Button, InlineNotification, Modal, NumberInput, Select, TabPanel, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, Tabs, TextArea, TextInput, Toggle } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { createPeriod } from '@/lib/period';
import { useCanWrite } from '@/lib/permissions';
import {
  decisions, eventText, productName, replyText, signalFacts, STATES, toReview,
  type Decision, type ProtectionCase, type ProtectionEvent, type ProtectionSettings, type ProtectionSetup, type ProtectionState, type ProtectionStats, type Signal,
} from '@/lib/protection';
import { utcDateTime, utcDay } from '@/lib/utc';
import { Columns } from './ClicksPanel';
import { createListFilter, createZone, EmptyList, ListBar, ZoneRows } from './ListBar';
import { countryName } from './LoginAttemptsPanel';
import { StatusDot } from './StatusDot';

// Accounts held or suspended by the account protection, the figures behind it and its settings.
// The rules, their points and the names are data: they are read from the server, never written here.

type Notices = { onNotice: (message: string) => void; onError: (message: string) => void };
const money = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;
const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);
const country = (value: string | null) => (value ? (/^[A-Z]{2}$/i.test(value) ? countryName(value.toUpperCase()) : value) : 'Not given');

const DECISIONS: Record<Decision, { button: string; title: string; text: string; done: string; danger?: boolean }> = {
  suspend: { button: 'Suspend account', title: 'Suspend this account', danger: true, done: 'Account suspended. The customer gets the email within a minute.', text: 'The sessions are closed and the hosting stops. VPS keep running: stop them in LXC servers if needed. The customer gets an email from abuse@kmerhosting.com and can write to support.' },
  confirm: { button: 'Confirm suspension', title: 'Confirm the suspension', danger: true, done: 'Suspension confirmed.', text: 'The account stays suspended. From now on it counts against the accounts linked to it, and its domain names are blocked for new orders. No other email is sent.' },
  hold: { button: 'Hold orders', title: 'Hold new orders', done: 'New orders are held.', text: 'The customer can still sign in, use and renew the services, but cannot buy a new one. No email is sent.' },
  clear: { button: 'Mark as trusted', title: 'Mark this account as trusted', done: 'Account trusted.', text: 'Orders work again and the protection never touches this account by itself any more. A suspended account is reactivated with its hosting, and the customer gets an email.' },
};

export function ProtectionPanel(props: Notices & { onOpenCustomer: (userId: string) => void; onChanged: () => void }) {
  const setup = createZone({ read: () => dataToolsRequest<ProtectionSetup>('admin_protection', { part: 'settings' }), onError: props.onError, message: 'Unable to load the settings.' });
  return (
    <Tabs titles={['Accounts', 'Analysis', 'Rules and settings']} label="Fraud protection">
      <TabPanel><Cases {...props} setup={setup.data()} /></TabPanel>
      <TabPanel><Analysis onError={props.onError} /></TabPanel>
      <TabPanel>
        <ZoneRows zone={setup} columns={3} label="the settings" empty={false} emptyList={null}>
          <Setup setup={setup.data()!} onSaved={(next) => setup.set(() => next)} onNotice={props.onNotice} onError={props.onError} onOpenCustomer={props.onOpenCustomer} />
        </ZoneRows>
      </TabPanel>
    </Tabs>
  );
}

// ---- Accounts ----

function Cases(props: Notices & { setup: ProtectionSetup | null; onOpenCustomer: (userId: string) => void; onChanged: () => void }) {
  const canWrite = useCanWrite();
  const [openId, setOpenId] = createSignal<string | null>(null);
  const [adding, setAdding] = createSignal(false);
  const zone = createZone({ read: async () => (await dataToolsRequest<{ cases: ProtectionCase[] }>('admin_protection')).cases, onError: props.onError, message: 'Unable to load the accounts.' });
  const list = createListFilter(() => zone.data() ?? [], {
    text: (row) => [row.email, row.name, row.note, ...row.signals.map(signalFacts)].filter(Boolean).join(' '),
    facets: [
      { id: 'review', all: 'Checked or not', value: (row) => (toReview(row) ? 'todo' : 'done'), text: (value) => (value === 'todo' ? 'To check' : 'Checked or watched') },
      { id: 'state', all: 'All states', value: (row) => row.state, text: (value) => STATES[value as ProtectionState].text },
    ],
  });
  const open = createMemo(() => zone.data()?.find((row) => row.id === openId()) ?? null);
  const changed = () => { void zone.load(); props.onChanged(); };
  return (
    <Show when={open()} fallback={
      <>
        <Show when={props.setup?.settings.mode === 'off'}><InlineNotification kind="warning" lowContrast hideCloseButton title="The protection is off" subtitle="Nothing is checked. Turn it on in Rules and settings." /></Show>
        <ListBar id="protection" part="admin_protection" label="the accounts" list={list} search="Email, name or domain" onRefresh={zone.load}
          tools={<Show when={canWrite()}><Button kind="tertiary" size="sm" onClick={() => setAdding(true)}>Add an account</Button></Show>} />
        <ZoneRows zone={zone} columns={6} label="the accounts" empty={!list.rows().length} emptyList={<EmptyList label="accounts" good list={list} />}>
          <TableContainer>
            <Table aria-label="Accounts under protection">
              <TableHead><TableRow><TableHeader>Account</TableHeader><TableHeader>State</TableHeader><TableHeader>Points</TableHeader><TableHeader>Why</TableHeader><TableHeader>Updated</TableHeader><TableHeader /></TableRow></TableHead>
              <TableBody>
                <For each={list.rows()}>
                  {(row) => (
                    <TableRow>
                      <TableCell><strong>{row.email}</strong><span class="table-secondary">{[row.name, country(row.country)].filter(Boolean).join(', ')}</span></TableCell>
                      <TableCell><StatusDot status={STATES[row.state].text} tone={STATES[row.state].tone} /><Show when={replyText(row)}><span class="table-secondary">{replyText(row)}</span></Show></TableCell>
                      <TableCell>{row.score}</TableCell>
                      <TableCell><Why signals={row.signals} note={row.note} setup={props.setup} /></TableCell>
                      <TableCell>{utcDateTime(row.updatedAt)}</TableCell>
                      <TableCell><Button kind="ghost" size="sm" onClick={() => setOpenId(row.id)}>Open</Button></TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </TableContainer>
        </ZoneRows>
        <DecisionModal open={adding()} email decisions={['hold', 'suspend', 'clear']} onClose={() => setAdding(false)} onDone={(message) => { setAdding(false); props.onNotice(message); changed(); }} />
      </>
    }>
      {(row) => <CaseDetail row={row()} setup={props.setup} canWrite={canWrite()} onBack={() => setOpenId(null)} onChanged={changed} onNotice={props.onNotice} onError={props.onError} onOpenCustomer={props.onOpenCustomer} />}
    </Show>
  );
}

const ruleLabel = (setup: ProtectionSetup | null, key: string) => setup?.rules.find((rule) => rule.key === key)?.label ?? key.replace(/_/g, ' ');

function Why(props: { signals: Signal[]; note: string | null; setup: ProtectionSetup | null }) {
  return (
    <Show when={props.signals.length} fallback={props.note || 'Decided by an administrator'}>
      {ruleLabel(props.setup, props.signals[0].rule)}
      <span class="table-secondary">{props.signals.length > 1 ? `and ${props.signals.length - 1} more` : signalFacts(props.signals[0])}</span>
    </Show>
  );
}

function CaseDetail(props: Notices & { row: ProtectionCase; setup: ProtectionSetup | null; canWrite: boolean; onBack: () => void; onChanged: () => void; onOpenCustomer: (userId: string) => void }) {
  const [decision, setDecision] = createSignal<Decision | null>(null);
  const history = createZone({ read: async () => (await dataToolsRequest<{ history: ProtectionEvent[] }>('admin_protection', { part: 'history', userId: props.row.id })).history, when: () => props.row.updatedAt, onError: props.onError, message: 'Unable to load the history.' });
  const facts = () => [
    ['Signed up', utcDateTime(props.row.createdAt)],
    ['Country', country(props.row.country)],
    ['Balance', money(props.row.balanceMicros)],
    ['Active services', String(props.row.services)],
    ['VPS running', String(props.row.vpsRunning)],
    ['Orders refused', String(props.row.refused)],
    ['Established paying customer', props.row.established ? 'Yes, never suspended automatically' : 'No'],
    ...(props.row.decidedAt ? [['Decided', `${utcDateTime(props.row.decidedAt)}${props.row.decidedBy ? `, ${props.row.decidedBy}` : ''}`]] : []),
    ...(props.row.note ? [['Note', props.row.note]] : []),
  ];
  return (
    <div class="abuse-detail">
      <Button kind="ghost" size="sm" onClick={props.onBack}>Back to the accounts</Button>
      <div class="abuse-detail__head">
        <div>
          <h3>{props.row.email}</h3>
          <div class="abuse-detail__meta">
            <StatusDot status={STATES[props.row.state].text} tone={STATES[props.row.state].tone} />
            <span class="table-secondary">{props.row.score} points{replyText(props.row) ? `. ${replyText(props.row)}.` : ''}</span>
          </div>
        </div>
        <div class="abuse-detail__server"><Button kind="ghost" size="sm" onClick={() => props.onOpenCustomer(props.row.id)}>Open customer</Button></div>
      </div>
      <Show when={props.canWrite}>
        <div class="lxc-actions">
          <For each={decisions(props.row)}>{(item, index) => <Button size="sm" kind={index() === 0 ? (DECISIONS[item].danger ? 'danger' : 'primary') : 'tertiary'} onClick={() => setDecision(item)}>{DECISIONS[item].button}</Button>}</For>
        </div>
      </Show>

      <h3 class="abuse-detail__section">Why</h3>
      <Show when={props.row.signals.length} fallback={<p class="table-secondary">No automatic signal: decided by an administrator.</p>}>
        <TableContainer>
          <Table size="sm" aria-label="Signals">
            <TableHead><TableRow><TableHeader>Signal</TableHeader><TableHeader>Facts</TableHeader><TableHeader>Points</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={props.row.signals}>{(signal) => (
                <TableRow>
                  <TableCell>{ruleLabel(props.setup, signal.rule)}</TableCell>
                  <TableCell>
                    <Show when={signal.detail?.accounts} fallback={signalFacts(signal)}>
                      {(accounts) => <For each={accounts()}>{(account) => <button type="button" class="linked-open" onClick={() => props.onOpenCustomer(account.id)}>{account.email}</button>}</For>}
                    </Show>
                  </TableCell>
                  <TableCell>{signal.points}</TableCell>
                </TableRow>
              )}</For>
            </TableBody>
          </Table>
        </TableContainer>
      </Show>

      <h3 class="abuse-detail__section">Account</h3>
      <TableContainer>
        <Table size="sm" aria-label="Account facts"><TableBody><For each={facts()}>{([label, value]) => <TableRow><TableCell>{label}</TableCell><TableCell>{value}</TableCell></TableRow>}</For></TableBody></Table>
      </TableContainer>

      <h3 class="abuse-detail__section">History</h3>
      <ZoneRows zone={history} columns={3} rows={3} label="the history" empty={!history.data()?.length} emptyList={<EmptyList label="events" />}>
        <TableContainer>
          <Table size="sm" aria-label="History">
            <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Event</TableHeader><TableHeader>By</TableHeader></TableRow></TableHead>
            <TableBody><For each={history.data()}>{(event) => <TableRow><TableCell>{utcDateTime(event.at)}</TableCell><TableCell>{eventText(event)}<Show when={event.details.note}><span class="table-secondary">{event.details.note}</span></Show></TableCell><TableCell>{event.by ?? 'Automatic'}</TableCell></TableRow>}</For></TableBody>
          </Table>
        </TableContainer>
      </ZoneRows>
      <DecisionModal open={decision() !== null} userId={props.row.id} decisions={decision() ? [decision()!] : []} onClose={() => setDecision(null)} onDone={(message) => { setDecision(null); props.onNotice(message); props.onChanged(); }} />
    </div>
  );
}

function DecisionModal(props: { open: boolean; userId?: string; email?: boolean; decisions: Decision[]; onClose: () => void; onDone: (message: string) => void }) {
  const [choice, setChoice] = createSignal<Decision>('hold');
  const [email, setEmail] = createSignal('');
  const [note, setNote] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  createEffect(on(() => props.open, (open) => { if (open) { setChoice(props.decisions[0]); setNote(''); setEmail(''); setError(null); } }));
  const shown = () => DECISIONS[choice()];
  const noteNeeded = () => choice() !== 'confirm';
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await dataToolsRequest('admin_protection_decide', { userId: props.userId, email: props.email ? email().trim() : undefined, decision: choice(), note: note() });
      props.onDone(shown().done);
    } catch (reason) { setError(errorText(reason, 'Unable to save the decision.')); } finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} danger={shown().danger} modalHeading={props.email ? 'Add an account' : shown().title} primaryButtonText={busy() ? 'Saving…' : shown().button} secondaryButtonText="Cancel"
      primaryButtonDisabled={busy() || (noteNeeded() && note().trim().length < 5) || (props.email && !email().includes('@'))} onRequestClose={props.onClose} onRequestSubmit={() => void submit()}>
      <div class="admin-form-stack">
        <Show when={props.email}>
          <TextInput id="protection-email" type="email" labelText="Customer email" value={email()} onInput={(event) => setEmail(event.currentTarget.value)} />
          <Select id="protection-decision" labelText="What to do" value={choice()} options={props.decisions.map((value) => ({ value, text: DECISIONS[value].button }))} onChange={(event) => setChoice(event.currentTarget.value as Decision)} />
        </Show>
        <p class="admin-modal-intro">{shown().text}</p>
        <TextArea id="protection-note" labelText={noteNeeded() ? 'Why (the customer does not see it)' : 'Note (optional, the customer does not see it)'} value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
        <Show when={error()}><InlineNotification kind="error" lowContrast hideCloseButton title={error()!} /></Show>
      </div>
    </Modal>
  );
}

// ---- Analysis ----

function Analysis(props: { onError: (message: string) => void }) {
  const period = createPeriod('protection', { start: 30 * 24 * 60, anyTime: false });
  const zone = createZone({ read: () => dataToolsRequest<ProtectionStats>('admin_protection', { part: 'analysis', ...period.range() }), when: period.value, onError: props.onError, message: 'Unable to load the analysis.' });
  const figures = () => {
    const f = zone.data()!.figures;
    return [
      ['Waiting for a decision', f.toReview], ['Accounts held', f.held], ['Suspended by the system', f.suspendedBySystem], ['Suspended by an administrator', f.suspendedByAdmin], ['Orders refused', f.refused],
      ['Cleared after a check', f.mistakes], ['Emails sent', f.notices], ['Emails that failed', f.noticesFailed], ['Balance on suspended accounts', money(f.frozenMicros)],
    ] as const;
  };
  return (
    <>
      <ListBar id="protection-analysis" part="admin_protection#analysis" label="the analysis" period={period} onRefresh={zone.load} />
      <ZoneRows zone={zone} columns={4} label="the analysis" empty={false} emptyList={null}>
        <div class="clicks">
          <dl class="clicks-figures"><For each={figures()}>{([label, value]) => <div class="clicks-figure"><dt>{label}</dt><dd>{value.toLocaleString('en-US')}</dd></div>}</For></dl>
          <section class="clicks-panel clicks-panel--wide">
            <h3>Actions per day</h3>
            <p class="admin-muted">Accounts held or suspended and orders refused. Days in UTC.</p>
            <Columns bars={zone.data()!.days.map((day) => ({ label: utcDay(day.day), visits: day.held + day.suspended + day.refused, clicks: 0, title: `${utcDay(day.day)}: ${day.held} held, ${day.suspended} suspended, ${day.refused} orders refused` }))} />
          </section>
          <section class="clicks-panel clicks-panel--wide">
            <h3>Signals</h3>
            <p class="admin-muted">How often each signal was behind a hold or a suspension, and what you decided. Many cleared accounts: lower its points.</p>
            <Show when={zone.data()!.rules.length} fallback={<p class="admin-muted">No account was held or suspended by a signal in this period.</p>}>
              <TableContainer>
                <Table size="sm" aria-label="Signals">
                  <TableHead><TableRow><TableHeader>Signal</TableHeader><TableHeader>Accounts</TableHeader><TableHeader>Confirmed</TableHeader><TableHeader>Cleared</TableHeader></TableRow></TableHead>
                  <TableBody><For each={zone.data()!.rules}>{(row) => <TableRow><TableCell>{row.label}</TableCell><TableCell>{row.accounts}</TableCell><TableCell>{row.confirmed}</TableCell><TableCell>{row.cleared}</TableCell></TableRow>}</For></TableBody>
                </Table>
              </TableContainer>
            </Show>
            <Show when={zone.data()!.products.length}><p class="admin-muted">Orders refused: {zone.data()!.products.map((row) => `${productName(row.product)} ${row.refused}`).join(', ')}.</p></Show>
          </section>
        </div>
      </ZoneRows>
    </>
  );
}

// ---- Rules and settings ----

type Preview = Array<{ id: string; email: string; score: number; signals: Signal[]; would: 'suspended' | 'held' | 'watch' }>;

function Setup(props: Notices & { setup: ProtectionSetup; onSaved: (next: ProtectionSetup) => void; onOpenCustomer: (userId: string) => void }) {
  const canWrite = useCanWrite();
  const [draft, setDraft] = createSignal<ProtectionSettings>({ ...props.setup.settings });
  const [preview, setPreview] = createSignal<Preview | null>(null);
  const [points, setPoints] = createSignal<Record<string, number>>({});
  const [kind, setKind] = createSignal<'name' | 'word'>('name');
  const [value, setValue] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const change = (next: Partial<ProtectionSettings>) => { setDraft((now) => ({ ...now, ...next })); setPreview(null); };
  const off = () => busy() || !canWrite();
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (reason) { props.onError(errorText(reason, 'Unable to save the change.')); } finally { setBusy(false); }
  };
  const save = (body: Record<string, unknown>, done: string) => run(async () => { props.onSaved(await dataToolsRequest<ProtectionSetup>('admin_protection_save', body)); props.onNotice(done); });
  const look = () => run(async () => { setPreview((await dataToolsRequest<{ accounts: Preview }>('admin_protection', { part: 'preview', holdAt: draft().holdAt, suspendAt: draft().suspendAt })).accounts); });
  const names = createListFilter(() => props.setup.names, { text: (row) => [row.value, row.note, row.account].filter(Boolean).join(' '), facets: [{ id: 'kind', all: 'Names and words', value: (row) => row.kind, text: (item) => (item === 'name' ? 'Blocked names' : 'Watched words') }] });
  return (
    <>
      <section class="lxc-tools__block protection-settings">
        <h3>How it works</h3>
        <p class="table-secondary">Each signal gives points. New orders are held at the first number, the account is suspended at the second. A paying customer older than the chosen days is never suspended automatically. {props.setup.settings.lastScanAt ? `Last check: ${utcDateTime(props.setup.settings.lastScanAt)}.` : ''}</p>
        <div class="admin-form-stack">
          <Select id="protection-mode" labelText="Protection" disabled={off()} value={draft().mode} onChange={(event) => change({ mode: event.currentTarget.value as ProtectionSettings['mode'] })}
            options={[{ value: 'auto', text: 'Hold orders and suspend automatically' }, { value: 'hold', text: 'Hold orders only, I suspend by hand' }, { value: 'off', text: 'Off' }]} />
          <NumberInput id="protection-hold" label="Hold new orders from (points)" min={20} max={100} disabled={off()} value={draft().holdAt} onValue={(holdAt) => change({ holdAt: Number(holdAt) })} />
          <NumberInput id="protection-suspend" label="Suspend the account from (points)" min={50} max={100} disabled={off()} value={draft().suspendAt} onValue={(suspendAt) => change({ suspendAt: Number(suspendAt) })} />
          <NumberInput id="protection-days" label="Established customer after (days)" min={1} max={365} disabled={off()} value={draft().establishedDays} onValue={(days) => change({ establishedDays: Number(days) })} />
          <NumberInput id="protection-hours" label="Time to write to support, in the email (hours)" min={24} max={168} disabled={off()} value={draft().replyHours} onValue={(hours) => change({ replyHours: Number(hours) })} />
          <Toggle id="protection-hosting" labelText="Stop the hosting of a suspended account" disabled={off()} toggled={draft().suspendHosting} onToggle={(suspendHosting) => change({ suspendHosting })} />
        </div>
        <div class="lxc-actions">
          <Button size="sm" disabled={off()} onClick={() => void save({ settings: draft() }, 'Settings saved. The next check uses them.')}>Save settings</Button>
          <Button size="sm" kind="tertiary" disabled={busy()} onClick={() => void look()}>See who is affected</Button>
        </div>
        <Show when={preview()}>{(rows) => (
          <Show when={rows().length} fallback={<p class="table-secondary">No account reaches these points now.</p>}>
            <TableContainer>
              <Table size="sm" aria-label="Accounts affected by these numbers">
                <TableHead><TableRow><TableHeader>Account</TableHeader><TableHeader>Points</TableHeader><TableHeader>With these numbers</TableHeader><TableHeader>Why</TableHeader></TableRow></TableHead>
                <TableBody><For each={rows()}>{(row) => (
                  <TableRow>
                    <TableCell><button type="button" class="linked-open" onClick={() => props.onOpenCustomer(row.id)}>{row.email}</button></TableCell>
                    <TableCell>{row.score}</TableCell>
                    <TableCell><StatusDot status={row.would === 'suspended' ? (draft().mode === 'auto' ? 'Suspended' : 'Held (suspended in automatic mode)') : row.would === 'held' ? 'Orders held' : 'Watched only'} tone={row.would === 'suspended' ? 'error' : row.would === 'held' ? 'warning' : 'neutral'} /></TableCell>
                    <TableCell>{row.signals.map((signal) => ruleLabel(props.setup, signal.rule)).join(', ')}</TableCell>
                  </TableRow>
                )}</For></TableBody>
              </Table>
            </TableContainer>
          </Show>
        )}</Show>
      </section>

      <section class="lxc-tools__block">
        <h3>Signals</h3>
        <TableContainer>
          <Table aria-label="Signals and points">
            <TableHead><TableRow><TableHeader>Signal</TableHeader><TableHeader>Points</TableHeader><TableHeader>Used</TableHeader><TableHeader /></TableRow></TableHead>
            <TableBody>
              <For each={props.setup.rules}>
                {(rule) => (
                  <TableRow>
                    <TableCell><strong>{rule.label}</strong><span class="table-secondary">{rule.description}</span></TableCell>
                    <TableCell><NumberInput id={`protection-points-${rule.key}`} size="sm" hideLabel label={`Points for ${rule.label}`} min={0} max={100} disabled={off()} value={points()[rule.key] ?? rule.points} onValue={(next) => setPoints((now) => ({ ...now, [rule.key]: Number(next) }))} /></TableCell>
                    <TableCell><Toggle id={`protection-rule-${rule.key}`} size="sm" hideLabel labelText={<>{rule.enabled ? 'On' : 'Off'}<span class="cds--visually-hidden"> {rule.label}</span></>} disabled={off()} toggled={rule.enabled} onToggle={(enabled) => void save({ rule: { key: rule.key, enabled, points: rule.points } }, `${rule.label}: ${enabled ? 'on' : 'off'}.`)} /></TableCell>
                    <TableCell><Button kind="ghost" size="sm" disabled={off() || (points()[rule.key] ?? rule.points) === rule.points} onClick={() => void save({ rule: { key: rule.key, enabled: rule.enabled, points: points()[rule.key] } }, `${rule.label}: ${points()[rule.key]} points.`)}>Save</Button></TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </section>

      <section class="lxc-tools__block">
        <h3>Blocked names and watched words</h3>
        <p class="table-secondary">A blocked name stops every order that uses it. A watched word gives points to a new account whose name begins with it. The names of a suspended account are added by themselves.</p>
        <Show when={canWrite()}>
          <form class="admin-offers__toolbar" onSubmit={(event) => { event.preventDefault(); void save({ name: { kind: kind(), value: value() } }, `${value().trim()} added.`).then(() => setValue('')); }}>
            <Select id="protection-name-kind" size="sm" labelText="Kind" value={kind()} options={[{ value: 'name', text: 'Blocked name' }, { value: 'word', text: 'Watched word' }]} onChange={(event) => setKind(event.currentTarget.value as 'name' | 'word')} />
            <TextInput id="protection-name-value" size="sm" labelText={kind() === 'name' ? 'Domain' : 'Word'} placeholder={kind() === 'name' ? 'example.com' : 'brand'} value={value()} onInput={(event) => setValue(event.currentTarget.value)} />
            <Button type="submit" size="sm" disabled={busy() || !value().trim()}>Add</Button>
          </form>
        </Show>
        <ListBar id="protection-names" part="admin_protection#settings" label="the names" list={names} search="Name, note or account" onRefresh={async () => { props.onSaved(await dataToolsRequest<ProtectionSetup>('admin_protection', { part: 'settings' })); }} />
        <Show when={names.rows().length} fallback={<EmptyList label="names" list={names} />}>
          <TableContainer>
            <Table size="sm" aria-label="Blocked names and watched words">
              <TableHead><TableRow><TableHeader>Name</TableHeader><TableHeader>Kind</TableHeader><TableHeader>From</TableHeader><TableHeader>Added</TableHeader><TableHeader /></TableRow></TableHead>
              <TableBody>
                <For each={names.rows()}>
                  {(row) => (
                    <TableRow>
                      <TableCell><strong>{row.value}</strong></TableCell>
                      <TableCell>{row.kind === 'name' ? 'Blocked name' : 'Watched word'}</TableCell>
                      <TableCell>{row.account ?? row.note ?? 'Administrator'}</TableCell>
                      <TableCell>{utcDay(row.createdAt)}</TableCell>
                      <TableCell><Button kind="ghost" size="sm" disabled={off()} onClick={() => void save({ name: { kind: row.kind, value: row.value, remove: true } }, `${row.value} removed.`)}>Remove</Button></TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </TableContainer>
        </Show>
      </section>
    </>
  );
}
