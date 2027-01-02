import { appUrl, dashUrl } from '../lib/app-urls';
import { createEffect, createMemo, createSignal, For, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { FloatingToast } from './FloatingToast';
import {
  Button, Content, Header, HeaderGlobalAction, HeaderGlobalBar, HeaderMenuButton, HeaderPanel, Layer, Search,
  SideNav, SideNavDivider, SideNavItems, SideNavLink, SideNavMenu, SideNavMenuItem, SkipToContent, Table, TableBody, TableCell,
  TableContainer, TableHead, TableHeader, TableRow,
  Activity, Add, Asleep, ChartBar, Construction, Dash, Email, Help, Light, Locked,
  Money, Notification, OpenPanelLeft, Partnership, Plug, Receipt, Renew, Report, SearchIcon, Security, TagIcon, UserMultiple, Wallet, Warning,
  type IconComponent,
} from '@/carbon';
import { authRequest, dataToolsRequest } from '@/lib/api';
import type { AccountAnalysis, AdminOverviewResponse, AdminUser, CreditEntry, ImpersonationStartResponse, Renewal, SessionResponse } from '@/lib/admin-types';
import { isDark, toggleTheme } from '@/lib/theme';
import { CreateUserModal, CreditModal, EditUserModal, PasswordModal, ReminderModal, StatusModal } from './UserModals';
import { UserDetail, type UserDialog } from './UserDetail';
import { ExportCsvButton } from './ListTools';
import { CanWriteProvider } from '@/lib/permissions';
import { formatDate, formatUsdMicros, statusTag } from '@/lib/format';
import { AccountMenu, AttentionPanel, type AttentionItem, BrandHeaderName, HelpPanel, ProfileAvatar, SectionHeading } from './AdminShell';
import { CommandPalette, type PaletteItem, onPaletteShortcut } from './CommandPalette';
import { OperationsOverview, type OverviewPart } from './OperationsPanels';
import { TableSkeleton } from './Skeletons';
import { forgetPart } from '@/lib/parts';

// The code of a page is downloaded when the page is opened.
const MaintenancePanel = lazy(() => import('./MaintenancePanel').then((module) => ({ default: module.MaintenancePanel })));
const MessagesPanel = lazy(() => import('./MessagesPanel').then((module) => ({ default: module.MessagesPanel })));
const OffersPanel = lazy(() => import('./OffersPanel').then((module) => ({ default: module.OffersPanel })));
const PartnersPanel = lazy(() => import('./PartnersPanel').then((module) => ({ default: module.PartnersPanel })));
const AffiliateProgramPanel = lazy(() => import('./AffiliateProgramPanel').then((module) => ({ default: module.AffiliateProgramPanel })));
const RefundRequestsPanel = lazy(() => import('./RefundRequestsPanel').then((module) => ({ default: module.RefundRequestsPanel })));
const FreeVpsRequestsPanel = lazy(() => import('./FreeVpsRequestsPanel').then((module) => ({ default: module.FreeVpsRequestsPanel })));
const FreeVpsWaitlistPanel = lazy(() => import('./FreeVpsWaitlistPanel').then((module) => ({ default: module.FreeVpsWaitlistPanel })));
const LxcHostsPanel = lazy(() => import('./LxcHostsPanel').then((module) => ({ default: module.LxcHostsPanel })));
const LxcServersPanel = lazy(() => import('./LxcServersPanel').then((module) => ({ default: module.LxcServersPanel })));
const AbuseAlertsPanel = lazy(() => import('./AbuseAlertsPanel').then((module) => ({ default: module.AbuseAlertsPanel })));
const AbuseReportsPanel = lazy(() => import('./AbuseReportsPanel').then((module) => ({ default: module.AbuseReportsPanel })));
const FailedOperationsPanel = lazy(() => import('./FailedOperationsPanel').then((module) => ({ default: module.FailedOperationsPanel })));
const BlockedDomainsPanel = lazy(() => import('./BlockedDomainsPanel').then((module) => ({ default: module.BlockedDomainsPanel })));
const LoginAttemptsPanel = lazy(() => import('./LoginAttemptsPanel').then((module) => ({ default: module.LoginAttemptsPanel })));
const ConversionPanel = lazy(() => import('./ConversionPanel').then((module) => ({ default: module.ConversionPanel })));
const ProtectionPanel = lazy(() => import('./ProtectionPanel').then((module) => ({ default: module.ProtectionPanel })));
const LinkedAccountsPanel = lazy(() => import('./LinkedAccountsPanel').then((module) => ({ default: module.LinkedAccountsPanel })));
const WaitlistRemovalsPanel = lazy(() => import('./WaitlistRemovalsPanel').then((module) => ({ default: module.WaitlistRemovalsPanel })));
const ClicksPanel = lazy(() => import('./ClicksPanel').then((module) => ({ default: module.ClicksPanel })));
const UsagePanel = lazy(() => import('./UsagePanel').then((module) => ({ default: module.UsagePanel })));
const MigrationRequestsPanel = lazy(() => import('./MigrationRequestsPanel').then((module) => ({ default: module.MigrationRequestsPanel })));
const SignupFailuresPanel = lazy(() => import('./SignupFailuresPanel').then((module) => ({ default: module.SignupFailuresPanel })));
const BlockedDomainUsersPanel = lazy(() => import('./BlockedDomainUsersPanel').then((module) => ({ default: module.BlockedDomainUsersPanel })));
const AuditLogPanel = lazy(() => import('./AuditLogPanel').then((module) => ({ default: module.AuditLogPanel })));
const CustomPlansPanel = lazy(() => import('./CustomPlansPanel').then((module) => ({ default: module.CustomPlansPanel })));
const PaymentsHealthPanel = lazy(() => import('./PaymentsHealthPanel').then((module) => ({ default: module.PaymentsHealthPanel })));
const ApiKeysPanel = lazy(() => import('./DataToolsPanels').then((module) => ({ default: module.ApiKeysPanel })));
const CashbackPanel = lazy(() => import('./DataToolsPanels').then((module) => ({ default: module.CashbackPanel })));
const DebtsPanel = lazy(() => import('./DataToolsPanels').then((module) => ({ default: module.DebtsPanel })));
const DonationsPanel = lazy(() => import('./DataToolsPanels').then((module) => ({ default: module.DonationsPanel })));
const NewsletterPanel = lazy(() => import('./DataToolsPanels').then((module) => ({ default: module.NewsletterPanel })));
const AdminAccountAnalysisView = lazy(() => import('./ServiceAnalysis').then((module) => ({ default: module.AdminAccountAnalysisView })));
import { State } from './StatusDot';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { ActivitySection, EventsSection, OAuthSection, PaymentsSection, ReferralsSection, RenewalsSection, SessionsSection, SupportSection } from './SectionPanels';
import { bucketMinutes, createPeriod, inPeriodText } from '@/lib/period';

const sections = {
  overview: { title: 'Overview', description: 'Live operational health across accounts, services, billing, support and security.', icon: Dash },
  users: { title: 'Customers', description: 'Create, update, suspend and review central customer accounts.', icon: UserMultiple },
  services: { title: 'Services', description: 'Review every customer service in one unified inventory.', icon: Dash },
  partners: { title: 'Partners', description: 'Review partner applications from kmerhosting.com/partners/apply, send agreements to sign online, countersign them and manage official partners.', icon: Partnership },
  payments: { title: 'Payments', description: 'Review account-credit top-ups, gateways, methods and failures.', icon: Receipt },
  paymentsHealth: { nav: 'Payments health', title: 'Payments health', description: 'Failed payments and top-ups, and account deletion requests.', icon: Warning },
  debts: { title: 'Debts', description: 'Outstanding customer balances in USD: record a debt, mark it settled or forgive it. Open debts block renewals.', icon: Money },
  apiKeys: { title: 'Customer API keys', description: 'Every customer API key with its usage in the chosen period. Revoke a leaked or abused key.', icon: Plug },
  newsletter: { title: 'Newsletter subscribers', description: 'Subscribers of the newsletter: search, export and unsubscribe on request.', icon: Email },
  donations: { title: 'Donations', description: 'Donations received through the support button, by gateway and status.', icon: Money },
  cashback: { title: 'Spending cashback', description: '5% cashback after $200 of spending in 12 months: cycles in progress, awards paid and cashback still due.', icon: ChartBar },
  renewals: { title: 'Upcoming renewals', description: 'Unified renewal queue for all customer services.', icon: Renew },
  offers: { nav: 'Offers and banners', title: 'Promo codes, offers and banners', description: 'Create promo codes for chosen services and dates, give a plan free to a person by email, follow every use, and set the banner shown on the website, the Dashboard and LXC.', icon: TagIcon },
  customPlans: { nav: 'Custom plans', title: 'Custom plans', description: 'Build an LXC server with its own size, price and features for one customer.', icon: TagIcon },
  referrals: { title: 'Referrals', description: 'Customer referral program: referral links, welcome credits, commission state and referral liability.', icon: ChartBar },
  refunds: { title: 'Refund requests', description: "Review refund requests (Shared Hosting: 30 days, first paid VPS: 72 hours) and credit approved refunds to the customer's account balance.", icon: Receipt },
  freeVps: { nav: 'Free VPS requests', title: 'Free VPS requests', description: 'Review Free VPS requests and invite people from the waitlist.', icon: Report },
  blockedDomainUsers: { nav: 'Blocked domain accounts', title: 'Accounts on blocked domains', description: 'Existing accounts whose email domain is now blocked at signup, with their active services, for review.', icon: Locked },
  blockedDomains: { nav: 'Blocked email domains', title: 'Blocked email domains', description: 'Disposable and temporary email domains refused at signup.', icon: Locked },
  lxcServers: { nav: 'LXC servers', title: 'LXC servers', description: 'Every customer LXC server on every host with its owner: start, stop, restart, freeze, open a root terminal and read the logs. Customers are not notified unless you choose to.', icon: Dash },
  abuseAlerts: { nav: 'Abuse alerts', title: 'Abuse alerts', description: 'Suspicious traffic detected on the LXC hosts (spam, scans, brute force, mining, traffic spikes, C2, listed domains). Verify each alert before acting; nothing happens automatically.', icon: Warning },
  abuseReports: { nav: 'Abuse reports', title: 'Abuse reports', description: 'Reports sent with the form on kmerhosting.com, with the service and customer they may concern. Nothing happens automatically.', icon: Report },
  failedOperations: { nav: 'Failed operations', title: 'Failed operations', description: 'Actions, emails and orders that failed again after their automatic retry, for the last 90 days.', icon: Renew },
  lxcHosts: { nav: 'LXC hosts', title: 'LXC hosts', description: 'Servers customers can order LXC VPS on: usage, status, availability, order and default host.', icon: Dash },
  affiliates: { title: 'Affiliates', description: 'Affiliate program for promoters: review applications from kmerhosting.com/affiliates/apply, set commission rates and pay out commissions.', icon: Money },
  messages: { title: 'Messages', description: 'Tickets, abuse reports and emails from customers in one list, those waiting for an answer first. Answer in the ticket or in the mailbox: it is marked here by itself.', icon: Email },
  support: { title: 'Support requests', description: 'Review support requests submitted from the central customer dash.', icon: Email },
  events: { title: 'Customer events', description: 'Recent product notifications, lifecycle events and customer-facing warnings.', icon: Notification },
  activity: { title: 'Delivery activity', description: 'System reminders and outbound emails, with those that failed.', icon: Activity },
  security: { title: 'Active sessions', description: 'Inspect and revoke active customer Supabase Auth sessions.', icon: Locked },
  loginAttempts: { nav: 'Login attempts', title: 'Login attempts', description: 'Every sign-in attempt on the servers (SSH, mail, databases, LXC panel) and on the Dashboard and Admin Console, by country, hour, service, host, IP and username.', icon: Security },
  protection: { nav: 'Fraud protection', title: 'Fraud protection', description: 'Accounts whose orders are held or that are suspended for a probable abuse, the figures and the settings. Check each account and decide.', icon: Security },
  linkedAccounts: { nav: 'Linked accounts', title: 'Linked accounts', description: 'Accounts that probably belong to one person, with the reason. For review. Accounts linked to a suspended one are also in Fraud protection.', icon: UserMultiple },
  signupFailures: { nav: 'Failed sign-ups', title: 'Failed sign-ups', description: 'Email addresses whose sign-up failed: refused by the signup guard (blocked domain, invalid) or stopped by an error (rate limit, captcha), by reason, domain and country.', icon: Security },
  conversion: { title: 'Conversion', description: 'How many people who sign up become paying customers: Chinese users, or any language or country, against all others.', icon: ChartBar },
  usage: { title: 'Usage', description: 'How KmerHosting is found and used, and what is sold: totals only. Nobody can be searched for here.', icon: ChartBar },
  siteClicks: { nav: 'Website clicks (history)', title: 'Website clicks', description: 'The visits and link clicks recorded before the change of method, until their deletion. Known robots are left out.', icon: ChartBar },
  migrationRequests: { nav: 'Migration requests', title: 'Migration requests', description: 'Requests sent with the migration page of kmerhosting.com. A change of state starts nothing and sends no email.', icon: Report },
  audit: { title: 'Audit log', description: 'Who did what: administrative and security actions recorded by the platform.', icon: Report },
  oauth: { title: 'MCP connections', description: 'Review and revoke user-authorized ChatGPT, Claude and Gemini connections.', icon: Plug },
  maintenance: { title: 'Maintenance', description: 'Put the website, the customer Dashboard or the LXC platform in maintenance, with a reason and an expected return time.', icon: Construction },
} as const;

type SectionKey = keyof typeof sections;
type Dialog = UserDialog;
const navigationGroups: Array<{ label: string; icon: IconComponent; keys: SectionKey[] }> = [
  { label: 'Operations', icon: Dash, keys: ['overview', 'failedOperations', 'usage', 'conversion', 'siteClicks', 'maintenance'] },
  { label: 'Customers and services', icon: UserMultiple, keys: ['users', 'services', 'partners', 'freeVps', 'lxcServers', 'lxcHosts', 'blockedDomains', 'blockedDomainUsers'] },
  { label: 'Billing', icon: Wallet, keys: ['payments', 'paymentsHealth', 'debts', 'renewals', 'offers', 'customPlans', 'referrals', 'affiliates', 'donations', 'cashback', 'refunds'] },
  { label: 'Customer operations', icon: Email, keys: ['messages', 'support', 'migrationRequests', 'events', 'activity', 'newsletter'] },
  { label: 'Security and integrations', icon: Security, keys: ['security', 'protection', 'abuseReports', 'abuseAlerts', 'linkedAccounts', 'loginAttempts', 'signupFailures', 'audit', 'oauth', 'apiKeys'] },
];
const sideNavModeStorageKey = 'kmerhosting_admin_sidenav_mode';
/** Sections that render one self-loading panel under the section heading. */
const panelSections: SectionKey[] = ['usage', 'protection', 'migrationRequests', 'payments', 'renewals', 'support', 'referrals', 'events', 'activity', 'security', 'oauth', 'messages', 'maintenance', 'debts', 'apiKeys', 'newsletter', 'donations', 'cashback', 'offers', 'customPlans', 'partners', 'affiliates', 'refunds', 'freeVps', 'lxcServers', 'abuseReports', 'abuseAlerts', 'failedOperations', 'lxcHosts', 'blockedDomains', 'blockedDomainUsers', 'loginAttempts', 'linkedAccounts', 'signupFailures', 'conversion', 'siteClicks', 'audit', 'paymentsHealth'];
/** Sidebar label: a short one where the page title is too long for the sidebar. */
function navLabel(key: SectionKey) {
  const section: { title: string; nav?: string } = sections[key];
  return section.nav ?? section.title;
}

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

export { SectionHeading };

export function AdminConsole(props: { session: SessionResponse; onSignOut: () => void }) {
  const canWrite = () => props.session.user.role === 'admin';
  // Same sidebar behaviour as the customer Dashboard: open on desktop unless the admin closed it
  // to the compact rail with the toggle at the top of the sidebar; a menu on smaller screens. The
  // first render draws the desktop layout with the sidebar open, so nothing jumps.
  const [sideNavMode, setSideNavMode] = createSignal<'auto' | 'pinned'>('pinned');
  const [compactSideNav, setCompactSideNav] = createSignal(false);
  const [sideNavReady, setSideNavReady] = createSignal(false);
  const [isSideNavExpanded, setIsSideNavExpanded] = createSignal(false);
  const onClickSideNavExpand = () => setIsSideNavExpanded((value) => !value);
  onMount(() => {
    const media = window.matchMedia('(max-width: 65.99rem)');
    const sync = () => {
      setCompactSideNav(media.matches);
      setSideNavMode(media.matches || window.localStorage.getItem(sideNavModeStorageKey) === 'auto' ? 'auto' : 'pinned');
      setSideNavReady(true);
    };
    sync();
    media.addEventListener('change', sync);
    onCleanup(() => media.removeEventListener('change', sync));
  });
  // Header panels (help, notifications, account) and the search palette, as in the dash.
  const [activeHeaderPanel, setActiveHeaderPanel] = createSignal<'help' | 'notifications' | 'account' | null>(null);
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  onPaletteShortcut(() => setPaletteOpen(true));
  let headerPanelRef: HTMLDivElement | undefined;
  let headerTriggersRef: HTMLDivElement | undefined;
  createEffect(() => {
    if (!activeHeaderPanel()) return;
    const inside = (target: EventTarget | null) => target instanceof Node && Boolean(headerPanelRef?.contains(target) || headerTriggersRef?.contains(target));
    const closeOutside = (event: PointerEvent | FocusEvent) => { if (!inside(event.target)) setActiveHeaderPanel(null); };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setActiveHeaderPanel(null); };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside, true);
    document.addEventListener('keydown', closeOnEscape);
    onCleanup(() => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside, true);
      document.removeEventListener('keydown', closeOnEscape);
    });
  });
  const sideNavPinned = () => sideNavMode() === 'pinned' && !compactSideNav();
  // Customers read one by one: opened from another page or from the search window, or after a change.
  const [opened, setOpened] = createSignal<Record<string, AdminUser>>({});
  const [overview, setOverview] = createSignal<AdminOverviewResponse | null>(null);
  const [activeSection, setActiveSection] = createSignal<SectionKey>('overview');
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [selectedRenewal, setSelectedRenewal] = createSignal<Renewal | null>(null);
  const [dialog, setDialog] = createSignal<Dialog>(null);
  const [history, setHistory] = createSignal<CreditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = createSignal(false);
  const [analysis, setAnalysis] = createSignal<AccountAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = createSignal(false);
  const [overviewTried, setOverviewTried] = createSignal(false);
  const [impersonatingId, setImpersonatingId] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);

  /** Customers of the chosen period, or the ones a search finds whatever their date. */
  const customersPeriod = createPeriod('users');
  const [customerQuery, setCustomerQuery] = createSignal('');
  const [askedQuery, setAskedQuery] = createSignal('');
  let typing: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(typing));
  const searchCustomers = (value: string) => {
    setCustomerQuery(value);
    clearTimeout(typing);
    // The server is asked once the typing stops.
    typing = setTimeout(() => setAskedQuery(value.trim().length > 1 ? value.trim() : ''), 350);
  };
  const [customers, setCustomers] = createSignal<{ users: AdminUser[]; total: number } | null>(null);
  const [customersBusy, setCustomersBusy] = createSignal(false);
  let customersTurn = 0;
  const loadUsers = async () => {
    const turn = ++customersTurn;
    setCustomersBusy(true);
    try {
      const result = await authRequest<{ users: AdminUser[]; total: number }>('/admin/users', askedQuery() ? { query: askedQuery() } : customersPeriod.range());
      if (turn === customersTurn) {
        setCustomers(result);
        // The rows of the list are newer. Only the customer on screen stays when the list does not hold them.
        const id = selectedId();
        setOpened((all) => (id && all[id] && !result.users.some((user) => user.id === id) ? { [id]: all[id] } : {}));
      }
    } catch (reason) {
      if (turn === customersTurn) { setError(errorText(reason, 'Unable to load the customers.')); if (!customers()) setCustomers({ users: [], total: 0 }); }
    } finally { if (turn === customersTurn) setCustomersBusy(false); }
  };
  /** One customer again after a change, instead of the whole list. */
  const loadUser = async (userId: string) => {
    const result = await authRequest<{ users: AdminUser[] }>('/admin/users', { userId });
    const fresh = result.users.find((user) => user.id === userId);
    if (fresh) setOpened((all) => ({ ...all, [userId]: fresh }));
    return fresh;
  };
  const users = createMemo(() => (customers()?.users ?? []).map((user) => opened()[user.id] ?? user));
  const overviewPeriod = createPeriod('overview', { anyTime: false });
  const overviewBody = () => ({ ...overviewPeriod.range(), bucket: bucketMinutes(overviewPeriod.value()) });
  const loadOverview = async () => {
    const minutes = overviewPeriod.value();
    const next = await authRequest<AdminOverviewResponse>('/admin/overview', overviewBody());
    if (minutes === overviewPeriod.value()) setOverview(next);
  };
  /** One chart, or the figures, again. The answer holds that part only (or everything, from an older server). */
  const loadOverviewPart = async (part: OverviewPart) => {
    const next = await authRequest<Partial<AdminOverviewResponse>>('/admin/overview', { part, ...overviewBody() });
    setOverview((current) => (current ? { overview: next.overview ?? current.overview, period: next.period ?? current.period, charts: { ...current.charts, ...next.charts } } : current));
  };
  onMount(() => {
    const requested = window.location.hash.replace(/^#/, '') as SectionKey;
    if (requested && Object.prototype.hasOwnProperty.call(sections, requested)) setActiveSection(requested);
  });

  // Each page reads only its own data, when it is opened and when a filter changes. The lists of the
  // other pages load by themselves (SectionPanels and the panels). Answers are kept for five minutes.
  const refreshOverview = () => loadOverview().catch((reason) => setError(errorText(reason, 'Unable to load the overview.'))).finally(() => setOverviewTried(true));
  createEffect(on([activeSection, overviewPeriod.value], ([section]) => { if (section === 'overview') void refreshOverview(); }));
  createEffect(on([() => userView(), customersPeriod.value, askedQuery], ([shown]) => { if (shown) void loadUsers(); }));

  const selected = createMemo(() => { const id = selectedId(); return id ? opened()[id] ?? users().find((user) => user.id === id) ?? null : null; });
  const loadHistory = async (id: string) => {
    try {
      const result = await authRequest<{ entries: CreditEntry[] }>('/admin/credit/history', { userId: id });
      if (selectedId() === id) setHistory(result.entries);
    } catch (reason) {
      setError(errorText(reason, 'Unable to load credit history.'));
    }
  };
  createEffect(on([activeSection, selectedId], ([section, id]) => {
    if (!id || section === 'services') return;
    setHistory([]);
    setHistoryLoading(true);
    void loadHistory(id).finally(() => { if (selectedId() === id) setHistoryLoading(false); });
  }));

  createEffect(on([activeSection, selectedId], ([section, id]) => {
    if (!id || section !== 'services') { setAnalysis(null); return; }
    // The services sit above the customer list: bring them into view when a row is chosen.
    document.querySelector('.admin-analysis-slot')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    let active = true;
    setAnalysisLoading(true);
    authRequest<{ analysis: AccountAnalysis }>('/admin/users/analysis', { userId: id })
      .then((result) => { if (active) setAnalysis(result.analysis); })
      .catch((reason) => { if (active) setError(errorText(reason, 'Unable to load customer analysis.')); })
      .finally(() => { if (active) setAnalysisLoading(false); });
    onCleanup(() => { active = false; });
  }));

  const customerList = createListFilter(users, {
    text: () => '',
    facets: [
      { id: 'status', all: 'All statuses', value: (user) => user.status },
      { id: 'services', all: 'With or without services', value: (user) => (user.customServices.length ? 'with' : 'without'), text: (value) => (value === 'with' ? 'With services' : 'Without services') },
      { id: 'credit', all: 'All credit', value: (user) => (Number(user.credit.balance_micros) > 0 ? 'with' : 'none'), text: (value) => (value === 'with' ? 'With credit' : 'No credit') },
      { id: 'debt', all: 'All debts', value: (user) => (user.debts.some((debt) => Number(debt.balance_usd_micros) > 0) ? 'with' : 'none'), text: (value) => (value === 'with' ? 'With a debt' : 'No debt') },
    ],
  });
  const refreshSelectedAnalysis = async () => {
    const id = selectedId();
    if (!id) return;
    const result = await authRequest<{ analysis: AccountAnalysis }>('/admin/users/analysis', { userId: id });
    if (selectedId() === id) setAnalysis(result.analysis);
  };

  const chooseSection = (next: SectionKey) => { setActiveSection(next); setSelectedId(null); setHistory([]); setAnalysis(null); setSelectedRenewal(null); setError(null); };
  const complete = async (message: string) => {
    setDialog(null); setNotice(message); setError(null);
    // Only what the change touched: this customer and their credit, or the list for a new customer.
    const id = selectedId();
    try { await (id ? Promise.all([loadUser(id), loadHistory(id)]) : loadUsers()); }
    catch (reason) { setError(errorText(reason, 'Unable to refresh this customer.')); }
  };
  const impersonate = async () => {
    const user = selected();
    if (!user) return;
    setImpersonatingId(user.id);
    try { const result = await authRequest<ImpersonationStartResponse>('/admin/impersonate', { userId: user.id }); window.open(appUrl(result.authorizeUrl), '_blank', 'noopener,noreferrer'); }
    catch (reason) { setError(errorText(reason, 'Unable to start impersonation.')); setImpersonatingId(null); }
  };
  const remindRenewal = async (renewal: Renewal) => {
    const known = () => opened()[renewal.userId!] ?? users().find((candidate) => candidate.id === renewal.userId);
    const user = renewal.userId ? known() ?? await loadUser(renewal.userId).catch((reason) => { setError(errorText(reason, 'Unable to load this customer.')); return undefined; }) : undefined;
    if (!user) { setError('This product renewal is not linked to a central customer account.'); return; }
    setSelectedId(user.id); setSelectedRenewal(renewal); setDialog('reminder');
  };

  const navigate = (key: SectionKey) => { chooseSection(key); window.history.pushState({}, '', `#${key}`); };
  const openCustomerId = (userId: string) => {
    navigate('users');
    setSelectedId(userId);
    // The list only holds the customers of its period: this one is read alone when it is not there.
    if (!selected()) void loadUser(userId).then((user) => { if (!user) setError('This customer account no longer exists.'); }).catch((reason) => setError(errorText(reason, 'Unable to load this customer.')));
  };
  // Unread abuse alerts and failed operations for the bell, in one small request: every five minutes while the
  // console is on screen, and when the notifications are opened (in-app only, never email).
  const [abuseUnread, setAbuseUnread] = createSignal(0);
  const [failuresUnread, setFailuresUnread] = createSignal(0);
  const [protectionWaiting, setProtectionWaiting] = createSignal(0);
  const loadAbuseUnread = () => { forgetPart('admin_abuse_unread'); return dataToolsRequest<{ unread: number; failuresUnread?: number; protectionWaiting?: number }>('admin_abuse_unread').then((r) => { setAbuseUnread(r.unread); setFailuresUnread(r.failuresUnread || 0); setProtectionWaiting(r.protectionWaiting || 0); }).catch(() => undefined); };
  // New abuse reports for the menu: read once here, then given by the reports page. No timer.
  const [newReports, setNewReports] = createSignal(0);
  const [newMigrations, setNewMigrations] = createSignal(0);
  // Customers waiting for an answer, for the menu and the bell: with the alerts above, and from the Messages page.
  const [messages, setMessages] = createSignal({ waiting: 0, overdue: 0 });
  const loadMessages = () => dataToolsRequest<{ waiting: number; overdue: number }>('admin_messages_waiting').then(setMessages).catch(() => undefined);
  const menuCount = (key: SectionKey) => key === 'abuseReports' ? newReports() : key === 'migrationRequests' ? newMigrations() : key === 'messages' ? messages().waiting : key === 'protection' ? protectionWaiting() : 0;
  onMount(() => {
    if (canWrite()) void dataToolsRequest<{ newCount: number }>('admin_migration_requests_new').then((r) => setNewMigrations(r.newCount)).catch(() => undefined);
    if (canWrite()) void dataToolsRequest<{ newCount: number }>('admin_abuse_reports_new').then((r) => setNewReports(r.newCount)).catch(() => undefined);
    void loadAbuseUnread();
    void loadMessages();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') { void loadAbuseUnread(); void loadMessages(); } }, 5 * 60_000);
    onCleanup(() => window.clearInterval(timer));
  });
  const loadAttention = () => Promise.all([loadAbuseUnread(), loadMessages(), loadOverview()]).catch((reason) => setError(errorText(reason, 'Unable to load the notifications.')));
  createEffect(on(() => activeHeaderPanel() === 'notifications', (open) => { if (open) void loadAttention(); }));
  // The search window asks the server for the customers once the typing stops.
  const [foundCustomers, setFoundCustomers] = createSignal<AdminUser[]>([]);
  let paletteTimer: ReturnType<typeof setTimeout> | undefined;
  let paletteTurn = 0;
  onCleanup(() => clearTimeout(paletteTimer));
  const findCustomers = (value: string) => {
    const turn = ++paletteTurn;
    clearTimeout(paletteTimer);
    if (value.trim().length < 2) { setFoundCustomers([]); return; }
    paletteTimer = setTimeout(() => {
      void authRequest<{ users: AdminUser[] }>('/admin/users', { query: value.trim() })
        .then((result) => { if (turn === paletteTurn) setFoundCustomers(result.users); })
        .catch((reason) => setError(errorText(reason, 'Unable to search the customers.')));
    }, 300);
  };
  // Notifications: what needs a look now.
  const attention = createMemo<AttentionItem[]>(() => {
    const current = overview();
    const late: AttentionItem = { id: 'messages', title: 'Customers waiting too long', detail: 'Messages without an answer after the time we promise.', count: messages().overdue, onOpen: () => { setActiveHeaderPanel(null); navigate('messages'); } };
    const abuse: AttentionItem = { id: 'abuse', title: 'New abuse alerts', detail: 'Suspicious traffic on customer LXC servers, to verify.', count: abuseUnread(), onOpen: () => { setActiveHeaderPanel(null); navigate('abuseAlerts'); } };
    const failures: AttentionItem = { id: 'failures', title: 'Failed operations', detail: 'They failed again after the automatic retry.', count: failuresUnread(), onOpen: () => { setActiveHeaderPanel(null); navigate('failedOperations'); } };
    const protection: AttentionItem = { id: 'protection', title: 'Accounts to check', detail: 'Orders held or account suspended by the fraud protection.', count: protectionWaiting(), onOpen: () => { setActiveHeaderPanel(null); navigate('protection'); } };
    return current ? [
      late,
      protection,
      failures,
      abuse,
      { id: 'support', title: 'Open support requests', detail: 'Requests waiting for an answer or not closed.', count: current.overview.openSupportTickets, onOpen: () => { setActiveHeaderPanel(null); navigate('support'); } },
      { id: 'failed', title: 'Failed top-ups in 30 days', detail: 'Payments that did not complete.', count: current.overview.failedTopups30d, onOpen: () => { setActiveHeaderPanel(null); navigate('paymentsHealth'); } },
      { id: 'warnings', title: 'Warning events in 30 days', detail: 'Customer-facing warnings sent by the products.', count: current.overview.warningEvents30d, onOpen: () => { setActiveHeaderPanel(null); navigate('events'); } },
      { id: 'suspended', title: 'Suspended customers', detail: 'Accounts that cannot use their services.', count: current.overview.suspendedCustomers, onOpen: () => { setActiveHeaderPanel(null); navigate('users'); } },
    ] : [late, protection, failures, abuse];
  });
  const attentionCount = () => attention().filter((item) => item.count > 0).length;
  const paletteItems = createMemo<PaletteItem[]>(() => [
    ...(canWrite() ? [{ id: 'action:create', group: 'actions' as const, label: 'Create customer', keywords: 'new account add', run: () => { navigate('users'); setDialog('create'); } }] : []),
    { id: 'action:theme', group: 'actions', label: isDark() ? 'Use light theme' : 'Use dark theme', keywords: 'theme dark light', run: toggleTheme },
    { id: 'action:dash', group: 'actions', label: 'Open the customer Dashboard', keywords: 'dash customer', run: () => window.open(dashUrl, '_blank', 'noopener,noreferrer') },
    ...navigationGroups.flatMap((group) => group.keys.map((key) => ({ id: `page:${key}`, group: 'pages' as const, label: navLabel(key), hint: group.label, keywords: `${sections[key].title} ${sections[key].description}`, run: () => navigate(key) }))),
    ...foundCustomers().map((user) => ({ id: `customer:${user.id}`, group: 'customers' as const, label: user.full_name || user.email, hint: user.email, keywords: `${user.email} ${user.company_name || ''}`, run: () => openCustomerId(user.id) })),
  ]);

  const userView = () => activeSection() === 'users' || activeSection() === 'services';
  /** The self-loading panel of a panel section (see panelSections). */
  const sectionPanel = (section: SectionKey): JSX.Element => {
    switch (section) {
      case 'messages': return <MessagesPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onOpenReports={() => navigate('abuseReports')} onWaiting={setMessages} />;
      case 'payments': return <PaymentsSection onError={setError} />;
      case 'renewals': return <RenewalsSection onError={setError} onRemind={(renewal) => void remindRenewal(renewal)} />;
      case 'support': return <SupportSection onError={setError} />;
      case 'referrals': return <ReferralsSection onNotice={setNotice} onError={setError} />;
      case 'events': return <EventsSection onError={setError} />;
      case 'activity': return <ActivitySection onError={setError} />;
      case 'security': return <SessionsSection onNotice={setNotice} onError={setError} />;
      case 'oauth': return <OAuthSection onError={setError} />;
      case 'audit': return <AuditLogPanel onError={setError} />;
      case 'debts': return <DebtsPanel onNotice={setNotice} onError={setError} />;
      case 'apiKeys': return <ApiKeysPanel onNotice={setNotice} onError={setError} />;
      case 'newsletter': return <NewsletterPanel onNotice={setNotice} onError={setError} />;
      case 'donations': return <DonationsPanel onError={setError} />;
      case 'cashback': return <CashbackPanel onError={setError} />;
      case 'paymentsHealth': return <PaymentsHealthPanel onError={setError} />;
      case 'maintenance': return <MaintenancePanel onNotice={setNotice} onError={setError} />;
      case 'partners': return <PartnersPanel onNotice={setNotice} onError={setError} />;
      case 'affiliates': return <AffiliateProgramPanel onNotice={setNotice} onError={setError} />;
      case 'freeVps': return <><FreeVpsRequestsPanel onNotice={setNotice} onError={setError} /><FreeVpsWaitlistPanel onNotice={setNotice} onError={setError} /><WaitlistRemovalsPanel onError={setError} onOpenCustomer={openCustomerId} /></>;
      case 'lxcServers': return <LxcServersPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onOpenAlerts={() => navigate('abuseAlerts')} />;
      case 'failedOperations': return <FailedOperationsPanel onError={setError} onRead={() => void loadAbuseUnread()} />;
      case 'abuseReports': return <AbuseReportsPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onNewCount={setNewReports} />;
      case 'abuseAlerts': return <AbuseAlertsPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onRead={() => void loadAbuseUnread()} />;
      case 'lxcHosts': return <LxcHostsPanel onNotice={setNotice} onError={setError} />;
      case 'blockedDomainUsers': return <BlockedDomainUsersPanel onError={setError} />;
      case 'blockedDomains': return <BlockedDomainsPanel onNotice={setNotice} onError={setError} />;
      case 'loginAttempts': return <LoginAttemptsPanel onError={setError} />;
      case 'protection': return <ProtectionPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onChanged={() => void loadAbuseUnread()} />;
      case 'linkedAccounts': return <LinkedAccountsPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} />;
      case 'signupFailures': return <SignupFailuresPanel onError={setError} />;
      case 'conversion': return <ConversionPanel onError={setError} />;
      case 'usage': return <UsagePanel onError={setError} />;
      case 'migrationRequests': return <MigrationRequestsPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onNewCount={setNewMigrations} />;
      case 'siteClicks': return <ClicksPanel onError={setError} />;
      case 'refunds': return <RefundRequestsPanel onNotice={setNotice} onError={setError} />;
      case 'customPlans': return <CustomPlansPanel onNotice={setNotice} onError={setError} />;
      default: return <OffersPanel onNotice={setNotice} onError={setError} />;
    }
  };

  const railCollapsed = () => !compactSideNav() && !sideNavPinned() && !isSideNavExpanded();
  const togglePanel = (panel: 'help' | 'notifications' | 'account') => setActiveHeaderPanel((current) => current === panel ? null : panel);
  return <CanWriteProvider value={canWrite}><div class="portal-shell admin-console">
    {/* Header and sidebar rendered directly, as in the customer Dashboard (dash-app.tsx). */}
    <Header aria-label="KmerHosting Admin Console">
      <SkipToContent href="#main-content" />
      <HeaderMenuButton aria-label={sideNavPinned() ? 'Close navigation' : isSideNavExpanded() ? 'Close navigation' : 'Open navigation'} aria-expanded={sideNavPinned() || isSideNavExpanded()} aria-controls="admin-navigation" isActive={sideNavPinned() || isSideNavExpanded()} onClick={() => { if (!sideNavPinned()) onClickSideNavExpand(); }} />
      <BrandHeaderName isDark={isDark()} onClick={(event) => { event.preventDefault(); navigate('overview'); }} />
      <HeaderGlobalBar>
        <div ref={headerTriggersRef} class="admin-header-actions">
          <HeaderGlobalAction class="portal-search-action" aria-label="Search the console (Ctrl+K)" tooltipAlignment="end" onClick={() => setPaletteOpen(true)}><SearchIcon size={20} /></HeaderGlobalAction>
          <HeaderGlobalAction aria-label={isDark() ? 'Use light theme' : 'Use dark theme'} tooltipAlignment="end" onClick={toggleTheme}><Show when={isDark()} fallback={<Asleep size={20} />}><Light size={20} /></Show></HeaderGlobalAction>
          <HeaderGlobalAction aria-label="Quick actions" aria-expanded={activeHeaderPanel() === 'help'} tooltipAlignment="end" onClick={() => togglePanel('help')}><Help size={20} /></HeaderGlobalAction>
          <HeaderGlobalAction class="portal-notification-action" aria-label={attentionCount() ? `Notifications, ${attentionCount()} to review` : 'Notifications'} aria-expanded={activeHeaderPanel() === 'notifications'} tooltipAlignment="end" onClick={() => togglePanel('notifications')}>
            <Notification size={20} />
            <Show when={attentionCount()}><span class="portal-notification-badge" aria-hidden="true">{attentionCount()}</span></Show>
          </HeaderGlobalAction>
          <HeaderGlobalAction aria-label="Account menu" aria-expanded={activeHeaderPanel() === 'account'} tooltipAlignment="end" onClick={() => togglePanel('account')}><ProfileAvatar name={props.session.user.fullName || props.session.user.email} /></HeaderGlobalAction>
        </div>
      </HeaderGlobalBar>
    </Header>
    <HeaderPanel ref={(element) => { headerPanelRef = element; }} class={`portal-header-panel portal-header-panel--${activeHeaderPanel() === 'help' ? 'support' : activeHeaderPanel() || 'closed'}`} expanded={activeHeaderPanel() !== null} aria-label={activeHeaderPanel() === 'notifications' ? 'Notifications' : activeHeaderPanel() === 'help' ? 'Quick actions' : 'Account menu'}>
      <Switch>
        <Match when={activeHeaderPanel() === 'help'}><HelpPanel onClose={() => setActiveHeaderPanel(null)} /></Match>
        <Match when={activeHeaderPanel() === 'notifications'}><AttentionPanel items={attention()} onRefresh={loadAttention} onClose={() => setActiveHeaderPanel(null)} /></Match>
        <Match when={activeHeaderPanel() === 'account'}><AccountMenu name={props.session.user.fullName} email={props.session.user.email} role={props.session.user.role} isDark={isDark()} onToggleTheme={toggleTheme} onClose={() => setActiveHeaderPanel(null)} onSignOut={() => { setActiveHeaderPanel(null); props.onSignOut(); }} /></Match>
      </Switch>
    </HeaderPanel>
    <SideNav id="admin-navigation" aria-label="Admin navigation" isRail expanded={sideNavPinned() || isSideNavExpanded()} isChildOfHeader class={`dash-carbon-sidenav${sideNavReady() ? '' : ' dash-sidenav--pending'}`} onOverlayClick={isSideNavExpanded() ? onClickSideNavExpand : undefined} addMouseListeners={compactSideNav()} addFocusListeners={compactSideNav()}>
      <Show when={!compactSideNav()}>
        <div class="dash-sidenav-toggle">
          {/* Open / close button on the right of the sidebar (panel icon, like ChatGPT); the rail does not open on hover. */}
          <button type="button" class="dash-sidenav-toggle__btn" aria-expanded={sideNavPinned()} aria-label={sideNavPinned() ? 'Close navigation' : 'Open navigation'} title={sideNavPinned() ? 'Close navigation' : 'Open navigation'} onClick={() => { const next = sideNavMode() === 'pinned' ? 'auto' : 'pinned'; setSideNavMode(next); window.localStorage.setItem(sideNavModeStorageKey, next); if (isSideNavExpanded()) onClickSideNavExpand(); }}>
            <OpenPanelLeft size={20} />
          </button>
        </div>
      </Show>
      <SideNavItems>
        <For each={navigationGroups}>
          {(group, index) => <>
            <Show when={index()}><SideNavDivider /></Show>
            <Show
              when={railCollapsed()}
              fallback={
                <SideNavMenu title={group.label} renderIcon={group.icon} defaultExpanded isActive={group.keys.includes(activeSection())}>
                  <For each={group.keys}>
                    {(key) => (
                      <SideNavMenuItem href={`#${key}`} isActive={activeSection() === key} aria-current={activeSection() === key ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate(key); if (compactSideNav() && isSideNavExpanded()) onClickSideNavExpand(); }}>
                        <span class="dash-sidenav-item"><Dynamic component={sections[key].icon} class="dash-sidenav-item__icon" size={16} /><span>{navLabel(key)}</span><Show when={menuCount(key)}><span class="admin-nav-count" aria-label={key === 'messages' ? `${menuCount(key)} to answer` : `${menuCount(key)} new`}>{menuCount(key)}</span></Show></span>
                      </SideNavMenuItem>
                    )}
                  </For>
                </SideNavMenu>
              }
            >
              <SideNavLink renderIcon={group.icon} href={`#${group.keys[0]}`} title={group.label} isActive={group.keys.includes(activeSection())} onClick={(event) => { event.preventDefault(); navigate(group.keys.includes(activeSection()) ? activeSection() : group.keys[0]); }}>{group.label}</SideNavLink>
            </Show>
          </>}
        </For>
      </SideNavItems>
    </SideNav>
    <CommandPalette open={paletteOpen()} items={paletteItems()} onQuery={findCustomers} onClose={() => setPaletteOpen(false)} />
    <Content id="main-content" class="portal-content">
      <h1 class="cds--visually-hidden">{sections[activeSection()].title}</h1>
      <FloatingToast kind="error" title={error() ? 'Admin request failed' : null} subtitle={error() ?? undefined} onClose={() => setError(null)} />
      <FloatingToast kind="success" title={notice() ? 'Operation complete' : null} subtitle={notice() ?? undefined} onClose={() => setNotice(null)} />
      {/* Keyed on the section, as React's key={activeSection}: each section mounts fresh. */}
      <Show when={activeSection()} keyed>
        {(section) => (
          <div class="portal-view">
            <Switch
              fallback={
                <Layer withBackground class="dash-section admin-list">
                  <SectionHeading
                    title={sections[section].title}
                    description={sections[section].description}
                    action={<Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={() => setDialog('create')}>Create customer</Button></Show>}
                  />
                  {/* Services: the selected customer's services first, the customer list below. */}
                  <Show when={section === 'services'}><div class="admin-analysis-slot"><Suspense fallback={<TableSkeleton label="Loading services" />}><AdminAccountAnalysisView analysis={analysis()} loading={analysisLoading()} onRefresh={refreshSelectedAnalysis} /></Suspense></div></Show>
                  <ListBar id="users" part="/admin/users" label="customers" period={askedQuery() ? undefined : customersPeriod} list={customerList} onRefresh={loadUsers}
                    tools={<ExportCsvButton filename="customers" disabled={!customerList.rows().length} headers={['Email', 'Name', 'Company', 'Status', 'Role', 'Credit USD', 'Debt USD', 'Registered', 'Last login']} rows={() => customerList.rows().map((user) => [user.email, user.full_name, user.company_name, user.status, user.role, Number(user.credit.balance_micros || 0) / 1_000_000, user.debts.reduce((sum, item) => sum + Number(item.balance_usd_micros || 0), 0) / 1_000_000, user.created_at, user.last_login_at])} />}>
                    <Search id="users-search" size="sm" labelText="Search every customer" placeholder="Search every customer: email, name or company" value={customerQuery()} onValue={searchCustomers} />
                  </ListBar>
                  <Show when={customers()}>{(answer) => <p class="list-count list-note">{askedQuery() ? `Search in all ${answer().total.toLocaleString('en-US')} customers${answer().users.length >= 200 ? ', the 200 newest are shown' : ''}.` : `Customers who signed up ${inPeriodText(customersPeriod.value())}, of ${answer().total.toLocaleString('en-US')} in total.`}</p>}</Show>
                  <Show when={customers()} fallback={<TableSkeleton columns={6} rows={8} label="Loading customers" />}>
                    <div class={customersBusy() ? 'zone-rows zone-rows--loading' : 'zone-rows'} aria-busy={customersBusy()}>
                    <Show when={customerList.rows().length} fallback={<EmptyList label={askedQuery() ? 'customers found' : 'new customers'} period={askedQuery() ? undefined : customersPeriod} list={customerList} />}>
                    <TableContainer class="admin-table-container">
                      <Table size="lg" aria-label="Customer inventory">
                        <TableHead><TableRow><TableHeader>Email</TableHeader><TableHeader>Name</TableHeader><TableHeader>Signed up</TableHeader><TableHeader>Status</TableHeader><TableHeader>Credit</TableHeader><TableHeader>Debt</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={customerList.rows()}>
                            {(user) => {
                              const debt = user.debts.reduce((sum, item) => sum + Number(item.balance_usd_micros || 0), 0);
                              return (
                                <TableRow class={selectedId() === user.id ? 'admin-row-selected' : undefined} tabIndex={0} onClick={() => setSelectedId(user.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(user.id); } }}>
                                  <TableCell>{user.email}</TableCell><TableCell>{user.full_name || '—'}</TableCell><TableCell>{formatDate(user.created_at, true)}</TableCell><TableCell><State type={statusTag(user.status)}>{user.status}</State></TableCell><TableCell>{formatUsdMicros(user.credit.balance_micros)}</TableCell><TableCell>{debt ? formatUsdMicros(debt) : 'None'}</TableCell>
                                </TableRow>
                              );
                            }}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                    </Show>
                    </div>
                  </Show>
                </Layer>
              }
            >
              <Match when={activeSection() === 'overview'}>
                <OperationsOverview data={overview()} loading={!overviewTried()} period={overviewPeriod} onRefresh={refreshOverview} onRefreshPart={(part) => loadOverviewPart(part).catch((reason) => setError(errorText(reason, 'Unable to refresh this part.')))} onCreateCustomer={canWrite() ? () => setDialog('create') : undefined} onNavigate={(key) => navigate(key as SectionKey)} />
              </Match>
              <Match when={panelSections.includes(section)}>
                <Layer withBackground class="dash-section admin-list">
                  <SectionHeading title={sections[section].title} description={sections[section].description} />
                  <Suspense fallback={<TableSkeleton label={`Loading ${sections[section].title.toLowerCase()}`} />}>{sectionPanel(section)}</Suspense>
                </Layer>
              </Match>
            </Switch>
          </div>
        )}
      </Show>
      <Show when={activeSection() === 'users' ? selected() : null}>
        {(user) => (
          <Layer withBackground class="admin-detail-drawer">
            <UserDetail onRefresh={() => loadUser(user().id).catch((reason) => setError(errorText(reason, 'Unable to refresh this customer.')))} onRefreshHistory={() => loadHistory(user().id)} user={user()} history={history()} historyLoading={historyLoading()} onClose={() => setSelectedId(null)} onAction={setDialog} onImpersonate={() => void impersonate()} impersonating={impersonatingId() === user().id} />
          </Layer>
        )}
      </Show>
    </Content>
    <CreateUserModal open={dialog() === 'create'} onClose={() => setDialog(null)} onComplete={complete} />
    <EditUserModal open={dialog() === 'edit'} user={selected()} onClose={() => setDialog(null)} onComplete={complete} />
    <PasswordModal open={dialog() === 'password'} user={selected()} onClose={() => setDialog(null)} onComplete={complete} />
    <CreditModal open={dialog() === 'credit'} user={selected()} onClose={() => setDialog(null)} onComplete={complete} />
    <StatusModal open={dialog() === 'status'} user={selected()} onClose={() => setDialog(null)} onComplete={complete} />
    <ReminderModal open={dialog() === 'reminder'} user={selected()} defaults={selectedRenewal() ? { serviceName: selectedRenewal()!.name, renewalDate: formatDate(selectedRenewal()!.renewsAt), renewalPrice: formatUsdMicros(selectedRenewal()!.amountMicros) } : undefined} onClose={() => { setDialog(null); setSelectedRenewal(null); }} onComplete={complete} />
  </div></CanWriteProvider>;
}
