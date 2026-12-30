export type SessionResponse = {
  user: { id: string; email: string; fullName: string; role: string; emailVerifiedAt: string | null; createdAt: string };
  session: { token: string; expiresAt: string };
};

export type AdminLoginChallenge = { challengeKey: string; expiresAt: string; destination: string };

export type CustomService = {
  id: string;
  user_id: string;
  service_type: 'kvm_vps' | 'tiny_vps' | 'shared_hosting' | 'custom_hosting' | 'custom_domain';
  name: string;
  status: string;
  summary: string;
  details: Record<string, unknown>;
  source_created_at: string | null;
  source_updated_at: string | null;
};

export type CreditEntry = {
  id: string;
  amount_micros: number;
  balance_after_micros: number;
  entry_type: string;
  source_product: string;
  description: string;
  created_at: string;
};

export type AdminUser = {
  id: string;
  email: string;
  full_name: string;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  company_name: string | null;
  phone: string | null;
  country_code: string | null;
  whatsapp: string | null;
  address: string | null;
  city: string | null;
  state_region: string | null;
  postal_code: string | null;
  country: string | null;
  preferred_language: string;
  timezone: string | null;
  preferred_contact_method: 'email' | 'phone' | 'whatsapp';
  profile_photo_url: string | null;
  bio: string | null;
  website: string | null;
  notification_preferences: Record<string, unknown>;
  role: string;
  status: string;
  email_verified_at: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
  customServices: CustomService[];
  debts: Array<{ id: string; balance_usd_micros: number; currency: 'USD'; status: string; due_date: string | null }>;
  credit: { user_id: string; balance_micros: number; updated_at: string | null };
};

export type Renewal = {
  id: string;
  product: string;
  userId: string | null;
  customerEmail: string | null;
  customerName: string | null;
  name: string;
  plan: string | null;
  status: string;
  renewsAt: string;
  amountMicros: number | null;
  currency: 'USD';
  autoRenew: boolean;
  managementMode: string;
};

export type AdminActivity = {
  id: string;
  type: 'reminder' | 'email';
  source: string;
  userId: string | null;
  customerEmail: string | null;
  customerName: string | null;
  title: string;
  detail: string;
  status: string;
  occurredAt: string;
  error?: string | null;
};

export type ImpersonationStartResponse = {
  authorizeUrl: string;
  expiresAt: string;
  target: SessionResponse['user'];
};

export type AccountAnalysisService = {
  id: string;
  product: string;
  category: string;
  name: string;
  plan: string | null;
  status: string;
  renewsAt: string | null;
  activatedAt: string | null;
  autoRenew?: boolean;
  renewalPriceUsd?: number | null;
  renewalPrice?: number | null;
  renewalCurrency?: string | null;
  managementMode?: string;
  billingHold?: boolean;
  details: Record<string, unknown>;
};

export type AccountAnalysis = {
  account: { id: string; email: string; fullName: string | null; status: string; createdAt: string; lastLoginAt: string | null; creditUsd: number; creditUpdatedAt: string | null; outstandingDebtUsd: number };
  summary: { services: number; activeServices: number; renewalsWithin30Days: number; paidReceiptsUsd: number; apiCalls: number; apiCostUsd: number };
  services: AccountAnalysisService[];
  products: Array<{ product: string; linkedAt: string; lastSeenAt: string | null; serviceCount: number }>;
  charts: {
    servicesByCategory: Array<{ label: string; value: number }>;
    servicesByStatus: Array<{ label: string; value: number }>;
    billingByMonth: Array<{ label: string; valueUsd: number }>;
    renewalsByMonth: Array<{ label: string; value: number }>;
    apiUsageByProduct: Array<{ label: string; calls: number; costUsd: number }>;
  };
};

export type OAuthClient = {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  /** Set when an administrator approved the client for terminal, credential and reinstall scopes. */
  approved_at?: string | null;
};

export type OAuthConnection = {
  id: string;
  client_id: string;
  user_id: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
  revoked_at: string | null;
};


export type AdminOverview = {
  customers: number;
  newCustomers14d: number;
  activeCustomers: number;
  suspendedCustomers: number;
  services: number;
  activeServices: number;
  renewals30d: number;
  availableCreditUsd: number;
  outstandingDebtUsd: number;
  completedTopups30d: number;
  completedTopupUsd30d: number;
  failedTopups30d: number;
  openSupportTickets: number;
  activeAffiliates: number;
  affiliateLiabilityUsd: number;
  activeSessions: number;
  warningEvents30d: number;
};

/** A point of a chart: `key` is its start, in seconds. */
export type TimePoint = { key: number; value: number };
export type AdminOverviewResponse = {
  overview: AdminOverview;
  /** The figures of the chosen period. */
  period: { newCustomers: number; completedTopups: number; completedTopupUsd: number; failedTopups: number; warningEvents: number };
  charts: {
    signupSeries: TimePoint[];
    topupSeries: TimePoint[];
    servicesByType: Array<{ label: string; value: number }>;
  };
};

export type AdminPayment = {
  id: string;
  user_id: string;
  invoice_id: string | null;
  transaction_uuid: string | null;
  requested_usd_micros: number;
  amount_xaf: number;
  provider_amount: string | null;
  status: string;
  payment_method: string | null;
  failure_reason: string | null;
  gateway: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  customerEmail: string | null;
  customerName: string | null;
};

export type AdminSupportTicket = {
  id: string;
  user_id: string;
  recipient: string;
  subject: string;
  message: string;
  status: string;
  // Absent on a request sent before customers could choose it.
  priority?: string | null;
  created_at: string;
  submitted_at: string | null;
  updated_at?: string | null;
  last_reply_at?: string | null;
  last_reply_by?: 'customer' | 'staff' | null;
  closed_at?: string | null;
  reference?: string;
  last_error: string | null;
  customer_rating?: 'up' | 'down' | null;
  customer_rating_comment?: string | null;
  customer_rated_at?: string | null;
  customerEmail: string | null;
  customerName: string | null;
};

export type AdminAffiliate = {
  user_id: string;
  referral_code: string;
  commission_bps: number;
  status: string;
  created_at: string;
  updated_at: string;
  customerEmail: string | null;
  customerName: string | null;
  referrals: number;
  pendingMicros: number;
  availableMicros: number;
  paidMicros: number;
  grossMicros: number;
  commissionCount: number;
};

export type AdminProductEvent = {
  id: string;
  user_id: string;
  product: string;
  event_type: string;
  title: string;
  message: string;
  severity: string;
  action_url: string | null;
  occurred_at: string;
  read_at: string | null;
  customerEmail: string | null;
  customerName: string | null;
};

export type AdminAuthSession = {
  session_id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  created_at: string;
  updated_at: string | null;
  refreshed_at: string | null;
  user_agent: string | null;
  ip_address: string | null;
  aal: string;
  last_seen_at: string;
  expires_at: string;
  inactivity_expires_at: string;
};
