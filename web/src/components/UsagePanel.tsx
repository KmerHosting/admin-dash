import { createSignal, For, Show, type JSX } from 'solid-js';
import { Button, Checkbox, InlineNotification, Layer, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TabPanel, Tabs, TextInput } from '@/carbon';
import { dataToolsRequest } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { MIGRATION_STATES } from '@/lib/migration-requests';
import {
  byProduct, change, csvRows, GAUGES, gaugeText, gaugeTone, lines, number, paths, RANGES, rate, sum, SECTIONS, SURFACES, TABLES, visitBars, word,
  type Both, type Business, type Capacity, type Cell, type Gauge, type Health, type Job, type MigrationSummary, type Reports, type SectionId, type Table as UsageTable, type Usage,
} from '@/lib/usage';
import { utcDateTime, utcDay } from '@/lib/utc';
import { SectionHeading } from './AdminShell';
import { Columns } from './ClicksPanel';
import { createZone, ZoneRows } from './ListBar';
import { Refresh } from './Refresh';
import { StatusDot } from './StatusDot';

// Usage: totals of the visitors who accepted audience measurement, and business totals from the real
// orders, never joined. Small groups are hidden by the database. There is no search by person or address,
// and this console sends no usage event itself. Each section is read when it is opened.

const PAGE = 'admin_usage';
const count = (value: number) => value.toLocaleString('en-US');
const usd = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
const gb = (mb: number) => `${(mb / 1024).toLocaleString('en-US', { maximumFractionDigits: 1 })} GB`;
const monthName = (month: string) => new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Whole days are shown as days: the end of a period is not part of it. */
const spanText = (window: Usage['window'], which: 'current' | 'previous') => {
  const { from, to } = window[which];
  if (window.grain === 'hour') return `${utcDateTime(from)} to ${utcDateTime(to)}`;
  const last = utcDay(Date.parse(to) - 1);
  return utcDay(from) === last ? `${last} (UTC)` : `${utcDay(from)} to ${last} (UTC)`;
};

function Value(props: { cell: Cell; compare: boolean; text?: (value: number) => string }) {
  const shown = (value: number | null) => (value === null || !props.text ? number(value) : props.text(value));
  return (
    <>
      <span class={props.cell.now === null ? 'table-secondary' : undefined}>{shown(props.cell.now)}</span>
      <Show when={props.compare}><span class="table-secondary">before: {shown(props.cell.before).toLowerCase()}{change(props.cell) && `, ${change(props.cell)}`}</span></Show>
    </>
  );
}

function Zone(props: { title: string; description?: string; children: JSX.Element }) {
  return <Layer withBackground class="dash-section home-panel"><SectionHeading title={props.title} description={props.description} />{props.children}</Layer>;
}

/** A small table. `rows` are lists of cells. */
function Rows(props: { label: string; heads: string[]; rows: JSX.Element[][]; empty: string }) {
  return (
    <Show when={props.rows.length} fallback={<p class="admin-muted">{props.empty}</p>}>
      <TableContainer>
        <Table size="sm" aria-label={props.label}>
          <TableHead><TableRow><For each={props.heads}>{(head) => <TableHeader>{head}</TableHeader>}</For></TableRow></TableHead>
          <TableBody><For each={props.rows}>{(row) => <TableRow><For each={row}>{(cell) => <TableCell>{cell}</TableCell>}</For></TableRow>}</For></TableBody>
        </Table>
      </TableContainer>
    </Show>
  );
}

/** One table of counted visits, with what is hidden said under it. */
function Counted(props: { table: UsageTable; usage: Both<Reports>; compare: boolean }) {
  const report = () => props.usage.current[props.table.report];
  const hidden = () => report()?.masked ?? 0;
  const more = () => report()?.more ?? 0;
  return (
    <Zone title={props.table.title} description={props.table.description}>
      <Rows label={props.table.title} heads={[...props.table.heads, ...props.table.columns.map((column) => column.text)]}
        rows={lines(props.table, props.usage).map((line) => [...line.name, ...line.cells.map((cell) => <Value cell={cell} compare={props.compare} />)])}
        empty={hidden() ? 'Every line is hidden: too few visits.' : 'Nothing counted in this period.'} />
      <Show when={hidden() && report()?.rows.length}><p class="admin-muted usage-note">{count(hidden())} more {hidden() === 1 ? 'line is' : 'lines are'} hidden: too few visits.</p></Show>
      <Show when={more()}><p class="admin-muted usage-note">{count(more())} smaller lines are not listed.</p></Show>
    </Zone>
  );
}

