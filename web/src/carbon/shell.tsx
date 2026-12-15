import { createContext, createEffect, createSignal, onCleanup, Show, splitProps, useContext, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { Button } from './Button';
import type { IconComponent } from './Icon';
import { ChevronDown, Close, Menu } from './icons';
import { cx } from './util';

/** Carbon UI shell `Header`. */
export function Header(props: { 'aria-label': string; class?: string; children: JSX.Element }) {
  return <header aria-label={props['aria-label']} class={cx('cds--header', props.class)}>{props.children}</header>;
}

/** "Skip to main content" link of the UI shell. */
export function SkipToContent(props: { href?: string; children?: JSX.Element }) {
  return <a class="cds--skip-to-content" href={props.href ?? '#main-content'} tabIndex={0}>{props.children ?? 'Skip to main content'}</a>;
}

/** The header's menu button (hidden on large screens, as Carbon's is unless collapsible). */
export function HeaderMenuButton(props: { 'aria-label': string; 'aria-expanded'?: boolean; 'aria-controls'?: string; isActive?: boolean; isCollapsible?: boolean; class?: string; onClick?: () => void }) {
  return (
    <button
      aria-label={props['aria-label']}
      aria-expanded={props['aria-expanded'] === undefined ? undefined : props['aria-expanded'] ? 'true' : 'false'}
      aria-controls={props['aria-controls']}
      class={cx(props.class, 'cds--header__action cds--header__menu-trigger', props.isActive && 'cds--header__action--active', 'cds--header__menu-toggle', !props.isCollapsible && 'cds--header__menu-toggle__hidden')}
      title={props['aria-label']}
      type="button"
      onClick={() => props.onClick?.()}
    >
      {props.isActive ? <Close size={20} /> : <Menu size={20} />}
    </button>
  );
}

/** Carbon `HeaderName`: the product name link (no prefix). */
export function HeaderName(props: JSX.AnchorHTMLAttributes<HTMLAnchorElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ['class', 'children']);
  return (
    <a {...rest} class={cx('cds--header__name', local.class)}>
      <span>{local.children}</span>
    </a>
  );
}

export function HeaderGlobalBar(props: { children: JSX.Element }) {
  return <div class="cds--header__global">{props.children}</div>;
}

/** Carbon `HeaderGlobalAction`: a large ghost icon button with a tooltip below it. */
export function HeaderGlobalAction(props: { 'aria-label': string; 'aria-expanded'?: boolean; tooltipAlignment?: 'start' | 'center' | 'end'; isActive?: boolean; class?: string; onClick: () => void; children: JSX.Element }) {
  return (
    <Button
      aria-label={props['aria-label']}
      aria-expanded={props['aria-expanded'] === undefined ? undefined : props['aria-expanded']}
      class={cx(props.class, 'cds--header__action', props.isActive && 'cds--header__action--active')}
      hasIconOnly
      size="lg"
      kind="ghost"
      iconDescription={props['aria-label']}
      tooltipPosition="bottom"
      tooltipAlignment={props.tooltipAlignment}
      onClick={() => props.onClick()}
    >
      {props.children}
    </Button>
  );
}

/** Carbon `HeaderPanel` (controlled by `expanded`). */
export function HeaderPanel(props: { expanded: boolean; class?: string; 'aria-label'?: string; ref?: (element: HTMLDivElement) => void; children?: JSX.Element }) {
  return (
    <div ref={props.ref} aria-label={props['aria-label']} class={cx('cds--header-panel', props.expanded && 'cds--header-panel--expanded', props.class)}>
      {props.children}
    </div>
  );
}

const SideNavContext = createContext<{ isRail: boolean; expanded: () => boolean }>({ isRail: false, expanded: () => false });

/**
 * Carbon `SideNav` with a controlled `expanded`. With mouse or focus listeners, a rail also opens
 * while the pointer or focus is inside it, as Carbon's does.
 */
