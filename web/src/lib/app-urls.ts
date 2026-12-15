// Addresses of the other KmerHosting apps. A build for test domains (DEPLOY-TEST.md) sets
// NEXT_PUBLIC_DASH_URL and NEXT_PUBLIC_LXC_URL, so links and "open as customer" go to the test
// copies (dash-test.kmerhosting.com, lxc-test.kmerhosting.com) instead of production.
const PRODUCTION: Array<[string, string | undefined]> = [
  ['https://dash.kmerhosting.com', import.meta.env.NEXT_PUBLIC_DASH_URL],
  ['https://lxc.kmerhosting.com', import.meta.env.NEXT_PUBLIC_LXC_URL],
];

/** Rewrites a production address of another app to its configured test address, if any. */
export function appUrl(url: string, overrides = PRODUCTION): string {
  for (const [production, replacement] of overrides) {
    const target = replacement?.trim().replace(/\/+$/, '');
    if (!target) continue;
    const rest = url.slice(production.length);
    if (url.startsWith(production) && (rest === '' || /^[/?#]/.test(rest))) return `${target}${rest}`;
  }
  return url;
}

export const dashUrl = appUrl('https://dash.kmerhosting.com');
