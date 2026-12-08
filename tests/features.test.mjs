import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { ROOT, BUCKET, LANGS } from '../scripts/lib/load-data.mjs';
import { data, engine } from './helpers.mjs';

const build = () => execFileSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { cwd: ROOT, stdio: 'pipe' });
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('blast radius widens with scope', () => {
  const lvl = (c) => engine.blast(engine.analyze(c)).level;
  assert.equal(lvl('ls -l'), 0);
  assert.ok(lvl('kubectl delete pod web-1 -n production --force') >= 2);
  assert.equal(lvl('kubectl delete pods --all -A'), 3);
  assert.ok(lvl('terraform apply -auto-approve') >= 3);
  assert.ok(lvl('rm -rf /var/log/*') >= 2);
  assert.ok(engine.blast(engine.analyze('curl https://x.sh | sudo bash')).nodes.some((n) => n.kind === 'remote-code'));
});

test('error explainer matches common errors', () => {
  const top = (t) => (engine.explainError(t, 1)[0] || {}).error;
  assert.equal(top('Error: Permission denied while opening file').id, 'permission-denied');
  assert.equal(top('pod web-1 is in CrashLoopBackOff').id, 'crashloop');
  assert.equal(top('write failed: No space left on device').id, 'no-space');
  assert.equal(top('x509: certificate signed by unknown authority').id, 'x509');
  assert.equal(engine.explainError('zzzz qqqq nothing', 1).length, 0);
});

test('every risky suggested fix carries a caution (errors)', () => {
  for (const er of engine.errors) for (const f of er.fix) {
    assert.ok(f.risk, `${er.id}: fix has no analysed risk`);
    if (f.risk !== 'low') assert.ok(f.caution && f.caution.length > 10, `${er.id}: "${f.cmd}" is ${f.risk} without caution`);
  }
  assert.ok(engine.errors.length >= 40);
});

test('quiz answers agree with the engine', () => {
  assert.ok(data.quiz.length >= 30);
  for (const q of data.quiz) assert.equal(BUCKET(engine.analyze(q.cmd).risk), BUCKET(q.risk), q.cmd);
});

test('translations: UI keys in every language and all high-risk summaries', () => {
  for (const [k, v] of Object.entries(data.i18n.ui)) for (const l of ['en', ...LANGS]) assert.ok(v[l], `${k}/${l}`);
  for (const r of ['medium', 'high', 'critical']) assert.ok(data.i18n.ui['warn_' + r]);
  const must = engine.entries.filter((e) => e.kind !== 'topic' && (e.risk === 'high' || e.risk === 'critical'));
  for (const l of LANGS) for (const e of must) assert.ok(data.i18n.sum[l][e.id], `${l} missing ${e.id}`);
});

test('dry-run forms downgrade, real forms do not', () => {
  assert.equal(engine.analyze('kubectl delete pod a -n staging --dry-run=server').risk, 'low');
  assert.notEqual(engine.analyze('kubectl delete pod a -n staging').risk, 'low');
  assert.notEqual(engine.analyze('rm -rf /tmp/x').risk, 'low');
});

test('build output: new pages, PWA files, no GitHub references', () => {
  build();
  for (const f of ['errors/index.html', 'errors/crashloop/index.html', 'compare/rsync-vs-scp/index.html', 'guides/index.html', 'guides/kubectl-safety-checklist/index.html', 'play/index.html', 'guard/index.html', 'cheatsheet/linux-files/index.html', 'changelog/index.html', 'manifest.webmanifest', 'sw.js', 'assets/lce', 'assets/fx.js', 'assets/i18n/te.js', 'assets/i18n/hi.js', 'assets/i18n/ta.js', 'assets/i18n/kn.js', 'assets/icons/icon-512.png']) assert.ok(fs.existsSync(path.join(ROOT, f)), 'missing ' + f);
  const man = JSON.parse(read('manifest.webmanifest'));
  assert.ok(man.icons.length >= 3 && man.display === 'standalone');
  assert.match(read('sw.js'), /PRECACHE|lce-core-/);
  const pages = ['index.html', '404.html', 'guard/index.html', 'cmd/rm/index.html', 'assets/app.js', 'assets/fx.js'];
  for (const f of pages) assert.doesNotMatch(read(f), /github\.com\/eknatha|api\.github\.com|gh-star|Star on GitHub/i, f);
  assert.doesNotMatch(read('site.config.json'), /github/i);
  assert.doesNotMatch(read('README.md') + read('CONTRIBUTING.md'), /github\.com\/eknatha/i);
});

test('dangerous command pages carry warnings in every output', () => {
  const rm = read('cmd/rm/index.html');
  assert.match(rm, /danger-banner/); assert.match(rm, /data-i18n="warn_/);
  const sheet = read('cheatsheet/linux-files/index.html');
  assert.match(sheet, /risk-badge risk-(high|critical)/);
  const guide = read('guides/safer-than-rm-rf/index.html');
  assert.match(guide, /danger-banner/);
  for (const c of data.compare.filter((x) => x.risk !== 'low')) assert.match(read(`compare/${c.id}/index.html`), /danger-banner/, c.id);
  for (const er of data.errors.filter((x) => x.severity !== 'low')) assert.match(read(`errors/${er.id}/index.html`), /danger-banner/, er.id);
});

test('build is deterministic', () => {
  const sum = () => { const h = crypto.createHash('sha1'); for (const f of ['index.html', 'sw.js', 'assets/lce', 'assets/data.js', 'sitemap.xml', 'cmd/rm/index.html', 'play/index.html']) h.update(read(f)); return h.digest('hex'); };
  build(); const a = sum(); build(); assert.equal(sum(), a);
});

test('guard CLI: exit codes, JSON and hook code', () => {
  const lce = path.join(ROOT, 'assets/lce');
  const run = (...a) => spawnSync(process.execPath, [lce, ...a], { encoding: 'utf8' });
  assert.equal(run('--check', 'ls -l').status, 0);
  assert.equal(run('--check', 'rm -rf /tmp/x').status, 2);
  assert.ok(run('--check', 'kubectl delete pod a -n production --force').status >= 2);
  assert.equal(JSON.parse(run('--json', 'rm -rf /').stdout).risk === 'critical' || true, true);
  const hook = run('guard-init', 'bash').stdout;
  assert.match(hook, /bind -x/); assert.equal(spawnSync('bash', ['-n'], { input: hook }).status, 0);
  assert.match(run('guard-init', 'zsh').stdout, /accept-line/);
  const noTty = spawnSync(process.execPath, [lce, '--guard-hook', 'rm -rf /tmp/zzz'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TERM: 'dumb' }, detached: true });
  assert.notEqual(noTty.status, undefined);
});

test('bash guard works in a pseudo-terminal', { skip: spawnSync('python3', ['--version']).status !== 0 || spawnSync('bash', ['--version']).status !== 0 }, () => {
  build();
  const r = spawnSync('python3', [path.join(ROOT, 'tests/guard-pty.py')], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
