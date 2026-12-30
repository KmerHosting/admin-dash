import { appUrl, dashUrl } from '../lib/app-urls';
import { createEffect, createMemo, createSignal, For, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { useConfirm } from './ConfirmDialog';
import { FloatingToast } from './FloatingToast';
import {
  Button, Content, Header, HeaderGlobalAction, HeaderGlobalBar, HeaderMenuButton, HeaderPanel, InlineNotification, Layer, Search, Select,
  SideNav, SideNavDivider, SideNavItems, SideNavLink, SideNavMenu, SideNavMenuItem, SkipToContent, Table, TableBody, TableCell,
  TableContainer, TableHead, TableHeader, TableRow, Tag,
  Activity, Add, Asleep, ChartBar, Construction, Dash, Email, Help, Light, Locked,
  Money, Notification, OpenPanelLeft, Partnership, Plug, Receipt, Renew, Report, SearchIcon, Security, TagIcon, UserMultiple, Wallet, Warning,
  type IconComponent,
} from '@/carbon';
import { authRequest, dataToolsRequest } from '@/lib/api';
import type { AccountAnalysis, AdminActivity, AdminAffiliate, AdminAuthSession, AdminOverviewResponse, AdminPayment, AdminProductEvent, AdminSupportTicket, AdminUser, CreditEntry, ImpersonationStartResponse, OAuthClient, OAuthConnection, Renewal, SessionResponse } from '@/lib/admin-types';
import { isDark, toggleTheme } from '@/lib/theme';
import { CreateUserModal, CreditModal, EditUserModal, PasswordModal, ReminderModal, StatusModal } from './UserModals';
import { UserDetail, type UserDialog } from './UserDetail';
import { ExportCsvButton, TruncationNotice } from './ListTools';
import { CanWriteProvider } from '@/lib/permissions';
import { formatDate, formatUsdMicros, statusTag } from '@/lib/format';
import { AccountMenu, AttentionPanel, type AttentionItem, BrandHeaderName, HelpPanel, ProfileAvatar, SectionHeading } from './AdminShell';
import { CommandPalette, type PaletteItem, onPaletteShortcut } from './CommandPalette';
import { EventsPanel, OperationsOverview, type OverviewPart, PaymentsPanel, ReferralsPanel, SessionsPanel, SupportPanel } from './OperationsPanels';
import { Refresh } from './Refresh';
import { TableSkeleton } from './Skeletons';
import { forgetPart } from '@/lib/parts';

// The code of a page is downloaded when the page is opened.
const McpConnectionsPanel = lazy(() => import('./McpConnectionsPanel').then((module) => ({ default: module.McpConnectionsPanel })));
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
const LinkedAccountsPanel = lazy(() => import('./LinkedAccountsPanel').then((module) => ({ default: module.LinkedAccountsPanel })));
const WaitlistRemovalsPanel = lazy(() => import('./WaitlistRemovalsPanel').then((module) => ({ default: module.WaitlistRemovalsPanel })));
const ClicksPanel = lazy(() => import('./ClicksPanel').then((module) => ({ default: module.ClicksPanel })));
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

const sections = {
  overview: { title: 'Overview', description: 'Live operational health across accounts, services, billing, support and security.', icon: Dash },
  users: { title: 'Customers', description: 'Create, update, suspend and review central customer accounts.', icon: UserMultiple },
  services: { title: 'Services', description: 'Review every customer service in one unified inventory.', icon: Dash },
  partners: { title: 'Partners', description: 'Review partner applications from kmerhosting.com/partners/apply, send agreements to sign online, countersign them and manage official partners.', icon: Partnership },
  payments: { title: 'Payments', description: 'Review account-credit top-ups, gateways, methods and failures.', icon: Receipt },
  paymentsHealth: { nav: 'Payments health', title: 'Payments health', description: 'Failed payments and top-ups, and account deletion requests.', icon: Warning },
  debts: { title: 'Debts', description: 'Outstanding customer balances in USD: record a debt, mark it settled or forgive it. Open debts block renewals.', icon: Money },
  apiKeys: { title: 'Customer API keys', description: 'Every customer API key with its usage over the last 30 days. Revoke a leaked or abused key.', icon: Plug },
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
  activity: { title: 'Delivery activity', description: 'System reminders and outbound email recorded during the last seven days.', icon: Activity },
  security: { title: 'Active sessions', description: 'Inspect and revoke active customer Supabase Auth sessions.', icon: Locked },
  loginAttempts: { nav: 'Login attempts', title: 'Login attempts', description: 'Every sign-in attempt on the servers (SSH, mail, databases, LXC panel) and on the Dashboard and Admin Console, by country, hour, service, host, IP and username.', icon: Security },
  linkedAccounts: { nav: 'Linked accounts', title: 'Linked accounts', description: 'Accounts that probably belong to one person, with the reason. For review: no account is suspended automatically.', icon: UserMultiple },
  signupFailures: { nav: 'Failed sign-ups', title: 'Failed sign-ups', description: 'Email addresses whose sign-up failed: refused by the signup guard (blocked domain, invalid) or stopped by an error (rate limit, captcha), by reason, domain and country.', icon: Security },
  conversion: { title: 'Conversion', description: 'How many people who sign up become paying customers: Chinese users, or any language or country, against all others.', icon: ChartBar },
  siteClicks: { nav: 'Website clicks', title: 'Website clicks', description: 'Where the visits of kmerhosting.com, the blog, the documentation, the Dashboard and the LXC portal come from, and what visitors click. Known robots are left out.', icon: ChartBar },
  audit: { title: 'Audit log', description: 'Who did what: administrative and security actions recorded by the platform.', icon: Report },
  oauth: { title: 'MCP connections', description: 'Review and revoke user-authorized ChatGPT, Claude and Gemini connections.', icon: Plug },
  maintenance: { title: 'Maintenance', description: 'Put the website, the customer Dashboard or the LXC platform in maintenance, with a reason and an expected return time.', icon: Construction },
} as const;

type SectionKey = keyof typeof sections;
type Dialog = UserDialog;
const LIST_LIMIT = 500;
const limits = [10, 25, 50, 100, 250, 500, 1000];
const navigationGroups: Array<{ label: string; icon: IconComponent; keys: SectionKey[] }> = [
  { label: 'Operations', icon: Dash, keys: ['overview', 'failedOperations', 'siteClicks', 'conversion', 'maintenance'] },
  { label: 'Customers and services', icon: UserMultiple, keys: ['users', 'services', 'partners', 'freeVps', 'lxcServers', 'lxcHosts', 'blockedDomains', 'blockedDomainUsers'] },
  { label: 'Billing', icon: Wallet, keys: ['payments', 'paymentsHealth', 'debts', 'renewals', 'offers', 'customPlans', 'referrals', 'affiliates', 'donations', 'cashback', 'refunds'] },
  { label: 'Customer operations', icon: Email, keys: ['messages', 'support', 'events', 'activity', 'newsletter'] },
  { label: 'Security and integrations', icon: Security, keys: ['security', 'abuseReports', 'abuseAlerts', 'linkedAccounts', 'loginAttempts', 'signupFailures', 'audit', 'oauth', 'apiKeys'] },
];
const sideNavModeStorageKey = 'kmerhosting_admin_sidenav_mode';
/** Sections that render one self-loading panel under the section heading. */
const panelSections: SectionKey[] = ['messages', 'maintenance', 'debts', 'apiKeys', 'newsletter', 'donations', 'cashback', 'offers', 'customPlans', 'partners', 'affiliates', 'refunds', 'freeVps', 'lxcServers', 'abuseReports', 'abuseAlerts', 'failedOperations', 'lxcHosts', 'blockedDomains', 'blockedDomainUsers', 'loginAttempts', 'linkedAccounts', 'signupFailures', 'conversion', 'siteClicks', 'audit', 'paymentsHealth'];
const renewalLimits = limits.map((limit) => ({ value: String(limit), text: `Next ${limit}` }));
const activityLimits = limits.map((limit) => ({ value: String(limit), text: `Show ${limit}` }));

/** Sidebar label: a short one where the page title is too long for the sidebar. */
function navLabel(key: SectionKey) {
  const section: { title: string; nav?: string } = sections[key];
  return section.nav ?? section.title;
}

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

export { SectionHeading };

export function AdminConsole(props: { session: SessionResponse; onSignOut: () => void }) {
  const confirm = useConfirm();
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
  const [users, setUsers] = createSignal<AdminUser[]>([]);
  const [renewals, setRenewals] = createSignal<Renewal[]>([]);
  const [activity, setActivity] = createSignal<AdminActivity[]>([]);
  const [oauthClients, setOauthClients] = createSignal<OAuthClient[]>([]);
  const [oauthConnections, setOauthConnections] = createSignal<OAuthConnection[]>([]);
  const [overview, setOverview] = createSignal<AdminOverviewResponse | null>(null);
  const [payments, setPayments] = createSignal<AdminPayment[]>([]);
  const [paymentsTotal, setPaymentsTotal] = createSignal<number | null>(null);
  const [usersTotal, setUsersTotal] = createSignal<number | null>(null);
  const [supportTickets, setSupportTickets] = createSignal<AdminSupportTicket[]>([]);
  const [affiliates, setAffiliates] = createSignal<AdminAffiliate[]>([]);
  const [productEvents, setProductEvents] = createSignal<AdminProductEvent[]>([]);
  const [authSessions, setAuthSessions] = createSignal<AdminAuthSession[]>([]);
  const [revokingSessionId, setRevokingSessionId] = createSignal<string | null>(null);
  const [renewalLimit, setRenewalLimit] = createSignal(50);
  const [activityLimit, setActivityLimit] = createSignal(250);
  const [activeSection, setActiveSection] = createSignal<SectionKey>('overview');
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [selectedRenewal, setSelectedRenewal] = createSignal<Renewal | null>(null);
  const [query, setQuery] = createSignal('');
  const [dialog, setDialog] = createSignal<Dialog>(null);
  const [history, setHistory] = createSignal<CreditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = createSignal(false);
  const [analysis, setAnalysis] = createSignal<AccountAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = createSignal(false);
  // Pages whose list has been read at least once: before that they show a placeholder.
  const [ready, setReady] = createSignal<ReadonlySet<SectionKey>>(new Set());
  const [impersonatingId, setImpersonatingId] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);

  /** One customer again after a change, instead of the whole list. A server that ignores `userId` sends them all. */
  const loadUser = async (userId: string) => {
    const result = await authRequest<{ users: AdminUser[] }>('/admin/users', { userId });
    const fresh = new Map(result.users.map((user) => [user.id, user]));
    setUsers((current) => [...current.map((user) => fresh.get(user.id) ?? user), ...result.users.filter((user) => user.id === userId && !current.some((item) => item.id === userId))]);
  };
  const loadUsers = async () => {
    const result = await authRequest<{ users: AdminUser[]; total?: number }>('/admin/users', {});
    setUsers(result.users);
    setUsersTotal(typeof result.total === 'number' ? result.total : null);
  };
  const loadRenewals = async (limit: number) => {
    const result = await authRequest<{ renewals: Renewal[] }>('/admin/renewals', { limit });
    setRenewals(result.renewals);
  };
  const loadActivity = async (limit: number) => {
    const result = await authRequest<{ activity: AdminActivity[] }>('/admin/activity', { limit });
    setActivity(result.activity);
  };
  const loadOAuth = async () => {
    const result = await authRequest<{ clients: OAuthClient[]; tokens: OAuthConnection[] }>('/admin/oauth/connections', {});
    setOauthClients(result.clients); setOauthConnections(result.tokens);
  };
  const loadOverview = async () => { setOverview(await authRequest<AdminOverviewResponse>('/admin/overview', {})); };
  /** One chart, or the figures, again. The answer holds that part only (or everything, from an older server). */
  const loadOverviewPart = async (part: OverviewPart) => {
    const next = await authRequest<Partial<AdminOverviewResponse>>('/admin/overview', { part });
    setOverview((current) => (current ? { overview: next.overview ?? current.overview, charts: { ...current.charts, ...next.charts } } : current));
  };
  const loadPayments = async () => {
    const result = await authRequest<{ payments: AdminPayment[]; total?: number }>('/admin/payments', { limit: LIST_LIMIT });
    setPayments(result.payments);
    setPaymentsTotal(typeof result.total === 'number' ? result.total : null);
  };
  const loadSupport = async () => {
    const result = await authRequest<{ tickets: AdminSupportTicket[] }>('/admin/support', { limit: 500 });
    setSupportTickets(result.tickets);
  };
  const loadAffiliates = async () => {
    const result = await authRequest<{ affiliates: AdminAffiliate[] }>('/admin/affiliates', {});
    setAffiliates(result.affiliates);
  };
  const loadEvents = async () => {
    const result = await authRequest<{ events: AdminProductEvent[] }>('/admin/events', { limit: 500 });
    setProductEvents(result.events);
  };
  const loadSessions = async () => {
    const result = await authRequest<{ sessions: AdminAuthSession[] }>('/admin/sessions', {});
    setAuthSessions(result.sessions);
  };

  onMount(() => {
    const requested = window.location.hash.replace(/^#/, '') as SectionKey;
    if (requested && Object.prototype.hasOwnProperty.call(sections, requested)) setActiveSection(requested);
  });

  // Each page reads only its own data, when it is opened, when its row limit changes and with its
  // refresh button. The answers are kept for five minutes (lib/parts.ts).
  const loadSection = (section: SectionKey) => {
    const renewalRows = renewalLimit();
    const activityRows = activityLimit();
    const loaders: Partial<Record<SectionKey, () => Promise<void>>> = {
      overview: loadOverview,
      users: loadUsers,
      services: loadUsers,
      payments: loadPayments,
      renewals: () => loadRenewals(renewalRows),
      support: loadSupport,
      referrals: loadAffiliates,
      events: loadEvents,
      activity: () => loadActivity(activityRows),
      security: loadSessions,
      oauth: loadOAuth,
    };
    const loader = loaders[section];
    if (!loader) return;
    void loader()
      .catch((reason) => setError(errorText(reason, 'Unable to load this administration section.')))
      .finally(() => setReady((current) => new Set(current).add(section)));
  };
  createEffect(on([activeSection, renewalLimit, activityLimit], ([section]) => loadSection(section)));

  const selected = createMemo(() => users().find((user) => user.id === selectedId()) || null);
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

  /** Rows whose text contains the search term (case-insensitive), or every row with no term. */
  const filtered = <T,>(rows: () => T[], text: (row: T) => string) => createMemo(() => {
    const term = query().trim().toLowerCase();
    return term ? rows().filter((row) => text(row).toLowerCase().includes(term)) : rows();
  });
  const sectionUsers = createMemo(() => activeSection() === 'debts' ? users().filter((user) => user.debts.some((debt) => Number(debt.balance_usd_micros) > 0)) : users());
  const filteredUsers = filtered(sectionUsers, (user) => `${user.email} ${user.full_name || ''} ${user.company_name || ''} ${user.customServices.map((service) => service.name).join(' ')}`);
  const filteredRenewals = filtered(renewals, (renewal) => `${renewal.customerEmail || ''} ${renewal.customerName || ''} ${renewal.name} ${renewal.plan || ''} ${renewal.product}`);
  const filteredOAuthConnections = filtered(oauthConnections, (connection) => `${connection.user_id} ${connection.client_id} ${connection.scopes.join(' ')}`);
  const filteredActivity = filtered(activity, (item) => `${item.customerEmail || ''} ${item.title} ${item.source} ${item.status}`);
  const filteredPayments = filtered(payments, (item) => `${item.customerEmail || ''} ${item.customerName || ''} ${item.gateway || ''} ${item.payment_method || ''} ${item.status} ${item.invoice_id || ''}`);
  const filteredSupport = filtered(supportTickets, (item) => `${item.customerEmail || ''} ${item.subject} ${item.message} ${item.status}`);
  const filteredAffiliates = filtered(affiliates, (item) => `${item.customerEmail || ''} ${item.customerName || ''} ${item.referral_code} ${item.status}`);
  const filteredEvents = filtered(productEvents, (item) => `${item.customerEmail || ''} ${item.product} ${item.event_type} ${item.title} ${item.message} ${item.severity}`);
  const filteredSessions = filtered(authSessions, (item) => `${item.email} ${item.full_name || ''} ${item.ip_address || ''} ${item.user_agent || ''} ${item.session_id}`);
  const refreshSelectedAnalysis = async () => {
    const id = selectedId();
    if (!id) return;
    const result = await authRequest<{ analysis: AccountAnalysis }>('/admin/users/analysis', { userId: id });
    if (selectedId() === id) setAnalysis(result.analysis);
  };

  const chooseSection = (next: SectionKey) => { setActiveSection(next); setQuery(''); setSelectedId(null); setHistory([]); setAnalysis(null); setSelectedRenewal(null); setError(null); };
  const revokeSession = async (session: AdminAuthSession) => {
    const confirmed = await confirm({ title: `Log out ${session.email}?`, body: <><p>This ends the active session immediately.</p><p>{session.ip_address || 'Unknown IP'} · {session.session_id}</p></>, confirmLabel: 'Log out session', danger: true });
    if (!confirmed) return;
    setRevokingSessionId(session.session_id);
    setError(null);
    try {
      await authRequest('/admin/sessions/revoke', { sessionId: session.session_id });
      setAuthSessions((current) => current.filter((item) => item.session_id !== session.session_id));
      setNotice(`Customer session revoked for ${session.email}.`);
    } catch (reason) {
      setError(errorText(reason, 'Unable to revoke the customer session.'));
    } finally {
      setRevokingSessionId(null);
    }
  };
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
    const find = () => users().find((candidate) => candidate.id === renewal.userId);
    if (!find() && renewal.userId) await loadUser(renewal.userId).catch((reason) => setError(errorText(reason, 'Unable to load this customer.')));
    const user = find();
    if (!user) { setError('This product renewal is not linked to a central customer account.'); return; }
    setSelectedId(user.id); setSelectedRenewal(renewal); setDialog('reminder');
  };

  const navigate = (key: SectionKey) => { chooseSection(key); window.history.pushState({}, '', `#${key}`); };
  const openCustomer = (user: AdminUser) => { navigate('users'); setSelectedId(user.id); };
  const openCustomerId = (userId: string) => { navigate('users'); setSelectedId(userId); };
  // Unread abuse alerts and failed operations for the bell, in one small request: every five minutes while the
  // console is on screen, and when the notifications are opened (in-app only, never email).
  const [abuseUnread, setAbuseUnread] = createSignal(0);
  const [failuresUnread, setFailuresUnread] = createSignal(0);
  const loadAbuseUnread = () => { forgetPart('admin_abuse_unread'); return dataToolsRequest<{ unread: number; failuresUnread?: number }>('admin_abuse_unread').then((r) => { setAbuseUnread(r.unread); setFailuresUnread(r.failuresUnread || 0); }).catch(() => undefined); };
  // New abuse reports for the menu: read once here, then given by the reports page. No timer.
  const [newReports, setNewReports] = createSignal(0);
  // Customers waiting for an answer, for the menu and the bell: with the alerts above, and from the Messages page.
  const [messages, setMessages] = createSignal({ waiting: 0, overdue: 0 });
  const loadMessages = () => dataToolsRequest<{ waiting: number; overdue: number }>('admin_messages_waiting').then(setMessages).catch(() => undefined);
  const menuCount = (key: SectionKey) => key === 'abuseReports' ? newReports() : key === 'messages' ? messages().waiting : 0;
  onMount(() => {
    if (canWrite()) void dataToolsRequest<{ newCount: number }>('admin_abuse_reports_new').then((r) => setNewReports(r.newCount)).catch(() => undefined);
    void loadAbuseUnread();
    void loadMessages();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') { void loadAbuseUnread(); void loadMessages(); } }, 5 * 60_000);
    onCleanup(() => window.clearInterval(timer));
  });
  const loadAttention = () => Promise.all([loadAbuseUnread(), loadMessages(), loadOverview()]).catch((reason) => setError(errorText(reason, 'Unable to load the notifications.')));
  createEffect(on(() => activeHeaderPanel() === 'notifications', (open) => { if (open) void loadAttention(); }));
  // The search window finds customers by name: their list is read when it opens.
  createEffect(on(paletteOpen, (open) => { if (open) void loadUsers().catch((reason) => setError(errorText(reason, 'Unable to load the customers.'))); }));
  // Notifications: what needs a look now.
  const attention = createMemo<AttentionItem[]>(() => {
    const current = overview();
    const late: AttentionItem = { id: 'messages', title: 'Customers waiting too long', detail: 'Messages without an answer after the time we promise.', count: messages().overdue, onOpen: () => { setActiveHeaderPanel(null); navigate('messages'); } };
    const abuse: AttentionItem = { id: 'abuse', title: 'New abuse alerts', detail: 'Suspicious traffic on customer LXC servers, to verify.', count: abuseUnread(), onOpen: () => { setActiveHeaderPanel(null); navigate('abuseAlerts'); } };
    const failures: AttentionItem = { id: 'failures', title: 'Failed operations', detail: 'They failed again after the automatic retry.', count: failuresUnread(), onOpen: () => { setActiveHeaderPanel(null); navigate('failedOperations'); } };
    return current ? [
      late,
      failures,
      abuse,
      { id: 'support', title: 'Open support requests', detail: 'Requests waiting for an answer or not closed.', count: current.overview.openSupportTickets, onOpen: () => { setActiveHeaderPanel(null); navigate('support'); } },
      { id: 'failed', title: 'Failed top-ups in 30 days', detail: 'Payments that did not complete.', count: current.overview.failedTopups30d, onOpen: () => { setActiveHeaderPanel(null); navigate('paymentsHealth'); } },
      { id: 'warnings', title: 'Warning events in 30 days', detail: 'Customer-facing warnings sent by the products.', count: current.overview.warningEvents30d, onOpen: () => { setActiveHeaderPanel(null); navigate('events'); } },
      { id: 'suspended', title: 'Suspended customers', detail: 'Accounts that cannot use their services.', count: current.overview.suspendedCustomers, onOpen: () => { setActiveHeaderPanel(null); navigate('users'); } },
    ] : [late, failures, abuse];
  });
  const attentionCount = () => attention().filter((item) => item.count > 0).length;
  const paletteItems = createMemo<PaletteItem[]>(() => [
    ...(canWrite() ? [{ id: 'action:create', group: 'actions' as const, label: 'Create customer', keywords: 'new account add', run: () => { navigate('users'); setDialog('create'); } }] : []),
    { id: 'action:theme', group: 'actions', label: isDark() ? 'Use light theme' : 'Use dark theme', keywords: 'theme dark light', run: toggleTheme },
    { id: 'action:dash', group: 'actions', label: 'Open the customer Dashboard', keywords: 'dash customer', run: () => window.open(dashUrl, '_blank', 'noopener,noreferrer') },
    ...navigationGroups.flatMap((group) => group.keys.map((key) => ({ id: `page:${key}`, group: 'pages' as const, label: navLabel(key), hint: group.label, keywords: `${sections[key].title} ${sections[key].description}`, run: () => navigate(key) }))),
    ...users().map((user) => ({ id: `customer:${user.id}`, group: 'customers' as const, label: user.full_name || user.email, hint: user.email, keywords: `${user.email} ${user.company_name || ''}`, run: () => openCustomer(user) })),
  ]);

  const userView = () => ['users', 'services', 'debts'].includes(activeSection());
  const activeRows = () => activeSection() === 'overview' ? 0
    : userView() ? filteredUsers().length
      : activeSection() === 'payments' ? filteredPayments().length
        : activeSection() === 'renewals' ? filteredRenewals().length
          : activeSection() === 'referrals' ? filteredAffiliates().length
            : activeSection() === 'support' ? filteredSupport().length
              : activeSection() === 'events' ? filteredEvents().length
                : activeSection() === 'activity' ? filteredActivity().length
                  : activeSection() === 'security' ? filteredSessions().length
                    : filteredOAuthConnections().length;

  const exportButton = () => (
    <Switch fallback={<ExportCsvButton filename={activeSection() === 'debts' ? 'debts' : 'customers'} disabled={!filteredUsers().length} headers={['Email', 'Name', 'Company', 'Status', 'Role', 'Credit USD', 'Debt USD', 'Registered', 'Last login']} rows={() => filteredUsers().map((user) => [user.email, user.full_name, user.company_name, user.status, user.role, Number(user.credit.balance_micros || 0) / 1_000_000, user.debts.reduce((sum, item) => sum + Number(item.balance_usd_micros || 0), 0) / 1_000_000, user.created_at, user.last_login_at])} />}>
      <Match when={activeSection() === 'payments'}>
        <ExportCsvButton filename="payments" disabled={!filteredPayments().length} headers={['Date', 'Customer', 'Gateway', 'Method', 'Status', 'Requested USD', 'Amount XAF', 'Invoice', 'Failure']} rows={() => filteredPayments().map((item) => [item.created_at, item.customerEmail, item.gateway, item.payment_method, item.status, Number(item.requested_usd_micros) / 1_000_000, item.amount_xaf, item.invoice_id, item.failure_reason])} />
      </Match>
      <Match when={activeSection() === 'renewals'}>
        <ExportCsvButton filename="renewals" disabled={!filteredRenewals().length} headers={['Due', 'Customer', 'Service', 'Plan', 'Product', 'Amount USD', 'Status']} rows={() => filteredRenewals().map((item) => [item.renewsAt, item.customerEmail, item.name, item.plan, item.product, item.amountMicros === null || item.amountMicros === undefined ? '' : Number(item.amountMicros) / 1_000_000, item.status])} />
      </Match>
    </Switch>
  );
  const truncation = () => (
    <Switch>
      <Match when={activeSection() === 'payments'}><TruncationNotice loaded={payments().length} total={paymentsTotal()} limit={LIST_LIMIT} /></Match>
      <Match when={activeSection() === 'renewals'}><TruncationNotice loaded={renewals().length} limit={renewalLimit()} /></Match>
      <Match when={userView() && activeSection() !== 'services'}><TruncationNotice loaded={users().length} total={usersTotal()} limit={LIST_LIMIT} /></Match>
    </Switch>
  );

  /** The self-loading panel of a panel section (see panelSections). */
  const sectionPanel = (section: SectionKey): JSX.Element => {
    switch (section) {
      case 'messages': return <MessagesPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} onOpenReports={() => navigate('abuseReports')} onWaiting={setMessages} />;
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
      case 'linkedAccounts': return <LinkedAccountsPanel onNotice={setNotice} onError={setError} onOpenCustomer={openCustomerId} />;
      case 'signupFailures': return <SignupFailuresPanel onError={setError} />;
      case 'conversion': return <ConversionPanel onError={setError} />;
      case 'siteClicks': return <ClicksPanel onError={setError} />;
      case 'refunds': return <RefundRequestsPanel onNotice={setNotice} onError={setError} />;
      case 'customPlans': return <CustomPlansPanel onNotice={setNotice} onError={setError} />;
      default: return <OffersPanel onNotice={setNotice} onError={setError} />;
    }
  };

  const partOf: Partial<Record<SectionKey, string>> = {
    users: '/admin/users', services: '/admin/users', payments: '/admin/payments', renewals: '/admin/renewals', support: '/admin/support', referrals: '/admin/affiliates',
    events: '/admin/events', activity: '/admin/activity', security: '/admin/sessions', oauth: '/admin/oauth/connections',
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
    <CommandPalette open={paletteOpen()} items={paletteItems()} onClose={() => setPaletteOpen(false)} />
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
                    action={<>
                      <Show when={userView() && canWrite()}><Button size="sm" renderIcon={Add} onClick={() => setDialog('create')}>Create customer</Button></Show>
                      <Show when={(userView() && section !== 'services') || section === 'payments' || section === 'renewals'}>{exportButton()}</Show>
                      <Show when={partOf[section]}>{(part) => <Refresh part={part()} label={sections[section].title.toLowerCase()} onRefresh={() => loadSection(section)} />}</Show>
                      <Show when={section === 'renewals'}><Select id="renewal-limit" size="sm" labelText="Rows" hideLabel value={String(renewalLimit())} options={renewalLimits} onChange={(event) => setRenewalLimit(Number(event.currentTarget.value))} /></Show>
                      <Show when={section === 'activity'}><Select id="activity-limit" size="sm" labelText="Rows" hideLabel value={String(activityLimit())} options={activityLimits} onChange={(event) => setActivityLimit(Number(event.currentTarget.value))} /></Show>
                    </>}
                  />
                  <div class="list-filters">
                    <Search size="sm" labelText="Search administration records" placeholder="Search customer, service, product or status" value={query()} onValue={setQuery} />
                    <Show when={ready().has(section)}><span class="list-count">{activeRows()} record{activeRows() === 1 ? '' : 's'}</span></Show>
                  </div>
                  {truncation()}
                  <Show when={ready().has(section)} fallback={<TableSkeleton columns={section === 'users' || section === 'services' ? 5 : 6} rows={8} label={`Loading ${sections[section].title.toLowerCase()}`} />}>
                  <Show when={section === 'payments'}><PaymentsPanel payments={filteredPayments()} /></Show>
                  <Show when={section === 'referrals'}><ReferralsPanel affiliates={filteredAffiliates()} onNotice={setNotice} onError={setError} /></Show>
                  <Show when={section === 'support'}><SupportPanel tickets={filteredSupport()} onChanged={() => void loadSupport()} /></Show>
                  <Show when={section === 'events'}><EventsPanel events={filteredEvents()} /></Show>
                  <Show when={activeSection() === 'security'}><SessionsPanel sessions={filteredSessions()} revokingId={revokingSessionId()} onRevoke={(session) => void revokeSession(session)} /></Show>
                  {/* Services: the selected customer's services first, the customer list below. */}
                  <Show when={section === 'services'}><div class="admin-analysis-slot"><Suspense fallback={<TableSkeleton label="Loading services" />}><AdminAccountAnalysisView analysis={analysis()} loading={analysisLoading()} onRefresh={refreshSelectedAnalysis} /></Suspense></div></Show>
                  <Show when={userView()}>
                    <TableContainer class="admin-table-container">
                      <Table size="lg" aria-label="Customer inventory">
                        <TableHead><TableRow><TableHeader>Email</TableHeader><TableHeader>Name</TableHeader><TableHeader>Status</TableHeader><TableHeader>Credit</TableHeader><TableHeader>Debt</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={filteredUsers()}>
                            {(user) => {
                              const debt = user.debts.reduce((sum, item) => sum + Number(item.balance_usd_micros || 0), 0);
                              return (
                                <TableRow class={selectedId() === user.id ? 'admin-row-selected' : undefined} tabIndex={0} onClick={() => setSelectedId(user.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(user.id); } }}>
                                  <TableCell>{user.email}</TableCell><TableCell>{user.full_name || '—'}</TableCell><TableCell><State type={statusTag(user.status)}>{user.status}</State></TableCell><TableCell>{formatUsdMicros(user.credit.balance_micros)}</TableCell><TableCell>{debt ? formatUsdMicros(debt) : 'None'}</TableCell>
                                </TableRow>
                              );
                            }}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                  <Show when={section === 'renewals'}>
                    <TableContainer class="admin-table-container">
                      <Table size="lg" aria-label="Unified renewal inventory">
                        <TableHead><TableRow><TableHeader>Due</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Service</TableHeader><TableHeader>Product</TableHeader><TableHeader>Amount</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={filteredRenewals()}>
                            {(renewal) => (
                              <TableRow>
                                <TableCell>{formatDate(renewal.renewsAt)}</TableCell><TableCell>{renewal.customerEmail || 'Unlinked'}</TableCell><TableCell><strong>{renewal.name}</strong><br /><small>{renewal.plan || renewal.product}</small></TableCell><TableCell><Tag size="sm" type="blue">{renewal.product}</Tag></TableCell><TableCell>{formatUsdMicros(renewal.amountMicros)}</TableCell><TableCell><State type={statusTag(renewal.status)}>{renewal.status}</State></TableCell>
                                <TableCell><Show when={canWrite()} fallback="—"><Button size="sm" kind="ghost" disabled={!renewal.userId} onClick={() => void remindRenewal(renewal)}>Remind</Button></Show></TableCell>
                              </TableRow>
                            )}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                  <Show when={section === 'oauth'}><McpConnectionsPanel clients={oauthClients()} connections={filteredOAuthConnections()} loading={false} onRefresh={loadOAuth} /></Show>
                  <Show when={section === 'activity'}>
                    <TableContainer class="admin-table-container">
                      <Table size="lg" aria-label="Last week reminder and email activity">
                        <TableHead><TableRow><TableHeader>Date</TableHeader><TableHeader>Type</TableHeader><TableHeader>Customer</TableHeader><TableHeader>Subject</TableHeader><TableHeader>Product</TableHeader><TableHeader>Status</TableHeader></TableRow></TableHead>
                        <TableBody>
                          <For each={filteredActivity()}>
                            {(item) => (
                              <TableRow>
                                <TableCell>{formatDate(item.occurredAt, true)}</TableCell><TableCell>{item.type}</TableCell><TableCell>{item.customerEmail || 'Unlinked'}</TableCell><TableCell><strong>{item.title}</strong><Show when={item.error}><br /><small>{item.error}</small></Show></TableCell><TableCell>{item.source}</TableCell><TableCell><State type={statusTag(item.status)}>{item.status}</State></TableCell>
                              </TableRow>
                            )}
                          </For>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Show>
                  <Show when={!activeRows() && section !== 'oauth'}><InlineNotification kind="info" lowContrast hideCloseButton title="No matching records" subtitle="Try another search or increase the row limit." /></Show>
                  </Show>
                </Layer>
              }
            >
              <Match when={activeSection() === 'overview'}>
                <OperationsOverview data={overview()} loading={!ready().has('overview')} onRefresh={loadOverview} onRefreshPart={(part) => loadOverviewPart(part).catch((reason) => setError(errorText(reason, 'Unable to refresh this part.')))} onCreateCustomer={canWrite() ? () => setDialog('create') : undefined} onNavigate={(key) => navigate(key as SectionKey)} />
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
      <Show when={userView() && activeSection() !== 'services' ? selected() : null}>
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
