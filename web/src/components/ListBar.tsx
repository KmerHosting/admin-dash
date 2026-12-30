import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, untrack, type Accessor, type JSX } from 'solid-js';
import { Button, InlineNotification, Search, Select, TextInput } from '@/carbon';
import { ANY_TIME, customPeriod, inPeriodText, longerPeriod, periodText, PRESETS, splitPeriod, UNITS, type PeriodChoice } from '@/lib/period';
import { Refresh } from './Refresh';
import { TableSkeleton } from './Skeletons';

// What every list of the console has above it: the period, a search, filters, the number of rows and
// its own refresh button. They stay in place when the list is empty.

/* ---- One zone that loads by itself ---- */

export type Zone<T> = { data: Accessor<T | null>; loading: Accessor<boolean>; failed: Accessor<boolean>; load: () => Promise<void>; set: (change: (data: T) => T) => void };

/**
 * Reads when the page opens and when `when` changes, and on demand. Only the answer of the last
 * question is shown, and the rows on screen stay there while the next ones load.
 */
export function createZone<T>(options: { read: () => Promise<T>; when?: Accessor<unknown>; onError: (message: string) => void; message: string }): Zone<T> {
  const [data, setData] = createSignal<T | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  let turn = 0;
  onCleanup(() => { turn = -1; });
  const load = async () => {
    if (turn < 0) return;
    const mine = ++turn;
    setLoading(true);
    try {
      const answer = await options.read();
      if (mine === turn) { setData(() => answer); setFailed(false); }
    } catch (error) {
      if (mine === turn) { setFailed(true); options.onError(error instanceof Error ? error.message : options.message); }
    } finally {
      if (mine === turn) setLoading(false);
    }
  };
  createEffect(on(() => options.when?.(), () => { void untrack(load); }));
  return { data, loading, failed, load, set: (change) => setData((now) => (now === null ? now : change(now))) };
}

export type Parts<T> = Zone<T> & { reload: (names: string) => Promise<void> };

/**
 * A page of figures and charts read in one answer. `reload('byDay+totals')` reads only these zones
 * again and leaves the others as they are. `when` holds the period and the filters.
 */
export function createParts<T extends object>(options: { read: (part?: string) => Promise<Partial<T>>; when: Accessor<unknown>; onError: (message: string) => void; message: string }): Parts<T> {
  let question = 0;
  const zone = createZone<T>({ read: () => { question += 1; return options.read() as Promise<T>; }, when: options.when, onError: options.onError, message: options.message });
  const reload = async (names: string) => {
    if (zone.data() === null) return zone.load();
    const mine = question;
    try {
      const answer = await options.read(names);
      // The period or a filter changed meanwhile: the whole page is being read for the new choice.
      if (mine === question) zone.set((now) => ({ ...now, ...answer }));
    } catch (error) {
      if (mine === question) options.onError(error instanceof Error ? error.message : options.message);
    }
  };
  return { ...zone, reload };
}

/** The refresh button of one zone of such a page. `page` is the name of the page in lib/parts.ts. */
export function ZoneRefresh<T>(props: { page: string; zone: string; label: string; parts: Parts<T> }) {
  return <Refresh hideTime part={`${props.page}#${props.zone}`} label={props.label} onRefresh={() => props.parts.reload(props.zone)} />;
}

/** A text filter answered by the server: applied with Enter or when leaving the field, not at each letter. */
export function TextFilter(props: { id: string; label: string; value: string; onApply: (value: string) => void; maxLength?: number; short?: boolean }) {
  const [text, setText] = createSignal(untrack(() => props.value));
  createEffect(on(() => props.value, (value) => setText(value), { defer: true }));
  const apply = () => { const next = text().trim(); if (next !== props.value) props.onApply(next); };
  return (
    <TextInput id={props.id} size="sm" class={props.short ? 'list-text list-text--short' : 'list-text'} labelText={props.label} hideLabel placeholder={props.label} maxLength={props.maxLength} value={text()}
      onInput={(event) => setText(event.currentTarget.value)} onChange={apply} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); apply(); } }} />
  );
}

/** Previous and next, for lists cut in pages by the server. The first page is 1. */
export function Pager(props: { page: number; pages: number; busy?: boolean; onPage: (page: number) => void }) {
  return (
    <Show when={props.pages > 1 || props.page > 1}>
      <div class="lxc-tools__status">
        <Button kind="ghost" size="sm" disabled={props.busy || props.page <= 1} onClick={() => props.onPage(props.page - 1)}>Previous</Button>
        <span>Page {props.page} of {props.pages}</span>
        <Button kind="ghost" size="sm" disabled={props.busy || props.page >= props.pages} onClick={() => props.onPage(props.page + 1)}>Next</Button>
      </div>
    </Show>
  );
}

