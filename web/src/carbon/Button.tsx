import { createSignal, onCleanup, Show, splitProps, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import type { IconComponent } from './Icon';
import { cx, uid } from './util';

export type ButtonKind = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger' | 'danger--tertiary' | 'danger--ghost';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type PopoverAlign = 'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'left' | 'right';

type Common = {
  kind?: ButtonKind;
  size?: ButtonSize;
  /** Icon drawn after the text (16 px), or alone with `hasIconOnly`. */
  renderIcon?: IconComponent;
  hasIconOnly?: boolean;
  /** Tooltip text and accessible name of an icon-only button. */
  iconDescription?: string;
  tooltipPosition?: 'top' | 'bottom' | 'left' | 'right';
  tooltipAlignment?: 'start' | 'center' | 'end';
  class?: string;
  children?: JSX.Element;
  ref?: (element: HTMLElement) => void;
};

export type ButtonProps = Common &
  Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'ref' | 'class' | 'children'> &
  Pick<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel'>;

/** The classes of a Carbon button (`cds--btn …`). */
export function buttonClass(kind: ButtonKind = 'primary', size: ButtonSize | undefined = undefined, options: { iconOnly?: boolean; disabled?: boolean; extra?: string } = {}) {
  return cx(
    options.extra,
    'cds--btn',
    size && `cds--btn--${size} cds--layout--size-${size}`,
    `cds--btn--${kind}`,
    options.disabled && 'cds--btn--disabled',
    options.iconOnly && 'cds--btn--icon-only',
  );
}

/** Carbon `Button`: a `<button>`, or an `<a>` when it has `href`. */
export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, [
    'kind', 'size', 'renderIcon', 'hasIconOnly', 'iconDescription', 'tooltipPosition', 'tooltipAlignment', 'class', 'children', 'ref', 'href', 'target', 'rel', 'type', 'disabled',
  ]);
  const classes = () => buttonClass(local.kind, local.size, { iconOnly: local.hasIconOnly, disabled: Boolean(local.disabled) && !local.href, extra: local.class });
  const content = () => (
    <>
      {local.children}
      <Show when={local.renderIcon}>{(render) => <Dynamic component={render()} size={16} class={local.hasIconOnly ? undefined : 'cds--btn__icon'} />}</Show>
    </>
  );
  const element = (labelledBy?: string) =>
    local.href ? (
      <a ref={local.ref} class={classes()} href={local.href} target={local.target} rel={local.rel} aria-labelledby={labelledBy} {...(rest as JSX.AnchorHTMLAttributes<HTMLAnchorElement>)}>
        {content()}
      </a>
    ) : (
      <button ref={local.ref} class={classes()} type={local.type ?? 'button'} disabled={local.disabled} aria-labelledby={labelledBy} {...rest}>
        {content()}
      </button>
    );

  if (!local.hasIconOnly) return element();
  const position = local.tooltipPosition ?? 'top';
  const alignment = local.tooltipAlignment ?? 'center';
  const align: PopoverAlign = position === 'left' || position === 'right' || alignment === 'center' ? position : `${position}-${alignment}`;
  return <IconTooltip label={local.iconDescription ?? ''} align={align}>{(id) => element(id)}</IconTooltip>;
}

/**
 * Carbon's icon tooltip around one trigger: it opens on hover and keyboard focus and closes on
 * leave, blur and Escape. `children` receives the tooltip id, for `aria-labelledby`.
 */
export function IconTooltip(props: { label: string; align?: PopoverAlign; class?: string; children: (tooltipId: string) => JSX.Element }) {
  const id = uid('tooltip');
  const [open, setOpen] = createSignal(false);
  let enter: ReturnType<typeof setTimeout> | undefined;
  let leave: ReturnType<typeof setTimeout> | undefined;
  const show = () => { clearTimeout(leave); enter = setTimeout(() => setOpen(true), 100); };
  const hide = (delay = 300) => { clearTimeout(enter); leave = setTimeout(() => setOpen(false), delay); };
  onCleanup(() => { clearTimeout(enter); clearTimeout(leave); });
  return (
    <span
      class={cx('cds--popover-container cds--popover--caret cds--popover--high-contrast', `cds--popover--${props.align ?? 'top'}`, open() && 'cds--popover--open', 'cds--tooltip cds--icon-tooltip', props.class)}
      onMouseEnter={show}
      onMouseLeave={() => hide()}
      onFocusIn={(event) => { if ((event.target as HTMLElement).matches(':focus-visible')) show(); }}
      onFocusOut={() => hide(0)}
      onMouseDown={() => hide(0)}
      onKeyDown={(event) => { if (event.key === 'Escape') hide(0); }}
    >
      <div class="cds--tooltip-trigger__wrapper">{props.children(id)}</div>
      <span aria-hidden="true" id={id} role="tooltip" class="cds--popover">
        <span class="cds--popover-content cds--tooltip-content">{props.label}</span>
        <span class="cds--popover-caret" />
      </span>
    </span>
  );
}
