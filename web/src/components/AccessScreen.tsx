import { createSignal, Show } from 'solid-js';
import { Asleep, Button, ChevronRight, Email, Light, Locked, PasswordInput, TextInput } from '@/carbon';
import { authRequest } from '@/lib/api';
import type { AdminLoginChallenge, SessionResponse } from '@/lib/admin-types';
import { isDark, toggleTheme } from '@/lib/theme';
import { FloatingToast } from './FloatingToast';

// Public sign-in screen. It is reachable by anyone, so it says nothing about what it protects: no
// product name, no logo, no role wording. Only "Sign in" and the fields.
export function AccessScreen(props: { onSignedIn: (session: SessionResponse) => void }) {
  const [email, setEmail] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [code, setCode] = createSignal('');
  const [challenge, setChallenge] = createSignal<AdminLoginChallenge | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [submitting, setSubmitting] = createSignal(false);

  const submitPassword = async (event: SubmitEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      setChallenge(await authRequest<AdminLoginChallenge>('/admin/auth/login', { email: email(), password: password(), page: window.location.pathname }));
      setPassword('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to continue.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitCode = async (event: SubmitEvent) => {
    event.preventDefault();
    const current = challenge();
    if (!current) return;
    setError(null);
    setSubmitting(true);
    try {
      props.onSignedIn(await authRequest<SessionResponse>('/admin/auth/verify', { challengeKey: current.challengeKey, code: code(), page: window.location.pathname }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to continue.');
    } finally {
      setSubmitting(false);
    }
  };

  const title = () => (challenge() ? 'Verification' : 'Sign in');

  return (
    <main class="access" id="main-content">
      <button type="button" class="access__theme" aria-label={isDark() ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme}>
        {isDark() ? <Light size={16} /> : <Asleep size={16} />}
      </button>
      <div class="access__band" aria-hidden="true"><p>{title()}</p></div>
      <section class="access__controls" aria-label={title()}>
        <div class="access__form-wrap">
          <h1 class="access__title">{title()}</h1>
          <Show
            when={challenge()}
            fallback={
              <form onSubmit={submitPassword} class="access__form">
                <TextInput id="account-email" size="lg" type="email" autocomplete="username" labelText="Email" hideLabel placeholder="Email" leadingIcon={<Email size={16} />} value={email()} onInput={(event) => setEmail(event.currentTarget.value)} required />
                <PasswordInput id="account-password" size="lg" autocomplete="current-password" labelText="Password" hideLabel placeholder="Password" leadingIcon={<Locked size={16} />} value={password()} onInput={(event) => setPassword(event.currentTarget.value)} required />
                <Button type="submit" size="lg" renderIcon={ChevronRight} disabled={submitting()}>
                  {submitting() ? 'Checking…' : 'Continue'}
                </Button>
              </form>
            }
          >
            <form onSubmit={submitCode} class="access__form">
              <TextInput
                id="verification-code"
                size="lg"
                inputmode="numeric"
                autocomplete="one-time-code"
                labelText="Verification code"
                hideLabel
                placeholder="Verification code"
                leadingIcon={<Locked size={16} />}
                value={code()}
                onInput={(event) => {
                  // Digits only, six at most (the field shows the cleaned value at once).
                  const next = event.currentTarget.value.replace(/\D/g, '').slice(0, 6);
                  event.currentTarget.value = next;
                  setCode(next);
                }}
                minLength={6}
                maxLength={6}
                required
              />
              <Button type="submit" size="lg" renderIcon={ChevronRight} disabled={submitting() || code().length !== 6}>
                {submitting() ? 'Checking…' : 'Continue'}
              </Button>
              <Button type="button" kind="ghost" size="lg" onClick={() => { setChallenge(null); setCode(''); setError(null); }}>
                Back
              </Button>
            </form>
          </Show>
          <FloatingToast kind="error" title={error() ? 'Unable to continue' : null} subtitle={error() ?? undefined} />
        </div>
      </section>
    </main>
  );
}