/* ---- Search and filters over the rows of a list ---- */

export type Facet<T> = {
  id: string;
  /** Plural, for "All statuses". */
  all: string;
  value: (row: T) => string | null | undefined;
  text?: (value: string) => string;
  start?: string;
};
export type ListFilter<T> = {
  rows: Accessor<T[]>; total: Accessor<number>; query: Accessor<string>; setQuery: (value: string) => void;
  facets: Array<{ id: string; label: string; value: Accessor<string>; set: (value: string) => void; options: Accessor<Array<{ value: string; text: string }>> }>;
  active: Accessor<boolean>; clear: () => void;
};

const plain = (value: string) => value.replaceAll('_', ' ').replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());

/** Filters rows already loaded: the search looks in `text`, each facet offers the values the rows have. */
export function createListFilter<T>(rows: Accessor<T[]>, options: { text: (row: T) => string; facets?: Facet<T>[]; onChange?: () => void }): ListFilter<T> {
  const [query, setQuery] = createSignal('');
  const facets = (options.facets ?? []).map((facet) => {
    const [value, set] = createSignal(facet.start ?? '');
    const choices = createMemo(() => {
      const counts = new Map<string, number>();
      for (const row of rows()) { const key = facet.value(row); if (key) counts.set(key, (counts.get(key) ?? 0) + 1); }
      // A chosen value stays in the menu when no row has it.
      if (value() && !counts.has(value())) counts.set(value(), 0);
      const text = facet.text ?? plain;
      return [{ value: '', text: facet.all }, ...[...counts].map(([key, count]) => ({ value: key, text: `${text(key)} (${count})` })).sort((a, b) => a.text.localeCompare(b.text))];
    });
    return { id: facet.id, label: facet.all, value, set: (next: string) => { set(next); options.onChange?.(); }, options: choices, read: facet.value };
  });
  const found = createMemo(() => {
    const term = query().trim().toLowerCase();
    return rows().filter((row) => facets.every((facet) => !facet.value() || facet.read(row) === facet.value()) && (!term || options.text(row).toLowerCase().includes(term)));
  });
  return {
    rows: found, total: () => rows().length, query, setQuery: (value) => { setQuery(value); options.onChange?.(); }, facets,
    active: () => Boolean(query().trim()) || facets.some((facet) => facet.value()),
    clear: () => { setQuery(''); facets.forEach((facet) => facet.set('')); },
  };
}

/* ---- The bar ---- */

const CUSTOM = 'custom';

/** One hour, 24 hours, 7 days… or a time typed by hand. */
export function PeriodSelect(props: { id: string; period: PeriodChoice; label?: string }) {
  const [typing, setTyping] = createSignal(false);
  const [amount, setAmount] = createSignal('');
  const [unit, setUnit] = createSignal('60');
  const value = () => props.period.value();
  const options = () => {
    const choices = [...PRESETS];
    if (value() !== ANY_TIME && !choices.includes(value())) choices.push(value());
    return [
      ...choices.sort((a, b) => a - b).map((minutes) => ({ value: String(minutes), text: periodText(minutes) })),
      ...(props.period.anyTime ? [{ value: String(ANY_TIME), text: periodText(ANY_TIME) }] : []),
      { value: CUSTOM, text: 'Custom time' },
    ];
  };
  const choose = (next: string) => {
    if (next !== CUSTOM) { setTyping(false); props.period.set(Number(next)); return; }
    const shown = splitPeriod(value() || 1440);
    setAmount(shown.amount); setUnit(shown.unit); setTyping(true);
  };
  const minutes = () => { const next = customPeriod(amount(), unit()); return next !== null && next <= props.period.max ? next : null; };
  const apply = () => { const next = minutes(); if (next === null) return; props.period.set(next); setTyping(false); };
  return (
    <span class="list-period">
      <Select id={props.id} size="sm" labelText={props.label ?? 'Period'} hideLabel value={typing() ? CUSTOM : String(value())} options={options()} onChange={(event) => choose(event.currentTarget.value)} />
      <Show when={typing()}>
        <TextInput id={`${props.id}-amount`} size="sm" class="list-period__amount" labelText="Length" hideLabel type="number" min="1" step="any" value={amount()} onInput={(event) => setAmount(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); apply(); } if (event.key === 'Escape') setTyping(false); }} ref={(element: HTMLInputElement) => queueMicrotask(() => { element.focus(); element.select(); })} />
        <Select id={`${props.id}-unit`} size="sm" labelText="Unit" hideLabel value={unit()} options={UNITS} onChange={(event) => setUnit(event.currentTarget.value)} />
        <Button size="sm" kind="tertiary" disabled={minutes() === null} onClick={apply}>Apply</Button>
      </Show>
    </span>
  );
}

