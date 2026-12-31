// UTC is the only reference for the times shown and typed in this console, never the browser's zone.

/** "2026-12-31T23:59:59", the value of a date and time field, in UTC. `length` 16 leaves the seconds out. */
export function toUtcInput(iso: string | null | undefined, length: 16 | 19 = 16) {
  if (!iso) return '';
  const value = new Date(iso);
  return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, length);
}

/** The ISO time of a date and time field typed in UTC. */
export const fromUtcInput = (value: string) => (value ? new Date(`${value}Z`).toISOString() : '');

/** 00:00 UTC, `days` days from now: offers end at the change of the day. */
export function utcMidnight(days: number, now = Date.now()) {
  const value = new Date(now + days * 86_400_000);
  value.setUTCHours(0, 0, 0, 0);
  return value.toISOString();
}

const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const read = (value: string | number | Date) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date; };

/** "31 Dec 2026", the day in UTC. */
export const utcDay = (value: string | number | Date) => { const date = read(value); return date ? DAY.format(date) : '—'; };

/** "10:59 PM UTC". */
export const utcTime = (value: string | number | Date) => { const date = read(value); return date ? `${TIME.format(date).replace(/\s/g, ' ')} UTC` : '—'; };

/** "31 Dec 2026, 10:59 PM UTC". */
export const utcDateTime = (value: string | number | Date) => { const date = read(value); return date ? `${DAY.format(date)}, ${utcTime(date)}` : '—'; };
