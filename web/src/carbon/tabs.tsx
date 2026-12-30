import { createContext, createMemo, createSignal, For, Show, useContext, type JSX } from 'solid-js';
import { cx, uid } from './util';

const TabsContext = createContext<{ id: string; selected: () => number; register: () => number; panelClass?: string }>();

/**
 * Carbon `Tabs` (line style): `titles` are the tab labels and each `TabPanel` child is the panel
 * of the title at its position. A panel is built when it is first opened, so a hidden list asks for
 * nothing, and stays mounted afterwards.
 * Arrow keys, Home and End move between tabs (automatic activation).
 */
export function Tabs(props: { titles: string[]; label: string; class?: string; panelClass?: string; children: JSX.Element }) {
  const id = uid('ccs');
  const [selected, setSelected] = createSignal(0);
  let next = 0;
  let list: HTMLDivElement | undefined;
  const select = (index: number) => {
    const count = props.titles.length;
    if (!count) return;
    const target = (index + count) % count;
    setSelected(target);
    list?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[target]?.focus();
  };
  return (
    <TabsContext.Provider value={{ id, selected, register: () => next++, panelClass: props.panelClass }}>
      <div class={cx('cds--tabs', props.class)}>
        <div ref={list} aria-label={props.label} role="tablist" class="cds--tab--list">
          <For each={props.titles}>
            {(title, index) => (
              <button
                aria-controls={`${id}-tabpanel-${index()}`}
                aria-selected={selected() === index() ? 'true' : 'false'}
                id={`${id}-tab-${index()}`}
                role="tab"
                class={cx('cds--tabs__nav-item cds--tabs__nav-link', selected() === index() && 'cds--tabs__nav-item--selected')}
                tabIndex={selected() === index() ? 0 : -1}
                type="button"
                onClick={() => setSelected(index())}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight') { event.preventDefault(); select(index() + 1); }
                  else if (event.key === 'ArrowLeft') { event.preventDefault(); select(index() - 1); }
                  else if (event.key === 'Home') { event.preventDefault(); select(0); }
                  else if (event.key === 'End') { event.preventDefault(); select(props.titles.length - 1); }
                }}
              >
                <div class="cds--tabs__nav-item-label-wrapper"><span class="cds--tabs__nav-item-label">{title}</span></div>
              </button>
            )}
          </For>
        </div>
      </div>
      {props.children}
    </TabsContext.Provider>
  );
}

/** One panel of `Tabs`, in the same order as the titles. */
export function TabPanel(props: { class?: string; children: JSX.Element }) {
  const tabs = useContext(TabsContext);
  const index = tabs?.register() ?? 0;
  const id = tabs?.id ?? 'tabs';
  const opened = createMemo<boolean>((before) => before || !tabs || tabs.selected() === index, false);
  return (
    <div aria-labelledby={`${id}-tab-${index}`} id={`${id}-tabpanel-${index}`} class={cx('cds--tab-content', props.class ?? tabs?.panelClass)} role="tabpanel" hidden={tabs?.selected() !== index}>
      <Show when={opened()}>{props.children}</Show>
    </div>
  );
}
