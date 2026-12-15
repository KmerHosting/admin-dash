import { createContext, createEffect, createSignal, on, onCleanup, onMount, Show, useContext, type JSX } from 'solid-js';
import { Button, IconTooltip } from './Button';
import { Close } from './icons';
import { Layer } from './layout';
import { cx, uid } from './util';

const TABBABLE = 'a[href], area[href], input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), iframe, object, embed, [tabindex]:not([tabindex="-1"]), [contenteditable=true]';

function tabbables(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(TABBABLE)].filter((element) => element.getClientRects().length > 0);
}

/** Whether `modal` is the last visible Carbon modal in the page (Escape closes only that one). */
function isTopmost(modal: HTMLElement | undefined) {
  const visible = [...document.querySelectorAll<HTMLElement>('.cds--modal.is-visible')];
  return Boolean(modal) && visible[visible.length - 1] === modal;
}

/**
 * What Carbon's modals share: Escape on the topmost one closes it, the body gets
 * `cds--body--with-modal-open` while it is open, and opening focuses the element `focus` picks.
 */
function modalBehaviour(options: { open: () => boolean; outer: () => HTMLElement | undefined; onEscape: () => void; focus: () => HTMLElement | null | undefined }) {
  createEffect(on(options.open, (open, wasOpen) => {
    if (open) {
      document.body.classList.add('cds--body--with-modal-open');
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && isTopmost(options.outer())) {
          event.preventDefault();
          options.onEscape();
        }
      };
      document.addEventListener('keydown', onKey);
      onCleanup(() => document.removeEventListener('keydown', onKey));
      queueMicrotask(() => options.focus()?.focus());
    } else if (wasOpen) {
      document.body.classList.remove('cds--body--with-modal-open');
    }
  }));
  onCleanup(() => { if (options.open()) document.body.classList.remove('cds--body--with-modal-open'); });
}

/** Moves focus back inside the dialog when it reaches one of the two sentinels. */
function wrap(container: HTMLElement | undefined, toEnd: boolean) {
  if (!container) return;
  const items = tabbables(container);
  (toEnd ? items[items.length - 1] : items[0])?.focus();
}

/** Watches the content height, as Carbon does, to mark long content as scrollable. */
function scrollState(content: () => HTMLElement | undefined) {
  const [scrollable, setScrollable] = createSignal(false);
  const [tall, setTall] = createSignal(false);
  onMount(() => {
    const element = content();
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const diff = element.scrollHeight - element.clientHeight;
      if (diff > 5) setScrollable(true);
      else if (diff < -5) setScrollable(false);
      setTall(element.clientHeight > 300);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });
  return { scrollable, tall };
}

export type ModalProps = {
  open: boolean;
  modalHeading?: JSX.Element;
  modalLabel?: JSX.Element;
  'aria-label'?: string;
  primaryButtonText?: JSX.Element;
  secondaryButtonText?: JSX.Element;
  primaryButtonDisabled?: boolean;
  danger?: boolean;
  passiveModal?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  preventCloseOnClickOutside?: boolean;
  hasScrollingContent?: boolean;
  class?: string;
  onRequestClose: () => void;
  onRequestSubmit?: () => void;
  /** The secondary button's action; without it the button closes the modal. */
  onSecondarySubmit?: () => void;
  children?: JSX.Element;
};

