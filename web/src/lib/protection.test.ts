import { expect, test } from 'bun:test';
import { decisions, eventText, replyText, signalFacts, toReview } from './protection';

test('the time left to answer', () => {
  const now = Date.parse('2027-01-02T00:00:00Z');
  const sent = { notice: 'sent', noticeKind: 'suspended', replyBy: '2027-01-04T00:00:00Z', repliedAt: null } as const;
  expect(replyText(sent, now)).toBe('48 hours left to answer');
  expect(replyText(sent, now + 47.5 * 3_600_000)).toBe('1 hour left to answer');
  expect(replyText(sent, now + 49 * 3_600_000)).toBe('No answer in time');
  expect(replyText({ ...sent, repliedAt: '2027-01-02T01:00:00Z' }, now)).toBe('The customer wrote to us');
  expect(replyText({ ...sent, notice: 'none' }, now)).toBe('');
});

test('decisions follow the state', () => {
  expect(decisions({ state: 'suspended', status: 'suspended' })).toEqual(['confirm', 'clear']);
  expect(decisions({ state: 'confirmed', status: 'suspended' })).toEqual(['clear']);
  expect(decisions({ state: 'held', status: 'active' })).toEqual(['suspend', 'clear']);
  expect(toReview({ state: 'held', decidedAt: null })).toBe(true);
  expect(toReview({ state: 'held', decidedAt: '2027-01-02' })).toBe(false);
});

test('facts and history in plain words', () => {
  expect(signalFacts({ rule: 'x', points: 1, detail: { accounts: [{ id: '1', email: 'a@example.com' }], count: 2 } })).toBe('a@example.com, 2 in total');
  expect(signalFacts({ rule: 'x', points: 1 })).toBe('');
  expect(eventText({ kind: 'order_refused', score: null, details: { product: 'domain', name: 'a.com' }, at: '', by: null })).toBe('Order refused: Domain, a.com');
});
