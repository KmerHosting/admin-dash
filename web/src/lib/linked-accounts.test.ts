import { expect, test } from 'bun:test';
import { filterGroups, groupReasons, reasonText, type LinkedGroup } from './linked-accounts';

const group = (key: string, change: Partial<LinkedGroup> = {}): LinkedGroup => ({
  key, score: 90, strength: 'strong', suspended: 0, review: null, links: [],
  members: [{ id: key, email: `${key}@example.com`, name: 'Ada', status: 'active', country: null, createdAt: '2026-12-01T00:00:00Z', services: 0, freeVps: false, waitlist: false }], ...change,
});

test('a reason says what is shared', () => {
  expect(reasonText({ kind: 'email' })).toBe('Same mailbox');
  expect(reasonText({ kind: 'network', networks: 1, ips: ['192.0.2.7'], browser: true, signup: true, close: true })).toBe('Same network 192.0.2.7 (same browser, signed up within 24 hours)');
  expect(reasonText({ kind: 'network', networks: 5, ips: ['a', 'b', 'c'], signup: true })).toBe('Same networks a, b, c and 2 more (both signed up there)');
});

test('a group gives each reason once', () => {
  const link = { a: '1', b: '2', score: 90, reasons: [{ kind: 'phone' as const }] };
  expect(groupReasons(group('x', { links: [link, link] }))).toEqual(['Same phone']);
});

test('groups are filtered by strength, decision and person', () => {
  const groups = [group('one'), group('two', { strength: 'medium' }), group('three', { review: { decision: 'separate', note: null, at: '' } })];
  expect(filterGroups(groups, 'strong', 'todo', '').map((item) => item.key)).toEqual(['one']);
  expect(filterGroups(groups, '', 'separate', '').map((item) => item.key)).toEqual(['three']);
  expect(filterGroups(groups, '', '', 'TWO@').map((item) => item.key)).toEqual(['two']);
});
