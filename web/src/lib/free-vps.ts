import { createSignal } from 'solid-js';
import { dataToolsRequest } from './api';

// Free VPS invitations and requests (admin-data-tools admin_free_vps_* actions): types, rules and
// the sending of invitations in groups. The server checks every rule again.

import type { SuspendedLink } from './linked-accounts';

export type WaitlistState = 'waiting' | 'invited' | 'expired' | 'requested' | 'has_vps';
export type WaitlistEntry = {
  id: string; email: string; locale: string; notified_at: string | null; created_at: string; signupAt: string | null; country: string | null;
  invited_at: string | null; invite_expires_at: string | null; invite_email_status: 'sent' | 'failed' | null; state: WaitlistState;
  linkedToSuspended?: SuspendedLink | null;
};
export type HostLevel = 'ok' | 'busy' | 'full';
export type HostLoad = {
  id: string; name: string; ramUsedMb: number | null; ramMaxMb: number | null; diskUsedGb: number | null; diskMaxGb: number | null;
  /** Measured in the last 20 minutes, null when not known. The Mb and Gb figures above are what the plans reserve. */
  cpuPercent: number | null; ramPercent: number | null; swapPercent: number | null; diskPercent: number | null; level: HostLevel;
};
export type Capacity = { freeVpsUsed: number; freeVpsMax: number; hosts: HostLoad[] };
/** `total` is everybody, `matching` the people who joined in the period asked for. */
export type Waitlist = { total: number; matching?: number; entries: WaitlistEntry[]; capacity?: Capacity | null };

export type FreeVpsRequest = {
  id: string; user_id: string; host_id: string; distribution: string; hostname: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'; reject_reason: string | null; cancel_reason?: string | null; request_ip: string | null; request_country: string | null;
  provision_error: string | null; created_at: string; reviewed_at: string | null;
  email: string; signupAt: string | null; profileCountry: string | null; lastSignInAt: string | null;
  linkedToSuspended?: SuspendedLink | null;
  /** Private links, valid for 10 minutes. */
  screenshots?: string[]; appSlug?: string | null; appDomain?: string | null;
};

/** Links expire after 10 minutes: load new ones a little before. */
export const LINK_LIFETIME_MS = 9 * 60_000;
export const INVITE_GROUP = 50;

export const STATE_LABELS: Record<WaitlistState, string> = {
  waiting: 'Waiting', invited: 'Invited', expired: 'Expired', requested: 'Request sent', has_vps: 'Has a VPS',
};
export const STATE_TONES = { waiting: 'warning', invited: 'info', expired: 'neutral', requested: 'info', has_vps: 'success' } as const;
export const LEVEL_LABELS: Record<HostLevel, string> = { ok: 'OK', busy: 'Busy', full: 'Full' };
export const LEVEL_TONES = { ok: 'success', busy: 'warning', full: 'error' } as const;

/** Only people without an open invitation, a pending request or a Free VPS can be invited. */
export const canInvite = (entry: WaitlistEntry) => entry.state === 'waiting' || entry.state === 'expired';

