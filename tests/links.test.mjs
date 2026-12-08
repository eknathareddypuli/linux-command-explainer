import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../scripts/lib/load-data.mjs';

function* htmlFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'data', 'src', 'scripts', 'tests', 'schema', 'gen'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(p); else if (e.name.endsWith('.html')) yield p;
  }
}
test('no broken internal links or assets in generated HTML', () => {
  const bad = []; let n = 0;
  for (const f of htmlFiles(ROOT)) {
    const html = fs.readFileSync(f, 'utf8');
    for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      let u = m[1];
      if (/^([a-z]+:|#|\/\/|\?|mailto:)/i.test(u) || u.includes('{{')) continue;
      u = u.split('#')[0].split('?')[0]; if (!u) continue;
      const target = u.startsWith('/') ? path.join(ROOT, u) : path.resolve(path.dirname(f), u);
      n++;
      let ok = fs.existsSync(target);
      if (ok && fs.statSync(target).isDirectory()) ok = fs.existsSync(path.join(target, 'index.html'));
      if (!ok) bad.push(path.relative(ROOT, f) + ' -> ' + m[1]);
    }
  }
  assert.ok(n > 5000, 'crawled ' + n);
  assert.deepEqual(bad.slice(0, 10), []);
});
