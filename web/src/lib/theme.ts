import { createRoot, createSignal } from 'solid-js';

// Same themes as the customer Dashboard: pure white in light mode, Gray 100 in dark mode.
export type CarbonTheme = 'white' | 'g100';
const STORAGE_KEY = 'ui-theme';

function preferredTheme(): CarbonTheme {
  if (typeof window === 'undefined') return 'white';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'white' || stored === 'g100') return stored;
  // Earlier versions saved g10/g90; keep the admin's light or dark choice.
  if (stored === 'g90') return 'g100';
  return 'white';
}

function apply(theme: CarbonTheme) {
  document.documentElement.dataset.carbonTheme = theme;
  document.documentElement.style.colorScheme = theme === 'g100' ? 'dark' : 'light';
}

// Module-level theme state, read once at start (no server render here, so no hydration step).
const state = createRoot(() => {
  const [theme, setThemeSignal] = createSignal<CarbonTheme>(preferredTheme());
  if (typeof document !== 'undefined') apply(theme());
  return { theme, setThemeSignal };
});

export const theme = state.theme;
export const isDark = () => state.theme() === 'g100';

export function toggleTheme() {
  const next: CarbonTheme = isDark() ? 'white' : 'g100';
  state.setThemeSignal(next);
  apply(next);
  window.localStorage.setItem(STORAGE_KEY, next);
}
