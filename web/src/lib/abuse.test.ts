import { describe, expect, test } from 'bun:test';
import { needsNote, nextStatuses, severityTone, signalLabel, statusTone } from './abuse';
import { actionsFor, defaultNotice, isDisruptive } from '../components/LxcServerTools';
import { formatBps, formatMemory } from '../components/LxcServersPanel';

describe('abuse alerts', () => {
  test('status flow', () => {
    expect(nextStatuses('new')).toEqual(['investigating', 'confirmed', 'false_positive']);
    expect(nextStatuses('investigating')).toEqual(['confirmed', 'false_positive']);
    expect(nextStatuses('confirmed')).toEqual([]);
    expect(needsNote('false_positive')).toBe(true);
    expect(needsNote('investigating')).toBe(false);
  });
  test('labels and tones', () => {
    expect(signalLabel('smtp_volume')).toBe('Outbound mail volume (spam)');
    expect(signalLabel('other')).toBe('other');
    expect(severityTone('critical')).toBe('error');
    expect(statusTone('false_positive')).toBe('neutral');
  });
});

describe('LXC admin actions', () => {
  test('actions per state', () => {
    expect(actionsFor('running')).toEqual(['restart', 'freeze', 'stop']);
    expect(actionsFor('frozen')).toEqual(['unfreeze', 'stop']);
    expect(actionsFor('stopped')).toEqual(['start']);
    expect(actionsFor('deleted')).toEqual([]);
    expect(isDisruptive('stop') && isDisruptive('restart') && !isDisruptive('start')).toBe(true);
  });
  test('default customer notice names the server', () => {
    expect(defaultNotice('stop', 'web1')).toContain('stopped your LXC server web1');
  });
  test('formats', () => {
    expect(formatBps(2_500_000)).toBe('2.5 Mbit/s');
    expect(formatMemory(1024 ** 3, 2 * 1024 ** 3)).toBe('1.0 / 2.0 GB');
  });
});
