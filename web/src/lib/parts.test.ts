import { beforeEach, describe, expect, test } from 'bun:test';
import { describeRequest, forgetAll, forgetPart, KEEP_MS, partState, readPart } from './parts';

const data = '/functions/v1/admin-data-tools';
const auth = '/functions/v1/dashboard-auth';

describe('parts', () => {
  beforeEach(forgetAll);

  test('a second read within five minutes makes no request', async () => {
    let calls = 0; let clock = 0;
    const read = () => readPart('list', 'k', async () => ++calls, () => clock);
    expect(await read()).toBe(1);
    clock = KEEP_MS - 1;
    expect(await read()).toBe(1);
    clock = KEEP_MS + 1;
    expect(await read()).toBe(2);
  });

  test('two parts asking at the same moment share one request', async () => {
    let calls = 0;
    const read = () => readPart('list', 'k', async () => ++calls);
    expect(await Promise.all([read(), read()])).toEqual([1, 1]);
  });

  test('refresh reads one part again and leaves the others', async () => {
    let a = 0; let b = 0;
    const readA = () => readPart('a', 'a', async () => ++a);
    const readB = () => readPart('b', 'b', async () => ++b);
    await readA(); await readB();
    forgetPart('a');
    expect([await readA(), await readB()]).toEqual([2, 1]);
  });

  test('an error is not kept', async () => {
    let calls = 0;
    const read = () => readPart('list', 'k', async () => { if (!calls++) throw new Error('down'); return calls; });
    await expect(read()).rejects.toThrow('down');
    expect(partState('list').loading).toBe(0);
    expect(await read()).toBe(2);
  });

  test('knows reads, changes and neutral requests', () => {
    expect(describeRequest(data, { action: 'admin_refunds' })).toMatchObject({ part: 'admin_refunds', kind: 'read' });
    expect(describeRequest(data, { action: 'admin_refund_decide' }).kind).toBe('change');
    expect(describeRequest(data, { action: 'something_new' }).kind).toBe('change');
    expect(describeRequest(`${auth}/admin/users/update`, { userId: 'x' }).kind).toBe('change');
    expect(describeRequest(`${auth}/admin/users`, { userId: 'x' })).toMatchObject({ part: '/admin/users#one', kind: 'read' });
    expect(describeRequest(`${auth}/admin/overview`, { part: 'signups' })).toMatchObject({ part: '/admin/overview#signups', kind: 'read' });
    expect(describeRequest(`${auth}/admin/security/logins`, { mode: 'rows' }).kind).toBe('neutral');
    expect(describeRequest('/functions/v1/partner-program', { action: 'admin_overview' }).part).toBe('partner-program:admin_overview');
    expect(describeRequest('/functions/v1/dashboard-site-campaigns', { action: 'save' }).kind).toBe('change');
  });

  test('a period keeps the same key a minute later, and 30 minutes is not one hour', () => {
    const at = (now: number, minutes: number) => describeRequest(`${auth}/admin/security/logins`, { from: new Date(now - minutes * 60_000).toISOString(), to: new Date(now).toISOString() }).key;
    expect(at(1_800_000_000_000, 60)).toBe(at(1_800_000_060_000, 60));
    expect(at(1_800_000_000_000, 60)).not.toBe(at(1_800_000_000_000, 30));
  });

  test('refreshing one zone forgets the whole page too', async () => {
    let page = 0; let other = 0;
    const readPage = () => readPart('page', 'page', async () => ++page);
    const readOther = () => readPart('page#other', 'other', async () => ++other);
    await readPage(); await readOther();
    forgetPart('page#zone');
    expect([await readPage(), await readOther()]).toEqual([2, 1]);
  });
});