export type BarProps = {
  id: string;
  /** Its name in lib/parts.ts. */
  part: string | string[];
  /** "payments": for the refresh button and the messages. */
  label: string;
  onRefresh: () => unknown;
  period?: PeriodChoice;
  list?: ListFilter<any>;
  search?: string;
  /** More filters, answered by the server. */
  children?: JSX.Element;
  /** Buttons at the end: export, create. */
  tools?: JSX.Element;
  /** The number of rows when the list is not filtered here. */
  count?: number | null;
};

export function ListBar(props: BarProps) {
  const count = () => (props.list ? props.list.rows().length : props.count ?? null);
  return (
    <div class="list-filters list-bar">
      <Show when={props.period}>{(period) => <PeriodSelect id={`${props.id}-period`} period={period()} />}</Show>
      <Show when={props.list && props.search}><Search id={`${props.id}-search`} size="sm" labelText={props.search!} placeholder={props.search} value={props.list!.query()} onValue={props.list!.setQuery} /></Show>
      <For each={props.list?.facets ?? []}>
        {(facet) => <Select id={`${props.id}-${facet.id}`} size="sm" labelText={facet.label} hideLabel value={facet.value()} options={facet.options()} onChange={(event) => facet.set(event.currentTarget.value)} />}
      </For>
      {props.children}
      <Show when={count() !== null}><span class="list-count" aria-live="polite">{count()!.toLocaleString('en-US')} {count() === 1 ? 'result' : 'results'}</span></Show>
      <span class="list-bar__tools">{props.tools}<Refresh part={props.part} label={props.label} onRefresh={props.onRefresh} /></span>
    </div>
  );
}

/** An empty list says for which period, and offers a longer one or to clear the filters. */
export function EmptyList(props: { label: string; period?: PeriodChoice; list?: Pick<ListFilter<unknown>, 'active' | 'clear' | 'total'>; good?: boolean }) {
  const hidden = () => Boolean(props.list?.active() && props.list.total());
  const longer = () => (props.period && !hidden() ? longerPeriod(props.period.value(), props.period.anyTime) : null);
  const title = () => hidden() ? `No ${props.label} match these filters` : `No ${props.label}${props.period && props.period.value() !== ANY_TIME ? ` ${inPeriodText(props.period.value())}` : ''}`;
  return (
    <div class="list-empty" role="status">
      <InlineNotification kind={props.good && !hidden() ? 'success' : 'info'} lowContrast hideCloseButton title={title()} />
      <Show when={longer() !== null}><Button size="sm" kind="tertiary" onClick={() => props.period!.set(longer()!)}>Show {longer() === ANY_TIME ? 'any time' : `the ${periodText(longer()!).toLowerCase()}`}</Button></Show>
      <Show when={hidden()}><Button size="sm" kind="tertiary" onClick={() => props.list!.clear()}>Clear the filters</Button></Show>
    </div>
  );
}

/** The rows of a zone: a placeholder first, then the list, dimmed while the next rows load. */
export function ZoneRows<T>(props: { zone: Zone<T>; columns: number; rows?: number; label: string; empty: boolean; emptyList: JSX.Element; children: JSX.Element }) {
  return (
    <Show when={props.zone.data() !== null} fallback={
      <Show when={props.zone.failed() && !props.zone.loading()} fallback={<TableSkeleton columns={props.columns} rows={props.rows} label={`Loading ${props.label}`} />}>
        <InlineNotification kind="error" lowContrast hideCloseButton title={`Unable to load ${props.label}`} subtitle="Use the refresh button to try again." />
      </Show>
    }>
      <div class={props.zone.loading() ? 'zone-rows zone-rows--loading' : 'zone-rows'} aria-busy={props.zone.loading()}>
        <Show when={!props.empty} fallback={props.emptyList}>{props.children}</Show>
      </div>
    </Show>
  );
}
