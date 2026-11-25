// "npm run build": verifies every server/shared/client module parses, so a broken file fails the Render build early.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
const roots = ['server', 'shared', 'public/js'];
let n = 0, bad = 0;
function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) {
      n++;
      try { new vm.SourceTextModule(readFileSync(p, 'utf8'), { identifier: p }); }
      catch (e) { bad++; console.error('Syntax error in', p, '\n ', e.message); }
    }
  }
}
for (const r of roots) { try { walk(r); } catch {} }
if (bad) { console.error(`${bad} file(s) failed`); process.exit(1); }
console.log(`Checked ${n} JavaScript modules: OK`);