/** From a visit to an order, for each part of KmerHosting. */
function Path(props: { usage: Both<Reports>; compare: boolean }) {
  const all = () => paths(props.usage);
  return (
    <Zone title="From a visit to an order" description="One line for each part of KmerHosting. A visit has a different key on each part, so the lines are never added or divided by one another. Each share is counted on the visits of its own line.">
      <Rows label="From a visit to an order" heads={['Part', ...(all()[0]?.steps.map((step) => step.text) ?? [])]} empty="Nothing counted in this period."
        rows={all().map((path) => [path.surface, ...path.steps.map((step, index) => <><Value cell={step} compare={props.compare} /><Show when={index && step.share !== 'Hidden'}><span class="table-secondary">{step.share}{/\d/.test(step.share) ? ' of visits' : ''}</span></Show></>)])} />
    </Zone>
  );
}

function Figures(props: { items: Array<{ label: string; cell: Cell; text?: (value: number) => string }>; compare: boolean }) {
  return <dl class="clicks-figures"><For each={props.items}>{(item) => <div class="clicks-figure"><dt>{item.label}</dt><dd><Value cell={item.cell} compare={props.compare} text={item.text} /></dd></div>}</For></dl>;
}

function Sales(props: { business: Both<Business>; compare: boolean }) {
  const now = () => props.business.current;
  const of = (kind: string) => ({ now: sum(now().debits.filter((row) => row.kind === kind), (row) => row.debits), before: sum(props.business.previous.debits.filter((row) => row.kind === kind), (row) => row.debits) });
  const total = (value: (business: Business) => number) => ({ now: value(now()), before: value(props.business.previous) });
  return (
    <>
      <Figures compare={props.compare} items={[
        { label: 'Orders paid', cell: of('order') }, { label: 'Renewals paid', cell: of('renewal') },
        { label: 'Services activated', cell: total((b) => sum(b.services, (row) => row.activated)) }, { label: 'Refunds', cell: total((b) => sum(b.refunds, (row) => row.refunds)) },
      ]} />
      <Zone title="Payments by month and product" description="From the real orders of every customer, whatever they accepted. They are not compared with the visits above, and no order is linked to a visit.">
        <Rows label="Payments by month and product" heads={['Month (UTC)', 'Product', 'Kind', 'Payments', 'Customers', 'Amount']} empty="No payment in this period."
          rows={now().debits.map((row) => [monthName(row.month), word(row.product), word(row.kind), count(row.debits), count(row.customers), usd(row.usd)])} />
      </Zone>
      <Kept business={props.business} />
    </>
  );
}

/** Still active 30 days after the activation, out of the services old enough to know. */
function Kept(props: { business: Both<Business> }) {
  return (
    <Zone title="Still active after 30 days" description="Services activated in the period. Those under 30 days old are not counted yet, and those that stopped without a date are shown as not known.">
      <Rows label="Still active after 30 days" heads={['Product', 'Activated', 'Old enough', 'Still active', 'Stopped', 'Not known', 'Share', 'Stopped for abuse']} empty="No service activated in this period."
        rows={byProduct(props.business.current.services).map((row) => [<>{word(row.product)}<Show when={row.free}><span class="table-secondary">Free</span></Show></>, count(row.activated), count(row.due), count(row.kept), count(row.lost), count(row.unknown), rate(row.kept, row.due), count(row.abuse)])} />
    </Zone>
  );
}

function Refunds(props: { business: Both<Business> }) {
  return (
    <Zone title="Refunds" description="Several refunds of one customer count as one customer.">
      <Rows label="Refunds" heads={['Month (UTC)', 'Product', 'Reason', 'Refunds', 'Customers', 'Amount']} empty="No refund in this period."
        rows={props.business.current.refunds.map((row) => [monthName(row.month), word(row.product), word(row.reason), count(row.refunds), count(row.customers), usd(row.usd)])} />
    </Zone>
  );
}

