// Account protection: what the page shows. The rules and the decisions are in the database.

export type ProtectionState = 'watch' | 'held' | 'suspended' | 'confirmed' | 'cleared';
export type Signal = { rule: string; points: number; detail?: { accounts?: Array<{ id: string; email: string }>; names?: string[]; email?: string; alerts?: string[]; reports?: string[]; count?: number } };
export type ProtectionCase = {
  id: string; email: string; name: string | null; country: string | null; createdAt: string; status: string;
  state: ProtectionState; score: number; signals: Signal[]; openedAt: string; updatedAt: string; suspendedAt: string | null;
  decidedAt: string | null; decidedBy: string | null; note: string | null;
  notice: 'none' | 'pending' | 'sending' | 'sent' | 'failed'; noticeKind: string | null; noticeAt: string | null; replyBy: string | null; repliedAt: string | null;
  balanceMicros: number; services: number; vpsRunning: number; refused: number; established: boolean;
};
export type ProtectionEvent = { kind: string; score: number | null; details: { note?: string | null; product?: string; name?: string | null; signals?: Signal[] }; at: string; by: string | null };
export type ProtectionSettings = { mode: 'off' | 'hold' | 'auto'; holdAt: number; suspendAt: number; establishedDays: number; replyHours: number; suspendHosting: boolean; lastScanAt?: string | null };
export type ProtectionRule = { key: string; label: string; description: string; enabled: boolean; points: number };
export type ProtectionName = { kind: 'name' | 'word'; value: string; source: string; note: string | null; account: string | null; createdAt: string };
export type ProtectionSetup = { settings: ProtectionSettings; rules: ProtectionRule[]; names: ProtectionName[] };
export type ProtectionStats = {
  figures: { toReview: number; held: number; suspendedBySystem: number; suspendedByAdmin: number; refused: number; mistakes: number; notices: number; noticesFailed: number; frozenMicros: number };
  rules: Array<{ rule: string; label: string; accounts: number; confirmed: number; cleared: number }>;
  products: Array<{ product: string; refused: number }>;
  days: Array<{ day: string; held: number; suspended: number; refused: number }>;
};
export type Decision = 'clear' | 'confirm' | 'suspend' | 'hold';

export const STATES: Record<ProtectionState, { text: string; tone: 'error' | 'warning' | 'neutral' | 'success' }> = {
  suspended: { text: 'Suspended, to check', tone: 'error' },
  held: { text: 'Orders held', tone: 'warning' },
  confirmed: { text: 'Suspended', tone: 'error' },
  watch: { text: 'Watched', tone: 'neutral' },
  cleared: { text: 'Trusted', tone: 'success' },
};

const EVENTS: Record<string, string> = {
  held: 'Orders held', suspended: 'Account suspended', order_refused: 'Order refused', cleared: 'Marked as trusted', restored: 'Account reactivated',
  confirmed: 'Suspension confirmed', notice_sent: 'Email sent to the customer', notice_failed: 'Email to the customer failed',
};
const PRODUCTS: Record<string, string> = { hosting: 'Shared Hosting', domain: 'Domain', emails: 'Email Hosting' };
export const productName = (key: string) => PRODUCTS[key] ?? key;

/** What waits for a decision. */
export const toReview = (row: Pick<ProtectionCase, 'state' | 'decidedAt'>) => (row.state === 'held' || row.state === 'suspended') && !row.decidedAt;

/** The facts behind a signal, in one line. */
export function signalFacts({ detail }: Signal): string {
  if (!detail) return '';
  return [detail.accounts?.map((account) => account.email).join(', '), detail.email, detail.names?.join(', '), detail.alerts?.map((alert) => alert.replace(/_/g, ' ')).join(', '), detail.reports?.join(', '), detail.count ? `${detail.count} in total` : '']
    .filter(Boolean).join(', ');
}

export function eventText(event: ProtectionEvent): string {
  const text = EVENTS[event.kind] ?? event.kind;
  return event.kind === 'order_refused' ? `${text}: ${[productName(event.details.product ?? ''), event.details.name].filter(Boolean).join(', ')}` : text;
}

/** Where the 48 hours stand. */
export function replyText(row: Pick<ProtectionCase, 'notice' | 'noticeKind' | 'replyBy' | 'repliedAt'>, now = Date.now()): string {
  if (row.repliedAt) return 'The customer wrote to us';
  if (row.notice === 'failed') return 'The email could not be sent';
  if (row.notice === 'pending' || row.notice === 'sending') return 'The email is leaving';
  if (row.noticeKind !== 'suspended' || row.notice !== 'sent' || !row.replyBy) return '';
  const hours = Math.ceil((Date.parse(row.replyBy) - now) / 3_600_000);
  return hours > 0 ? `${hours} ${hours === 1 ? 'hour' : 'hours'} left to answer` : 'No answer in time';
}

/** What can be decided for an account in this state. */
export function decisions(row: Pick<ProtectionCase, 'state' | 'status'>): Decision[] {
  if (row.status === 'suspended') return row.state === 'suspended' ? ['confirm', 'clear'] : ['clear'];
  return row.state === 'held' ? ['suspend', 'clear'] : row.state === 'cleared' ? ['hold', 'suspend'] : ['hold', 'suspend', 'clear'];
}
