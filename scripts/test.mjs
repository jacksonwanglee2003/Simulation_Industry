// Runs every test file in test/ one after another and prints a summary.
// The engine tests (t*.mjs) import src/ directly; the UI tests (ui*.mjs) load the built
// HTML in jsdom, so run `npm run build` first (`npm test` does that for you).
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv[2];
const files = fs.readdirSync(path.join(root, 'test'))
  .filter(f => f.endsWith('.mjs') && (!only || f.startsWith(only)))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
let ok = 0, fail = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join('test', f)], { cwd: root, encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const o = (out.match(/^ok /gm) || []).length;
  // A crash with no FAIL line still counts as one failure.
  const x = (out.match(/^FAIL /gm) || []).length || (r.status ? 1 : 0);
  ok += o; fail += x;
  console.log(`${x ? 'FAIL' : 'pass'}  ${f.padEnd(10)} ${o} ok${x ? `, ${x} failed` : ''}`);
  if (x) console.log(out.split('\n').filter(l => !l.startsWith('ok ')).join('\n'));
}
console.log(`\n${ok} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
