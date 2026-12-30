import { createMemo, createSignal, For, onMount, Show, type JSX } from 'solid-js';
import {
  Button, Checkbox, Close, DocumentPdf, DocumentSigned, Download, FileUploaderDropContainer, FileUploaderItem, InlineNotification, Modal,
  NumberInput, Pen, RadioButton, RadioButtonGroup, Select, Send, TabPanel, Tabs, Table, TableBody, TableCell, TableContainer, TableHead,
  TableHeader, TableRow, TextArea, TextInput, View,
} from '@/carbon';
import { partnerProgramRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { downloadCsv } from '@/lib/csv';
import { useConfirm } from './ConfirmDialog';
import { PartnerTiersTab } from './PartnerTiersTab';
import { ResellerOrdersTab } from './ResellerOrdersTab';
import { StatusDot } from './StatusDot';
import { TableSkeleton } from './Skeletons';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { State } from './StatusDot';

// Partner program (dash repo: 20261126150000_partner_program.sql + partner-program function).
// Applications from kmerhosting.com/partners/apply -> agreement (template or uploaded PDF) ->
// online signature by the partner -> countersignature here -> official partner.

type Application = {
  id: string; reference: string; first_name: string; last_name: string; job_title: string; email: string; phone: string;
  company_name: string; company_website: string | null; country: string; core_business: string; products?: string[] | null; partnership_model?: string | null;
  annual_revenue: string | null; employees: string; services: string[]; services_other: string | null;
  expected_clients: string | null; message: string | null; locale: string; free_email: boolean; status: string;
  notes: string | null; reviewed_at: string | null; created_at: string;
  decision_email_status?: 'sent' | 'failed' | 'skipped' | null; decision_email_at?: string | null;
};
type Agreement = {
  id: string; reference: string; application_id: string; status: string; source: 'template' | 'upload';
  partnership_model?: string | null; tier?: string | null; terms: { benefitPercent?: number; benefitType?: string; startDate?: string; termMonths?: number };
  signer_name: string; signer_title: string | null; signer_email: string; page_count: number; expires_at: string | null;
  sent_at: string | null; viewed_at: string | null; signed_at: string | null; signed_name: string | null; signature_kind: string | null;
  signed_ip: string | null; countersigned_name: string | null; countersigned_at: string | null; voided_at: string | null;
  void_reason: string | null; created_at: string;
};
type Partner = {
  id: string; application_id: string; agreement_id: string; company_name: string; contact_name: string; contact_email: string;
  country: string; status: string; user_id: string | null; partner_since: string;
  // Reseller state; the function may return camelCase or the column names.
  activatedAt?: string | null; activated_at?: string | null;
  currentTier?: string | null; current_tier?: string | null;
  currentPercent?: number | string | null; current_percent?: number | string | null;
  mrrUsd?: number | null; tier_mrr_micros?: number | string | null;
};
type Overview = {
  applications: Application[]; agreements: Agreement[]; partners: Partner[];
};

const LABELS: Record<string, Record<string, string>> = {
  core_business: { agency: 'Web agency / design studio', software: 'Software or SaaS', it_services: 'IT / managed services', reseller: 'Hosting or domain reseller', telecom: 'Telecom / ISP', freelancer: 'Freelancer / consultant', education: 'Training / education', other: 'Other' },
  products: { da: 'Reseller Hosting DirectAdmin', vps: 'Reseller VPS Server' },
  partnership_model: { referral: 'Referral', reseller: 'Reseller (own brand)', agency: 'Agency / managed', technology: 'Technology / integration', unsure: 'Not sure yet' },
  annual_revenue: { under_10k: 'Under $10k', '10k_50k': '$10k to $50k', '50k_250k': '$50k to $250k', '250k_1m': '$250k to $1M', over_1m: 'Over $1M', undisclosed: 'Prefer not to say' },
  employees: { '1': 'Just me', '2_10': '2 to 10', '11_50': '11 to 50', '51_200': '51 to 200', '200_plus': 'More than 200' },
  services: { websites: 'Websites', hosting: 'Hosting', domains: 'Domains', email: 'Email', cloud: 'Cloud / VPS', software: 'Software development', it_support: 'IT support', marketing: 'Digital marketing', other: 'Other' },
  expected_clients: { '1_5': '1 to 5', '6_20': '6 to 20', '21_50': '21 to 50', '50_plus': 'More than 50', unknown: 'Not sure yet' },
};
const label = (group: string, key: string | null | undefined) => (key ? LABELS[group]?.[key] || key : '—');
// Products asked for in the application; the one historical row only has the old partnership model.
const applicationProducts = (application: Application) => (application.products?.length
  ? application.products.map((item) => label('products', item)).join(', ')
  : label('partnership_model', application.partnership_model));
const partnerActivatedAt = (partner: Partner) => partner.activatedAt ?? partner.activated_at ?? null;
const partnerTier = (partner: Partner) => partner.currentTier ?? partner.current_tier ?? null;
const partnerPercent = (partner: Partner) => Number(partner.currentPercent ?? partner.current_percent ?? 0);
const partnerMrr = (partner: Partner) => (partner.mrrUsd ?? Number(partner.tier_mrr_micros || 0) / 1_000_000);
const usd = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

const STATUS_TAG: Record<string, 'blue' | 'green' | 'red' | 'gray' | 'purple' | 'teal' | 'magenta' | 'cyan' | 'warm-gray'> = {
  new: 'blue', reviewing: 'purple', approved: 'teal', rejected: 'red', withdrawn: 'gray',
  draft: 'gray', sent: 'blue', viewed: 'cyan', signed: 'purple', countersigned: 'green', expired: 'warm-gray', voided: 'red',
  active: 'green', suspended: 'magenta', ended: 'gray',
};
const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);

