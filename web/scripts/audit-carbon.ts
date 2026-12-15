// Carbon audit, ported from the Next.js app's scripts/audit-carbon.mjs: no hex colours (use Carbon
// tokens) and no inline visual styles in the console's components and styles.
//
// What changed with the port: the scanned folder is src/ (the Next.js app had app/ and components/),
// which now also holds src/carbon/, the Solid rebuild of @carbon/react that the source never scanned
// (it lived in node_modules); it passes both rules. The source's exception for CarbonExperience.tsx
// is gone with that file. The generated dash layer (scripts/sync-dash-ui.ts) is compiled Carbon
// theme output, checked in the dash repo, not here.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dir, '..');
const files: string[] = [];
function walk(path: string) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(tsx|css)$/.test(name) && !name.endsWith('.generated.css')) files.push(full);
  }
}
walk(join(root, 'src'));
const failures: string[] = [];
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const name = relative(root, file);
  if (/style=\{\{/.test(source)) failures.push(`${name}: avoid inline visual styles`);
  if (/#[0-9a-f]{3,8}\b/i.test(source)) failures.push(`${name}: use Carbon tokens instead of hex colors`);
}
if (files.length === 0) failures.push('No component or style files found under src/.');
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`Carbon audit passed for ${files.length} files.`);
