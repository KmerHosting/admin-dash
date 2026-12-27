import { For, Show } from 'solid-js';
import { Button, Close, TabPanel, Tabs, Tag } from '@/carbon';
import type { AdminUser, CreditEntry } from '@/lib/admin-types';
import { formatDate, formatUsdMicros, statusTag } from '@/lib/format';
import { useCanWrite } from '@/lib/permissions';
import { LinesSkeleton } from './Skeletons';
import { State } from './StatusDot';
import { Refresh } from './Refresh';

export type UserDialog = 'create' | 'edit' | 'password' | 'credit' | 'status' | 'reminder' | null;

export function UserDetail(props: {
  user: AdminUser; history: CreditEntry[]; historyLoading: boolean; onClose: () => void;
  onAction: (dialog: Exclude<UserDialog, 'create' | null>) => void; onImpersonate: () => void; impersonating: boolean; onRefresh: () => unknown; onRefreshHistory: () => unknown;
}) {
  const canWrite = useCanWrite();
  const debt = () => props.user.debts.reduce((sum, item) => sum + Number(item.balance_usd_micros || 0), 0);
  return (
    <aside class="admin-detail-panel" aria-label={`Customer details for ${props.user.email}`}>
      <div class="admin-detail-actions"><Refresh part="/admin/users#one" label="this customer" onRefresh={() => props.onRefresh()} /><Button kind="ghost" size="sm" hasIconOnly renderIcon={Close} iconDescription="Close details" onClick={() => props.onClose()} /></div>
      <div class="admin-detail-heading">
        <div class="admin-avatar">{(props.user.full_name || props.user.email).slice(0, 1).toUpperCase()}</div>
        <div>
          <h2>{props.user.full_name || 'Unnamed customer'}</h2><p>{props.user.email}</p>
          <div class="admin-tag-line"><Tag size="sm" type="cool-gray">{props.user.role}</Tag><State type={statusTag(props.user.status)}>{props.user.status}</State></div>
        </div>
      </div>
      <Show when={canWrite()} fallback={<p class="admin-muted">Read-only access: only administrators can change customers.</p>}>
        <div class="admin-action-grid">
          <Button size="sm" kind="secondary" onClick={() => props.onAction('edit')}>Edit profile</Button>
          <Button size="sm" kind="secondary" onClick={() => props.onAction('password')}>Set password</Button>
          <Button size="sm" kind="secondary" onClick={() => props.onAction('credit')}>Adjust credit</Button>
          <Button size="sm" kind="tertiary" onClick={() => props.onAction('reminder')}>Send reminder</Button>
          <Button size="sm" kind={props.user.status === 'suspended' ? 'tertiary' : 'danger--tertiary'} onClick={() => props.onAction('status')}>{props.user.status === 'suspended' ? 'Reactivate' : 'Suspend'}</Button>
        </div>
      </Show>
      <Show when={canWrite() && props.user.status === 'active'}>
        <Button class="admin-full-button" size="sm" onClick={() => props.onImpersonate()} disabled={props.impersonating}>{props.impersonating ? 'Preparing session…' : 'Open as customer'}</Button>
      </Show>
      {/* Account details first; the credit history in its own tab. */}
      <Tabs label={`Customer ${props.user.email}`} titles={['Account', `Credit history (${props.history.length})`]} class="hosting-manage__tabs admin-detail-tabs" panelClass="hosting-manage__panel">
        <TabPanel>
          <section class="admin-detail-section">
            <h3>Account</h3>
            <dl class="admin-definition-list">
              <div><dt>Customer ID</dt><dd>{props.user.id}</dd></div><div><dt>Registered</dt><dd>{formatDate(props.user.created_at)}</dd></div><div><dt>Last login</dt><dd>{formatDate(props.user.last_login_at)}</dd></div><div><dt>Company</dt><dd>{props.user.company_name || '—'}</dd></div><div><dt>Phone</dt><dd>{props.user.country_code || ''} {props.user.phone || '—'}</dd></div><div><dt>Country</dt><dd>{props.user.country || '—'}</dd></div>
            </dl>
          </section>
          <section class="admin-detail-section">
            <div class="admin-section-heading"><h3>Balances</h3><Tag size="sm" type="blue">{formatUsdMicros(props.user.credit.balance_micros)}</Tag></div>
            <dl class="admin-definition-list"><div><dt>Account credit</dt><dd>{formatUsdMicros(props.user.credit.balance_micros)}</dd></div><div><dt>Outstanding debt</dt><dd>{debt() ? formatUsdMicros(debt()) : 'None'}</dd></div></dl>
          </section>
        </TabPanel>
        <TabPanel>
          <section class="admin-detail-section">
            <div class="admin-section-heading"><h3>Credit history</h3><Refresh part="/admin/credit/history" label="the credit history" onRefresh={() => props.onRefreshHistory()} /></div>
            <Show when={!props.historyLoading} fallback={<LinesSkeleton lines={6} label="Loading credit history" />}>
              <Show when={props.history.length} fallback={<p class="admin-muted">No credit movement recorded.</p>}>
                <div class="admin-history-list">
                  <For each={props.history}>
                    {(entry) => (
                      <div>
                        <span><strong>{entry.amount_micros > 0 ? '+' : ''}{formatUsdMicros(entry.amount_micros)}</strong><small>{entry.description || entry.entry_type}</small></span>
                        <span><small>{formatDate(entry.created_at)}</small><strong>{formatUsdMicros(entry.balance_after_micros)}</strong></span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </section>
        </TabPanel>
      </Tabs>
    </aside>
  );
}
