import { Show, splitProps, type JSX } from 'solid-js';
import { cx, uid } from './util';

/** Carbon `TableContainer`, with an optional title and description. */
export function TableContainer(props: { title?: JSX.Element; description?: JSX.Element; class?: string; children: JSX.Element }) {
  const id = uid('tc');
  return (
    <section class={cx(props.class, 'cds--data-table-container')}>
      <Show when={props.title || props.description}>
        <div class="cds--data-table-header">
          <div class="cds--data-table-header__content">
            <Show when={props.title}><h2 class="cds--data-table-header__title" id={`${id}-title`}>{props.title}</h2></Show>
            <Show when={props.description}><p class="cds--data-table-header__description" id={`${id}-description`}>{props.description}</p></Show>
          </div>
        </div>
      </Show>
      {props.children}
    </section>
  );
}

/** Carbon `Table` (wrapped in `cds--data-table-content`). */
export function Table(props: { size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; 'aria-label'?: string; class?: string; children: JSX.Element }) {
  return (
    <div class="cds--data-table-content">
      <table aria-label={props['aria-label']} class={cx(props.class, 'cds--data-table', `cds--data-table--${props.size ?? 'lg'}`)}>{props.children}</table>
    </div>
  );
}

export function TableHead(props: { children: JSX.Element }) {
  return <thead>{props.children}</thead>;
}

export function TableBody(props: { children?: JSX.Element }) {
  return <tbody aria-live="polite">{props.children}</tbody>;
}

export function TableRow(props: JSX.HTMLAttributes<HTMLTableRowElement> & { class?: string }) {
  return <tr {...props} />;
}

/** Carbon `TableHeader` (not sortable). */
export function TableHeader(props: { class?: string; id?: string; 'aria-label'?: string; children?: JSX.Element }) {
  return (
    <th scope="col" class={props.class} id={props.id} aria-label={props['aria-label']}>
      <div class="cds--table-header-label">{props.children}<div class="cds--table-header-label--decorator-inner" /></div>
    </th>
  );
}

export function TableCell(props: JSX.TdHTMLAttributes<HTMLTableCellElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ['class']);
  return <td {...rest} class={local.class} />;
}
