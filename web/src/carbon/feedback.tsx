import { createSignal, For, Show, type JSX } from 'solid-js';
import type { IconComponent } from './Icon';
import { CheckmarkFilled, Close, ErrorFilled, InformationFilled, WarningFilled } from './icons';
import { cx, uid } from './util';

export type TagType = 'red' | 'magenta' | 'purple' | 'blue' | 'cyan' | 'teal' | 'green' | 'gray' | 'cool-gray' | 'warm-gray' | 'high-contrast' | 'outline';

/** Carbon `Tag` (read-only). */
export function Tag(props: { type?: TagType; size?: 'sm' | 'md' | 'lg'; class?: string; title?: string; children: JSX.Element }) {
  const id = uid('tag-id');
  return (
    <div class={cx('cds--tag', props.size && `cds--tag--${props.size} cds--layout--size-${props.size}`, `cds--tag--${props.type ?? 'gray'}`, props.class)} id={id}>
      <span title={props.title ?? (typeof props.children === 'string' ? props.children : '')} class="cds--tag__label">{props.children}</span>
    </div>
  );
}

export type NotificationKind = 'error' | 'info' | 'info-square' | 'success' | 'warning' | 'warning-alt';

const KIND_ICON: Record<NotificationKind, IconComponent> = {
  error: ErrorFilled,
  info: InformationFilled,
  'info-square': InformationFilled,
  success: CheckmarkFilled,
  warning: WarningFilled,
  'warning-alt': WarningFilled,
};

type NotificationProps = {
  kind?: NotificationKind;
  title?: JSX.Element;
  subtitle?: JSX.Element;
  lowContrast?: boolean;
  hideCloseButton?: boolean;
  role?: 'alert' | 'log' | 'status';
  class?: string;
  /** Called when the close button is pressed; the notification then hides itself. */
  onClose?: () => void;
  children?: JSX.Element;
};

/** Carbon `InlineNotification`. */
export function InlineNotification(props: NotificationProps) {
  const [open, setOpen] = createSignal(true);
  const kind = () => props.kind ?? 'error';
  return (
    <Show when={open()}>
      <div
        role={props.role ?? 'status'}
        class={cx('cds--inline-notification', props.lowContrast && 'cds--inline-notification--low-contrast', `cds--inline-notification--${kind()}`, props.hideCloseButton && 'cds--inline-notification--hide-close-button', props.class)}
      >
        <div class="cds--inline-notification__details">
          {KIND_ICON[kind()]({ size: 20, class: 'cds--inline-notification__icon' })}
          <div class="cds--inline-notification__text-wrapper">
            <Show when={props.title}><div class="cds--inline-notification__title">{props.title}</div></Show>
            <Show when={props.subtitle}><div class="cds--inline-notification__subtitle">{props.subtitle}</div></Show>
            {props.children}
          </div>
        </div>
        <Show when={!props.hideCloseButton}>
          <button type="button" aria-label="close notification" title="close notification" class="cds--inline-notification__close-button" onClick={() => { props.onClose?.(); setOpen(false); }}>
            <Close class="cds--inline-notification__close-icon" />
          </button>
        </Show>
      </div>
    </Show>
  );
}

/** Carbon `ToastNotification` (closing and timing are left to the caller). */
export function ToastNotification(props: NotificationProps & { caption?: JSX.Element }) {
  const kind = () => props.kind ?? 'error';
  return (
    <div role={props.role ?? 'status'} class={cx('cds--toast-notification', props.lowContrast && 'cds--toast-notification--low-contrast', `cds--toast-notification--${kind()}`, props.class)}>
      {KIND_ICON[kind()]({ size: 20, class: 'cds--toast-notification__icon' })}
      <div class="cds--toast-notification__details">
        <Show when={props.title}><div class="cds--toast-notification__title">{props.title}</div></Show>
        <Show when={props.subtitle}><div class="cds--toast-notification__subtitle">{props.subtitle}</div></Show>
        <Show when={props.caption}><div class="cds--toast-notification__caption">{props.caption}</div></Show>
        {props.children}
      </div>
      <Show when={!props.hideCloseButton}>
        <button type="button" aria-label="close notification" title="close notification" class="cds--toast-notification__close-button" onClick={() => props.onClose?.()}>
          <Close class="cds--toast-notification__close-icon" />
        </button>
      </Show>
    </div>
  );
}

/** Carbon `Loading` (the spinner), without its overlay unless `withOverlay`. */
export function Loading(props: { small?: boolean; withOverlay?: boolean; description?: string; class?: string }) {
  const description = () => props.description ?? 'loading';
  const radius = () => (props.small ? 42 : 44);
  const spinner = () => (
    <div aria-atomic="true" aria-live="assertive" class={cx('cds--loading', props.small && 'cds--loading--small', props.class)}>
      <svg class="cds--loading__svg" viewBox="0 0 100 100" role="img" aria-label={description()}>
        <title>{description()}</title>
        <Show when={props.small}><circle class="cds--loading__background" cx="50%" cy="50%" r={radius()} /></Show>
        <circle class="cds--loading__stroke" cx="50%" cy="50%" r={radius()} />
      </svg>
    </div>
  );
  return props.withOverlay === false ? spinner() : <div class="cds--loading-overlay">{spinner()}</div>;
}

/** Carbon `SkeletonText`: one line, a heading line, or a paragraph of lines. */
export function SkeletonText(props: { heading?: boolean; paragraph?: boolean; lineCount?: number; width?: string; class?: string }) {
  const widths = ['100%', '95%', '98%', '90%', '93%'];
  const line = (width: string | undefined) => (
    <p class={cx('cds--skeleton__text', props.heading && 'cds--skeleton__heading', props.class)} style={width ? { width } : undefined} />
  );
  return (
    <Show when={props.paragraph} fallback={line(props.width ?? '100%')}>
      <div>
        <For each={Array.from({ length: props.lineCount ?? 3 }, (_, index) => index)}>{(index) => line(props.width ?? widths[index % widths.length])}</For>
      </div>
    </Show>
  );
}
