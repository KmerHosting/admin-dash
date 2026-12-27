import { Show } from 'solid-js';
import { Button, Renew } from '@/carbon';
import { forgetPart, partState } from '@/lib/parts';

const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** The small refresh button of one part: it reads that part again and nothing else. `part` is its name in lib/parts.ts. */
export function Refresh(props: { part: string | string[]; label: string; onRefresh: () => unknown; hideTime?: boolean }) {
  const parts = () => ([] as string[]).concat(props.part);
  const loading = () => parts().some((part) => partState(part).loading > 0);
  const at = () => { const times = parts().map((part) => partState(part).at).filter((value) => value !== null); return times.length ? Math.min(...times) : null; };
  return (
    <span class="admin-refresh">
      <Show when={!props.hideTime && at()}>{(value) => <span class="admin-refresh__time">Updated {time.format(value())}</span>}</Show>
      <Button
        kind="ghost" size="sm" hasIconOnly renderIcon={Renew} iconDescription={`Refresh ${props.label}`} tooltipPosition="bottom" tooltipAlignment="end"
        class={loading() ? 'admin-refresh__button admin-refresh__button--busy' : 'admin-refresh__button'} disabled={loading()}
        onClick={(event) => { event.stopPropagation(); parts().forEach(forgetPart); void props.onRefresh(); }}
      />
    </span>
  );
}
