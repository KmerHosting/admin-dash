// State shown as a coloured dot followed by the state in text.
type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'info';

const TONES: Record<string, Tone> = {
  active: 'success', approved: 'info', pending: 'warning', suspended: 'warning', ended: 'neutral', cancelled: 'error',
};

export function StatusDot(props: { status: string; tone?: Tone }) {
  const resolved = () => props.tone || TONES[props.status] || 'neutral';
  return (
    <span class="admin-status">
      <span class={`admin-status__dot${resolved() === 'info' ? '' : ` admin-status__dot--${resolved()}`}`} aria-hidden="true" />
      <span>{props.status.charAt(0).toUpperCase() + props.status.slice(1)}</span>
    </span>
  );
}
