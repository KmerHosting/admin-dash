import { createSignal, type Accessor } from 'solid-js';

// The period of a list or a chart. One hour by default, so a page opens fast; the other choices and a
// custom time (45 minutes, 3 days…) are asked for by the administrator. A period is a number of minutes,
// ANY_TIME for no limit. The choice of each list is remembered until the console is closed.

const HOUR = 60;
const DAY = 24 * HOUR;
export const ANY_TIME = 0;
export const DEFAULT_PERIOD = HOUR;
export const PRESETS = [HOUR, 6 * HOUR, DAY, 7 * DAY, 30 * DAY, 90 * DAY];
/** Nothing is kept longer than this by the lists that have a period. */
export const MAX_PERIOD = 730 * DAY;
/** What the security and visit records keep, and the longest question they answer. */
export const MAX_REPORT = 90 * DAY;
export const UNITS = [{ value: '1', text: 'minutes' }, { value: String(HOUR), text: 'hours' }, { value: String(DAY), text: 'days' }];

const plural = (count: number, unit: string) => (count === 1 ? unit : `${count} ${unit}s`);
/** "hour", "6 hours", "24 hours", "7 days", "90 minutes". */
export function periodLength(minutes: number) {
  if (minutes === DAY) return '24 hours';
  if (minutes % DAY === 0) return plural(minutes / DAY, 'day');
  return minutes % HOUR === 0 ? plural(minutes / HOUR, 'hour') : plural(minutes, 'minute');
}
/** "Last hour", "Last 7 days", "Any time". */
export const periodText = (minutes: number) => (minutes === ANY_TIME ? 'Any time' : `Last ${periodLength(minutes)}`);
/** In a sentence: "in the last hour", "at any time". */
export const inPeriodText = (minutes: number) => (minutes === ANY_TIME ? 'at any time' : `in the last ${periodLength(minutes)}`);

/** What the server gets: both ends, or nothing for any time. */
export function periodRange(minutes: number, now = Date.now()): { from?: string; to?: string } {
  return minutes === ANY_TIME ? {} : { from: new Date(now - minutes * 60_000).toISOString(), to: new Date(now).toISOString() };
}

/** The next longer choice, offered when a list is empty. Null at the end. */
export function longerPeriod(minutes: number, anyTime: boolean): number | null {
  if (minutes === ANY_TIME) return null;
  // From one hour, a day shows more than six hours.
  const next = PRESETS.find((preset) => preset > minutes && preset !== 6 * HOUR);
  return next ?? (anyTime ? ANY_TIME : null);
}

/** Minutes of a custom time, null when it makes no sense. */
export function customPeriod(amount: string, unit: string): number | null {
  const minutes = Math.round(Number(amount.replace(',', '.')) * Number(unit));
  return Number.isFinite(minutes) && minutes >= 1 && minutes <= MAX_PERIOD ? minutes : null;
}
/** The amount and the unit that show a period in the custom fields. */
export function splitPeriod(minutes: number): { amount: string; unit: string } {
  const unit = [DAY, HOUR, 1].find((size) => minutes % size === 0) ?? 1;
  return { amount: String(minutes / unit), unit: String(unit) };
}

/** One point of a chart every so many minutes: 5 for an hour, one hour for a day, one day for a month. */
export function bucketMinutes(minutes: number) {
  if (minutes <= 2 * HOUR) return 5;
  if (minutes <= 8 * HOUR) return 15;
  return minutes <= 3 * DAY ? HOUR : DAY;
}
export const bucketText = (bucket: number) => (bucket === DAY ? 'day' : bucket === HOUR ? 'hour' : `${bucket} minutes`);

/** Every point of the period, also the empty ones. `key` is the start of the point, in seconds. */
export function timePoints<T extends { key: number | string }>(rows: T[], minutes: number, bucket: number, now = Date.now()) {
  const step = bucket * 60;
  const last = Math.floor(now / 1000 / step) * step;
  const first = Math.floor((now / 1000 - minutes * 60) / step) * step;
  const known = new Map(rows.map((row) => [Number(row.key), row]));
  const points: Array<{ label: string; row: T | undefined }> = [];
  for (let at = first; at <= last; at += step) {
    const date = new Date(at * 1000);
    const label = bucket === DAY ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
      : date.toLocaleString('en-US', minutes > DAY ? { month: 'short', day: 'numeric', hour: 'numeric', timeZone: 'UTC' } : bucket === HOUR ? { hour: 'numeric', timeZone: 'UTC' } : { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
    points.push({ label, row: known.get(at) });
  }
  return points;
}

export type PeriodChoice = {
  value: Accessor<number>;
  set: (minutes: number) => void;
  /** Whether "Any time" is offered. */
  anyTime: boolean;
  /** The longest custom time. */
  max: number;
  /** `from` and `to` for the request, counted now. */
  range: () => { from?: string; to?: string };
};

const remembered = new Map<string, number>();
/** The period of one list, remembered under its name. `anyTime` offers "Any time"; `start` is its first value. */
export function createPeriod(name: string, options: { anyTime?: boolean; start?: number; max?: number } = {}): PeriodChoice {
  const [value, setValue] = createSignal(remembered.get(name) ?? options.start ?? DEFAULT_PERIOD);
  const set = (minutes: number) => { remembered.set(name, minutes); setValue(minutes); };
  return { value, set, anyTime: options.anyTime !== false, max: options.max ?? MAX_PERIOD, range: () => periodRange(value()) };
}
