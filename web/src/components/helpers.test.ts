import { describe, expect, test } from 'bun:test';
import { normalize, paletteResults, score, type PaletteItem } from './CommandPalette';
import { clientLabel } from './OperationsPanels';
import { centralServiceId, readableLabel, readableValue } from './ServiceAnalysis';
import { money } from './PaymentsHealthPanel';
import { fromUtcInput, toUtcInput, utcDateTime, utcMidnight } from '@/lib/utc';
import { supportPriority } from './SupportThread';

const item = (id: string, group: PaletteItem['group'], label: string, extra: Partial<PaletteItem> = {}): PaletteItem => ({ id, group, label, run: () => {}, ...extra });

describe('command palette', () => {
  test('normalize lowercases and drops accents', () => {
    expect(normalize('Équipe Café')).toBe('equipe cafe');
  });
  test('score ranks a label prefix above a label match above a keyword match', () => {
    const entry = { label: 'Payments health', hint: 'Billing', keywords: 'failed top-ups' };
    expect(score(entry, ['pay'])).toBe(4);
    expect(score(entry, ['health'])).toBe(3);
    expect(score(entry, ['billing'])).toBe(1);
    expect(score(entry, ['pay', 'nothing'])).toBe(0);
  });
  test('without a query, actions and pages only; customers appear once something is typed', () => {
    const items = [item('a', 'actions', 'Create customer'), item('p', 'pages', 'Payments'), item('c', 'customers', 'Ada Lovelace', { hint: 'ada@example.com' })];
    expect(paletteResults(items, '').map((group) => group.group)).toEqual(['actions', 'pages']);
    expect(paletteResults(items, 'ada').map((group) => [group.group, group.items.map((entry) => entry.id)])).toEqual([['customers', ['c']]]);
  });
  test('keeps at most six results per group, best first', () => {
    const items = Array.from({ length: 8 }, (_, index) => item(`p${index}`, 'pages', index === 7 ? 'Report' : `Other report ${index}`));
    const [pages] = paletteResults(items, 'report');
    expect(pages.items).toHaveLength(6);
    expect(pages.items[0].id).toBe('p7');
  });
});

describe('session client label', () => {
  test('reads the browser and the system', () => {
    expect(clientLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0')).toBe('Edge · Windows');
    expect(clientLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari · iOS / iPadOS');
    expect(clientLabel(null)).toBe('Browser · Unknown OS');
  });
});

describe('service analysis', () => {
  test('readableLabel splits camelCase and underscores', () => {
    expect(readableLabel('diskQuota_used')).toBe('Disk Quota used');
  });
  test('readableValue', () => {
    expect(readableValue(null)).toBe('Not set');
    expect(readableValue('')).toBe('Not set');
    expect(readableValue(true)).toBe('Yes');
    expect(readableValue([])).toBe('None');
    expect(readableValue(['a', 2])).toBe('a, 2');
    expect(readableValue(1234.567)).toBe('1,234.57');
  });
  test('centralServiceId strips the service: and legacy: prefixes', () => {
    expect(centralServiceId('service:abc')).toBe('abc');
    expect(centralServiceId('legacy:42')).toBe('42');
    expect(centralServiceId('plain')).toBe('plain');
  });
});

describe('panels', () => {
  test('money', () => {
    expect(money(null, 'USD')).toBe('—');
    expect(money(5, null)).toBe('$5.00');
    expect(money(5, 'not-a-currency')).toBe('5 not-a-currency');
  });
  test('dates are typed and shown in UTC', () => {
    expect(toUtcInput(null)).toBe('');
    expect(toUtcInput('nonsense')).toBe('');
    expect(toUtcInput('2026-03-04T10:20:30+01:00')).toBe('2026-03-04T09:20');
    expect(fromUtcInput('2026-12-31T23:59')).toBe('2026-12-31T23:59:00.000Z');
    expect(utcMidnight(1, Date.parse('2026-12-31T23:30:00Z'))).toBe('2027-01-01T00:00:00.000Z');
    expect(utcDateTime('2026-12-31T23:59:00+01:00')).toBe('31 Dec 2026, 10:59 PM UTC');
  });
});

test('a support request without a known priority counts as medium', () => {
  expect(['high', 'medium', 'low', null, undefined, 'urgent'].map((value) => supportPriority(value).label)).toEqual(['High', 'Medium', 'Low', 'Medium', 'Medium', 'Medium']);
});