export function SideNav(props: {
  id?: string;
  'aria-label': string;
  expanded: boolean;
  isRail?: boolean;
  isChildOfHeader?: boolean;
  class?: string;
  addMouseListeners?: boolean;
  addFocusListeners?: boolean;
  onOverlayClick?: () => void;
  children: JSX.Element;
}) {
  const [hovered, setHovered] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const setLater = (value: boolean, delay = 0) => {
    clearTimeout(timer);
    if (delay) timer = setTimeout(() => setHovered(value), delay);
    else setHovered(value);
  };
  onCleanup(() => clearTimeout(timer));
  const shown = () => props.expanded || hovered();
  const focusListeners = () => props.addFocusListeners ?? true;
  const mouseListeners = () => (props.addMouseListeners ?? true) && props.isRail;
  return (
    <SideNavContext.Provider value={{ isRail: Boolean(props.isRail), expanded: shown }}>
      <div class={cx('cds--side-nav__overlay', shown() && 'cds--side-nav__overlay-active')} onClick={() => props.onOverlayClick?.()} />
      <nav
        tabIndex={-1}
        id={props.id}
        aria-label={props['aria-label']}
        class={cx('cds--side-nav__navigation', props.class, 'cds--side-nav', shown() && 'cds--side-nav--expanded', props.isRail && 'cds--side-nav--rail', (props.isChildOfHeader ?? true) && 'cds--side-nav--ux')}
        onFocusIn={(event) => { if (focusListeners() && props.isRail && !event.currentTarget.contains(event.relatedTarget as Node | null)) setLater(true, 100); }}
        onFocusOut={(event) => { if (focusListeners() && !event.currentTarget.contains(event.relatedTarget as Node | null)) setLater(false); }}
        onKeyDown={(event) => { if (focusListeners() && event.key === 'Escape') setLater(false); }}
        onMouseEnter={() => { if (mouseListeners()) setLater(true, 100); }}
        onMouseLeave={() => { if (mouseListeners()) setLater(false); }}
        onClick={() => { if (mouseListeners()) setLater(true); }}
      >
        {props.children}
      </nav>
    </SideNavContext.Provider>
  );
}

export function SideNavItems(props: { children: JSX.Element }) {
  return <ul class="cds--side-nav__items">{props.children}</ul>;
}

export function SideNavDivider() {
  return <li class="cds--side-nav__divider"><hr /></li>;
}

/** A group of links that opens and closes; a rail closes it while collapsed and reopens it after. */
export function SideNavMenu(props: { title: string; renderIcon?: IconComponent; defaultExpanded?: boolean; isActive?: boolean; children: JSX.Element }) {
  const nav = useContext(SideNavContext);
  const [open, setOpen] = createSignal(Boolean(props.defaultExpanded));
  let reopen = false;
  createEffect(() => {
    if (!nav.isRail) return;
    const navExpanded = nav.expanded();
    if (!navExpanded && open()) { setOpen(false); reopen = true; }
    else if (navExpanded && reopen) { setOpen(true); reopen = false; }
  });
  return (
    <li class={cx('cds--side-nav__item', props.isActive && 'cds--side-nav__item--active', props.renderIcon && 'cds--side-nav__item--icon')} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}>
      <button aria-expanded={open() ? 'true' : 'false'} class="cds--side-nav__submenu" type="button" tabIndex={!nav.expanded() && !nav.isRail ? -1 : 0} onClick={() => setOpen(!open())}>
        <Show when={props.renderIcon}>{(icon) => <div class="cds--side-nav__icon"><Dynamic component={icon()} /></div>}</Show>
        <span class="cds--side-nav__submenu-title">{props.title}</span>
        <div class="cds--side-nav__icon cds--side-nav__icon--small cds--side-nav__submenu-chevron"><ChevronDown size={20} /></div>
      </button>
      <ul class="cds--side-nav__menu">{props.children}</ul>
    </li>
  );
}

/** A link inside a `SideNavMenu`. */
export function SideNavMenuItem(props: { href: string; isActive?: boolean; 'aria-current'?: 'page'; onClick?: (event: MouseEvent) => void; children: JSX.Element }) {
  return (
    <li class="cds--side-nav__menu-item">
      <a href={props.href} aria-current={props['aria-current']} class={cx('cds--side-nav__link', props.isActive && 'cds--side-nav__link--current')} onClick={(event) => props.onClick?.(event)}>
        <span class="cds--side-nav__link-text">{props.children}</span>
      </a>
    </li>
  );
}

/** A top-level link of the side navigation, with a small icon. */
export function SideNavLink(props: { href: string; title?: string; renderIcon?: IconComponent; isActive?: boolean; onClick?: (event: MouseEvent) => void; children: JSX.Element }) {
  const nav = useContext(SideNavContext);
  return (
    <li class="cds--side-nav__item">
      <a href={props.href} title={props.title} class={cx('cds--side-nav__link', props.isActive && 'cds--side-nav__link--current')} tabIndex={!nav.expanded() && !nav.isRail ? -1 : 0} onClick={(event) => props.onClick?.(event)}>
        <Show when={props.renderIcon}>{(icon) => <div class="cds--side-nav__icon cds--side-nav__icon--small"><Dynamic component={icon()} /></div>}</Show>
        <span class="cds--side-nav__link-text">{props.children}</span>
      </a>
    </li>
  );
}

/** Carbon UI shell `Content` (the main area). */
export function Content(props: { id?: string; class?: string; children: JSX.Element }) {
  return <main id={props.id} class={cx('cds--content', props.class)}>{props.children}</main>;
}
