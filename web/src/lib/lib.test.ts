import { describe, expect, test } from 'bun:test';
import { toCsv } from './csv';
import { formatDate, formatUsdMicros, statusTag } from './format';
import { redactMetadata } from './redact';

describe('toCsv', () => {
  test('joins rows with CRLF and quotes cells that need it', () => {
    expect(toCsv(['Name', 'Note'], [['Ada', 'a, b'], ['Bob', 'say "hi"']])).toBe('Name,Note\r\nAda,"a, b"\r\nBob,"say ""hi"""');
  });
  test('writes empty cells for null and undefined, JSON for objects', () => {
    expect(toCsv(['a', 'b', 'c'], [[null, undefined, { x: 1 }]])).toBe('a,b,c\r\n,,"{""x"":1}"');
  });
  test('neutralises spreadsheet formulas', () => {
    expect(toCsv(['v'], [['=SUM(A1)'], ['+1'], ['-2'], ['@cmd']])).toBe("v\r\n'=SUM(A1)\r\n'+1\r\n'-2\r\n'@cmd");
  });
});

describe('redactMetadata', () => {
  test('hides values under secret-looking keys, at any depth', () => {
    expect(redactMetadata({ password: 'hunter2', nested: { apiKey: 'abc', ok: 'visible' }, list: [{ token: 'x' }] }))
      .toEqual({ password: '[redacted]', nested: { apiKey: '[redacted]', ok: 'visible' }, list: [{ token: '[redacted]' }] });
  });
  test('keeps booleans under secret-looking keys', () => {
    expect(redactMetadata({ passwordChanged: true, otpEnabled: 'false' })).toEqual({ passwordChanged: true, otpEnabled: 'false' });
  });
  test('hides values that look like secrets under any key', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';
    expect(redactMetadata({ note: jwt, auth: 'Bearer abc', id: 'short' })).toEqual({ note: '[redacted]', auth: '[redacted]', id: 'short' });
    expect(redactMetadata({ value: 'a'.repeat(40) })).toEqual({ value: '[redacted]' });
  });
  test('passes null and undefined through', () => {
    expect(redactMetadata(null)).toBeNull();
    expect(redactMetadata(undefined)).toBeUndefined();
  });
});

describe('format', () => {
  test('formatDate', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not a date')).toBe('—');
    expect(formatDate('2026-03-04T10:00:00Z')).toBe('4 Mar 2026');
  });
  test('formatUsdMicros', () => {
    expect(formatUsdMicros(null)).toBe('Not set');
    expect(formatUsdMicros(12_340_000)).toBe('$12.34');
    expect(formatUsdMicros(0)).toBe('$0.00');
  });
  test('statusTag', () => {
    expect(statusTag('Active')).toBe('green');
    expect(statusTag('failed')).toBe('red');
    expect(statusTag('pending')).toBe('warm-gray');
    expect(statusTag('')).toBe('cool-gray');
  });
});