function Upgrades(props: { business: Both<Business>; compare: boolean }) {
  const cell = (key: keyof Business['upgrades']) => ({ now: props.business.current.upgrades[key], before: props.business.previous.upgrades[key] });
  return (
    <>
      <p class="admin-muted">Paid changes, from the real orders of every customer.</p>
      <Figures compare={props.compare} items={[
        { label: 'From a free plan', cell: cell('fromFree') }, { label: 'Between paid plans', cell: cell('planChanges') },
        { label: 'Added without a change of plan', cell: cell('supportChanges') }, { label: 'Still on the new plan today', cell: cell('stillOnPlan') },
      ]} />
    </>
  );
}

function Migrations(props: { migrations: Both<MigrationSummary>; compare: boolean }) {
  const cell = (value: (summary: MigrationSummary) => number | null) => ({ now: value(props.migrations.current), before: value(props.migrations.previous) });
  const hours = () => props.migrations.current.medianHours;
  return (
    <>
      <p class="admin-muted">Every request received, from the list of migration requests.</p>
      <Figures compare={props.compare} items={[
        { label: 'Received', cell: cell((s) => s.received) }, { label: 'Accepted', cell: cell((s) => s.accepted) },
        { label: 'Not eligible', cell: cell((s) => s.states.not_eligible ?? 0) }, { label: 'Done', cell: cell((s) => s.finished) },
      ]} />
      <Zone title="Requests by state" description={hours() === null ? 'Median time to finish: not known, no request is done.' : `Median time to finish: ${count(hours()!)} hours.`}>
        <Rows label="Requests by state" heads={['State', 'Requests']} empty="No request in this period."
          rows={Object.entries(MIGRATION_STATES).filter(([state]) => props.migrations.current.states[state]).map(([state, text]) => [text, count(props.migrations.current.states[state])])} />
      </Zone>
    </>
  );
}

function GaugeCell(props: { gauge: Gauge; unit?: (value: number) => string }) {
  return <><StatusDot status={GAUGES[props.gauge.state]} tone={gaugeTone(props.gauge)} /><span class="table-secondary">{gaugeText(props.gauge, props.unit ?? count)}</span></>;
}

function Servers(props: { capacity: Capacity[] }) {
  return (
    <Zone title="Shared and reseller servers" description="As the panel gave them at the last successful check. Processor, memory, disk speed and outgoing mail limits are not recorded.">
      <Rows label="Shared and reseller servers" heads={['Server', 'Accounts', 'Domains', 'Disk', 'Our services', 'Orders']} empty="No server."
        rows={props.capacity.map((server) => [
          <>{server.server}<span class="table-secondary">{word(server.kind)}</span><span class="table-secondary">{server.checkedAt ? utcDateTime(server.checkedAt) : 'Never checked'}</span></>,
          <GaugeCell gauge={server.gauges.accounts} />, <GaugeCell gauge={server.gauges.domains} />, <GaugeCell gauge={server.gauges.diskMb} unit={gb} />,
          <>{count(server.booked.accounts)} accounts<span class="table-secondary">{count(server.booked.paidActive)} paid, {count(server.booked.freeActive)} free, {count(server.booked.suspended)} suspended</span>
            <Show when={server.booked.promisedMb}>{(mb) => <span class="table-secondary">{gb(mb())} sold on paid plans</span>}</Show></>,
          <StatusDot status={server.orderable === null ? 'Unknown' : server.orderable ? 'Open' : 'Closed'} tone={server.orderable === null ? 'neutral' : server.orderable ? 'success' : 'warning'} />,
        ])} />
    </Zone>
  );
}

