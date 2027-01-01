// Labels of the requests sent with kmerhosting.com/migrate (admin-data-tools admin_migration_request* actions).
export const MIGRATION_STATES = {
  received: 'Received', to_qualify: 'To qualify', eligible: 'Eligible', needs_info: 'Information needed', scheduled: 'Scheduled',
  in_progress: 'In progress', verified: 'Verified', done: 'Done', not_eligible: 'Not eligible',
} as const;
export type MigrationState = keyof typeof MIGRATION_STATES;
export type MigrationRequest = {
  id: string; reference: string; panel: string; site_type: string; site_count: string; size: string; has_databases: boolean; has_mailboxes: boolean;
  name: string; email: string; locale: string; state: MigrationState; created_at: string; updated_at: string;
};
export type MigrationDetail = MigrationRequest & { message: string; accountId: string | null; changes: Array<{ at: string; from_state: MigrationState; to_state: MigrationState; note: string; by: string }> };

export const PANELS: Record<string, string> = { cpanel: 'cPanel', directadmin: 'DirectAdmin', plesk: 'Plesk', other: 'Another panel', unknown: 'Not known' };
const TYPES: Record<string, string> = { wordpress: 'WordPress', php: 'PHP', static: 'Static files', other: 'Another kind' };
const SIZES: Record<string, string> = { lt1: 'under 1 GB', '1-5': '1 to 5 GB', '5-20': '5 to 20 GB', gt20: 'over 20 GB', unknown: 'size not known' };

/** "2 to 5 sites, WordPress, 1 to 5 GB". */
export function describeSites(request: Pick<MigrationRequest, 'site_count' | 'site_type' | 'size'>) {
  const count = request.site_count === '1' ? '1 site' : request.site_count === '21+' ? '21 sites or more' : `${request.site_count.replace('-', ' to ')} sites`;
  return `${count}, ${TYPES[request.site_type] ?? request.site_type}, ${SIZES[request.size] ?? request.size}`;
}

export function migrationTone(state: MigrationState) {
  return ({ received: 'error', to_qualify: 'warning', needs_info: 'warning', eligible: 'info', scheduled: 'info', in_progress: 'info', verified: 'success', done: 'success', not_eligible: 'neutral' } as const)[state];
}
/** These states ask something of the visitor, or refuse: the reason is written down. */
export const needsNote = (from: MigrationState, to: MigrationState) => from === to || to === 'needs_info' || to === 'not_eligible';
