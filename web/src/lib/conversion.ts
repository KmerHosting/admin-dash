/** Figures of the Conversion page (dashboard_admin_conversion in kmerhosting-supabase). */
export type Side = {
  signups: number; verified: number; free: number; freeOrWaiting: number; tried: number; credited: number; paid: number; again: number;
  medianDays: number | null; usd: number; suspended: number; suspendedPaid: number;
  plans: Array<{ plan: string; customers: number; orders: number; usd: number }>;
};
export type Conversion = {
  audience: Side; others: Side;
  months: Array<{ month: string; signups: number; credited: number; paid: number; usd: number; otherSignups: number; otherPaid: number; otherUsd: number }>;
  languages: Array<{ key: string; n: number }>; countries: Array<{ key: string; n: number }>;
  withoutCountry: number; otherCredit: { customers: number; usd: number }; chinaVisits: number; visitsSince: string | null;
};
export type StepKey = 'signups' | 'verified' | 'freeOrWaiting' | 'tried' | 'credited' | 'paid' | 'again';

export const STEPS: Array<{ key: StepKey; label: string; hint: string }> = [
  { key: 'signups', label: 'Signed up', hint: 'Accounts created in the period' },
  { key: 'verified', label: 'Email verified', hint: '' },
  { key: 'freeOrWaiting', label: 'Free service or waitlist', hint: 'Has a free service, asked for one or joined the waitlist' },
  { key: 'tried', label: 'Tried to add credit', hint: 'Started a payment, completed or not' },
  { key: 'credited', label: 'Added credit', hint: 'Real money received' },
  { key: 'paid', label: 'First paid order', hint: 'Paid with real money and not refunded' },
  { key: 'again', label: 'Paid again', hint: 'Another order or a renewal, at least a day later' },
];

/** Share of the sign-ups in percent; null when nobody signed up. */
export const share = (value: number, signups: number) => (signups ? (value / signups) * 100 : null);

/** "0%", "0.4%", "12%": small shares keep a decimal, a part is never shown as nothing or as everything. */
export function shareText(value: number, signups: number) {
  const percent = share(value, signups);
  if (percent === null) return '';
  if (percent === 0 || percent === 100) return `${percent}%`;
  if (percent < 0.1) return 'under 0.1%';
  return percent < 10 ? `${percent.toFixed(1)}%` : `${Math.min(99, Math.round(percent))}%`;
}

/** The plans of both groups in one list, most money first. */
export function mergePlans(audience: Side['plans'], others: Side['plans']) {
  const none = { customers: 0, orders: 0, usd: 0 };
  const names = [...new Set([...audience, ...others].map((item) => item.plan))];
  return names
    .map((plan) => ({ plan, audience: audience.find((item) => item.plan === plan) ?? none, others: others.find((item) => item.plan === plan) ?? none }))
    .sort((a, b) => b.audience.usd - a.audience.usd || b.others.usd - a.others.usd || a.plan.localeCompare(b.plan));
}

/** Start of a period in days, at midnight UTC so that the same question keeps the same answer in memory. */
export function periodStart(days: number, now = Date.now()) {
  return new Date(Math.floor(now / 86_400_000 - days) * 86_400_000).toISOString();
}