function Privacy(props: { health: Health; jobs: Job[] }) {
  const age = (value: string | null | undefined) => (value ? utcDateTime(value) : 'Nothing kept');
  const h = () => props.health;
  return (
    <>
      <Zone title="What is kept" description="Ages and amounts only. No address, country or identifier is stored with the usage figures.">
        <Rows label="What is kept" heads={['Data', 'Kept for', 'Oldest', 'Amount']} empty="" rows={[
          ['Events waiting to be counted', 'Under 24 hours', age(h().buffer?.oldest), `${count(h().buffer?.rows ?? 0)} events`],
          ['Totals by hour', '72 hours', age(h().hourly?.oldest), 'Totals only'],
          ['Totals by day', '13 months', h().daily?.oldest ? utcDay(h().daily!.oldest!) : 'Nothing kept', 'Totals only'],
          ['Former website clicks', '90 days, no new one', age(h().formerClicks?.oldest), `${count(h().formerClicks?.rows ?? 0)} rows, ${count(h().formerClicks?.withIp ?? 0)} with an IP address`],
        ]} />
        <Show when={h().formerClicks?.rows && h().formerClicks?.lastPurge}>{(at) => <p class="admin-muted usage-note">The last former click is deleted by {utcDay(at())}.</p>}</Show>
      </Zone>
      <Zone title="Automatic deletion" description="Last run of each job.">
        <Rows label="Automatic deletion" heads={['Job', 'State', 'Last run']} empty="No job is installed."
          rows={props.jobs.map((job) => [word(job.job), <StatusDot status={!job.active ? 'Stopped' : job.status === null ? 'Not run yet' : word(job.status)} tone={!job.active || job.status === 'failed' ? 'error' : job.status === 'succeeded' ? 'success' : 'neutral'} />, job.lastRun ? utcDateTime(job.lastRun) : 'Never'])} />
      </Zone>
      <Zone title="Changes of method and notices">
        <Rows label="Changes of method and notices" heads={['Date', 'Kind', 'What changed']} empty="Nothing recorded." rows={h().notes.map((note) => [utcDateTime(note.at), word(note.kind), note.text])} />
      </Zone>
    </>
  );
}

function Section(props: { id: SectionId; question: () => Record<string, unknown>; compare: () => boolean; onError: (message: string) => void }) {
  const zone = createZone({ read: () => dataToolsRequest<Usage>(PAGE, { section: props.id, ...props.question() }), when: () => JSON.stringify(props.question()), onError: props.onError, message: 'Unable to load these figures.' });
  const title = SECTIONS.find((section) => section.id === props.id)!.title;
  const save = (data: Usage) => downloadCsv(`usage-${props.id}`, ['Section', 'Table', 'Line', 'Figure', 'Period', 'Period before', 'From (UTC)', 'To, not included (UTC)'], csvRows(data));
  /** The counting began, or changed, inside what is compared. */
  const method = (data: Usage) => data.health.notes.filter((note) => note.kind === 'method' && note.at >= (props.compare() ? data.window.previous.from : data.window.current.from) && note.at < data.window.current.to);
  return (
    <div class="clicks">
      <div class="zone-head">
        <p class="admin-muted">
          <Show when={zone.data()}>{(data) => <>
            <Show when={props.id !== 'privacy'} fallback="Now">{spanText(data().window, 'current')}<Show when={props.compare()}>, compared with {spanText(data().window, 'previous')}</Show></Show>.{' '}
            {data().health.countedAt ? `Visits counted up to ${utcDateTime(data().health.countedAt!)}; a visit appears about an hour after its end.` : 'No visit has been counted yet.'}
          </>}</Show>
        </p>
        <span class="list-bar__tools">
          <Button kind="tertiary" size="sm" disabled={!zone.data() || props.id === 'privacy'} onClick={() => save(zone.data()!)}>Export CSV</Button>
          <Refresh part={PAGE} hideTime label={title.toLowerCase()} onRefresh={zone.load} />
        </span>
      </div>
      <ZoneRows zone={zone} columns={5} label={title.toLowerCase()} empty={false} emptyList={null}>
        <Show when={zone.data()} keyed>
          {(data) => (
            <div class="clicks">
              <For each={method(data)}>{(note) => <InlineNotification kind="info" lowContrast hideCloseButton title={`Method changed on ${utcDay(note.at)}`} subtitle={note.text} />}</For>
              <Show when={data.usage}>
                {(usage) => <>
                  <Show when={props.id === 'acquisition'}>
                    <Zone title={data.window.grain === 'hour' ? 'Visits by hour' : 'Visits by day'} description="Visitors who accepted audience measurement, a part of all visitors. Times in UTC. Too few visits: the column is left empty.">
                      <Columns bars={visitBars(usage().current.series, data.window).map((bar) => ({ ...bar, clicks: 0 }))} />
                    </Zone>
                  </Show>
                  <Show when={TABLES[props.id].some((table) => table.report === 'source' || table.report === 'plan')}><Path usage={usage()} compare={props.compare()} /></Show>
                  <For each={TABLES[props.id]}>{(table) => <Counted table={table} usage={usage()} compare={props.compare()} />}</For>
                </>}
              </Show>
              <Show when={data.business}>{(business) => <>
                <Show when={props.id === 'sales'}><Sales business={business()} compare={props.compare()} /></Show>
                <Show when={props.id === 'upgrades'}><Upgrades business={business()} compare={props.compare()} /></Show>
                <Show when={props.id === 'quality'}><Refunds business={business()} /><Kept business={business()} /></Show>
              </>}</Show>
              <Show when={data.migrations}>{(migrations) => <Migrations migrations={migrations()} compare={props.compare()} />}</Show>
              <Show when={data.capacity}>{(capacity) => <Servers capacity={capacity()} />}</Show>
              <Show when={data.section === 'privacy'}><Privacy health={data.health} jobs={data.jobs ?? []} /></Show>
            </div>
          )}
        </Show>
      </ZoneRows>
    </div>
  );
}

