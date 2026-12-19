import { describe, expect, test } from 'bun:test';
import { countryName, serviceName } from './LoginAttemptsPanel';

describe('login attempts labels', () => {
  test('services read as people say them', () => {
    expect(serviceName('ssh')).toBe('SSH');
    expect(serviceName('imap-993')).toBe('IMAP 993');
    expect(serviceName('sieve-4190')).toBe('ManageSieve 4190');
    expect(serviceName('admin-portal')).toBe('Admin Console');
    expect(serviceName('something-new')).toBe('something-new');
  });
  test('countries by name', () => {
    expect(countryName('CM')).toBe('Cameroon');
    expect(countryName(null)).toBe('Unknown');
  });
});

import { reasonName } from './SignupFailuresPanel';
test('sign-up reasons by name', () => {
  expect(reasonName('disposable')).toBe('Blocked domain');
  expect(reasonName('some_new_code')).toBe('some new code');
});