/** Carbon `Modal`: always in the page, shown with `is-visible`, with a focus trap. */
export function Modal(props: ModalProps) {
  const id = uid('modal-id');
  let outer: HTMLDivElement | undefined;
  let container: HTMLDivElement | undefined;
  let content: HTMLDivElement | undefined;
  let primary: HTMLElement | undefined;
  let close: HTMLElement | undefined;
  const { scrollable, tall } = scrollState(() => content);
  const ariaLabel = () => (typeof props.modalLabel === 'string' && props.modalLabel) || props['aria-label'] || (typeof props.modalHeading === 'string' ? props.modalHeading : undefined);

  modalBehaviour({
    open: () => props.open,
    outer: () => outer,
    onEscape: () => props.onRequestClose(),
    focus: () =>
      container?.querySelector<HTMLElement>('[data-modal-primary-focus]') ||
      (props.danger ? container?.querySelector<HTMLElement>('.cds--btn--secondary') : null) ||
      (props.passiveModal ? close : primary),
  });

  const closeButton = () => (
    <div class="cds--modal-close-button">
      <IconTooltip label="Close" align="left">
        {(tooltipId) => (
          <button ref={(element) => { close = element; }} aria-label="Close" aria-labelledby={tooltipId} class="cds--modal-close cds--btn cds--btn--primary cds--btn--icon-only" type="button" onClick={() => props.onRequestClose()}>
            <Close size={20} class="cds--modal-close__icon" />
          </button>
        )}
      </IconTooltip>
    </div>
  );

  return (
    <Layer
      level={0}
      ref={outer}
      role="presentation"
      class={cx('cds--modal', !props.passiveModal && 'cds--modal-tall', props.open && 'is-visible', props.danger && 'cds--modal--danger', props.class)}
      onClick={(event) => {
        const outside = container && event.target instanceof Node && !container.contains(event.target);
        const closes = (props.passiveModal && !props.preventCloseOnClickOutside) || (!props.passiveModal && props.preventCloseOnClickOutside === false);
        if (outside && closes) props.onRequestClose();
      }}
    >
      <span tabIndex={0} role="link" class="cds--visually-hidden" onFocus={() => wrap(container, true)}>Focus sentinel</span>
      <div ref={container} role="dialog" class={cx('cds--modal-container', props.size && `cds--modal-container--${props.size}`)} aria-label={ariaLabel()} aria-modal="true" tabIndex={-1}>
        <div class="cds--modal-header">
          <Show when={props.passiveModal}>{closeButton()}</Show>
          <Show when={props.modalLabel}><h2 id={`cds--modal-header__label--${id}`} class="cds--modal-header__label">{props.modalLabel}</h2></Show>
          <h2 id={`cds--modal-header__heading--${id}`} class="cds--modal-header__heading">{props.modalHeading}</h2>
          <Show when={!props.passiveModal}>{closeButton()}</Show>
        </div>
        <Layer
          ref={content}
          id={`cds--modal-body--${id}`}
          class={cx('cds--modal-content', (props.hasScrollingContent || scrollable()) && 'cds--modal-scroll-content', !tall() && 'cds--modal-scroll-content--no-fade')}
          tabIndex={props.hasScrollingContent || scrollable() ? 0 : undefined}
          role={props.hasScrollingContent || scrollable() ? 'region' : undefined}
          aria-label={props.hasScrollingContent || scrollable() ? ariaLabel() : undefined}
        >
          {props.children}
        </Layer>
        <Show when={!props.passiveModal}>
          <div aria-busy="false" class="cds--modal-footer cds--btn-set">
            <Show when={props.secondaryButtonText}>
              <Button kind="secondary" onClick={() => (props.onSecondarySubmit ?? props.onRequestClose)()}>{props.secondaryButtonText}</Button>
            </Show>
            <Button ref={(element) => { primary = element; }} kind={props.danger ? 'danger' : 'primary'} disabled={props.primaryButtonDisabled} onClick={() => props.onRequestSubmit?.()}>
              {props.primaryButtonText}
            </Button>
          </div>
        </Show>
      </div>
      <span tabIndex={0} role="link" class="cds--visually-hidden" onFocus={() => wrap(container, false)}>Focus sentinel</span>
    </Layer>
  );
}

const ComposedContext = createContext<{ close: () => void; danger: () => boolean }>();

/**
 * Carbon `ComposedModal`, built from `ModalHeader`, `ModalBody` and `ModalFooter`. Pass
 * `passive={false}` when it has a `ModalFooter`: a passive one closes on a click outside.
 */
