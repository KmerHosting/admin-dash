import { createSignal, lazy, Match, Suspense, Switch } from 'solid-js';
import { render } from 'solid-js/web';
// Google Sans Flex for text and Roboto Mono for code, as in the customer Dashboard (no IBM Plex).
import '@fontsource-variable/google-sans-flex';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/500.css';
// Carbon, the customer Dashboard's look and the admin rules, in that order (see the file).
import './styles/index.css';
import { AccessScreen } from './components/AccessScreen';
import { ConfirmProvider } from './components/ConfirmDialog';
import { adminSignOut, saveStoredSession, storedSession } from './lib/api';
import type { SessionResponse } from './lib/admin-types';
import { theme } from './lib/theme';
import { installStaleReload } from './lib/stale-reload';

installStaleReload();

function Boot() {
  return <div class="boot" role="status" aria-label="Loading"><span class="boot__spinner" aria-hidden="true" /></div>;
}

// The console is loaded only after sign-in, so the public screen ships none of its code or wording.
const Console = lazy(() => import('./components/AdminConsole').then((module) => ({ default: module.AdminConsole })));

function Page() {
  const [session, setSession] = createSignal<SessionResponse | null>(storedSession());
  return (
    <Switch>
      <Match when={session()}>
        {(current) => (
          <Suspense fallback={<Boot />}>
            <Console session={current()} onSignOut={() => { void adminSignOut().finally(() => setSession(null)); }} />
          </Suspense>
        )}
      </Match>
      <Match when={!session()}>
        <AccessScreen onSignedIn={(next) => { saveStoredSession(next); setSession(next); }} />
      </Match>
    </Switch>
  );
}

/** The theme wrapper of CarbonExperience: `theme-root cds--<theme> cds--layer-one`. */
function App() {
  return (
    <div class={`theme-root cds--${theme()} cds--layer-one`}>
      <ConfirmProvider>
        <Page />
      </ConfirmProvider>
    </div>
  );
}

render(() => <App />, document.body);
