import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js';
import { ToastNotification } from '@/carbon';

type ToastKind = 'error' | 'info' | 'success' | 'warning';

// A single floating toast (top right) for feedback such as request errors, so
// messages pop up instead of appearing as text in the page.
export function FloatingToast(props: { kind: ToastKind; title: string | null | undefined; subtitle?: string; onClose?: () => void }) {
  const [dismissed, setDismissed] = createSignal(false);
  const close = () => { setDismissed(true); props.onClose?.(); };
  // A new message resets the dismissed state and restarts the timeout (8 s for errors, 5 s otherwise,
  // as the Carbon toast's timeout did).
  createEffect(on(() => [props.title, props.subtitle] as const, ([title]) => {
    setDismissed(false);
    if (!title) return;
    const timer = setTimeout(close, props.kind === 'error' ? 8000 : 5000);
    onCleanup(() => clearTimeout(timer));
  }));
  return (
    <Show when={props.title && !dismissed()}>
      <div class="floating-toast-region">
        <ToastNotification kind={props.kind} title={props.title ?? undefined} subtitle={props.subtitle} role={props.kind === 'error' ? 'alert' : 'status'} onClose={close} />
      </div>
    </Show>
  );
}
