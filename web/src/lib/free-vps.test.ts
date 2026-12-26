import { describe, expect, test } from 'bun:test';
import { appName, approvalStopped, canInvite, capacityWarning, filterWaitlist, hostLoadText, invitedWithoutEmail, sendInvites, type Capacity, type HostLoad, type InviteAnswer, type WaitlistEntry, type WaitlistState } from './free-vps';

const entry = (id: string, state: WaitlistState, created_at: string): WaitlistEntry => ({
  id, email: `${id}@example.com`, locale: 'en', notified_at: null, created_at, signupAt: null, country: null, invited_at: null, invite_expires_at: null, invite_email_status: null, state,
});
const host = (name: string, level: HostLoad['level']): HostLoad => ({ id: name.toLowerCase(), name, ramUsedMb: 51200, ramMaxMb: 64000, diskUsedGb: 190.4, diskMaxGb: 200, cpuPercent: 96.6, ramPercent: 58, swapPercent: 90, diskPercent: 49, level });
const ids = (count: number) => Array.from({ length: count }, (_, index) => `id${index}`);

describe('waitlist', () => {
  test('filters by email and state, oldest first', () => {
    const list = [entry('new', 'waiting', '2026-12-26T10:00:00Z'), entry('old', 'waiting', '2026-12-24T10:00:00Z'), entry('invited', 'invited', '2026-12-23T10:00:00Z')];
    expect(filterWaitlist(list, '', '').map((row) => row.id)).toEqual(['invited', 'old', 'new']);
    expect(filterWaitlist(list, '', 'waiting').map((row) => row.id)).toEqual(['old', 'new']);
    expect(filterWaitlist(list, ' OLD@', '').map((row) => row.id)).toEqual(['old']);
  });
  test('only waiting and expired people can be invited', () => {
    const states: WaitlistState[] = ['waiting', 'invited', 'expired', 'requested', 'has_vps'];
    expect(states.filter((state) => canInvite(entry('a', state, '2026-12-24T10:00:00Z')))).toEqual(['waiting', 'expired']);
  });
});

test('an open invitation whose email failed', () => {
  const invited = entry('a', 'invited', '2026-12-24T10:00:00Z');
  expect(invitedWithoutEmail({ ...invited, invite_email_status: 'failed' })).toBe(true);
  expect(invitedWithoutEmail({ ...invited, invite_email_status: 'sent' })).toBe(false);
  expect(invitedWithoutEmail(undefined)).toBe(false);
});

describe('capacity', () => {
  const capacity = (used: number, ...hosts: HostLoad[]): Capacity => ({ freeVpsUsed: used, freeVpsMax: 200, hosts });
  test('no warning when the servers are fine and there is room', () => {
    expect(capacityWarning(capacity(10, host('Host173', 'ok')), 50)).toBeUndefined();
  });
  test('names busy and full servers and never forbids', () => {
    const text = capacityWarning(capacity(10, host('Host173', 'busy'), host('Host77', 'full')), 50);
    expect(text).toContain('Host77 is full.');
    expect(text).toContain('Host173 is busy.');
    expect(text).toContain('You can still continue.');
  });
  test('says when there are fewer places than people', () => {
    expect(capacityWarning(capacity(190), 11)).toContain('Only 10 of 200');
    expect(capacityWarning(capacity(200), 1)).toContain('All 200');
    expect(capacityWarning(null, 1)).toContain('not known');
  });
  test('load in plain figures', () => {
    expect(hostLoadText(host('Host173', 'ok'))).toBe('Processor 97%, memory 58%, swap 90%, disk 49%');
    expect(hostLoadText({ ...host('Host173', 'ok'), cpuPercent: null, swapPercent: 0 })).toBe('Memory 58%, swap 0%, disk 49%');
    expect(hostLoadText({ ...host('Host173', 'ok'), cpuPercent: null, ramPercent: null, swapPercent: null, diskPercent: null })).toBe('Load not measured recently');
  });
});

describe('sendInvites', () => {
  test('groups of 50, one after another, each person once', async () => {
    const groups: number[] = [];
    const progress: number[] = [];
    let running = 0;
    const result = await sendInvites([...ids(120), 'id0'], async (group) => {
      expect(++running).toBe(1);
      await Promise.resolve();
      running--;
      groups.push(group.length);
      return { invited: group.length - 1, failed: [{ id: group[0], email: `${group[0]}@example.com`, reason: 'Already has a Free VPS.' }] };
    }, (done) => progress.push(done));
    expect(groups).toEqual([50, 50, 20]);
    expect(progress).toEqual([0, 50, 100, 120]);
    expect(result.invited).toBe(117);
    expect(result.failed.map((item) => item.id)).toEqual(['id0', 'id50', 'id100']);
  });
  test('a group without an answer stops the run and is not sent again', async () => {
    let calls = 0;
    const result = await sendInvites(ids(120), async (group): Promise<InviteAnswer> => {
      if (++calls === 2) throw new Error('Timeout');
      return { invited: group, failed: [] };
    }, () => {});
    expect(calls).toBe(2);
    expect(result.invited).toBe(50);
    expect(result.unconfirmed).toHaveLength(50);
    expect(result.notSent).toHaveLength(20);
    expect(result.error).toBe('Timeout');
  });
});

test('a pending request with an error is a stopped approval', () => {
  expect(approvalStopped({ status: 'pending', provision_error: 'Domain' })).toBe(true);
  expect(approvalStopped({ status: 'pending', provision_error: null })).toBe(false);
  expect(approvalStopped({ status: 'rejected', provision_error: 'Domain' })).toBe(false);
});
test('app names', () => {
  expect(['freshrss', 'memos'].map(appName)).toEqual(['FreshRSS', 'Memos']);
});
