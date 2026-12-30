// Current-operations audit, ported from the Next.js app's scripts/audit-current-operations.mjs: the
// console must keep the operations it had (overview, payments, support, referrals, events, customer
// sessions and their revocation, the billing navigation) and keep going through dashboard-auth.
//
// What changed with the port: the paths (src/components, src/lib/api.ts for lib/auth.ts) and the
// two section checks, which read `activeSection() === '…'` because the section is a Solid signal.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const consoleSource = read('src/components/AdminConsole.tsx');
const panels = read('src/components/OperationsPanels.tsx');
// The lists read their own data since they have a period and filters.
const sections = read('src/components/SectionPanels.tsx');
const lists = consoleSource + sections;
const api = read('src/lib/api.ts');
const types = read('src/lib/admin-types.ts');

const failures: string[] = [];
const requireText = (source: string, needle: string, message: string) => {
  if (!source.includes(needle)) failures.push(message);
};

for (const route of [
  '/admin/overview',
  '/admin/payments',
  '/admin/support',
  '/admin/affiliates',
  '/admin/events',
  '/admin/sessions',
]) {
  requireText(lists, route, `Admin console must consume ${route}`);
}

requireText(consoleSource, "activeSection() === 'overview'", 'Overview must be the first-class admin landing section.');
requireText(consoleSource, "case 'security': return <SessionsSection", 'Active customer sessions must remain visible to administrators.');
requireText(lists, '/admin/sessions/revoke', 'Administrators must be able to revoke one customer session.');
requireText(consoleSource, "['payments', 'paymentsHealth', 'debts', 'renewals', 'offers', 'customPlans', 'referrals', 'affiliates', 'donations', 'cashback', 'refunds']", 'Billing navigation must include payments, debt, renewals, promo codes and free offers, referrals and affiliates.');
requireText(panels, 'Central platform overview', 'Admin operations overview must remain present.');
requireText(panels, 'Active customer sessions', 'Session inventory table must remain present.');
requireText(types, 'export type AdminAuthSession', 'Current customer session model must remain typed.');
requireText(api, '/functions/v1/dashboard-auth', 'Admin operations must continue through the protected dashboard-auth backend.');

if (failures.length) {
  console.error(failures.map((item) => `- ${item}`).join('\n'));
  process.exit(1);
}

console.log('Current operations audit passed.');
