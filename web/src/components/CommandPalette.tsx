// Console-wide search, opened with Ctrl+K / Cmd+K or the header search button: the same palette as
// the customer Dashboard (components/command-palette.tsx in KmerHosting/dash). It lists actions,
// customers and pages; arrow keys move, Enter opens. Carbon ComposedModal, Search and Tag; the
// result list is our own markup styled by the dash layer (.command-palette__*).
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { ChevronRight, ComposedModal, ModalBody, Search, Tag } from '@/carbon';

export type PaletteItem = {
  id: string;
  group: 'actions' | 'customers' | 'pages';
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void;
};

const GROUP_ORDER: PaletteItem['group'][] = ['actions', 'customers', 'pages'];
const GROUP_LABEL: Record<PaletteItem['group'], string> = { actions: 'Actions', customers: 'Customers', pages: 'Pages' };
const MAX_PER_GROUP = 6;

export function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function score(item: Pick<PaletteItem, 'label' | 'hint' | 'keywords'>, terms: string[]) {
  const label = normalize(item.label);
  const rest = normalize(`${item.hint || ''} ${item.keywords || ''}`);
  let total = 0;
  for (const term of terms) {
    if (label.startsWith(term)) total += 4;
    else if (label.includes(term)) total += 3;
    else if (rest.includes(term)) total += 1;
    else return 0;
  }
  return total;
}

/** The palette's results, grouped: without a query, actions and pages only. */
export function paletteResults(items: PaletteItem[], query: string) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const scored = items
    .map((item) => ({ item, score: terms.length ? score(item, terms) : 1 }))
    .filter((entry) => entry.score > 0);
  // Without a query, show actions and pages first; customers appear once something is typed.
  return GROUP_ORDER.map((group) => ({
    group,
    items: scored.filter((entry) => entry.item.group === group)
      .sort((left, right) => right.score - left.score)
      .slice(0, terms.length ? MAX_PER_GROUP : group === 'customers' ? 0 : MAX_PER_GROUP)
      .map((entry) => entry.item),
  })).filter((group) => group.items.length);
}

/** Opens the palette on Ctrl+K / Cmd+K anywhere in the console (call it inside a component). */
export function onPaletteShortcut(onOpen: () => void) {
  const onKey = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      onOpen();
    }
  };
  window.addEventListener('keydown', onKey);
  onCleanup(() => window.removeEventListener('keydown', onKey));
}

export function CommandPalette(props: { open: boolean; items: PaletteItem[]; onClose: () => void; onQuery: (value: string) => void }) {
  const [query, setQuery] = createSignal('');
  const [active, setActive] = createSignal(0);
  let list: HTMLUListElement | undefined;

  const results = createMemo(() => paletteResults(props.items, query()));
  const flat = createMemo(() => results().flatMap((group) => group.items));
  const positions = createMemo(() => new Map(flat().map((item, position) => [item.id, position])));
  const current = () => Math.min(active(), Math.max(0, flat().length - 1));

  createEffect(() => {
    const index = current();
    list?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  });

  const close = () => { setQuery(''); setActive(0); props.onQuery(''); props.onClose(); };
  const choose = (item: PaletteItem | undefined) => { if (!item) return; close(); item.run(); };

  return (
    <ComposedModal open={props.open} onClose={close} size="sm" class="command-palette" aria-label="Search the console" preventCloseOnClickOutside={false}>
      <ModalBody class="command-palette__body">
        <Search
          id="command-palette-search"
          size="lg"
          labelText="Search the console"
          placeholder="Search pages, customers and actions"
          value={query()}
          input={{
            'data-modal-primary-focus': true,
            role: 'combobox',
            'aria-expanded': flat().length > 0,
            'aria-controls': 'command-palette-results',
            'aria-activedescendant': flat().length ? `command-palette-item-${current()}` : undefined,
          }}
          onValue={(value) => { setQuery(value); setActive(0); props.onQuery(value); }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActive((value) => Math.min(flat().length - 1, value + 1)); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((value) => Math.max(0, value - 1)); }
            else if (event.key === 'Enter') { event.preventDefault(); choose(flat()[current()]); }
          }}
        />
        <Show when={flat().length} fallback={<p class="command-palette__empty">{query() ? 'No result. Try another word.' : 'Start typing to search.'}</p>}>
          <ul id="command-palette-results" ref={list} class="command-palette__results" role="listbox" aria-label="Search the console">
            <For each={results()}>
              {(group) => (
                <li role="presentation">
                  <p class="command-palette__group">{GROUP_LABEL[group.group]}</p>
                  <ul role="presentation">
                    <For each={group.items}>
                      {(item) => {
                        const position = () => positions().get(item.id) ?? 0;
                        return (
                          <li
                            id={`command-palette-item-${position()}`}
                            data-index={position()}
                            role="option"
                            aria-selected={position() === current()}
                            class={position() === current() ? 'command-palette__item is-active' : 'command-palette__item'}
                            onMouseMove={() => setActive(position())}
                            onClick={() => choose(item)}
                          >
                            <span class="command-palette__label">{item.label}</span>
                            <Show when={item.hint}><span class="command-palette__hint">{item.hint}</span></Show>
                            <Show when={position() === current()}><ChevronRight size={16} /></Show>
                          </li>
                        );
                      }}
                    </For>
                  </ul>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <div class="command-palette__keys" aria-hidden="true">
          <Tag size="sm" type="gray">↑</Tag><Tag size="sm" type="gray">↓</Tag> to move
          <Tag size="sm" type="gray">Enter</Tag> to open
          <Tag size="sm" type="gray">Esc</Tag> to close
        </div>
      </ModalBody>
    </ComposedModal>
  );
}
