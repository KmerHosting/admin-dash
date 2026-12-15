import { createContext, createSignal, Show, splitProps, useContext, type JSX } from 'solid-js';
import { ChevronRight } from './icons';
import { cx, uid } from './util';

const LEVELS = ['one', 'two', 'three'] as const;
const LayerContext = createContext(1);

/** The current Carbon layer level (0 to 2), for components that pick their layer tokens. */
export function useLayerLevel() {
  return useContext(LayerContext);
}

/** Carbon `Layer`: a `cds--layer-<level>` wrapper one level above its parent. */
export function Layer(props: JSX.HTMLAttributes<HTMLDivElement> & { level?: 0 | 1 | 2; withBackground?: boolean; class?: string }) {
  const [local, rest] = splitProps(props, ['level', 'withBackground', 'class', 'children']);
  const parent = useContext(LayerContext);
  const level = () => local.level ?? parent;
  return (
    <LayerContext.Provider value={Math.min(2, Math.max(0, level() + 1))}>
      <div {...rest} class={cx(`cds--layer-${LEVELS[level()]}`, local.withBackground && 'cds--layer__with-background', local.class)}>{local.children}</div>
    </LayerContext.Provider>
  );
}

/** Carbon CSS `Grid` (narrow, full width). */
export function Grid(props: { class?: string; children: JSX.Element }) {
  return <div class={cx(props.class, 'cds--css-grid cds--css-grid--narrow cds--css-grid--full-width')}>{props.children}</div>;
}

/** Carbon CSS grid `Column`, with spans per breakpoint. */
export function Column(props: { sm?: number; md?: number; lg?: number; class?: string; children: JSX.Element }) {
  return (
    <div class={cx(props.class, props.sm !== undefined && `cds--sm:col-span-${props.sm}`, props.md !== undefined && `cds--md:col-span-${props.md}`, props.lg !== undefined && `cds--lg:col-span-${props.lg}`, 'cds--css-grid-column')}>
      {props.children}
    </div>
  );
}

/** Carbon `Tile`. */
export function Tile(props: JSX.HTMLAttributes<HTMLDivElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ['class']);
  return <div {...rest} class={cx('cds--tile', local.class)} />;
}

/** Carbon `ClickableTile`: an anchor that acts as a button. */
export function ClickableTile(props: { class?: string; href?: string; onClick?: () => void; children: JSX.Element }) {
  return (
    <a
      class={cx('cds--link cds--tile cds--tile--clickable', props.class)}
      tabIndex={0}
      href={props.href}
      onClick={(event) => { if (!props.href) event.preventDefault(); props.onClick?.(); }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); props.onClick?.(); } }}
    >
      {props.children}
    </a>
  );
}

/** Carbon `StructuredListWrapper` (condensed, read-only rows). */
export function StructuredList(props: { class?: string; 'aria-label'?: string; children: JSX.Element }) {
  return (
    <div role="table" aria-label={props['aria-label']} class={cx('cds--structured-list cds--structured-list--condensed', props.class)}>
      <div class="cds--structured-list-tbody" role="rowgroup">{props.children}</div>
    </div>
  );
}

export function StructuredListRow(props: { class?: string; children: JSX.Element }) {
  return <div role="row" class={cx('cds--structured-list-row', props.class)}>{props.children}</div>;
}

export function StructuredListCell(props: { class?: string; children?: JSX.Element }) {
  return <div role="cell" class={cx('cds--structured-list-td', props.class)}>{props.children}</div>;
}

/** Carbon `ContainedList` with a label and optional action. */
export function ContainedList(props: { label: JSX.Element; kind?: 'on-page' | 'disclosed'; action?: JSX.Element; class?: string; children: JSX.Element }) {
  const id = uid('contained-list');
  return (
    <div class={cx('cds--contained-list', `cds--contained-list--${props.kind ?? 'on-page'}`, props.class)}>
      <div class="cds--contained-list__header">
        <div id={`${id}-header`} class="cds--contained-list__label">{props.label}</div>
        <div class="cds--contained-list__action cds--layout-constraint--size__min-sm cds--layout-constraint--size__max-xl">{props.action}</div>
      </div>
      <ul role="list" aria-labelledby={`${id}-header`}>{props.children}</ul>
    </div>
  );
}

/** Carbon `ContainedListItem`: a button row when it has `onClick`. */
export function ContainedListItem(props: { onClick?: () => void; action?: JSX.Element; class?: string; children: JSX.Element }) {
  return (
    <li class={cx('cds--contained-list-item', Boolean(props.onClick) && 'cds--contained-list-item--clickable', Boolean(props.action) && 'cds--contained-list-item--with-action', props.class)}>
      <Show when={props.onClick} fallback={<div class="cds--contained-list-item__content"><div>{props.children}</div></div>}>
        <button class="cds--contained-list-item__content" type="button" onClick={() => props.onClick?.()}><div>{props.children}</div></button>
      </Show>
      <Show when={props.action}><div class="cds--contained-list-item__action">{props.action}</div></Show>
    </li>
  );
}

/** Carbon `Accordion`. */
export function Accordion(props: { align?: 'start' | 'end'; class?: string; children: JSX.Element }) {
  return <ul class={cx('cds--accordion', `cds--accordion--${props.align ?? 'end'}`, props.class)}>{props.children}</ul>;
}

/** Carbon `AccordionItem`; it keeps its own open state. */
export function AccordionItem(props: { title: JSX.Element; open?: boolean; class?: string; children: JSX.Element }) {
  // Starts from `open`, then follows the admin's clicks (as Carbon does).
  const [open, setOpen] = createSignal(Boolean(props.open));
  const id = uid('accordion-item');
  return (
    <li class={cx('cds--accordion__item', open() && 'cds--accordion__item--active', props.class)}>
      <button type="button" aria-controls={id} aria-expanded={open() ? 'true' : 'false'} class="cds--accordion__heading" onClick={() => setOpen(!open())}>
        <ChevronRight class="cds--accordion__arrow" />
        <div class="cds--accordion__title">{props.title}</div>
      </button>
      <div class="cds--accordion__wrapper">
        <div id={id} class="cds--accordion__content">{props.children}</div>
      </div>
    </li>
  );
}
