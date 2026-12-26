import { describe, expect, test } from 'bun:test';
import { categoryLabel, defang, kindLabel, reportOwners, reportTone } from './abuse-reports';

describe('abuse reports', () => {
  test('addresses are shown so that they cannot be opened', () => {
    expect(defang('https://login.example.com/a.html?b=1')).toBe('hxxps://login[.]example[.]com/a.html?b=1');
    expect(defang('shop.example.com')).toBe('shop[.]example[.]com');
    expect(defang('spam@mail.example.com')).toBe('spam[@]mail[.]example[.]com');
    expect(defang('hxxp://shop[.]example[.]com')).toBe('hxxp://shop[.]example[.]com');
    expect(defang('https://a.example/?u=https://b.example')).toBe('hxxps://a[.]example/?u=hxxps://b.example');
    expect(defang('203.0.113.9:22011')).toBe('203[.]0[.]113[.]9:22011');
  });
  test('labels and tones', () => {
    expect(categoryLabel('child_safety')).toBe('Child safety');
    expect(kindLabel('vps')).toBe('VPS');
    expect(kindLabel('later')).toBe('later');
    expect(reportTone('new')).toBe('error');
    expect(reportTone('dismissed')).toBe('neutral');
  });
  test('each customer once, servers have none', () => {
    const match = { target: 'x', matched: 'x', service_id: '1' };
    expect(reportOwners([
      { ...match, kind: 'hosting', user_id: 'u1', ownerEmail: 'a@example.com' },
      { ...match, kind: 'domain', user_id: 'u1', ownerEmail: 'a@example.com' },
      { ...match, kind: 'shared_ip', user_id: null, ownerEmail: '' },
    ])).toEqual([{ userId: 'u1', email: 'a@example.com' }]);
  });
});
