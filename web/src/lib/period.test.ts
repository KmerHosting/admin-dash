import { describe, expect, test } from 'bun:test';
import { ANY_TIME, bucketMinutes, createPeriod, customPeriod, DEFAULT_PERIOD, longerPeriod, periodRange, periodText, splitPeriod, timePoints } from './period';

const DAY = 1440;
describe('period', () => {
  test('starts at one hour and remembers the choice of each list', () => {
    expect(createPeriod('a').value()).toBe(DEFAULT_PERIOD);
    createPeriod('a').set(DAY);
    expect(createPeriod('a').value()).toBe(DAY);
    expect(createPeriod('b').value()).toBe(60);
    expect(createPeriod('queue', { start: ANY_TIME }).range()).toEqual({});
  });
  test('reads well', () => {
    expect([60, 360, DAY, 7 * DAY, 90, 2 * DAY, ANY_TIME].map(periodText)).toEqual(['Last hour', 'Last 6 hours', 'Last 24 hours', 'Last 7 days', 'Last 90 minutes', 'Last 2 days', 'Any time']);
  });
  test('gives both ends', () => {
    expect(periodRange(60, Date.parse('2026-12-30T12:00:00Z'))).toEqual({ from: '2026-12-30T11:00:00.000Z', to: '2026-12-30T12:00:00.000Z' });
  });
  test('a custom time', () => {
    expect([customPeriod('45', '1'), customPeriod('1.5', '60'), customPeriod('3', '1440'), customPeriod('', '60'), customPeriod('-1', '60'), customPeriod('9999', '1440')]).toEqual([45, 90, 3 * DAY, null, null, null]);
    expect(splitPeriod(3 * DAY)).toEqual({ amount: '3', unit: '1440' });
    expect(splitPeriod(90)).toEqual({ amount: '90', unit: '1' });
  });
  test('an empty list offers a longer period', () => {
    expect([longerPeriod(60, true), longerPeriod(DAY, true), longerPeriod(90 * DAY, true), longerPeriod(90 * DAY, false), longerPeriod(ANY_TIME, true)]).toEqual([DAY, 7 * DAY, ANY_TIME, null, null]);
  });
  test('a chart has every point, also the empty ones', () => {
    const now = Date.parse('2026-12-30T12:02:00Z');
    const points = timePoints([{ key: Date.parse('2026-12-30T12:00:00Z') / 1000, n: 3 }], 60, bucketMinutes(60), now);
    expect(points.length).toBe(13);
    expect(points.at(-1)?.row?.n).toBe(3);
    expect(points[0].row).toBeUndefined();
    expect(timePoints([], 30 * DAY, bucketMinutes(30 * DAY), now).length).toBe(31);
  });
});
