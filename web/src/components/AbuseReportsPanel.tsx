import { batch, createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { Button, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea } from '@/carbon';
import { categoryLabel, defang, kindLabel, reportOwners, reportTone, REPORT_STATUS_LABELS, type AbuseReport, type AbuseReportDetail, type ReportStatus } from '@/lib/abuse-reports';
import { dataToolsRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { ANY_TIME, createPeriod } from '@/lib/period';
import { StatusDot } from './StatusDot';
import { createListFilter, createZone, EmptyList, ListBar, Pager, ZoneRows } from './ListBar';
import { utcDateTime } from '@/lib/utc';

// Abuse reports sent with the form of kmerhosting.com. A decision only changes the report: nothing
// is suspended and nobody gets an email. Loaded once when the page opens, then with Refresh.

type Page = { reports: AbuseReport[]; total: number; page: number; pageSize: number; newCount: number };
const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);
const dateTime = (value: string) => utcDateTime(value);

export function AbuseReportsPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void; onOpenCustomer: (userId: string) => void; onNewCount: (count: number) => void }) {
  const [status, setStatus] = createSignal('open');
  const [page, setPage] = createSignal(1);
  const [busy, setBusy] = createSignal(false);
  const [detail, setDetail] = createSignal<AbuseReportDetail | null>(null);
  let changed = false;

  // Open reports of any date first, so that none is forgotten because of the period.
  const period = createPeriod('abuse-reports', { start: ANY_TIME });
  const zone = createZone({
    read: () => dataToolsRequest<Page>('admin_abuse_reports', { status: status(), page: page(), ...period.range() }),
    when: () => `${status()} ${page()} ${period.value()}`, onError: props.onError, message: 'Unable to load the abuse reports.',
  });
  const data = zone.data;
  const load = zone.load;
  createEffect(on(data, (next) => { if (next) props.onNewCount(next.newCount); }));
  createEffect(on(period.value, () => setPage(1), { defer: true }));
  const pages = createMemo(() => Math.max(1, Math.ceil((data()?.total || 0) / (data()?.pageSize || 50))));
  const list = createListFilter(() => data()?.reports ?? [], {
    text: (r) => [r.reference, categoryLabel(r.category), ...r.targets, ...reportOwners(r.matches).map((o) => o.email)].join(' '),
    facets: [
      { id: 'category', all: 'All categories', value: (r) => r.category, text: categoryLabel },
      { id: 'match', all: 'Matched or not', value: (r) => (r.matches.length ? 'yes' : 'no'), text: (value) => (value === 'yes' ? 'One of our services' : 'No match') },
    ],
  });

  const open = async (id: string) => {
    setBusy(true);
    try {
      setDetail((await dataToolsRequest<{ report: AbuseReportDetail }>('admin_abuse_report', { id })).report);
    } catch (error) { props.onError(errorText(error, 'Unable to load the report.')); } finally { setBusy(false); }
  };
  const back = () => {
    setDetail(null);
    if (changed) { changed = false; void load(); }
  };

  return (
        <Show when={detail()} keyed fallback={
          <>
            <ListBar id="reports" part="admin_abuse_reports" label="abuse reports" period={period} list={list} search="Reference, address or customer" onRefresh={load}>
              <Select id="report-status" labelText="Status" hideLabel size="sm" value={status()} options={[{ value: 'open', text: 'Open (new and in progress)' }, { value: '', text: 'All statuses' }, ...Object.entries(REPORT_STATUS_LABELS).map(([value, text]) => ({ value, text }))]} onChange={(event) => { const next = event.currentTarget.value; batch(() => { setStatus(next); setPage(1); }); }} />
            </ListBar>
            <ZoneRows zone={zone} columns={6} label="abuse reports" empty={!list.rows().length} emptyList={<EmptyList label={status() === 'open' ? 'open reports' : 'reports'} good period={period} list={list} />}>
              <TableContainer>
                <Table aria-label="Abuse reports">
                  <TableHead>
                    <TableRow><TableHeader>Report</TableHeader><TableHeader>Reported addresses</TableHeader><TableHeader>Service and customer</TableHeader><TableHeader>Status</TableHeader><TableHeader>Received</TableHeader><TableHeader /></TableRow>
                  </TableHead>
                  <TableBody>
                    <For each={list.rows()}>
                      {(r) => (
                        <TableRow class={r.status === 'new' ? 'abuse-row--unread' : undefined}>
                          <TableCell><strong>{categoryLabel(r.category)}</strong><span class="table-secondary">{r.reference}</span></TableCell>
                          <TableCell><span class="report-address">{defang(r.targets[0])}</span><Show when={r.targets.length > 1}><span class="table-secondary">and {r.targets.length - 1} more</span></Show></TableCell>
                          <TableCell>
                            <Show when={r.matches.length} fallback="No match">
                              {[...new Set(r.matches.map((m) => kindLabel(m.kind)))].join(', ')}
                              <span class="table-secondary">{reportOwners(r.matches).map((o) => o.email).join(', ') || 'Our server, customer not known'}</span>
                            </Show>
                          </TableCell>
                          <TableCell><StatusDot status={REPORT_STATUS_LABELS[r.status]} tone={reportTone(r.status)} /></TableCell>
                          <TableCell>{dateTime(r.created_at)}</TableCell>
                          <TableCell><Button kind="ghost" size="sm" disabled={busy()} onClick={() => void open(r.id)}>Open</Button></TableCell>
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
          {(report) => (
            <ReportDetail report={report} onBack={back} onError={props.onError} onOpenCustomer={props.onOpenCustomer}
              onSaved={(next, newCount, message) => { changed = true; setDetail(next); props.onNewCount(newCount); props.onNotice(message); }} />
          )}
        </Show>
  );
}

function ReportDetail(props: { report: AbuseReportDetail; onBack: () => void; onError: (m: string) => void; onOpenCustomer: (userId: string) => void; onSaved: (report: AbuseReportDetail, newCount: number, message: string) => void }) {
  const canWrite = useCanWrite();
  const r = () => props.report;
  const [note, setNote] = createSignal(props.report.note || '');
  const [busy, setBusy] = createSignal(false);
  const owners = () => reportOwners(r().matches);
  const save = async (status: ReportStatus) => {
    setBusy(true);
    try {
      const result = await dataToolsRequest<{ report: AbuseReportDetail; newCount: number }>('admin_abuse_report_update', { id: r().id, status, note: note() });
      props.onSaved(result.report, result.newCount, status === r().status ? 'Note saved.' : `Report ${r().reference}: ${REPORT_STATUS_LABELS[status].toLowerCase()}.`);
    } catch (error) { props.onError(errorText(error, 'Unable to update the report.')); } finally { setBusy(false); }
  };
  return (
    <div class="abuse-detail">
      <div><Button kind="ghost" size="sm" onClick={props.onBack}>Back to reports</Button></div>
      <section class="report-panel">
        <h3>{categoryLabel(r().category)}</h3>
        <div class="abuse-detail__meta">
          <StatusDot status={REPORT_STATUS_LABELS[r().status]} tone={reportTone(r().status)} />
          <span class="table-secondary">{r().reference} · received {dateTime(r().created_at)}</span>
          <Show when={r().handled_at}><span class="table-secondary">Last change {dateTime(String(r().handled_at))}{r().handledByEmail ? ` by ${r().handledByEmail}` : ''}</span></Show>
        </div>
        <dl class="report-fields">
          <dt>Reported addresses</dt>
          <dd><ul><For each={r().targets}>{(target) => <li class="report-address">{defang(target)}</li>}</For></ul></dd>
          <dt>Description</dt>
          <dd class="report-text">{r().description || 'None'}</dd>
          <dt>Reported by</dt>
          <dd>{[r().reporter_name, r().reporter_email].filter(Boolean).join(', ')}</dd>
        </dl>
      </section>

      <section class="report-panel">
        <h3>Service and customer</h3>
        <Show when={r().matches.length} fallback={<p>No service of ours was recognised. Check the addresses by hand.</p>}>
          <p class="table-secondary">Found by comparing names and IP addresses. Check before acting. Suspending is done on the customer page.</p>
          <dl class="report-fields">
            <For each={r().matches}>{(m) => <><dt>{kindLabel(m.kind)}</dt><dd><span class="report-address">{defang(m.matched)}</span><span class="table-secondary">{m.ownerEmail || 'Customer not known'}</span></dd></>}</For>
          </dl>
          <div class="lxc-tools__buttons">
            <For each={owners()}>{(owner) => <Button kind="tertiary" size="sm" onClick={() => props.onOpenCustomer(owner.userId)}>Open customer {owner.email}</Button>}</For>
          </div>
        </Show>
      </section>

      <section class="report-panel">
        <h3>Decision</h3>
        <TextArea id="report-note" labelText="Note (only visible here)" rows={3} maxCount={2000} enableCounter disabled={!canWrite()} value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
        <div class="lxc-tools__buttons">
          <Show when={r().status !== 'in_progress'}><Button size="sm" kind={r().status === 'new' ? 'primary' : 'tertiary'} disabled={!canWrite() || busy()} onClick={() => void save('in_progress')}>{r().status === 'new' ? 'Start' : 'Start again'}</Button></Show>
          <Show when={r().status !== 'resolved'}><Button size="sm" kind={r().status === 'in_progress' ? 'primary' : 'tertiary'} disabled={!canWrite() || busy()} onClick={() => void save('resolved')}>Resolve</Button></Show>
          <Show when={r().status !== 'dismissed'}><Button size="sm" kind="tertiary" disabled={!canWrite() || busy()} onClick={() => void save('dismissed')}>Dismiss</Button></Show>
          <Show when={note().trim() !== (r().note || '')}><Button size="sm" kind="ghost" disabled={!canWrite() || busy()} onClick={() => void save(r().status)}>Save note</Button></Show>
        </div>
        <p class="table-secondary">A decision only changes this report. No service is suspended and no email is sent.</p>
      </section>
    </div>
  );
}
