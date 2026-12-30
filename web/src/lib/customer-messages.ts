// The Messages page: tickets, abuse reports and emails in one list (admin-data-tools admin_message*
// actions). The server works out the state of a conversation; nothing is answered from the console.

export type Channel = 'email' | 'ticket' | 'abuse';
export type ConversationState = 'to_answer' | 'answered' | 'done' | 'hidden';
export type Conversation = {
  channel: Channel; id: string; reference: string | null; subject: string; address: string; name: string | null; user_id: string | null; linked: boolean;
  mailbox: string; priority: string; preview: string | null; last_at: string; waiting_since: string | null; due_at: string | null;
  state: ConversationState; refused: boolean; note: string | null; done_at: string | null;
};
export type ConversationMessage = {
  id: string; direction: 'in' | 'out'; automatic: boolean; route: string | null; author?: string | null; subject?: string; body: string | null;
  attachments: string[]; delivery?: 'delivered' | 'refused' | null; delivery_detail?: string | null; sent_at: string;
};
export type AutomaticEmail = { id: string; subject: string; category: string | null; route: string | null; delivery: 'delivered' | 'refused' | null; delivery_detail: string | null; sent_at: string };
export type ConversationDetail = {
  conversation: Conversation; messages: ConversationMessage[]; automatic: AutomaticEmail[];
  account: { id: string; email: string; full_name: string | null; status: string; created_at: string } | null;
  services: Array<{ service_type: string; display_name: string | null; plan_name: string | null; status: string; renews_at: string | null }>;
  others: Array<Pick<Conversation, 'channel' | 'id' | 'reference' | 'subject' | 'state' | 'last_at'>>;
};
export type ConversationPage = { conversations: Conversation[]; counts: Record<ConversationState, number>; waiting: number; overdue: number; page: number; pageSize: number };

export const STATE_LABELS: Record<ConversationState, string> = { to_answer: 'To answer', answered: 'Answered', done: 'Done', hidden: 'Hidden' };
export const CHANNEL_LABELS: Record<Channel, string> = { email: 'Email', ticket: 'Ticket', abuse: 'Abuse report' };
const ROUTE_LABELS: Record<string, string> = { ticket: 'Ticket', form: 'Website form', mailu: 'Mailu', mailtrap: 'Mailtrap', brevo: 'Brevo' };

export const stateTone = (state: ConversationState) => (({ to_answer: 'error', answered: 'success', done: 'neutral', hidden: 'neutral' }) as const)[state];
export const routeLabel = (route: string | null | undefined) => (route ? ROUTE_LABELS[route] || route : 'Email');
export const serviceLabel = (type: string) => { const text = type.replaceAll('_', ' ').replace(/\b(vps|lxc|kvm)\b/g, (word) => word.toUpperCase()); return text.charAt(0).toUpperCase() + text.slice(1); };

/** "3 h", "2 days": a length of time in the largest unit that fits. */
export function duration(ms: number) {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`;
}

/** How long a customer has waited, and whether that is longer than the answer time we promise. */
export function waiting(conversation: Pick<Conversation, 'waiting_since' | 'due_at'>, now = Date.now()) {
  if (!conversation.waiting_since || !conversation.due_at) return null;
  const left = Date.parse(conversation.due_at) - now;
  return { since: duration(now - Date.parse(conversation.waiting_since)), overdue: left < 0, detail: left < 0 ? `Late by ${duration(left)}` : `${duration(left)} left` };
}

const QUOTE = /^(>|_{10,}\s*$|-{2,}\s*(original message|message d'origine|forwarded message)|(on|le|am|el|il|em|op|pada|vào)\s.{4,160}(wrote|écrit|schrieb|escribió|scritto|escreveu|schreef|menulis|đã viết)\s*:|在.{4,160}写道[:：]|.{4,160}(написал|كتب|نوشت).{0,80}:)/i;

/** The new text of an email, and the older messages quoted under it. */
export function splitQuote(body: string) {
  const lines = body.split('\n');
  const at = lines.findIndex((text, index) => QUOTE.test(text.trim()) || (index + 1 < lines.length && !text.trim().startsWith('>') && QUOTE.test(`${text.trim()} ${lines[index + 1].trim()}`) && !QUOTE.test(lines[index + 1].trim())));
  if (at < 0) return { text: body.trim(), quoted: '' };
  const text = lines.slice(0, at).join('\n').trim();
  // An answer written under or inside the quote: everything stays visible.
  if (!text) return { text: body.trim(), quoted: '' };
  return { text, quoted: lines.slice(at).join('\n').trim() };
}

const SHARED_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'proton.me', 'protonmail.com', 'mail.ru', 'yandex.com', 'yandex.ru', 'qq.com', '163.com', '126.com', 'gmx.com', 'aol.com', 'zoho.com']);

/** The company domain of a sender, or null when anybody can have an address there. */
export function companyDomain(address: string) {
  const domain = address.split('@')[1] || '';
  return !domain || SHARED_DOMAINS.has(domain) ? null : `@${domain}`;
}

/** A visitor of the website chat who left no address. */
export const hasAddress = (address: string) => !/@(no-email\.invalid|conversations-reply\.brevo\.com)$/.test(address);
export const addressLabel = (address: string) => (hasAddress(address) ? address : 'No email address');
/** Where the customer wrote: a mailbox, or the chat of the website. */
export const mailboxLabel = (mailbox: string, domain = '') => (mailbox === 'chat' ? 'Website chat' : mailbox === 'brevo' ? 'Brevo' : `${mailbox}@${domain}`);
