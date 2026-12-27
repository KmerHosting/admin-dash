import { expect, test } from 'bun:test';
import { mergePlans, periodStart, shareText } from '@/lib/conversion';

test('shares never hide a customer nor round up to everyone', () => {
  expect([[0, 379], [1, 2000], [1, 379], [329, 379], [998, 1000], [5, 5], [0, 0]].map(([value, all]) => shareText(value, all)))
    .toEqual(['0%', 'under 0.1%', '0.3%', '87%', '99%', '100%', '']);
});

test('the plans of both groups share one list', () => {
  const plan = (name: string, usd: number) => ({ plan: name, customers: 1, orders: 1, usd });
  expect(mergePlans([plan('Tiny 4G', 5)], [plan('Tiny 8G', 9), plan('Tiny 4G', 1)]).map((item) => [item.plan, item.audience.usd, item.others.usd]))
    .toEqual([['Tiny 4G', 5, 1], ['Tiny 8G', 0, 9]]);
});

test('a period starts at midnight UTC', () => {
  expect(periodStart(30, Date.parse('2026-12-27T15:30:00Z'))).toBe('2026-11-27T00:00:00.000Z');
});
