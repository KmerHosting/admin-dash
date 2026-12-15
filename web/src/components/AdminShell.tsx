// Header pieces of the Admin Console, built like the customer Dashboard header
// (KmerHosting/dash src/components/dash-app.tsx): inline logo, help panel, notifications panel and
// account menu. Carbon components (HeaderName, Button, StructuredList, Tile, Tag); the layout
// classes (.header-panel-*, .account-menu*, .support-quick-actions, .profile-avatar) come from the
// dash layer in src/styles/dash-ui.generated.css.
import { For, Show, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { Activity, Asleep, Button, Close, DocumentIcon, Earth, HeaderName, Launch, Light, Logout, StructuredList, StructuredListCell, StructuredListRow, Tag, Tile } from '@/carbon';

const LIGHT_LOGO = '/brand/logo-inline-blue.png';
const DARK_LOGO = '/brand/logo-inline-white.png';
const LIGHT_MARK = '/brand/logo-mark-blue.png';
const DARK_MARK = '/brand/logo-mark-white.png';

/** Horizontal lockup (K mark + KmerHosting wordmark), the same image as the customer Dashboard. */
export function BrandHeaderName(props: { isDark: boolean; onClick: (event: MouseEvent) => void }) {
  return (
    <HeaderName href="#overview" class="dash-header-brand" aria-label="KmerHosting Admin Console" onClick={(event) => props.onClick(event)}>
      <img class="dash-header-brand__image" src={props.isDark ? DARK_LOGO : LIGHT_LOGO} alt="" aria-hidden="true" width={539} height={100} />
      {/* Phones: the K cloud mark only (src/styles/globals.css). */}
      <img class="dash-header-brand__mark" src={props.isDark ? DARK_MARK : LIGHT_MARK} alt="" aria-hidden="true" width={246} height={230} />
    </HeaderName>
  );
}

function initials(value: string) {
  const parts = value.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'A';
}

/** Round initials badge: 32 px in the header, 40 px in the account menu. */
export function ProfileAvatar(props: { name: string; size?: 32 | 40 }) {
  const size = () => props.size ?? 32;
  return <span class={`profile-avatar ${size() === 32 ? 'profile-avatar--trigger' : 'profile-avatar--initials'} admin-avatar-size--${size()}`} aria-hidden="true">{initials(props.name)}</span>;
}

function PanelClose(props: { onClose: () => void }) {
  return <Button kind="ghost" size="sm" renderIcon={Close} onClick={() => props.onClose()}>Close</Button>;
}

const HELP_ACTIONS = [
  { label: 'Open the customer Dashboard', href: 'https://dash.kmerhosting.com', icon: Launch },
  { label: 'Open the website', href: 'https://kmerhosting.com', icon: Earth },
  { label: 'Open the documentation', href: 'https://kmerhosting.com/docs', icon: DocumentIcon },
  { label: 'System status', href: 'https://status.kmerhosting.com', icon: Activity },
] as const;

/** Help: the same quick links as the dash, plus the customer Dashboard itself. */
export function HelpPanel(props: { onClose: () => void }) {
  return (
    <div class="header-panel-content">
      <div class="header-panel-heading"><h2>Quick actions</h2><PanelClose onClose={props.onClose} /></div>
      <div class="support-quick-actions">
        <For each={HELP_ACTIONS}>
          {(action) => (
            <Button kind="ghost" class="quick-action" href={action.href} target="_blank" rel="noreferrer">
              <Dynamic component={action.icon} size={32} class="quick-action__icon" />
              <span class="support-quick-action__label">{action.label}</span>
            </Button>
          )}
        </For>
      </div>
    </div>
  );
}

export type AttentionItem = { id: string; title: string; detail: string; count: number; onOpen: () => void };

/** Notifications: what needs an administrator now, from the overview figures already loaded. */
export function AttentionPanel(props: { items: AttentionItem[]; onClose: () => void }) {
  const open = () => props.items.filter((item) => item.count > 0);
  return (
    <div class="header-panel-content">
      <div class="header-panel-heading">
        <div><h2>Notifications</h2><span>{open().length ? `${open().length} to review` : 'Nothing to review'}</span></div>
        <div class="header-panel-heading__actions"><PanelClose onClose={props.onClose} /></div>
      </div>
      <StructuredList aria-label="Items to review">
        <Show
          when={open().length}
          fallback={
            <StructuredListRow>
              <StructuredListCell>Support, payments and customer events are all clear.</StructuredListCell>
              <StructuredListCell>—</StructuredListCell>
            </StructuredListRow>
          }
        >
          <For each={open()}>
            {(item) => (
              <StructuredListRow>
                <StructuredListCell>
                  <strong>{item.title}</strong>
                  <span class="header-panel-secondary">{item.detail}</span>
                </StructuredListCell>
                <StructuredListCell>
                  <div class="notification-row-actions"><Tag size="sm" type="red">{item.count.toLocaleString('en-US')}</Tag><Button kind="ghost" size="sm" onClick={() => item.onOpen()}>Open</Button></div>
                </StructuredListCell>
              </StructuredListRow>
            )}
          </For>
        </Show>
      </StructuredList>
    </div>
  );
}

/** Account menu: who is signed in, the theme and sign out, laid out like the dash account menu. */
export function AccountMenu(props: { name: string; email: string; role: string; isDark: boolean; onToggleTheme: () => void; onSignOut: () => void }) {
  return (
    <div class="account-menu">
      <div class="account-menu__identity">
        <ProfileAvatar name={props.name || props.email} size={40} />
        <div><strong>{props.name || 'Administrator'}</strong><span>{props.email}</span></div>
      </div>
      <Tile class="account-menu__credit">
        <span>Access</span>
        <strong>{props.role === 'admin' ? 'Administrator' : 'Support'}</strong>
        <small>{props.role === 'admin' ? 'Full access to customers, billing and settings' : 'Read-only: changes are disabled'}</small>
      </Tile>
      <ul class="account-menu__list">
        <li><Button kind="ghost" size="md" renderIcon={Launch} href="https://dash.kmerhosting.com" target="_blank" rel="noreferrer">Customer Dashboard</Button></li>
        <li><Button kind="ghost" size="md" renderIcon={props.isDark ? Light : Asleep} onClick={() => props.onToggleTheme()}>{props.isDark ? 'Use light theme' : 'Use dark theme'}</Button></li>
      </ul>
      <div class="account-menu__footer">
        <Button kind="ghost" size="md" renderIcon={Logout} onClick={() => props.onSignOut()} class="account-menu__logout">Sign out</Button>
      </div>
    </div>
  );
}

/** Panel title, description and actions on the right, as in the customer Dashboard. */
export function SectionHeading(props: { title: string; description?: string; action?: JSX.Element }) {
  return (
    <div class="section-heading">
      <div><h2>{props.title}</h2><Show when={props.description}><p>{props.description}</p></Show></div>
      <Show when={props.action}><div class="section-heading__action">{props.action}</div></Show>
    </div>
  );
}
