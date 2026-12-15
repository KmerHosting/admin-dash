import { describe, expect, test } from 'bun:test';
import { appUrl } from './app-urls';

const overrides: Array<[string, string | undefined]> = [
  ['https://dash.kmerhosting.com', 'https://dash-test.kmerhosting.com/'],
  ['https://lxc.kmerhosting.com', undefined],
];

describe('appUrl', () => {
  test('sends production addresses to the configured test copy', () => {
    expect(appUrl('https://dash.kmerhosting.com/?impersonation=abc', overrides)).toBe('https://dash-test.kmerhosting.com/?impersonation=abc');
    expect(appUrl('https://dash.kmerhosting.com', overrides)).toBe('https://dash-test.kmerhosting.com');
  });

  test('leaves other addresses alone', () => {
    expect(appUrl('https://dash.kmerhosting.com.example/x', overrides)).toBe('https://dash.kmerhosting.com.example/x');
    expect(appUrl('https://admin.dash.kmerhosting.com/', overrides)).toBe('https://admin.dash.kmerhosting.com/');
    expect(appUrl('https://lxc.kmerhosting.com/x', overrides)).toBe('https://lxc.kmerhosting.com/x');
  });
});