/** The people to show, longest wait first. */
export function filterWaitlist(entries: WaitlistEntry[], query: string, state: string) {
  const needle = query.trim().toLowerCase();
  return entries
    .filter((entry) => (!state || entry.state === state) && (!needle || entry.email.toLowerCase().includes(needle)))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** The load measured in the last 20 minutes, only the figures that are known. */
export function hostLoadText(host: HostLoad) {
  const figures = [['processor', host.cpuPercent], ['memory', host.ramPercent], ['swap', host.swapPercent], ['disk', host.diskPercent]] as const;
  const text = figures.filter(([, value]) => value != null).map(([name, value]) => `${name} ${Math.round(value as number)}%`).join(', ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Load not measured recently';
}

/** What to say before inviting `people` more. It never stops the administrator. */
export function capacityWarning(capacity: Capacity | null | undefined, people: number) {
  if (!capacity) return 'The load of the servers is not known right now. You can still continue.';
  const names = (level: HostLevel) => capacity.hosts.filter((host) => host.level === level).map((host) => host.name);
  const parts: string[] = [];
  const full = names('full');
  const busy = names('busy');
  if (full.length) parts.push(`${full.join(' and ')} ${full.length > 1 ? 'are' : 'is'} full.`);
  if (busy.length) parts.push(`${busy.join(' and ')} ${busy.length > 1 ? 'are' : 'is'} busy.`);
  if (full.length || busy.length) parts.push('More VPS can slow down the customers already there.');
  const left = Math.max(0, capacity.freeVpsMax - capacity.freeVpsUsed);
  if (people > left) parts.push(left ? `Only ${left} of ${capacity.freeVpsMax} Free VPS places are left.` : `All ${capacity.freeVpsMax} Free VPS places are used.`);
  return parts.length ? `${parts.join(' ')} You can still continue.` : undefined;
}

/** In `failed` although the invitation is open: only its email did not leave. */
export const invitedWithoutEmail = (entry: WaitlistEntry | undefined) => entry?.state === 'invited' && entry.invite_email_status === 'failed';

export type InviteAnswer = { invited: number | string[]; failed: Array<{ id: string; email: string; reason: string }> };
export type InviteResult = {
  invited: number;
  failed: InviteAnswer['failed'];
  /** People of the group the server gave no clear answer for: they may be invited. */
  unconfirmed: string[];
  /** People of the groups that were not sent after that. */
  notSent: string[];
  error: string;
};

/**
 * Sends the invitations one group after another. A group without a clear answer is never sent
 * again and stops the run, so nobody gets two emails.
 */
export async function sendInvites(ids: string[], send: (ids: string[]) => Promise<InviteAnswer>, onProgress: (done: number, total: number) => void): Promise<InviteResult> {
  const all = [...new Set(ids)];
  const result: InviteResult = { invited: 0, failed: [], unconfirmed: [], notSent: [], error: '' };
  onProgress(0, all.length);
  for (let start = 0; start < all.length; start += INVITE_GROUP) {
    const group = all.slice(start, start + INVITE_GROUP);
    try {
      const answer = await send(group);
      result.invited += Array.isArray(answer.invited) ? answer.invited.length : Number(answer.invited) || 0;
      result.failed.push(...(answer.failed || []));
    } catch (error) {
      result.unconfirmed = group;
      result.notSent = all.slice(start + INVITE_GROUP);
      result.error = error instanceof Error ? error.message : 'No answer from the server.';
      return result;
    }
    onProgress(start + group.length, all.length);
  }
  return result;
}

// The run lives here, not in the panel: it continues when the administrator opens another page of
// the console, and coming back shows its progress instead of offering to send again.
const [inviteProgress, setInviteProgress] = createSignal<{ done: number; total: number } | null>(null);
const [inviteResult, setInviteResult] = createSignal<InviteResult | null>(null);
export { inviteProgress, inviteResult };
export const clearInviteResult = () => setInviteResult(null);

const keepPage = (event: BeforeUnloadEvent) => { event.preventDefault(); };

export async function startInvites(ids: string[]) {
  if (inviteProgress() || !ids.length) return null;
  setInviteResult(null);
  setInviteProgress({ done: 0, total: ids.length });
  window.addEventListener('beforeunload', keepPage);
  try {
    const result = await sendInvites(ids, (group) => dataToolsRequest<InviteAnswer>('admin_free_vps_invite', { ids: group }), (done, total) => setInviteProgress({ done, total }));
    setInviteResult(result);
    return result;
  } finally {
    window.removeEventListener('beforeunload', keepPage);
    setInviteProgress(null);
  }
}

/** Approved, then stopped before the VPS was made (the domain no longer points to the server). */
export const approvalStopped = (row: Pick<FreeVpsRequest, 'status' | 'provision_error'>) => row.status === 'pending' && Boolean(row.provision_error);

const APP_NAMES: Record<string, string> = { freshrss: 'FreshRSS' };
export const appName = (slug: string) => APP_NAMES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);