export function ComposedModal(props: {
  open: boolean;
  onClose: () => void;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  class?: string;
  'aria-label'?: string;
  passive?: boolean;
  danger?: boolean;
  preventCloseOnClickOutside?: boolean;
  children: JSX.Element;
}) {
  let outer: HTMLDivElement | undefined;
  let body: HTMLDivElement | undefined;
  let pressedInside = false;
  const passive = () => props.passive ?? true;
  modalBehaviour({
    open: () => props.open,
    outer: () => outer,
    onEscape: () => props.onClose(),
    focus: () =>
      body?.querySelector<HTMLElement>(props.danger ? '.cds--btn--secondary' : '[data-modal-primary-focus]') ||
      body?.querySelector<HTMLElement>('.cds--modal-footer .cds--btn:last-child') ||
      body?.querySelector<HTMLElement>('.cds--modal-close'),
  });
  return (
    <ComposedContext.Provider value={{ close: () => props.onClose(), danger: () => Boolean(props.danger) }}>
      <Layer
        level={0}
        ref={outer}
        role="presentation"
        aria-hidden={props.open ? 'false' : 'true'}
        class={cx('cds--modal', props.open && 'is-visible', props.danger && 'cds--modal--danger', props.class)}
        onMouseDown={(event) => { pressedInside = Boolean(body && event.target instanceof Node && body.contains(event.target)); }}
        onClick={(event) => {
          const outside = body && event.target instanceof Node && !body.contains(event.target) && !pressedInside;
          const closes = (passive() && !props.preventCloseOnClickOutside) || (!passive() && props.preventCloseOnClickOutside === false);
          if (outside && closes) props.onClose();
        }}
      >
        <div class={cx('cds--modal-container', props.size && `cds--modal-container--${props.size}`)} role="dialog" aria-modal="true" aria-label={props['aria-label']}>
          <button type="button" class="cds--visually-hidden" onFocus={() => wrap(body, true)}>Focus sentinel</button>
          <div ref={body} class="cds--modal-container-body">{props.children}</div>
          <button type="button" class="cds--visually-hidden" onFocus={() => wrap(body, false)}>Focus sentinel</button>
        </div>
      </Layer>
    </ComposedContext.Provider>
  );
}

/** Header of a `ComposedModal`: label, title and the close button. */
export function ModalHeader(props: { label?: JSX.Element; title?: JSX.Element; class?: string; children?: JSX.Element }) {
  const modal = useContext(ComposedContext);
  const id = uid('id');
  return (
    <div class={cx('cds--modal-header', props.class)}>
      <Show when={props.label}><h2 id={`cds--modal-header__label--${id}`} class="cds--modal-header__label cds--type-delta">{props.label}</h2></Show>
      <Show when={props.title}><h2 id={`cds--modal-header__heading--${id}`} class="cds--modal-header__heading cds--type-beta">{props.title}</h2></Show>
      {props.children}
      <div class="cds--modal-close-button">
        <IconTooltip label="Close" align="left">
          {(tooltipId) => (
            <button aria-label="Close" aria-labelledby={tooltipId} class="cds--modal-close cds--btn cds--btn--primary cds--btn--icon-only" type="button" onClick={() => modal?.close()}>
              <Close size={20} class="cds--modal-close__icon" />
            </button>
          )}
        </IconTooltip>
      </div>
    </div>
  );
}

/** Content of a `ComposedModal`. */
export function ModalBody(props: { class?: string; children: JSX.Element }) {
  let content: HTMLDivElement | undefined;
  const { scrollable, tall } = scrollState(() => content);
  return (
    <Layer ref={content} class={cx('cds--modal-content', scrollable() && 'cds--modal-scroll-content', !tall() && 'cds--modal-scroll-content--no-fade', props.class)} tabIndex={scrollable() ? 0 : undefined}>
      {props.children}
    </Layer>
  );
}

/**
 * Footer of a `ComposedModal`: a secondary button that closes and a primary one, or the buttons
 * given as children.
 */
export function ModalFooter(props: { primaryButtonText?: JSX.Element; secondaryButtonText?: JSX.Element; primaryButtonDisabled?: boolean; onRequestSubmit?: () => void; class?: string; children?: JSX.Element }) {
  const modal = useContext(ComposedContext);
  return (
    <div aria-busy="false" class={cx('cds--modal-footer cds--btn-set', props.class)}>
      <Show when={!('children' in props)} fallback={props.children}>
        <Show when={props.secondaryButtonText}>
          <Button kind="secondary" onClick={() => modal?.close()}>{props.secondaryButtonText}</Button>
        </Show>
        <Button kind={modal?.danger() ? 'danger' : 'primary'} disabled={props.primaryButtonDisabled} onClick={() => props.onRequestSubmit?.()}>{props.primaryButtonText}</Button>
      </Show>
    </div>
  );
}
