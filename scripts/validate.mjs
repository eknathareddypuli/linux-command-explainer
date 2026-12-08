// Validates data/** — run with `npm run validate` (add --stats for a summary, --strict to fail on warnings).
import { loadData, LCE, stripPrivate, annotateFixRisks, BUCKET, LANGS } from './lib/load-data.mjs';

const args = new Set(process.argv.slice(2));
const data = loadData();
const problems = data.problems.slice();
const err = (file, msg) => problems.push({ level: 'error', file, msg });
const warn = (file, msg) => problems.push({ level: 'warn', file, msg });

const RISKS = ['low', 'medium', 'high'];
const SEVS = ['info', 'low', 'medium', 'high', 'critical'];
const str = (v) => typeof v === 'string' && v.trim().length > 0;

/* ── commands ── */
const ids = new Map(); const names = new Map();
for (const c of data.commands) {
  const where = `${c._file} → ${c.name || '(no name)'}`;
  if (!str(c.name)) { err(c._file, 'command without a name'); continue; }
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._+:\/\[\]-]*$/.test(c.name)) err(where, 'name has unusual characters');
  const id = c.id || LCE.slugify(c.name);
  if (ids.has(id)) err(where, `duplicate id "${id}" (also in ${ids.get(id)})`); else ids.set(id, c._file);
  const lname = c.name.toLowerCase();
  if (names.has(lname)) err(where, `duplicate name (also in ${names.get(lname)})`); else names.set(lname, c._file);
  if (!data.categories[c.category]) err(where, `unknown category "${c.category}" (add it to data/categories.json)`);
  if (c.kind && !['command', 'topic'].includes(c.kind)) err(where, 'kind must be "command" or "topic"');
  if (!str(c.summary)) err(where, 'missing summary'); else if (c.summary.length > 200) warn(where, 'summary is longer than 200 characters');
  if (!RISKS.includes(c.risk)) err(where, 'risk must be low, medium or high');
  if (!str(c.risk_reason)) err(where, 'missing risk_reason');
  if (!str(c.explanation) || c.explanation.length < 40) err(where, 'explanation is missing or too short (min 40 chars)');
  if (!Array.isArray(c.flags)) err(where, 'flags must be an array (use [] if none)');
  else c.flags.forEach((f, i) => { if (!str(f.flag)) err(where, `flags[${i}].flag missing`); if (!str(f.desc)) err(where, `flags[${i}].desc missing`); if (f.caution != null && !str(f.caution)) err(where, `flags[${i}].caution must be a string`); });
  if (!Array.isArray(c.examples) || c.examples.length < 1) err(where, 'needs at least one example');
  else c.examples.forEach((e, i) => { if (!str(e.cmd) || !str(e.desc)) err(where, `examples[${i}] needs cmd and desc`); });
  if (c.suggestions != null && !Array.isArray(c.suggestions)) err(where, 'suggestions must be an array of strings');
  if (c.cautions != null && (!Array.isArray(c.cautions) || c.cautions.some((x) => !str(x)))) err(where, 'cautions must be an array of non-empty strings');
  if ((c.risk === 'medium' || c.risk === 'high') && !(Array.isArray(c.cautions) && c.cautions.length)) err(where, `risk is ${c.risk} but there is no "cautions" array — add at least one caution message`);
  if (c.risk === 'high' && !(Array.isArray(c.safer) && c.safer.length)) warn(where, 'high-risk command has no "safer" alternative');
  for (const [i, s] of (c.safer || []).entries()) if (!str(s.cmd) || !str(s.why)) err(where, `safer[${i}] needs cmd and why`);
  if (c.match != null && (!Array.isArray(c.match) || c.match.some((x) => !str(x)))) err(where, 'match must be an array of strings');
}

/* ── engine-level checks (compiles rules + builds indexes) ── */
let eng = null;
try {
  eng = LCE.create({ commands: data.commands, categories: data.categories, rules: data.rules, intents: data.intents });
} catch (e) { err('data/rules', 'could not build engine: ' + e.message); }

