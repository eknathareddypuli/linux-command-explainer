// Shared data loader for validate / build / tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LCE = require(path.join(ROOT, 'src', 'engine.js'));

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (ent.name.endsWith('.json')) out.push(p);
  }
  return out;
}

function readJson(file, problems) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { problems.push({ level: 'error', file: path.relative(ROOT, file), msg: 'Invalid JSON: ' + e.message }); return null; }
}

export function loadData(root = ROOT) {
  const problems = [];
  const rel = (f) => path.relative(root, f);
  const categories = readJson(path.join(root, 'data', 'categories.json'), problems) || {};
  const commands = [];
  for (const f of walk(path.join(root, 'data', 'commands'))) {
    const j = readJson(f, problems);
    if (!j) continue;
    if (!j.category || !Array.isArray(j.commands)) { problems.push({ level: 'error', file: rel(f), msg: 'File must look like { "category": "...", "commands": [ ... ] }' }); continue; }
    for (const c of j.commands) commands.push(Object.assign({ category: j.category }, c, { _file: rel(f) }));
  }
  const rules = { rules: [], prod: { signals: [] } };
  for (const f of walk(path.join(root, 'data', 'rules'))) {
    const j = readJson(f, problems);
    if (!j) continue;
    for (const r of j.rules || []) rules.rules.push(Object.assign({}, r, { _file: rel(f) }));
    for (const s of (j.prod && j.prod.signals) || []) rules.prod.signals.push(Object.assign({}, s, { _file: rel(f) }));
  }
  const intents = [];
  for (const f of walk(path.join(root, 'data', 'intents'))) {
    const j = readJson(f, problems);
    if (!j) continue;
    for (const i of j.intents || []) intents.push(Object.assign({}, i, { _file: rel(f) }));
  }
  const bag = (dir, key) => { const out = []; for (const f of walk(path.join(root, 'data', dir))) { const j = readJson(f, problems); if (!j) continue; for (const x of j[key] || []) out.push(Object.assign({}, x, { _file: rel(f) })); } return out; };
  const errors = bag('errors', 'errors');
  const compare = bag('compare', 'compare');
  const guides = bag('guides', 'guides');
  const quiz = bag('quiz', 'quiz');
  const chf = path.join(root, 'data', 'changelog.json');
  const changelog = fs.existsSync(chf) ? (readJson(chf, problems) || []) : [];
  const i18n = { ui: {}, sum: {} };
  const uif = path.join(root, 'data', 'i18n', 'ui.json');
  if (fs.existsSync(uif)) i18n.ui = readJson(uif, problems) || {};
  for (const l of ['te', 'hi', 'ta', 'kn']) { const f = path.join(root, 'data', 'i18n', 'summaries.' + l + '.json'); if (fs.existsSync(f)) i18n.sum[l] = readJson(f, problems) || {}; }
  return { commands, categories, rules, intents, errors, compare, guides, quiz, changelog, i18n, problems };
}

export function stripPrivate(obj) {
  return JSON.parse(JSON.stringify(obj, (k, v) => (k.startsWith('_') ? undefined : v)));
}

// Analyse every suggested fix with the engine so the UI can show a risk badge on it (placeholders like <pod> are made lexer-safe).
export function annotateFixRisks(errors, engine) {
  const safe = (c) => c.replace(/<([^>]+)>/g, (m, a) => 'X_' + a.replace(/[^A-Za-z0-9]/g, '_'));
  for (const er of errors) {
    for (const f of er.fix) f.risk = engine.analyze(safe(f.cmd)).risk;
  }
  return errors;
}
export const BUCKET = (r) => (r === 'low' ? 'safe' : r === 'medium' ? 'caution' : 'danger');
export const LANGS = ['te', 'hi', 'ta', 'kn'];
export function bundle(data) {
  // 1) base engine to compute fix risks, 2) final core bundle used by the browser + guard
  const base = stripPrivate({ categories: data.categories, commands: data.commands, rules: data.rules, intents: data.intents });
  const eng0 = LCE.create(base);
  const errors = annotateFixRisks(stripPrivate(data.errors), eng0);
  return Object.assign({}, base, { errors, compare: stripPrivate(data.compare), guides: stripPrivate(data.guides) });
}
