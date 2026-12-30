import { describe, expect, test } from 'bun:test';
import { addressLabel, companyDomain, duration, mailboxLabel, serviceLabel, splitQuote, waiting } from './customer-messages';

const now = Date.parse('2026-12-30T12:00:00Z');

describe('customer messages', () => {
  test('waiting time against the promised delay', () => {
    expect(waiting({ waiting_since: '2026-12-30T09:00:00Z', due_at: '2026-12-30T21:00:00Z' }, now)).toEqual({ since: '3 h', overdue: false, detail: '9 h left' });
    expect(waiting({ waiting_since: '2026-12-27T12:00:00Z', due_at: '2026-12-30T11:20:00Z' }, now)).toEqual({ since: '3 days', overdue: true, detail: 'Late by 40 min' });
    expect(waiting({ waiting_since: null, due_at: null }, now)).toBeNull();
    expect(duration(0)).toBe('1 min');
  });

  test('older messages are separated from the new text', () => {
    expect(splitQuote('Thanks\n\nOn Wed, 30 Dec 2026, KmerHosting <support@x> wrote:\n> Hello')).toEqual({ text: 'Thanks', quoted: 'On Wed, 30 Dec 2026, KmerHosting <support@x> wrote:\n> Hello' });
    expect(splitQuote('Merci\nLe mer. 30 déc. 2026, KmerHosting\n<support@x> a écrit :\n> Bonjour').text).toBe('Merci');
    expect(splitQuote('> Hello\nMy answer under it')).toEqual({ text: '> Hello\nMy answer under it', quoted: '' });
    expect(splitQuote('On Monday I wrote to you about: the VPS')).toEqual({ text: 'On Monday I wrote to you about: the VPS', quoted: '' });
    expect(splitQuote('One\nTwo')).toEqual({ text: 'One\nTwo', quoted: '' });
  });

  test('a whole domain is only offered for a company', () => {
    expect(companyDomain('a@gmail.com')).toBeNull();
    expect(companyDomain('alerts@supplier.example')).toBe('@supplier.example');
  });

  test('service names', () => {
    expect(serviceLabel('lxc_vps')).toBe('LXC VPS');
    expect(serviceLabel('shared_hosting')).toBe('Shared hosting');
  });

  test('the website chat', () => {
    expect(addressLabel('chat-abc@no-email.invalid')).toBe('No email address');
    expect(addressLabel('ana@test.example')).toBe('ana@test.example');
    expect(mailboxLabel('chat')).toBe('Website chat');
    expect(mailboxLabel('abuse', 'kmerhosting.com')).toBe('abuse@kmerhosting.com');
  });
});
