import type { JSX } from 'solid-js';
import type { TagType } from '@/carbon';

// State shown as a coloured dot followed by the state in text.
type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'info';

const TONES: Record<string, Tone> = {
  active: 'success', approved: 'info', pending: 'warning', suspended: 'warning', ended: 'neutral', cancelled: 'error',
};
/** The colour names the panels use for a state. */
const COLOURS: Partial<Record<TagType, Tone>> = {
  green: 'success', red: 'error', magenta: 'error', 'warm-gray': 'warning', purple: 'warning', blue: 'info', teal: 'info', cyan: 'info',
};
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function StatusDot(props: { status: string; tone?: Tone }) {
  const resolved = () => props.tone || TONES[props.status] || 'neutral';
  return (
    <span class="admin-status">
      <span class={`admin-status__dot${resolved() === 'info' ? '' : ` admin-status__dot--${resolved()}`}`} aria-hidden="true" />
      <span>{capital(props.status)}</span>
    </span>
  );
}

/** A state given as a colour and a text. */
export function State(props: { type?: TagType; children: JSX.Element }) {
  const tone = () => COLOURS[props.type ?? 'gray'] ?? 'neutral';
  return (
    <span class="admin-status">
      <span class={`admin-status__dot${tone() === 'info' ? '' : ` admin-status__dot--${tone()}`}`} aria-hidden="true" />
      <span>{typeof props.children === 'string' ? capital(props.children) : props.children}</span>
    </span>
  );
}
