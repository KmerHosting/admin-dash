// Accounts that probably belong to one person, from account_link_groups() (kmerhosting-supabase).
// For review only.

export type LinkKind = 'email' | 'phone' | 'card' | 'payout' | 'network' | 'shared_network' | 'similar_email' | 'same_name';
export type LinkReason = { kind: LinkKind; networks?: number; ips?: string[]; browser?: boolean; signup?: boolean; close?: boolean };
export type LinkedMember = { id: string; email: string; name: string | null; status: string; country: string | null; createdAt: string; services: number; freeVps: boolean; waitlist: boolean };
export type LinkedGroup = {
  key: string; score: number; strength: 'strong' | 'medium'; suspended: number; members: LinkedMember[];
  links: Array<{ a: string; b: string; score: number; reasons: LinkReason[] }>;
  review: { decision: 'separate' | 'same_person'; note: string | null; at: string } | null;
};
export type LinkedAccounts = { groups: LinkedGroup[]; weakLinks: number };
/** A strong link to a suspended account, shown in the Free VPS lists. */
export type SuspendedLink = { email: string; score: number; kinds: LinkKind[] };

export const KIND_LABELS: Record<LinkKind, string> = {
  email: 'Same mailbox', phone: 'Same phone', card: 'Same card', payout: 'Same payout account',
  network: 'Same network', shared_network: 'Same busy network, same day', similar_email: 'Similar email name', same_name: 'Same full name',
};

/** "Same network 192.0.2.7 (same browser, signed up the same day)". */
export function reasonText(reason: LinkReason) {
  const label = KIND_LABELS[reason.kind] ?? reason.kind;
  if (reason.kind !== 'network') return label;
  const more = Math.max(0, (reason.networks || 0) - (reason.ips?.length || 0));
  const where = `${(reason.networks || 1) > 1 ? 'Same networks' : label} ${(reason.ips || []).join(', ')}${more ? ` and ${more} more` : ''}`.trim();
  const how = [reason.browser ? 'same browser' : '', reason.close ? 'signed up within 24 hours' : reason.signup ? 'both signed up there' : ''].filter(Boolean);
  return how.length ? `${where} (${how.join(', ')})` : where;
}

/** The reasons of a group, each once, strongest link first. */
export const groupReasons = (group: LinkedGroup) => [...new Set(group.links.flatMap((link) => link.reasons.map(reasonText)))];

export function filterGroups(groups: LinkedGroup[], strength: string, review: string, query: string) {
  const needle = query.trim().toLowerCase();
  return groups.filter((group) => (!strength || group.strength === strength)
    && (!review || (review === 'todo' ? !group.review : group.review?.decision === review))
    && (!needle || group.members.some((member) => `${member.email} ${member.name || ''}`.toLowerCase().includes(needle))));
}
