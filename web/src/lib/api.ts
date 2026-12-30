/**
 * The only module that calls the backend: the Supabase Edge Functions of KmerHosting/kmerhosting-supabase, with the
 * publishable key and the admin session token (ported from lib/auth.ts, unchanged in behaviour).
 * Every admin authorisation check is enforced by those functions; this client only stores the
 * session in sessionStorage and drops it when the backend says it is missing or expired.
 */
import type { SessionResponse } from './admin-types';
import { describeRequest, forgetAll, readPart } from './parts';

// Build-time values, with the names of the Next.js app (see vite.config.ts and .env.example).
const apiUrl = import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const storageKey = 'kmerhosting_admin_session_v2';

export function storedSession(): SessionResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) as SessionResponse : null;
    if (!parsed?.session?.token || !['admin', 'support'].includes(parsed.user.role) || new Date(parsed.session.expiresAt).getTime() <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearStoredSession() {
  window.sessionStorage.removeItem(storageKey);
}

export function saveStoredSession(session: SessionResponse) {
  window.sessionStorage.setItem(storageKey, JSON.stringify(session));
}

/** Reads go through the memory of lib/parts.ts; a change empties it once it is done, also when it failed. */
async function request<T>(functionPath: string, body: Record<string, unknown>): Promise<T> {
  const { part, key, kind } = describeRequest(functionPath, body);
  if (kind === 'read') return readPart(part, key, () => send<T>(functionPath, body));
  if (kind === 'neutral') return send<T>(functionPath, body);
  try { return await send<T>(functionPath, body); } finally { forgetAll(); }
}

async function send<T>(functionPath: string, body: Record<string, unknown>): Promise<T> {
  if (!apiUrl || !publishableKey) throw new Error('Sign-in is not configured.');
  const session = storedSession();
  const response = await fetch(`${apiUrl}${functionPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: publishableKey,
      ...(session ? { Authorization: `Bearer ${session.session.token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(payload?.error?.code || '');
    if (response.status === 401 && ['admin_session_required', 'admin_session_expired'].includes(code)) {
      clearStoredSession();
      if (typeof window !== 'undefined') window.location.assign('/');
    }
    throw new Error(payload?.error?.message || 'Unable to complete this request.');
  }
  return payload as T;
}

export async function authRequest<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return request<T>(`/functions/v1/dashboard-auth${path}`, body);
}

export async function serviceAdminRequest<T>(path: '/auto-renew' | '/cancellation' | '/renew' | '/status' | '/retry' | '/reseller-password', body: Record<string, unknown>): Promise<T> {
  return request<T>(`/functions/v1/dashboard-service-admin${path}`, body);
}


export async function adminSignOut() {
  try {
    await authRequest('/admin/auth/logout', {});
  } finally {
    clearStoredSession();
    forgetAll();
  }
}

export type PlatformTarget = 'website' | 'dash' | 'lxc';
export type PlatformTargetState = { maintenance: boolean; reason: string | null; expectedEnd: string | null; updatedAt: string | null };
export type PlatformStatusResponse = { targets: Record<PlatformTarget, PlatformTargetState> };

// Maintenance switch of the website, the customer Dashboard and the LXC platform.
export function platformStatus(): Promise<PlatformStatusResponse> {
  return readPart('platform-status', 'platform-status', readPlatformStatus);
}

async function readPlatformStatus(): Promise<PlatformStatusResponse> {
  if (!apiUrl) throw new Error('Sign-in is not configured.');
  // Public read; cache-busted so the console always shows what was just saved.
  const response = await fetch(`${apiUrl}/functions/v1/dashboard-platform-status?t=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Unable to load the platform status.');
  return response.json() as Promise<PlatformStatusResponse>;
}

export async function setPlatformStatus(body: { target: PlatformTarget | 'all'; maintenance: boolean; reason?: string; expectedEnd?: string | null }): Promise<PlatformStatusResponse> {
  return request<PlatformStatusResponse>('/functions/v1/dashboard-platform-status', body);
}

// Promotional banners of the website, the Dashboard and LXC (dashboard-site-campaigns, admin only).
export async function siteCampaignsRequest<T>(body: Record<string, unknown>): Promise<T> {
  return request<T>('/functions/v1/dashboard-site-campaigns', body);
}

// Custom LXC plans for one customer (dash repo, dashboard-lxc-offers).
export async function customOffersRequest<T>(body: Record<string, unknown>): Promise<T> {
  return request<T>('/functions/v1/dashboard-lxc-offers', body);
}

/** Partner program (applications, agreements to sign, partners): dash repo, partner-program function. */
export async function partnerProgramRequest<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  return request<T>('/functions/v1/partner-program', { ...body, action });
}

/** Affiliate program for promoters (applications, affiliate accounts, commissions): dash repo, affiliate-program function. */
export async function affiliateProgramRequest<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  return request<T>('/functions/v1/affiliate-program', { ...body, action });
}

/** Debts, customer API keys, newsletter subscribers, donations and cashback: dash repo, admin-data-tools function. */
export async function dataToolsRequest<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  return request<T>('/functions/v1/admin-data-tools', { ...body, action });
}

// Login-attempt journal (KmerHosting/kmerhosting-supabase#44): every sign-in on the servers (SSH,
// mail, databases, LXC panel) and on the Dashboard and Admin Console.
export type LoginAttemptFilters = { from: string; to: string; host?: string; service?: string; result?: string; country?: string; entry?: string };
export type LoginBucket = { key: string | number; attempts: number; failures: number; ips?: number; country?: string | null; services?: string; entries?: string | null; lastSeen?: string };
export type LoginSummary = {
  totals: { attempts: number; failures: number; successes: number; distinctIps: number; countries: number };
  byCountry: LoginBucket[]; byHourOfDay: LoginBucket[]; byService: LoginBucket[]; byHost: LoginBucket[]; byDay: LoginBucket[];
  topIps: LoginBucket[]; topUsernames: LoginBucket[]; byEntry?: LoginBucket[];
  /** Hour by hour, for periods up to three days. */
  byTime?: Array<{ key: number; attempts: number }>;
  hosts: string[]; services: string[]; entries?: string[];
  olderDaily: { attempts?: number | null; failures?: number | null };
};
export type LoginAttemptRow = { hour: string; host: string; service: string; ip: string; result: string; username: string; country: string | null; attempts: number; last_seen: string; entry?: string };

export async function loginAttemptsSummary(filters: LoginAttemptFilters & { part?: string }) {
  return authRequest<{ from: string; to: string; summary: LoginSummary }>('/admin/security/logins', filters);
}

export async function loginAttemptsRows(filters: LoginAttemptFilters) {
  return authRequest<{ rows: LoginAttemptRow[] }>('/admin/security/logins', { ...filters, mode: 'rows' });
}

export type SignupFailureFilters = { from: string; to: string; reason?: string; country?: string; domain?: string; entry?: string };
export type SignupFailureSummary = {
  totals: { attempts: number; emails: number; domains: number; ips: number };
  byReason: Array<{ key: string; attempts: number }>; byDomain: Array<{ key: string; attempts: number }>; byCountry: Array<{ key: string; attempts: number }>; byEntry?: Array<{ key: string; attempts: number }>;
  recent: Array<{ occurredAt: string; email: string; reason: string; source: string; entry?: string; ip: string | null; country: string | null }>;
};
export type SignupFailureRow = { occurred_at: string; email: string; domain: string; reason: string; source: string; ip: string | null; country: string | null; user_agent: string | null; entry?: string };

export async function signupFailuresSummary(filters: SignupFailureFilters & { part?: string }) {
  return authRequest<{ summary: SignupFailureSummary }>('/admin/security/signups', filters);
}

export async function signupFailuresRows(filters: SignupFailureFilters) {
  return authRequest<{ rows: SignupFailureRow[] }>('/admin/security/signups', { ...filters, mode: 'rows' });
}

export type BlockedDomainUser = {
  user_id: string; email: string; domain: string; reason: string; created_at: string; last_sign_in_at: string | null;
  active_services: number; free_services: number; service_names: string | null;
};

export async function blockedDomainUsers() {
  return authRequest<{ rows: BlockedDomainUser[] }>('/admin/security/blocked-domain-users', {});
}
