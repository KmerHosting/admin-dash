import { expect, test } from 'bun:test';
import { describeSites, needsNote } from './migration-requests';

test('the sites of a request in one line', () => {
  expect(describeSites({ site_count: '1', site_type: 'wordpress', size: 'lt1' })).toBe('1 site, WordPress, under 1 GB');
  expect(describeSites({ site_count: '2-5', site_type: 'php', size: '5-20' })).toBe('2 to 5 sites, PHP, 5 to 20 GB');
  expect(describeSites({ site_count: '21+', site_type: 'new', size: 'unknown' })).toBe('21 sites or more, new, size not known');
});

test('a note is needed to ask for something, to refuse, or when the state stays', () => {
  expect([needsNote('received', 'needs_info'), needsNote('received', 'not_eligible'), needsNote('done', 'done'), needsNote('received', 'eligible')]).toEqual([true, true, true, false]);
});