function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(new Date(value));
}

function readAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

type AgreementForm = {
  source: 'template' | 'upload'; startDate: string; termMonths: number;
  signerName: string; signerTitle: string; signerEmail: string; extraClauses: string; file: File | null;
};

const APPLICATION_FILTERS = [
  { value: 'open', text: 'Open (new, reviewing, approved)' },
  { value: 'new', text: 'New' },
  { value: 'rejected', text: 'Rejected' },
  { value: 'withdrawn', text: 'Withdrawn' },
  { value: 'all', text: 'All statuses' },
];

const progress = (agreement: Agreement) => (agreement.countersigned_at ? `Countersigned ${formatDate(agreement.countersigned_at)} by ${agreement.countersigned_name}`
  : agreement.signed_at ? `Signed ${formatDate(agreement.signed_at, true)} (${agreement.signature_kind})`
  : agreement.voided_at ? `Voided ${formatDate(agreement.voided_at)}`
  : agreement.viewed_at ? `Opened ${formatDate(agreement.viewed_at, true)}`
  : agreement.sent_at ? `Sent ${formatDate(agreement.sent_at)}, link until ${formatDate(agreement.expires_at)}`
  : `Prepared ${formatDate(agreement.created_at)}`);

export function PartnersPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const confirm = useConfirm();
  const canWrite = useCanWrite();
  const [data, setData] = createSignal<Overview | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [busy, setBusy] = createSignal('');
  const [statusFilter, setStatusFilter] = createSignal('open');
  const [viewing, setViewing] = createSignal<Application | null>(null);
  const [notes, setNotes] = createSignal('');
  const [rejecting, setRejecting] = createSignal<Application | null>(null);
  const [rejectReason, setRejectReason] = createSignal('');
  const [rejectNotify, setRejectNotify] = createSignal(true);
  const [preparing, setPreparing] = createSignal<Application | null>(null);
  const [form, setForm] = createSignal<AgreementForm | null>(null);
  const [draft, setDraft] = createSignal<{ agreement: Agreement; pdfUrl: string } | null>(null);
  const [formError, setFormError] = createSignal('');

  // `loading` only covers the first load; a refresh keeps the current tables on screen.
  const load = async () => {
    try {
      setData(await partnerProgramRequest<Overview>('admin_overview'));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to load the partner program.');
    } finally {
      setLoading(false);
    }
  };

  onMount(() => { void load(); });

  const applicationsById = createMemo(() => new Map((data()?.applications || []).map((item) => [item.id, item])));
  const agreementsByApplication = createMemo(() => {
    const map = new Map<string, Agreement>();
    for (const agreement of data()?.agreements || []) if (!map.has(agreement.application_id)) map.set(agreement.application_id, agreement);
    return map;
  });
  const PART = 'partner-program:admin_overview';
  const applicationList = createListFilter(() => (data()?.applications || []).filter((item) => (
    statusFilter() === 'all' ? true : statusFilter() === 'open' ? ['new', 'reviewing', 'approved'].includes(item.status) : item.status === statusFilter()
  )), {
    text: (item) => [item.reference, item.company_name, item.first_name, item.last_name, item.email, item.country].join(' '),
    facets: [
      { id: 'country', all: 'All countries', value: (item) => item.country, text: (value) => value },
      { id: 'business', all: 'All businesses', value: (item) => item.core_business, text: (value) => label('core_business', value) },
    ],
  });
  const applications = applicationList.rows;
  const agreementList = createListFilter(() => data()?.agreements || [], {
    text: (item) => [item.reference, applicationsById().get(item.application_id)?.company_name, item.signer_name, item.signer_email].filter(Boolean).join(' '),
    facets: [{ id: 'state', all: 'All statuses', value: (item) => item.status, text: statusLabel }, { id: 'source', all: 'All sources', value: (item) => item.source, text: (value) => (value === 'upload' ? 'Uploaded PDF' : 'From template') }],
  });
  const partnerList = createListFilter(() => data()?.partners || [], {
    text: (item) => [item.company_name, item.contact_name, item.contact_email, item.country].join(' '),
    facets: [
      { id: 'state', all: 'All statuses', value: (item) => item.status, text: statusLabel },
      { id: 'tier', all: 'All tiers', value: (item) => partnerTier(item) || 'none', text: (value) => (value === 'none' ? 'No tier' : statusLabel(value)) },
    ],
  });
  const newCount = () => (data()?.applications || []).filter((item) => item.status === 'new').length;
  const awaitingCountersign = () => (data()?.agreements || []).filter((item) => item.status === 'signed').length;
  const activePartners = () => (data()?.partners || []).filter((item) => item.status === 'active').length;

  const run = async <T,>(key: string, action: () => Promise<T>, done: string) => {
    setBusy(key);
    try {
      const result = await action();
      props.onNotice(done);
      await load();
      return result;
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to complete this action.');
      return null;
    } finally {
      setBusy('');
    }
  };

  const openFile = async (agreement: Agreement, which: 'latest' | 'original' | 'signed' = 'latest') => {
    // Open the tab first (popup blockers), then point it at the short-lived link.
    const tab = window.open('', '_blank');
    try {
      const { url } = await partnerProgramRequest<{ url: string }>('admin_agreement_file', { id: agreement.id, which });
      if (tab) tab.location.href = url; else window.location.assign(url);
    } catch (error) {
      tab?.close();
      props.onError(error instanceof Error ? error.message : 'The agreement file is unavailable.');
    }
  };

  const startAgreement = (application: Application) => {
    setViewing(null);
    setDraft(null);
    setFormError('');
    setPreparing(application);
    setForm({
      source: 'template',
      startDate: new Date().toISOString().slice(0, 10),
      termMonths: 12,
      signerName: `${application.first_name} ${application.last_name}`,
      signerTitle: application.job_title,
      signerEmail: application.email,
      extraClauses: '',
      file: null,
    });
  };

  const createAgreement = async () => {
    const application = preparing();
    const current = form();
    if (!application || !current) return;
    setFormError('');
    if (current.source === 'upload' && !current.file) return setFormError('Choose the PDF to send.');
    setBusy('create');
    try {
      const result = await partnerProgramRequest<{ agreement: Agreement; pdfUrl: string }>('admin_agreement_create', {
        applicationId: application.id,
        startDate: current.startDate,
        termMonths: current.termMonths,
        signerName: current.signerName,
        signerTitle: current.signerTitle,
        signerEmail: current.signerEmail,
        extraClauses: current.extraClauses,
        ...(current.source === 'upload' && current.file ? { pdfBase64: await readAsBase64(current.file) } : {}),
      });
      setDraft(result);
      await load();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The agreement could not be prepared.');
    } finally {
      setBusy('');
    }
  };

  const sendAgreement = async (agreement: Agreement, again = false) => {
    const confirmed = await confirm({
      title: again ? `Send a new signing link for ${agreement.reference}?` : `Send ${agreement.reference} for signature?`,
      body: <p>{agreement.signer_name} ({agreement.signer_email}) receives a personal signing link, valid 14 days.{again ? ' The previous link stops working.' : ''}</p>,
      confirmLabel: again ? 'Send new link' : 'Send for signature',
    });
    if (!confirmed) return;
    const result = await run(`send:${agreement.id}`, () => partnerProgramRequest<{ emailSent: boolean }>('admin_agreement_send', { id: agreement.id }), `Signing link sent to ${agreement.signer_email}.`);
    if (result && !result.emailSent) props.onError('The agreement is ready but the email could not be sent. Check email delivery and send it again.');
    setPreparing(null);
    setDraft(null);
  };

  const voidAgreement = async (agreement: Agreement) => {
    const confirmed = await confirm({
      title: `Void ${agreement.reference}?`,
      body: <p>The signing link stops working and this agreement can no longer be signed. You can then prepare a new one.</p>,
      confirmLabel: 'Void agreement',
      danger: true,
    });
    if (confirmed) await run(`void:${agreement.id}`, () => partnerProgramRequest('admin_agreement_void', { id: agreement.id }), `${agreement.reference} voided.`);
  };

  const countersign = async (agreement: Agreement) => {
    const application = applicationsById().get(agreement.application_id);
    const confirmed = await confirm({
      title: `Countersign ${agreement.reference}?`,
      body: <><p>{agreement.signed_name} signed for {application?.company_name} on {formatDate(agreement.signed_at, true)}.</p><p>Your name and the date are added to the KmerHosting signature block. The partner becomes approved and receives the final agreement with a welcome email. The reseller account is activated by the partner from the Dashboard, with $50 of available balance.</p></>,
      acknowledge: 'I have checked the signed agreement and I am authorized to sign it for KmerHosting.',
      confirmLabel: 'Countersign',
    });
    if (confirmed) await run(`counter:${agreement.id}`, () => partnerProgramRequest('admin_agreement_countersign', { id: agreement.id }), `${application?.company_name || 'The partner'} is now an approved partner.`);
  };

  const setApplicationStatus = (application: Application, status: string, done: string) => run(`app:${application.id}`, () => partnerProgramRequest('admin_application_update', { id: application.id, status }), done);

  const rejectApplication = async (application: Application) => {
    setBusy(`app:${application.id}`);
    try {
      const { emailSent } = await partnerProgramRequest<{ emailSent?: boolean | null }>('admin_application_update', { id: application.id, status: 'rejected', notifyApplicant: rejectNotify(), reason: rejectReason() });
      if (emailSent === false) props.onError(`${application.company_name} rejected, but the email to ${application.email} could not be sent.`);
      else props.onNotice(`${application.company_name} rejected.${emailSent ? ` Email sent to ${application.email}.` : ''}`);
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to complete this action.');
    } finally {
      setBusy('');
    }
  };

  const setPartnerStatus = async (partner: Partner, status: 'active' | 'suspended' | 'ended') => {
    const confirmed = await confirm({
      title: status === 'active' ? `Reactivate ${partner.company_name}?` : status === 'suspended' ? `Suspend ${partner.company_name}?` : `End the partnership with ${partner.company_name}?`,
      body: <p>{status === 'ended' ? 'The partner keeps the signed agreement on file. Ending is recorded with today\'s date.' : 'You can change this again later.'}</p>,
      confirmLabel: status === 'active' ? 'Reactivate' : status === 'suspended' ? 'Suspend' : 'End partnership',
      danger: status !== 'active',
    });
    if (confirmed) await run(`partner:${partner.id}`, () => partnerProgramRequest('admin_partner_update', { id: partner.id, status }), `${partner.company_name} updated.`);
  };

  const exportApplications = () => downloadCsv('partner-applications', ['Reference', 'Received', 'Company', 'Contact', 'Email', 'Country', 'Products', 'Status'],
    applications().map((item) => [item.reference, item.created_at, item.company_name, `${item.first_name} ${item.last_name}`, item.email, item.country, applicationProducts(item), item.status]));
  const exportPartners = () => downloadCsv('partners', ['Company', 'Contact', 'Email', 'Country', 'Status', 'Since', 'Activated', 'Tier', 'Discount percent', 'MRR USD'],
    partnerList.rows().map((item) => [item.company_name, item.contact_name, item.contact_email, item.country, item.status, item.partner_since, partnerActivatedAt(item) || '', partnerTier(item) || '', partnerPercent(item), partnerMrr(item)]));

  const agreementActions = (agreement: Agreement): JSX.Element => (
    <div class="admin-offers__actions">
      <Button kind="ghost" size="sm" renderIcon={DocumentPdf} onClick={() => void openFile(agreement)}>PDF</Button>
      <Show when={canWrite() && ['draft', 'sent', 'viewed', 'expired'].includes(agreement.status)}>
        <Button kind="ghost" size="sm" renderIcon={Send} disabled={busy() === `send:${agreement.id}`} onClick={() => void sendAgreement(agreement, agreement.status !== 'draft')}>{agreement.status === 'draft' ? 'Send' : 'Resend'}</Button>
      </Show>
      <Show when={canWrite() && agreement.status === 'signed'}>
        <Button size="sm" renderIcon={Pen} disabled={busy() === `counter:${agreement.id}`} onClick={() => void countersign(agreement)}>{busy() === `counter:${agreement.id}` ? 'Countersigning…' : 'Countersign'}</Button>
      </Show>
      <Show when={canWrite() && !['countersigned', 'voided'].includes(agreement.status)}>
        <Button kind="ghost" size="sm" renderIcon={Close} disabled={busy() === `void:${agreement.id}`} onClick={() => void voidAgreement(agreement)}>Void</Button>
      </Show>
    </div>
  );

  // The application in the details modal can be prepared into an agreement (no agreement yet, still open).
  const canPrepare = (application: Application | null) => Boolean(canWrite() && application && !agreementsByApplication().get(application.id) && !['rejected', 'withdrawn'].includes(application.status));

  const tabTitles = () => [
    `Applications${newCount() ? ` (${newCount()} new)` : ''}`,
    `Agreements${awaitingCountersign() ? ` (${awaitingCountersign()} to countersign)` : ''}`,
    `Partners (${activePartners()})`,
    'Reseller orders',
    'Discount tiers',
  ];

  return (
    <Show when={data()} fallback={<Show when={loading()}><TableSkeleton columns={6} label="Loading the partner program" /></Show>}>
      {(overview) => (
        <div class="admin-offers admin-partners">
          <Show when={awaitingCountersign()}>
            <InlineNotification kind="info" lowContrast hideCloseButton role="status" title={`${awaitingCountersign()} agreement${awaitingCountersign() === 1 ? '' : 's'} signed by the partner and waiting for your countersignature.`} />
          </Show>
          <Tabs label="Partner program" titles={tabTitles()} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
            <TabPanel>
              <div class="admin-offers__toolbar">
                <p>Applications from kmerhosting.com/partners/apply. Open one to review it, then prepare the agreement or reject it.</p>
              </div>
              <ListBar id="partner-applications" part={PART} label="applications" list={applicationList} search="Company, contact or email" onRefresh={load}
                tools={<Button kind="ghost" size="sm" renderIcon={Download} disabled={!applications().length} onClick={() => exportApplications()}>Export CSV</Button>}>
                <Select id="partner-status-filter" size="sm" labelText="Status" hideLabel value={statusFilter()} options={APPLICATION_FILTERS} onChange={(event) => setStatusFilter(event.currentTarget.value)} />
              </ListBar>
              <Show when={applications().length} fallback={<EmptyList label="applications" list={applicationList} />}>
                <TableContainer class="admin-table-container">
                  <Table size="lg" aria-label="Partner applications">
                    <TableHead><TableRow><TableHeader>Received</TableHeader><TableHeader>Company</TableHeader><TableHeader>Contact</TableHeader><TableHeader>Products</TableHeader><TableHeader>Status</TableHeader><TableHeader>Agreement</TableHeader><TableHeader /></TableRow></TableHead>
                    <TableBody>
                      <For each={applications()}>
                        {(application) => {
                          const agreement = () => agreementsByApplication().get(application.id);
                          return (
                            <TableRow>
                              <TableCell>{formatDate(application.created_at)}<br /><small>{application.reference}</small></TableCell>
                              <TableCell><strong>{application.company_name}</strong><br /><small>{application.country}, {label('core_business', application.core_business)}</small></TableCell>
                              <TableCell>{application.first_name} {application.last_name}<br /><small>{application.email}{application.free_email ? ' (free email)' : ''}</small></TableCell>
                              <TableCell>{applicationProducts(application)}</TableCell>
                              <TableCell><State type={STATUS_TAG[application.status] || 'gray'}>{statusLabel(application.status)}</State></TableCell>
                              <TableCell><Show when={agreement()} fallback="—">{(current) => <State type={STATUS_TAG[current().status] || 'gray'}>{statusLabel(current().status)}</State>}</Show></TableCell>
                              <TableCell><Button kind="ghost" size="sm" renderIcon={View} onClick={() => { setViewing(application); setNotes(application.notes || ''); }}>Open</Button></TableCell>
                            </TableRow>
                          );
                        }}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Show>
            </TabPanel>

            <TabPanel>
              <ListBar id="partner-agreements" part={PART} label="agreements" list={agreementList} search="Reference, partner or signer" onRefresh={load} />
              <Show when={agreementList.rows().length} fallback={<EmptyList label="agreements" list={agreementList} />}>
                <TableContainer class="admin-table-container">
                  <Table size="lg" aria-label="Partner agreements">
                    <TableHead><TableRow><TableHeader>Agreement</TableHeader><TableHeader>Partner</TableHeader><TableHeader>Term</TableHeader><TableHeader>Status</TableHeader><TableHeader>Progress</TableHeader><TableHeader /></TableRow></TableHead>
                    <TableBody>
                      <For each={agreementList.rows()}>
                        {(agreement) => {
                          const application = () => applicationsById().get(agreement.application_id);
                          return (
                            <TableRow>
                              <TableCell><strong>{agreement.reference}</strong><br /><small>{agreement.source === 'upload' ? 'Uploaded PDF' : 'From template'}, {agreement.page_count} page{agreement.page_count === 1 ? '' : 's'}</small></TableCell>
                              <TableCell>{application()?.company_name || '—'}<br /><small>{agreement.signer_name}, {agreement.signer_email}</small></TableCell>
                              <TableCell>{agreement.terms?.termMonths ? `${agreement.terms.termMonths} months` : '—'}<br /><small>{agreement.terms?.startDate ? `From ${formatDate(agreement.terms.startDate)}` : ''}</small></TableCell>
                              <TableCell><State type={STATUS_TAG[agreement.status] || 'gray'}>{statusLabel(agreement.status)}</State></TableCell>
                              <TableCell><small>{progress(agreement)}</small></TableCell>
                              <TableCell>{agreementActions(agreement)}</TableCell>
                            </TableRow>
                          );
                        }}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Show>
            </TabPanel>

            <TabPanel>
              <ListBar id="partner-list" part={PART} label="partners" list={partnerList} search="Company, contact or email" onRefresh={load}
                tools={<Button kind="ghost" size="sm" renderIcon={Download} disabled={!partnerList.rows().length} onClick={() => exportPartners()}>Export CSV</Button>} />
              <Show when={partnerList.rows().length} fallback={<EmptyList label="partners" list={partnerList} />}>
                <TableContainer class="admin-table-container">
                  <Table size="lg" aria-label="Official partners">
                    <TableHead><TableRow><TableHeader>Partner</TableHeader><TableHeader>Status</TableHeader><TableHeader>Activated</TableHeader><TableHeader>Tier</TableHeader><TableHeader>MRR</TableHeader><TableHeader>Account</TableHeader><TableHeader /></TableRow></TableHead>
                    <TableBody>
                      <For each={partnerList.rows()}>
                        {(partner) => {
                          const agreement = () => overview().agreements.find((item) => item.id === partner.agreement_id);
                          return (
                            <TableRow>
                              <TableCell><strong>{partner.company_name}</strong><br /><small>{partner.contact_name}, {partner.contact_email}</small></TableCell>
                              <TableCell><StatusDot status={partner.status} /><br /><small>Partner since {formatDate(partner.partner_since)}</small></TableCell>
                              <TableCell>{partnerActivatedAt(partner) ? formatDate(partnerActivatedAt(partner)) : 'Not activated'}</TableCell>
                              <TableCell><Show when={partnerTier(partner)} fallback="—">{(tier) => <>{statusLabel(tier())}<br /><small>{partnerPercent(partner)}% discount</small></>}</Show></TableCell>
                              <TableCell>{partner.status === 'active' ? usd(partnerMrr(partner)) : '—'}</TableCell>
                              <TableCell><Show when={partner.user_id} fallback={<small>No account with this email yet</small>}><State type="green">Linked</State></Show></TableCell>
                              <TableCell>
                                <div class="admin-offers__actions">
                                  <Show when={agreement()}>{(current) => <Button kind="ghost" size="sm" renderIcon={DocumentSigned} onClick={() => void openFile(current())}>Agreement</Button>}</Show>
                                  <Show when={canWrite() && ['approved', 'active'].includes(partner.status)}><Button kind="ghost" size="sm" disabled={busy() === `partner:${partner.id}`} onClick={() => void setPartnerStatus(partner, 'suspended')}>Suspend</Button></Show>
                                  <Show when={canWrite() && partner.status === 'suspended'}><Button kind="ghost" size="sm" disabled={busy() === `partner:${partner.id}`} onClick={() => void setPartnerStatus(partner, 'active')}>Reactivate</Button></Show>
                                  <Show when={canWrite() && partner.status !== 'ended'}><Button kind="ghost" size="sm" disabled={busy() === `partner:${partner.id}`} onClick={() => void setPartnerStatus(partner, 'ended')}>End</Button></Show>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        }}
                      </For>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Show>
            </TabPanel>

            <TabPanel>
              <ResellerOrdersTab onNotice={props.onNotice} onError={props.onError} />
            </TabPanel>

            <TabPanel>
              <PartnerTiersTab onNotice={props.onNotice} onError={props.onError} />
            </TabPanel>
          </Tabs>

          {/* Application details */}
          <Modal
            open={Boolean(viewing())}
            size="lg"
            modalHeading={viewing() ? viewing()!.company_name : ''}
            primaryButtonText={canPrepare(viewing()) ? 'Prepare agreement' : 'Close'}
            secondaryButtonText={canWrite() ? 'Save notes' : undefined}
            onRequestClose={() => setViewing(null)}
            onRequestSubmit={() => { const current = viewing(); if (current && canPrepare(current)) startAgreement(current); else setViewing(null); }}
            onSecondarySubmit={() => { const current = viewing(); if (canWrite() && current) void run(`app:${current.id}`, () => partnerProgramRequest('admin_application_update', { id: current.id, notes: notes() }), 'Notes saved.'); }}
          >
            <Show when={viewing()}>
              {(current) => (
                <div class="admin-partners__details">
                  <dl>
                    <div><dt>Application</dt><dd>{current().reference}</dd></div>
                    <div><dt>Received</dt><dd>{formatDate(current().created_at, true)}</dd></div>
                    <div><dt>Contact</dt><dd>{current().first_name} {current().last_name}, {current().job_title}</dd></div>
                    <div><dt>Email</dt><dd><a href={`mailto:${current().email}`}>{current().email}</a><Show when={current().free_email}><State type="warm-gray">Free email</State></Show></dd></div>
                    <div><dt>Phone</dt><dd><a href={`tel:${current().phone.replace(/[^+\d]/g, '')}`}>{current().phone}</a></dd></div>
                    <div><dt>Website</dt><dd><Show when={current().company_website} fallback="—">{(website) => <a href={website()} target="_blank" rel="noreferrer">{website()}</a>}</Show></dd></div>
                    <div><dt>Country</dt><dd>{current().country}</dd></div>
                    <div><dt>Core business</dt><dd>{label('core_business', current().core_business)}</dd></div>
                    <div><dt>Products</dt><dd>{applicationProducts(current())}</dd></div>
                    <div><dt>Employees</dt><dd>{label('employees', current().employees)}</dd></div>
                    <div><dt>Annual revenue</dt><dd>{label('annual_revenue', current().annual_revenue)}</dd></div>
                    <div><dt>Clients expected, year one</dt><dd>{label('expected_clients', current().expected_clients)}</dd></div>
                    <div class="admin-partners__wide"><dt>Services today</dt><dd>{current().services.map((item) => label('services', item)).join(', ')}{current().services_other ? ` (${current().services_other})` : ''}</dd></div>
                    <Show when={current().status === 'rejected' && current().decision_email_status}>
                      <div class="admin-partners__wide"><dt>Answer to the applicant</dt><dd>{current().decision_email_status === 'sent' ? `Email sent on ${formatDate(current().decision_email_at, true)}` : current().decision_email_status === 'failed' ? `Email failed on ${formatDate(current().decision_email_at, true)}` : 'No email requested'}</dd></div>
                    </Show>
                    <Show when={current().message}><div class="admin-partners__wide"><dt>Message</dt><dd class="admin-partners__message">{current().message}</dd></div></Show>
                  </dl>
                  <TextArea id="partner-notes" labelText="Internal notes" rows={3} value={notes()} onInput={(event) => setNotes(event.currentTarget.value)} maxLength={4000} readOnly={!canWrite()} />
                  <div class="admin-offers__actions">
                    <State type={STATUS_TAG[current().status] || 'gray'}>{statusLabel(current().status)}</State>
                    <Show when={canWrite() && current().status === 'new'}>
                      <Button kind="ghost" size="sm" onClick={() => { const target = current(); void setApplicationStatus(target, 'reviewing', 'Marked as reviewing.'); setViewing({ ...target, status: 'reviewing' }); }}>Mark as reviewing</Button>
                    </Show>
                    <Show when={canWrite() && !['rejected', 'withdrawn'].includes(current().status) && !agreementsByApplication().get(current().id)}>
                      <Button kind="danger--ghost" size="sm" onClick={() => { setRejecting(current()); setRejectReason(''); setRejectNotify(true); setViewing(null); }}>Reject</Button>
                    </Show>
                    <Show when={canWrite() && ['rejected', 'withdrawn'].includes(current().status)}>
                      <Button kind="ghost" size="sm" onClick={() => { const target = current(); void setApplicationStatus(target, 'reviewing', 'Application reopened.'); setViewing({ ...target, status: 'reviewing' }); }}>Reopen</Button>
                    </Show>
                  </div>
                </div>
              )}
            </Show>
          </Modal>

          {/* Reject */}
          <Modal
            open={Boolean(rejecting())}
            danger
            modalHeading={rejecting() ? `Reject ${rejecting()!.company_name}?` : ''}
            primaryButtonText="Reject application"
            secondaryButtonText="Cancel"
            onRequestClose={() => setRejecting(null)}
            onRequestSubmit={() => {
              const target = rejecting();
              if (!target) return;
              setRejecting(null);
              void rejectApplication(target);
            }}
          >
            <Checkbox id="partner-reject-notify" labelText="Email the applicant a short, polite answer" checked={rejectNotify()} onChange={(checked) => setRejectNotify(checked)} />
            <Show when={rejectNotify()}>
              <TextArea id="partner-reject-reason" labelText="Optional sentence added to the email" rows={2} maxLength={600} value={rejectReason()} onInput={(event) => setRejectReason(event.currentTarget.value)} />
            </Show>
          </Modal>

          {/* Prepare and send an agreement */}
          <Modal
            open={Boolean(preparing() && form())}
            size="lg"
            modalHeading={draft() ? `Agreement ${draft()!.agreement.reference} is ready` : 'Prepare the partner agreement'}
            primaryButtonText={draft() ? 'Send for signature' : busy() === 'create' ? 'Preparing…' : 'Prepare and preview'}
            secondaryButtonText={draft() ? 'Send later' : 'Cancel'}
            primaryButtonDisabled={busy() === 'create' || busy().startsWith('send:')}
            onRequestClose={() => { setPreparing(null); setDraft(null); }}
            onSecondarySubmit={() => { const ready = draft(); if (ready) props.onNotice(`${ready.agreement.reference} saved as a draft. Send it from the Agreements tab.`); setPreparing(null); setDraft(null); }}
            onRequestSubmit={() => { const ready = draft(); if (ready) void sendAgreement(ready.agreement); else void createAgreement(); }}
          >
            <Show
              when={draft()}
              fallback={
                <Show when={form()}>
                  {(current) => (
                    <div class="admin-partners__form">
                      <RadioButtonGroup legendText="Agreement" name="partner-agreement-source" valueSelected={current().source} onChange={(value) => setForm({ ...current(), source: value as 'template' | 'upload' })}>
                        <RadioButton id="partner-source-template" value="template" labelText="Generate from the KmerHosting template" />
                        <RadioButton id="partner-source-upload" value="upload" labelText="Upload our own PDF (special deal)" />
                      </RadioButtonGroup>
                      <div class="admin-partners__grid">
                        <TextInput id="partner-company" labelText="Company" value={preparing()?.company_name || ''} readOnly />
                        <TextInput id="partner-start" type="date" labelText="Start date" value={current().startDate} onInput={(event) => setForm({ ...current(), startDate: event.currentTarget.value })} />
                        <NumberInput id="partner-term" label="Initial term (months)" min={1} max={60} value={current().termMonths} onValue={(value) => setForm({ ...current(), termMonths: Number(value) })} />
                        <TextInput id="partner-signer-name" labelText="Signer name" value={current().signerName} onInput={(event) => setForm({ ...current(), signerName: event.currentTarget.value })} />
                        <TextInput id="partner-signer-title" labelText="Signer title" value={current().signerTitle} onInput={(event) => setForm({ ...current(), signerTitle: event.currentTarget.value })} />
                        <TextInput id="partner-signer-email" type="email" labelText="Signer email (receives the link)" value={current().signerEmail} onInput={(event) => setForm({ ...current(), signerEmail: event.currentTarget.value })} />
                      </div>
                      <Show
                        when={current().source === 'template'}
                        fallback={
                          <div class="admin-partners__upload">
                            <p class="cds--label">Agreement PDF (max 10 MB, not password-protected)</p>
                            <Show
                              when={current().file}
                              fallback={
                                <FileUploaderDropContainer accept={['application/pdf']} labelText="Drop the PDF here or click to choose it" onAddFiles={(addedFiles) => {
                                  const file = addedFiles[0];
                                  if (!file) return;
                                  if (file.size > 10 * 1024 * 1024) return setFormError('The PDF must be 10 MB or less.');
                                  setFormError('');
                                  setForm({ ...current(), file });
                                }} />
                              }
                            >
                              {(file) => <FileUploaderItem name={file().name} status="edit" onDelete={() => setForm({ ...current(), file: null })} />}
                            </Show>
                            <p class="admin-partners__muted">The term and signer above are recorded with the agreement. The signature page and certificate are added to your PDF when the partner signs.</p>
                          </div>
                        }
                      >
                        <TextArea id="partner-clauses" labelText="Additional terms (optional)" helperText="Added as clause 14. Separate paragraphs with an empty line." rows={4} maxLength={6000} value={current().extraClauses} onInput={(event) => setForm({ ...current(), extraClauses: event.currentTarget.value })} />
                      </Show>
                      <Show when={formError()}><InlineNotification kind="error" lowContrast hideCloseButton title={formError()} /></Show>
                    </div>
                  )}
                </Show>
              }
            >
              {(ready) => (
                <div class="admin-partners__ready">
                  <p>Check the PDF before sending it. The partner receives a personal link, valid 14 days, to sign online.</p>
                  <Button kind="tertiary" renderIcon={DocumentPdf} href={ready().pdfUrl} target="_blank" rel="noreferrer">Preview the PDF</Button>
                  <p class="admin-partners__muted">To change something, void this draft from the Agreements tab and prepare a new one.</p>
                </div>
              )}
            </Show>
          </Modal>
        </div>
      )}
    </Show>
  );
}
