// Labels and rules of the abuse reports sent with the website form (admin-data-tools
// admin_abuse_report* actions). The automatic VPS alerts are in abuse.ts.

export type ReportStatus = 'new' | 'in_progress' | 'resolved' | 'dismissed';
export type ReportMatch = { target: string; kind: string; matched: string; service_id: string | null; user_id: string | null; ownerEmail: string };
export type AbuseReport = {
  id: string; reference: string; category: string; targets: string[]; reporter_name: string; reporter_email: string; locale: string;
  status: ReportStatus; handled_at: string | null; handledByEmail: string; created_at: string; updated_at: string; matches: ReportMatch[];
};
export type AbuseReportDetail = AbuseReport & { description: string; note: string | null };

export const CATEGORY_LABELS: Record<string, string> = {
  phishing: 'Phishing', malware: 'Malware', spam: 'Spam', fraud: 'Fraud or scam', child_safety: 'Child safety',
  copyright: 'Copyright', attack: 'Attack', other: 'Other',
};
export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = { new: 'New', in_progress: 'In progress', resolved: 'Resolved', dismissed: 'Dismissed' };
const KIND_LABELS: Record<string, string> = {
  hosting: 'Hosting', domain: 'Domain registered with us', email: 'Email service', vps: 'VPS', kvm: 'KVM VPS', instant: 'Instant Deploy project',
  shared_ip: 'Shared hosting server', vps_host: 'VPS host server',
};

export const categoryLabel = (value: string) => CATEGORY_LABELS[value] || value;
export const kindLabel = (value: string) => KIND_LABELS[value] || value;

export function reportTone(status: ReportStatus) {
  return ({ new: 'error', in_progress: 'warning', resolved: 'success', dismissed: 'neutral' } as const)[status];
}

/** An address that cannot be opened by mistake: hxxps://login[.]example[.]com/path */
export function defang(target: string) {
  const parts = target.match(/^([a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)([\s\S]*)$/i);
  if (!parts) return target;
  const host = parts[2].replace(/\[?\.\]?/g, '[.]').replace(/\[?@\]?/g, '[@]');
  return `${(parts[1] || '').replace(/^http/i, 'hxxp')}${host}${parts[3].replace(/https?:\/\//gi, (scheme) => scheme.replace(/^http/i, 'hxxp'))}`;
}

/** The customers behind a report, each once. */
export function reportOwners(matches: ReportMatch[]) {
  const owners = new Map<string, string>();
  for (const match of matches) if (match.user_id) owners.set(match.user_id, match.ownerEmail || 'Unknown customer');
  return [...owners].map(([userId, email]) => ({ userId, email }));
}
