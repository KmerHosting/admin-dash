import { expect, test } from 'bun:test';
import { dayBars, share, sourceCards } from './ClicksPanel';

test('categories are sorted by visits, with their own sources, and empty ones are left out', () => {
  const cards = sourceCards({
    byGroup: [{ key: 'direct', visits: 99, clicks: 0 }, { key: 'search', visits: 5, clicks: 1 }, { key: 'email', visits: 0, clicks: 0 }, { key: 'ai', visits: 9, clicks: 2 }],
    bySource: [{ key: 'Bing', group: 'search', visits: 2, clicks: 0 }, { key: 'ChatGPT', group: 'ai', visits: 9, clicks: 2 }, { key: 'Google', group: 'search', visits: 3, clicks: 1 }],
  });
  expect(cards.map((card) => [card.key, card.sources.map((source) => source.key)])).toEqual([['ai', ['ChatGPT']], ['search', ['Google', 'Bing']], ['direct', []]]);
  expect(sourceCards({})).toEqual([]);
});

test('shares are short and never divide by zero', () => {
  expect([share(1, 3), share(1, 1000), share(0, 10), share(0, 0)]).toEqual(['33%', '<1%', '0%', '0%']);
});

test('every day of the period has a column, in Cameroon time', () => {
  const bars = dayBars([{ key: '2026-12-27', visits: 4, clicks: 1 }], 3, Date.parse('2026-12-26T23:30:00Z'));
  expect(bars.map((bar) => [bar.label, bar.visits])).toEqual([['Dec 25', 0], ['Dec 26', 0], ['Dec 27', 4]]);
});
