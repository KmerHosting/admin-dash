import { expect, test } from 'bun:test';
import { slices } from './ClicksPanel';

test('a circle shows the largest slices and counts the rest together', () => {
  const items = [1, 5, 3, 0, 2].map((value) => ({ label: `s${value}`, value }));
  expect(slices(items, 2)).toEqual([{ label: 's5', value: 5 }, { label: 's3', value: 3 }, { label: 'Other', value: 3 }]);
  expect(slices(items, 9).map((item) => item.label)).toEqual(['s5', 's3', 's2', 's1']);
  expect(slices([], 3)).toEqual([]);
});