const DAY = 86_400_000;
const dayText = (at: number) => new Date(at).toISOString().slice(0, 10);

export function UsagePanel(props: { onError: (message: string) => void }) {
  const [range, setRange] = createSignal('7d');
  const [days, setDays] = createSignal<{ fromDay: string; toDay: string } | null>(null);
  const [from, setFrom] = createSignal(dayText(Date.now() - 14 * DAY));
  const [to, setTo] = createSignal(dayText(Date.now() - DAY));
  const [surface, setSurface] = createSignal('');
  const [compare, setCompare] = createSignal(true);

  const valid = () => Boolean(from() && to()) && from() <= to() && from() <= dayText(Date.now()) && (Date.parse(to()) - Date.parse(from())) / DAY < 396;
  // Custom days are asked for with Apply; until then the figures of the period before stay.
  const [asked, setAsked] = createSignal('7d');
  const choose = (next: string) => { setRange(next); if (next !== 'custom') setAsked(next); };
  const apply = () => { if (!valid()) return; setDays({ fromDay: from(), toDay: to() }); setAsked('custom'); };
  const question = () => ({ range: asked(), ...(asked() === 'custom' ? days() : {}), ...(surface() ? { surface: surface() } : {}) });

  return (
    <div class="clicks">
      <div class="clicks-bar">
        <Select id="usage-range" size="sm" labelText="Period" hideLabel value={range()} options={RANGES} onChange={(event) => choose(event.currentTarget.value)} />
        <Show when={range() === 'custom'}>
          <span class="list-period">
            <TextInput id="usage-from" size="sm" type="date" labelText="First day (UTC)" hideLabel title="First day (UTC)" value={from()} max={dayText(Date.now())} onInput={(event) => setFrom(event.currentTarget.value)} />
            <TextInput id="usage-to" size="sm" type="date" labelText="Last day (UTC)" hideLabel title="Last day (UTC)" value={to()} max={dayText(Date.now())} onInput={(event) => setTo(event.currentTarget.value)} />
            <Button size="sm" kind="tertiary" disabled={!valid()} onClick={apply}>Apply</Button>
          </span>
        </Show>
        <Select id="usage-surface" size="sm" labelText="Part of KmerHosting" hideLabel value={surface()} options={[{ value: '', text: 'All parts' }, ...Object.entries(SURFACES).map(([value, text]) => ({ value, text }))]} onChange={(event) => setSurface(event.currentTarget.value)} />
        <Checkbox id="usage-compare" labelText="Compare with the period before" checked={compare()} onChange={setCompare} />
      </div>
      <p class="admin-muted">Visits are those of people who accepted audience measurement, rounded to the nearest 5; groups under 10 visits are hidden. Payments, services and requests are complete.</p>
      <Tabs label="Usage" titles={SECTIONS.map((section) => section.title)}>
        <For each={SECTIONS}>{(section) => <TabPanel><Section id={section.id} question={question} compare={compare} onError={props.onError} /></TabPanel>}</For>
      </Tabs>
    </div>
  );
}
