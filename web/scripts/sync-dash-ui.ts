// Rebuilds src/styles/dash-ui.generated.css from a checkout of KmerHosting/dash, so the Admin
// Console uses exactly the customer Dashboard's look (brand-blue sidebar, rounded controls,
// flat panels, 90 % density). Run after a design change in the dash:
//
//   bun scripts/sync-dash-ui.ts /path/to/dash
//
// The dash checkout needs its node_modules (it provides sass, postcss and the Carbon Sass).
// What is taken:
//  - the dash style layers, whole and in the dash's own order (web/src/styles/index.ts): dash-alignment,
//    dash-cleanup, smooth-ui, dash-feel, dash-refine (theme-coloured sidebar, Google Sans Flex,
//    rounded hovers, sidebar toggle and collapsed rail), dash-density (100 % scale);
//  - from globals.scss, only the theme tokens and the rules for the shell classes listed below
//    (globals.scss also emits all of Carbon, which the admin already loads).
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dash = resolve(process.argv[2] || '', 'web');
if (!process.argv[2] || !existsSync(join(dash, 'src/styles/globals.scss'))) {
  console.error('Usage: bun scripts/sync-dash-ui.ts /path/to/KmerHosting/dash');
  process.exit(1);
}
const require = createRequire(join(dash, 'package.json'));
// sass and postcss come from the dash checkout, not from this package: these are the few parts
// of their APIs the script uses.
type SassOptions = { loadPaths: string[]; style: 'expanded'; silenceDeprecations: string[]; quietDeps: boolean };
type Sass = { compile(path: string, options: SassOptions): { css: string }; compileString(source: string, options: SassOptions): { css: string } };
type CssNode = { type: string; name: string; params: string; selectors: string[]; parent?: CssNode; nodes?: CssNode[]; remove(): void };
type CssRoot = { walkAtRules(...args: [string | RegExp, (rule: CssNode) => void] | [(rule: CssNode) => void]): void; walkRules(callback: (rule: CssNode) => void): void; toString(): string };
const sass = require('sass') as Sass;
const postcss = require('postcss') as { parse(css: string): CssRoot };

const LAYERS = ['dash-alignment.scss', 'dash-cleanup.scss', 'smooth-ui.scss', 'dash-feel.scss', 'dash-refine.scss', 'dash-density.scss'];
// Shell and shared-look selectors kept from globals.scss.
// Header panels (help, notifications, account), the avatar and the search palette come too.
const SHELL = /(:root|\.portal-shell|\.portal-content|\.portal-view|\.portal-page-head|\.dash-carbon-sidenav|\.dash-sidenav|\.dash-header-brand|\.dash-section|\.section-heading|\.table-secondary|\.table-actions|\.page-breadcrumb|\.list-filters|\.list-total|\.home\b|\.home-|\.carbon-viz|\.portal-header-panel|\.header-panel|\.account-menu|\.support-quick|\.quick-action|\.profile-avatar|\.portal-notification|\.notification-row|\.command-palette|\.portal-search|\.empty-state|\.hosting-manage|portal-rise|--kh-)/;

const compile = (file: string) => sass.compile(join(dash, 'src/styles', file), {
  loadPaths: [join(dash, 'node_modules')],
  style: 'expanded',
  silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'legacy-js-api'],
  quietDeps: true,
}).css;

const carbonOnly = (selector: string) => {
  const classes = selector.match(/\.[\w-]+/g) || [];
  return classes.length > 0 && classes.every((name) => name.startsWith('.cds--'));
};

// Everything before the dash's own rules in globals.scss is Carbon itself (the admin loads
// @carbon/styles), so only the part after it is read.
function dashRules(css: string) {
  const carbon = sass.compileString("@use '@carbon/styles' with ($css--font-face: false);", {
    loadPaths: [join(dash, 'node_modules')],
    style: 'expanded',
    silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'legacy-js-api'],
    quietDeps: true,
  }).css;
  let shared = 0;
  while (shared < carbon.length && carbon[shared] === css[shared]) shared++;
  return shared === carbon.length ? css.slice(shared) : css;
}

function shellOnly(css: string) {
  const root = postcss.parse(css);
  // Drop @font-face (the admin loads Carbon's fonts) and keep keyframes only when used by kept rules.
  root.walkAtRules('font-face', (rule) => rule.remove());
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
    if (rule.selectors.some((selector) => SHELL.test(selector))) return;
    // The dash's global Carbon adjustments (rules on Carbon classes only, such as the header
    // without a bottom line) apply to the admin too; rules for dash-only pages do not.
    if (rule.selectors.every(carbonOnly)) return;
    rule.remove();
  });
  root.walkAtRules(/keyframes/, (rule) => { if (!SHELL.test(rule.params)) rule.remove(); });
  // Remove at-rules left empty.
  let removed = true;
  while (removed) {
    removed = false;
    root.walkAtRules((rule) => { if (rule.nodes && rule.nodes.length === 0) { rule.remove(); removed = true; } });
  }
  return root.toString();
}

const parts = [
  `/* Generated by scripts/sync-dash-ui.ts from KmerHosting/dash. Do not edit by hand: change the
 * dash styles, then run the script again. Admin-only adjustments go in src/styles/globals.css. */`,
  `/* ---- globals.scss: theme tokens and shell ---- */\n${shellOnly(dashRules(compile('globals.scss')))}`,
  ...LAYERS.map((file) => `/* ---- ${file} ---- */\n${compile(file)}`),
];
const target = new URL('../src/styles/dash-ui.generated.css', import.meta.url);
writeFileSync(target, parts.join('\n\n') + '\n');
const size = readFileSync(target).length;
console.log(`Wrote src/styles/dash-ui.generated.css (${Math.round(size / 1024)} KB) from ${dash}.`);