/* ── rules ── */
const rids = new Set();
for (const r of data.rules.rules) {
  const where = `${r._file} → rule ${r.id}`;
  if (!str(r.id)) { err(r._file, 'rule without id'); continue; }
  if (rids.has(r.id)) err(where, 'duplicate rule id'); rids.add(r.id);
  if (!SEVS.includes(r.severity)) err(where, 'severity must be one of ' + SEVS.join(', '));
  if (!str(r.title) || !str(r.message)) err(where, 'needs title and message');
  if (!r.when && !r.raw && !r.requires) err(where, 'needs "when" (segment rule) or "raw" (whole-command rule)');
  for (const [i, s] of (r.safer || []).entries()) {
    if (!(str(s.cmd) || str(s.find) || str(s.why))) err(where, `safer[${i}] needs cmd, find/replace, or why`);
    if (s.find) { try { new RegExp(LCE.expandMacros(s.find), s.flags || ''); } catch (e) { err(where, `safer[${i}].find: ${e.message}`); } }
  }
  if (r.severity !== 'info' && !(r.safer && r.safer.length)) warn(where, 'no safer alternative / guidance given');
}
for (const s of data.rules.prod.signals) {
  try { new RegExp(LCE.expandMacros(s.regex), s.flags || 'i'); } catch (e) { err(`${s._file} → signal ${s.id}`, e.message); }
  if (!['prod', 'blast', 'note'].includes(s.kind)) err(`${s._file} → signal ${s.id}`, 'kind must be prod, blast or note');
}

/* ── intents ── */
const iids = new Set();
if (eng) {
  for (const it of data.intents) {
    const where = `${it._file} → intent ${it.id}`;
    if (!str(it.id)) { err(it._file, 'intent without id'); continue; }
    if (iids.has(it.id)) err(where, 'duplicate intent id'); iids.add(it.id);
    if (!str(it.title)) err(where, 'missing title');
    if (!Array.isArray(it.match) || !it.match.length || it.match.some((g) => !Array.isArray(g) || !g.length)) err(where, '"match" must be an array of keyword groups (each group an array of synonyms)');
    if (!Array.isArray(it.say) || !it.say.length) err(where, '"say" needs at least one example phrase');
    if (!str(it.cmd)) { err(where, 'missing cmd'); continue; }
    const used = [...it.cmd.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    for (const u of used) if (!it.slots || !it.slots[u]) err(where, `cmd uses {${u}} but slots.${u} is not defined`);
    for (const [k, sp] of Object.entries(it.slots || {})) if (!eng.extractorNames.includes(sp.from || k)) err(where, `slot "${k}" uses unknown extractor "${sp.from || k}" (valid: ${eng.extractorNames.join(', ')})`);
    if (!str(it.notes)) warn(where, 'no notes — add a one-line explanation or caution');
  }
}

/* ── cross checks that need the engine ── */
if (eng) {
  let unresolved = 0;
  for (const c of data.commands) {
    if (c.kind === 'topic') continue;
    const first = c.examples && c.examples[0] && c.examples[0].cmd;
    if (first) {
      try {
        const e = eng.lookup(first);
        if (!e) warn(`${c._file} → ${c.name}`, `its first example ("${first}") does not resolve to any entry`);
        else if (e.id !== (c.id || LCE.slugify(c.name))) warn(`${c._file} → ${c.name}`, `its first example resolves to "${e.name}" instead — check "match"/name`);
      } catch (e) { err(`${c._file} → ${c.name}`, 'engine threw on first example: ' + e.message); }
    }
    for (const s of c.suggestions || []) { if (!eng.byName.has(String(s).toLowerCase()) && !eng.byId.has(LCE.slugify(s))) unresolved++; }
  }
  if (unresolved) warn('suggestions', `${unresolved} suggestion(s) point to commands that have no page yet (they still work as clickable queries)`);
}


/* ── errors / compare / guides / quiz / i18n ── */
{
  const clean = stripPrivate({ categories: data.categories, commands: data.commands, rules: data.rules, intents: data.intents });
  let e0; try { e0 = LCE.create(clean); } catch (e) { err('engine', 'engine failed: ' + e.message); }
  if (e0) {
    const eids = new Set();
    const safe = (c) => c.replace(/<([^>]+)>/g, (m, a) => 'X_' + a.replace(/[^A-Za-z0-9]/g, '_'));
    for (const er of data.errors) {
      const w = `${er._file} → error ${er.id}`;
      if (!str(er.id) || eids.has(er.id)) err(w, 'missing or duplicate id'); eids.add(er.id);
      if (!str(er.title) || !str(er.cause)) err(w, 'title and cause required');
      if (!Array.isArray(er.match) || !er.match.length) err(w, 'match[] required');
      for (const m of er.match || []) { try { new RegExp(m, 'i'); } catch (e) { err(w, 'bad regex ' + m); } }
      if (!Array.isArray(er.check) || !er.check.length) err(w, 'check[] required');
      if (!Array.isArray(er.fix) || !er.fix.length) err(w, 'fix[] required');
      for (const f of er.fix || []) {
        if (!str(f.cmd) || !str(f.why)) { err(w, 'fix needs cmd and why'); continue; }
        const r = e0.analyze(safe(f.cmd)).risk;
        if (r !== 'low' && !str(f.caution)) err(w, `fix "${f.cmd}" is ${r} risk but has no caution`);
      }
      if (!SEVS.includes(er.severity) && !['low', 'medium', 'high', 'critical'].includes(er.severity)) err(w, 'bad severity');
    }
    const cids = new Set();
    for (const c of data.compare) {
      const w = `${c._file} → compare ${c.id}`;
      if (cids.has(c.id)) err(w, 'duplicate id'); cids.add(c.id);
      for (const k of ['a', 'b', 'title', 'intro', 'choose_a', 'choose_b', 'caution']) if (!str(c[k])) err(w, 'missing ' + k);
      if (!Array.isArray(c.rows) || c.rows.length < 2 || c.rows.some((r) => r.length !== 3)) err(w, 'rows must be [aspect, A, B] triples (>=2)');
      if (!['low', 'medium', 'high', 'critical'].includes(c.risk)) err(w, 'bad risk');
    }
    const gids = new Set();
    for (const g of data.guides) {
      const w = `${g._file} → guide ${g.id}`;
      if (gids.has(g.id)) err(w, 'duplicate id'); gids.add(g.id);
      if (!str(g.title) || !str(g.intro) || !(g.items || []).length || !(g.checklist || []).length) err(w, 'title, intro, items[], checklist[] required');
    }
    const qids = new Set();
    for (const q of data.quiz) {
      const w = `${q._file} → quiz ${q.id}`;
      if (qids.has(q.id)) err(w, 'duplicate id'); qids.add(q.id);
      if (!str(q.cmd) || !str(q.why)) { err(w, 'cmd and why required'); continue; }
      const r = e0.analyze(q.cmd).risk;
      if (BUCKET(r) !== BUCKET(q.risk)) err(w, `answer says ${q.risk} but the engine rates "${q.cmd}" as ${r}`);
    }
    if (data.quiz.length < 20) warn('quiz', 'fewer than 20 rounds');
    const ui = data.i18n.ui;
    for (const [k, v] of Object.entries(ui)) for (const l of ['en', ...LANGS]) if (!str(v[l])) err('data/i18n/ui.json', `key ${k} lacks ${l}`);
    for (const k of ['warn_medium', 'warn_high', 'warn_critical']) if (!ui[k]) err('data/i18n/ui.json', 'missing ' + k);
    const must = e0.entries.filter((x) => x.kind !== 'topic' && (x.risk === 'high' || x.risk === 'critical'));
    for (const l of LANGS) {
      const d = data.i18n.sum[l];
      if (!d) { err('data/i18n', 'missing summaries.' + l + '.json'); continue; }
      for (const id of Object.keys(d)) if (!e0.byId.has(id)) err('data/i18n/summaries.' + l + '.json', 'unknown command id ' + id);
      const miss = must.filter((x) => !d[x.id]);
      if (miss.length) err('data/i18n/summaries.' + l + '.json', `missing high-risk summaries: ${miss.slice(0, 5).map((x) => x.id).join(', ')}`);
      const cover = Object.keys(d).length;
      if (cover < e0.entries.length) warn('data/i18n/summaries.' + l + '.json', `${cover}/${e0.entries.length} commands translated (rest fall back to English)`);
    }
    for (const x of data.commands) {
      for (const k of ['use_when', 'mistake', 'incident']) if (x[k] != null && !str(x[k])) err(x._file + ' → ' + x.name, k + ' must be a non-empty string');
      if ((x.risk === 'high') && x.incident == null && !x.kind) { /* optional */ }
    }
  }
}

/* ── report ── */
const errors = problems.filter((p) => p.level === 'error');
const warns = problems.filter((p) => p.level === 'warn');
if (args.has('--stats') && eng) {
  const by = {}; for (const c of data.commands) by[c.category] = (by[c.category] || 0) + 1;
  console.log('Commands by category:'); for (const [k, v] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log('  ' + k.padEnd(16) + v);
  console.log('Totals:', JSON.stringify(eng.stats()));
}
for (const p of errors) console.error('ERROR ' + p.file + ': ' + p.msg);
const maxWarn = args.has('--all') ? Infinity : 25;
for (const p of warns.slice(0, maxWarn)) console.warn('warn  ' + p.file + ': ' + p.msg);
if (warns.length > maxWarn) console.warn(`… ${warns.length - maxWarn} more warnings (use --all)`);
console.log(`\n${data.commands.length} commands · ${data.rules.rules.length} rules · ${data.intents.length} intents · ${errors.length} errors · ${warns.length} warnings`);
process.exit(errors.length || (args.has('--strict') && warns.length) ? 1 : 0);
