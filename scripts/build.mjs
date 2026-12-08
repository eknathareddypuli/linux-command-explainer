#!/usr/bin/env node
// Static site generator. Output (committed, served as static files from the repo root):
//   index.html, 404.html, cmd/**, category/**, guides/**, compare/**, errors/**, play/, guard/, cheatsheet/**, changelog/,
//   assets/** (data.js, engine.js, app.js, fx.js, play.js, style.css, search-index.js, quiz.js, i18n/*.js, lce, icons),
//   manifest.webmanifest, sw.js, sitemap.xml, robots.txt
// Deterministic: same input → byte-identical output (CI checks that generated files are committed).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, LCE, loadData, bundle, BUCKET, LANGS } from './lib/load-data.mjs';

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
const data = loadData();
if (data.problems.some((p) => p.level === 'error')) { console.error('Data has errors — run `npm run validate`.'); process.exit(1); }
const clean = bundle(data);
const engine = LCE.create(clean);
const entries = engine.entries;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const w = (rel, content) => { const p = path.join(ROOT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); };
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const safeCmd = (c) => c.replace(/<([^>]+)>/g, (m, a) => 'X_' + a.replace(/[^A-Za-z0-9]/g, '_'));
const riskOf = (cmd) => { try { return engine.analyze(safeCmd(cmd)).risk; } catch (e) { return null; } };

// ── clean previous generated output ──
for (const d of ['cmd', 'category', 'guides', 'compare', 'errors', 'play', 'guard', 'cheatsheet', 'changelog', 'assets/i18n']) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });

// ── UI strings ──
const UI = data.i18n.ui;
const UI_EN = {}; for (const [k, v] of Object.entries(UI)) UI_EN[k] = v.en;
const WARN = (r) => UI_EN['warn_' + r];
const REVIEWED = (data.changelog[0] && data.changelog[0].date) || '';

// ── assets ──
const dataJs = 'window.LCE_DATA=' + JSON.stringify(clean) + ';\n';
const fxSrc = rd('src/fx.js').replace('/*UI_EN*/{}/*END*/', () => JSON.stringify(UI_EN));
const V = crypto.createHash('sha1').update(dataJs).update(fxSrc)
  .update(rd('src/engine.js')).update(rd('src/app.js')).update(rd('src/play.js')).update(rd('src/style.css')).update(rd('src/lce-cli.js')).update(JSON.stringify(data.i18n)).update(JSON.stringify(data.quiz)).digest('hex').slice(0, 8);
w('assets/data.js', dataJs);
w('assets/fx.js', fxSrc);
for (const f of ['engine.js', 'app.js', 'play.js', 'style.css']) fs.copyFileSync(path.join(ROOT, 'src', f), path.join(ROOT, 'assets', f));
fs.mkdirSync(path.join(ROOT, 'assets/icons'), { recursive: true });
for (const f of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.svg']) fs.copyFileSync(path.join(ROOT, 'src/icons', f), path.join(ROOT, 'assets/icons', f));

const real = entries.filter((e) => e.kind !== 'topic');
w('assets/search-index.js', 'window.LCE_INDEX=' + JSON.stringify(entries.map((e) => [e.id, e.name, e.summary, e.risk, e.category])) + ';\n');
const quizOut = data.quiz.map((q) => { const a = engine.analyze(q.cmd); return { id: q.id, cmd: q.cmd, risk: a.risk, bucket: BUCKET(a.risk), why: q.why, safer: (a.safer[0] && a.safer[0].cmd) || '' }; });
w('assets/quiz.js', 'window.LCE_QUIZ=' + JSON.stringify(quizOut) + ';\n');
for (const l of LANGS) {
  const ui = {}; for (const [k, v] of Object.entries(UI)) ui[k] = v[l];
  w(`assets/i18n/${l}.js`, `window.LCE_I18N=window.LCE_I18N||{};window.LCE_I18N.${l}=${JSON.stringify({ ui, sum: data.i18n.sum[l] || {} })};\n`);
}

// Shell guard CLI: engine + commands/rules inlined (no intents/errors/guides needed)
{
  const slim = { categories: clean.categories, commands: clean.commands, rules: clean.rules, intents: [] };
  const cli = rd('src/lce-cli.js').replace('__VERSION__', V).replace('/*ENGINE*/', () => rd('src/engine.js')).replace('/*DATA*/null/*END*/', () => JSON.stringify(slim));
  w('assets/lce', cli);
  fs.chmodSync(path.join(ROOT, 'assets/lce'), 0o755);
}
const LCE_SHA = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'assets/lce'))).digest('hex');
w('assets/lce.sha256', LCE_SHA + '  lce\n');

const BASE = cfg.baseUrl.replace(/\/$/, '');
const basePath = new URL(BASE).pathname.replace(/\/$/, '') + '/';
const catTitle = (c) => (data.categories[c] && data.categories[c].title) || c;
const catIcon = (c) => (data.categories[c] && data.categories[c].icon) || '';
const byCat = {};
for (const e of entries) (byCat[e.category] ||= []).push(e);
const cats = Object.keys(data.categories).filter((c) => byCat[c] && byCat[c].length);
const COUNT = real.length;
const url = (p) => BASE + '/' + p;

w('manifest.webmanifest', JSON.stringify({
  name: cfg.name, short_name: 'Cmd Explainer', description: 'Know what a command will do before you run it. Offline-first.',
  start_url: './', scope: './', display: 'standalone', background_color: '#0a0d0f', theme_color: '#0a0d0f',
  icons: [
    { src: 'assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'assets/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts: [{ name: 'Explain an error', url: 'errors/' }, { name: 'Spot the danger', url: 'play/' }],
}, null, 2) + '\n');
const PRECACHE = ['./', 'index.html', `assets/style.css?v=${V}`, `assets/data.js?v=${V}`, `assets/engine.js?v=${V}`, `assets/app.js?v=${V}`, `assets/fx.js?v=${V}`, `assets/play.js?v=${V}`, `assets/quiz.js?v=${V}`, 'assets/search-index.js', 'manifest.webmanifest', 'assets/icons/favicon.svg', 'assets/icons/icon-192.png', 'errors/', 'compare/', 'guides/', 'play/', 'cheatsheet/', 'guard/', 'cmd/'];
w('sw.js', rd('src/sw.js').replace('__V__', V).replace('__PRECACHE__', () => JSON.stringify(PRECACHE)));

// ── shared layout ──
const NAV = [['', 'nav_explain', 'Explain'], ['errors/', 'nav_errors', 'Errors'], ['compare/', 'nav_compare', 'Compare'], ['guides/', 'nav_guides', 'Guides'], ['play/', 'nav_play', 'Spot the danger'], ['cheatsheet/', 'nav_cheat', 'Cheat sheets'], ['guard/', 'nav_guard', 'Shell guard']];
function navHtml(up, cur) {
  return `<div class="topbar"><a class="brand-link" href="${up}"><img src="${up}assets/icons/favicon.svg" alt="" width="26" height="26" />Linux Command Explainer</a>` +
    `<nav class="topnav" aria-label="Main">${NAV.map(([p, k, en]) => `<a href="${up}${p}"${cur === p ? ' class="cur"' : ''} data-i18n="${k}">${en}</a>`).join('')}</nav>` +
    `<div class="topactions"><button id="paletteBtn" type="button" data-i18n-title="nav_search" title="Search (Ctrl+K)">&#8981; <kbd>Ctrl K</kbd></button><select id="langSel" aria-label="Language"></select><button id="installBtn" type="button" hidden data-i18n="install">Install app</button>` +
    `<button class="theme-toggle" id="themeBtn" onclick="toggleTheme()" title="Toggle light/dark"><span id="togIcon">&#9790;</span> <span id="togLabel">Light</span></button></div></div>`;
}
const footHtml = (up) => `<footer><div id="i18nNote" hidden></div>Built with &#9829; by <a href="${esc(cfg.authorUrl)}">${esc(cfg.author)}</a> &nbsp;&middot;&nbsp; <a href="${up}">Explainer</a> &nbsp;&middot;&nbsp; <a href="${up}cmd/">All commands</a> &nbsp;&middot;&nbsp; <a href="${up}changelog/">Changelog</a> &nbsp;&middot;&nbsp; <a href="${up}guard/">Shell guard</a> &nbsp;&middot;&nbsp; <button class="linkbtn" data-report type="button" data-i18n="report">Report a wrong explanation</button> &nbsp;&middot;&nbsp; <span id="offlineState">Works offline</span></footer>`;
const THEME_JS = `<script>(function(){var t=null;try{t=localStorage.getItem('lce-theme')}catch(e){}function a(t){document.body.classList.toggle('light',t==='light');var i=document.getElementById('togIcon'),l=document.getElementById('togLabel');if(i)i.innerHTML=t==='light'?'&#9728;':'&#9790;';if(l)l.textContent=t==='light'?'Dark':'Light'}a(t||'dark');if(location.protocol==='file:')[].forEach.call(document.querySelectorAll('a[href]'),function(a){var h=a.getAttribute('href');if(/\\/$/.test(h)&&!/^[a-z]+:/i.test(h))a.setAttribute('href',h+'index.html')});window.toggleTheme=function(){var n=document.body.classList.contains('light')?'dark':'light';a(n);try{localStorage.setItem('lce-theme',n)}catch(e){}}})();</script>`;
const headLinks = (up) => `<link rel="icon" href="${up}assets/icons/favicon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="${up}assets/icons/apple-touch-icon.png" />
<link rel="manifest" href="${up}manifest.webmanifest" />
<meta name="theme-color" content="#0a0d0f" />`;

function layout({ depth, title, description, canonical, body, jsonld = [], noindex = false, extra = '', cur = null, abs = false, ogType = 'article' }) {
  const up = abs ? basePath : '../'.repeat(depth);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(canonical)}" />`}
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="${ogType}" />
<meta property="og:url" content="${esc(canonical)}" />
<meta name="twitter:card" content="summary" />
${headLinks(up)}
${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;700&family=Syne:wght@400;600;800&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="${up}assets/style.css?v=${V}" />
</head>
<body>
${navHtml(up, cur)}
<div class="wrap">
${body}
</div>
${footHtml(up)}
${THEME_JS}
<script src="${up}assets/fx.js?v=${V}"></script>
${extra}
</body>
</html>
`;
}
const crumbs = (depth, items) => {
  const up = '../'.repeat(depth);
  return `<nav class="crumbs" aria-label="Breadcrumb"><a href="${up}">Home</a>` + items.map((i) => ` &rsaquo; ${i.href ? `<a href="${up}${i.href}">${esc(i.label)}</a>` : esc(i.label)}`).join('') + '</nav>';
};
const breadcrumbLd = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })) });
const riskBadge = (r) => `<span class="risk-badge risk-${esc(r)}" data-i18n="risk_${esc(r)}">${esc(r)} risk</span>`;
const dangerBanner = (r) => r === 'low' ? '' : `<div class="danger-banner danger-${r}" role="alert"><span class="danger-ico">${r === 'medium' ? '&#9888;' : '&#9760;'}</span><div><b data-i18n="warn_${r}">${esc(WARN(r))}</b></div></div>`;
const tryLink = (cmd, depth) => `${'../'.repeat(depth)}?cmd=${encodeURIComponent(cmd)}`;
const heading = (t, sub) => `<header><h1 class="headline" style="font-size:clamp(28px,5vw,44px)">${t}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</header>`;
const entryLink = (name, up) => { const e = engine.byName.get(String(name).toLowerCase().replace(/\s*\(.*\)$/, '')) || engine.byName.get(String(name).toLowerCase().split(' ')[0]); return e ? `<a href="${up}cmd/${esc(e.id)}/">${esc(name)}</a>` : esc(name); };

// compare lookup for command pages
const cmpFor = {};
for (const c of data.compare) for (const n of [c.a, c.b]) { const k = n.toLowerCase().replace(/\s*\(.*\)$/, ''); (cmpFor[k] ||= new Set()).add(c.id); }
const cmpById = Object.fromEntries(data.compare.map((c) => [c.id, c]));

// ── command pages ──
function commandPage(e) {
  const depth = 2;
  const canonical = url(`cmd/${e.id}/`);
  const catT = catTitle(e.category);
  const label = e.kind === 'topic' ? `${e.name} (advanced)` : e.name;
  const title = `${e.kind === 'topic' ? e.name : e.name + ' command'}: ${e.summary.replace(/\.$/, '')} — examples, flags & risks | Linux Command Explainer`.slice(0, 160);
  const description = `${e.summary.replace(/\.$/, '')}. ${e.risk.toUpperCase()} risk: ${e.risk_reason}`.slice(0, 300);
  const flagRows = e.flags.map((f) => `<tr><td><code>${esc(f.flag)}</code>${f.long ? ` <code>${esc(f.long)}</code>` : ''}</td><td>${esc(f.desc)}${f.caution ? `<span class="tok-caution">&#9888; ${esc(f.caution)}</span>` : ''}</td></tr>`).join('');
  const related = (e.suggestions || []).map((s) => engine.resolveSuggestion(s)).filter((r) => r && r.id);
  let b = crumbs(depth, [{ label: catT, href: `category/${e.category}/` }, { label }]);
  b += `<header><h1 class="headline" style="font-size:clamp(28px,5vw,44px)"><span>${esc(label)}</span></h1><p class="sub" data-sum="${esc(e.id)}">${esc(e.summary)}</p><p>${riskBadge(e.risk)}</p></header>`;
  b += dangerBanner(e.risk);
  const first0 = e.examples[0];
  b += `<div class="terminal-box"><div class="term-header"><div class="dot dot-r"></div><div class="dot dot-y"></div><div class="dot dot-g"></div><span class="term-title">interactive breakdown — edit the command and press Explain</span></div><div class="input-row"><span class="prompt">$&nbsp;</span><input id="cmdInput" type="text" list="cmdList" value="${esc(first0 ? first0.cmd : e.name)}" autocomplete="off" spellcheck="false" /><datalist id="cmdList"></datalist><button class="go-btn" id="goExplain" data-i18n="btn_explain">Explain</button></div></div><div id="result"></div>`;
  b += `<div class="banner sev-${e.risk === 'high' || e.risk === 'critical' ? 'high' : e.risk === 'medium' ? 'medium' : 'low'}"><span class="sev">${esc(e.risk)} risk</span>${esc(e.risk_reason)}</div>`;
  if (e.use_when) b += `<div class="card use-card"><div class="card-title" data-i18n="when_title">When you'd use it</div><p>${esc(e.use_when)}</p></div>`;
  if (e.mistake) b += `<div class="card use-card"><div class="card-title" data-i18n="mistake_title">Common mistake</div><p>&#9888; ${esc(e.mistake)}</p></div>`;
  if (e.incident) b += `<div class="card use-card incident"><div class="card-title" data-i18n="incident_title">How it goes wrong</div><p>${esc(e.incident)}</p><p class="meta-line">Illustrative scenario of a typical failure, not a report of a specific company.</p></div>`;
  if (e.cautions.length) b += `<div class="card"><div class="card-title">&#9888; <span data-i18n="caution_title">Risks &amp; cautions</span></div><ul class="caution-list">${e.cautions.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`;
  if (e.safer.length) b += `<div class="card"><div class="card-title" data-i18n="safer_title">Safer / dry-run alternatives</div>${e.safer.map((s) => `<div class="safer-item"><code>${esc(s.cmd)}</code><span class="why">${esc(s.why)}</span></div>`).join('')}</div>`;
  if (e.explanation) b += `<div class="card"><div class="card-title">What it does</div><p>${esc(e.explanation)}</p></div>`;
  if (e.flags.length) b += `<div class="card"><div class="card-title">Common flags</div><table class="flags-table"><thead><tr><th>Flag</th><th>Meaning</th></tr></thead><tbody>${flagRows}</tbody></table></div>`;
  if (e.examples.length) b += `<div class="card"><div class="card-title">Examples</div>${e.examples.map((x) => { const r = riskOf(x.cmd); return `<div class="safer-item"><code>${esc(x.cmd)}</code>${r && r !== 'low' ? ' ' + riskBadge(r) : ''}<span class="why">${esc(x.desc)} &middot; <a class="ex-explain" data-cmd="${esc(x.cmd)}" href="${esc(tryLink(x.cmd, depth))}">explain &amp; risk-check &rarr;</a></span></div>`; }).join('')}</div>`;
  if (e.pro_tip) b += `<div class="card protip-card"><div class="card-title">Pro tip</div><p>${esc(e.pro_tip)}</p></div>`;
  const cmps = [...(cmpFor[e.name.toLowerCase()] || [])].map((id) => cmpById[id]).filter(Boolean).slice(0, 4);
  if (cmps.length) b += `<div class="card"><div class="card-title" data-i18n="nav_compare">Compare</div><div>${cmps.map((c) => `<a class="sugg-chip" href="../../compare/${esc(c.id)}/">${esc(c.title)}</a>`).join(' ')}</div></div>`;
  if (related.length) b += `<div class="card"><div class="card-title">Related</div><div>${related.map((r) => `<a class="sugg-chip" href="../${esc(r.id)}/">${esc(r.name)}</a>`).join(' ')}</div></div>`;
  b += `<div class="actions"><a class="btn" href="../../">Open the full explainer &rarr;</a><a class="btn" href="../../category/${esc(e.category)}/">More in ${esc(catT)}</a><button class="btn" data-report type="button" data-i18n="report">Report a wrong explanation</button></div>`;
  b += `<p class="meta-line"><span data-i18n="last_verified">Last reviewed</span>: ${esc(REVIEWED)} &middot; hand-written reference</p>`;
  b += `<p class="disclaimer" data-i18n="disclaimer">Local rule-based analysis can miss things. Read the command yourself, test on a non-production system and keep a backup. Check <code>man ${esc(e.name.split(' ')[0])}</code> for your version.</p>`;
  const faq = [
    { q: `What does ${e.name} do?`, a: e.summary + (e.explanation ? ' ' + e.explanation : '') },
    { q: `Is ${e.name} dangerous?`, a: `${e.risk.toUpperCase()} risk. ${e.risk_reason}` + (e.cautions.length ? ' ' + e.cautions.join(' ') : '') },
  ];
  if (e.safer.length) faq.push({ q: `How can I use ${e.name} more safely?`, a: e.safer.map((s) => `${s.cmd} — ${s.why}`).join(' ') });
  const ld = [
    breadcrumbLd([{ name: 'Home', url: BASE + '/' }, { name: catT, url: url(`category/${e.category}/`) }, { name: label, url: canonical }]),
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ];
  const extra = `<script>window.LCE_BASE=${JSON.stringify(basePath)};window.LCE_PAGE={cmd:${JSON.stringify(first0 ? first0.cmd : e.name).replace(/</g, '\\u003c')}};</script>\n<script src="../../assets/data.js?v=${V}"></script>\n<script src="../../assets/engine.js?v=${V}"></script>\n<script src="../../assets/app.js?v=${V}"></script>`;
  return layout({ depth, title, description, canonical, body: b, jsonld: ld, extra });
}
for (const e of entries) w(`cmd/${e.id}/index.html`, commandPage(e));

// ── directory + category pages ──
const link = (e, up) => `<li><a href="${up}cmd/${esc(e.id)}/">${esc(e.name)}<small data-sum="${esc(e.id)}">${esc(e.summary)}</small></a></li>`;
{
  let b = crumbs(1, [{ label: 'All commands' }]);
  b += heading(`All <span>${COUNT} commands</span>`, 'Every command with risks, cautions, flags and examples.');
  for (const c of cats) b += `<div class="card"><div class="card-title">${catIcon(c)} ${esc(catTitle(c))}</div><ul class="dir-grid">${byCat[c].slice().sort((a, z) => a.name.localeCompare(z.name)).map((e) => link(e, '../')).join('')}</ul></div>`;
  w('cmd/index.html', layout({ depth: 1, title: `All ${COUNT} Linux, Kubernetes, Docker & Git commands explained | Linux Command Explainer`, description: `Directory of ${COUNT} commands with explanations, risk levels, cautions and safer alternatives.`, canonical: url('cmd/'), body: b }));
}
for (const c of cats) {
  const list = byCat[c].slice().sort((a, z) => a.name.localeCompare(z.name));
  let b = crumbs(2, [{ label: catTitle(c) }]);
  b += heading(`${catIcon(c)} <span>${esc(catTitle(c))}</span>`, esc((data.categories[c] || {}).description || ''));
  b += `<ul class="dir-grid">${list.map((e) => link(e, '../../')).join('')}</ul>`;
  b += `<p><a class="btn" href="../../cheatsheet/${c}/">Printable cheat sheet &rarr;</a></p>`;
  w(`category/${c}/index.html`, layout({ depth: 2, title: `${catTitle(c)} commands explained (${list.length}) | Linux Command Explainer`, description: `${(data.categories[c] || {}).description || ''} ${list.length} entries with risks and examples.`, canonical: url(`category/${c}/`), body: b, jsonld: [breadcrumbLd([{ name: 'Home', url: BASE + '/' }, { name: catTitle(c), url: url(`category/${c}/`) }])] }));
}

// ── cheat sheets (printable) ──
const keyCaution = (e) => (e.risk === 'low' ? '' : (e.cautions[0] || e.risk_reason));
{
  let b = crumbs(1, [{ label: 'Cheat sheets' }]);
  b += heading('Printable <span>cheat sheets</span>', 'One page per category: what each command does, its risk level and the main caution. Use your browser&rsquo;s Print / Save as PDF.');
  b += `<ul class="dir-grid">${cats.map((c) => `<li><a href="${c}/">${catIcon(c)} ${esc(catTitle(c))}<small>${byCat[c].length} entries</small></a></li>`).join('')}</ul>`;
  w('cheatsheet/index.html', layout({ depth: 1, cur: 'cheatsheet/', title: 'Printable command cheat sheets with risk levels | Linux Command Explainer', description: 'Per-category printable cheat sheets: command, summary, risk level and key caution.', canonical: url('cheatsheet/'), body: b }));
  for (const c of cats) {
    const list = byCat[c].slice().sort((a, z) => a.name.localeCompare(z.name));
    let s = crumbs(2, [{ label: 'Cheat sheets', href: 'cheatsheet/' }, { label: catTitle(c) }]);
    s += heading(`${catIcon(c)} <span>${esc(catTitle(c))}</span> cheat sheet`, 'Risk legend: <b>low</b> read-only or easily undone · <b>medium</b> changes state · <b>high</b> can lose data or cause an outage · <b>critical</b> can destroy systems.');
    s += `<p class="no-print"><button class="btn" onclick="window.print()">Print / Save as PDF</button></p>`;
    s += `<div class="card"><table class="sheet-table"><thead><tr><th>Command</th><th>What it does</th><th>Risk</th><th>Key caution</th></tr></thead><tbody>${list.map((e) => `<tr><td><a href="../../cmd/${esc(e.id)}/"><code>${esc(e.name)}</code></a></td><td data-sum="${esc(e.id)}">${esc(e.summary)}</td><td>${riskBadge(e.risk)}</td><td>${e.risk === 'low' ? '&mdash;' : '&#9888; ' + esc(keyCaution(e))}</td></tr>`).join('')}</tbody></table></div>`;
    s += `<p class="meta-line">Linux Command Explainer &middot; ${esc(BASE.replace('https://', ''))} &middot; reviewed ${esc(REVIEWED)}. A guide, not a guarantee: test before running.</p>`;
    w(`cheatsheet/${c}/index.html`, layout({ depth: 2, cur: 'cheatsheet/', title: `${catTitle(c)} cheat sheet with risk levels (printable) | Linux Command Explainer`, description: `${list.length} ${catTitle(c)} commands with one-line summaries, risk badges and key cautions.`, canonical: url(`cheatsheet/${c}/`), body: s }));
  }
}

// ── guides ──
{
  let b = crumbs(1, [{ label: 'Guides' }]);
  b += heading('Safety <span>guides</span>', 'The commands behind real outages, and what to run instead.');
  b += data.guides.map((g) => `<a class="card" style="display:block;text-decoration:none;color:inherit" href="${esc(g.id)}/"><div class="card-title">${esc(g.title)}</div><p>${esc(g.description)}</p></a>`).join('');
  w('guides/index.html', layout({ depth: 1, cur: 'guides/', title: 'Command safety guides: avoid outages and data loss | Linux Command Explainer', description: 'Guides on dangerous commands, kubectl safety, git force-push, terraform apply, SSH lockouts, disk-full troubleshooting and more.', canonical: url('guides/'), body: b }));
  for (const g of data.guides) {
    let s = crumbs(2, [{ label: 'Guides', href: 'guides/' }, { label: g.title }]);
    s += heading(`<span>${esc(g.title)}</span>`, esc(g.intro));
    s += `<div class="danger-banner danger-high" role="alert"><span class="danger-ico">&#9760;</span><div><b>Warning: the commands in the left column are the dangerous examples. Do not run them on a system you care about; use the right column.</b></div></div>`;
    s += `<div class="card"><table class="cmp-table"><thead><tr><th>Dangerous idiom</th><th>What goes wrong</th><th>Do this instead</th></tr></thead><tbody>${g.items.map((i) => { const r = riskOf(i.cmd); return `<tr><td><code>${esc(i.cmd)}</code>${r && r !== 'low' ? '<br>' + riskBadge(r) : ''}</td><td>${esc(i.problem)}</td><td>${esc(i.fix)}</td></tr>`; }).join('')}</tbody></table></div>`;
    s += `<div class="card"><div class="card-title">Checklist</div><ul class="caution-list">${g.checklist.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`;
    s += `<p class="meta-line">Reviewed ${esc(REVIEWED)}. Paste any command into the <a href="../../">explainer</a> to see its risk and blast radius.</p>`;
    s += `<p class="disclaimer">General guidance; adapt to your environment and keep backups.</p>`;
    w(`guides/${g.id}/index.html`, layout({ depth: 2, cur: 'guides/', title: `${g.title} | Linux Command Explainer`, description: g.description, canonical: url(`guides/${g.id}/`), body: s, jsonld: [breadcrumbLd([{ name: 'Home', url: BASE + '/' }, { name: 'Guides', url: url('guides/') }, { name: g.title, url: url(`guides/${g.id}/`) }]), { '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description, author: { '@type': 'Organization', name: cfg.author } }] }));
  }
}

// ── compare ──
{
  let b = crumbs(1, [{ label: 'Compare' }]);
  b += heading('Compare <span>commands</span>', 'Which one should you use, and what can go wrong with each?');
  b += `<ul class="dir-grid">${data.compare.map((c) => `<li><a href="${esc(c.id)}/">${esc(c.title)}<small>${esc(c.intro)}</small></a></li>`).join('')}</ul>`;
  w('compare/index.html', layout({ depth: 1, cur: 'compare/', title: 'Compare Linux commands: rsync vs scp, iptables vs nftables and more | Linux Command Explainer', description: 'Side-by-side comparisons of common command pairs with when to choose each and the risks of both.', canonical: url('compare/'), body: b }));
  for (const c of data.compare) {
    let s = crumbs(2, [{ label: 'Compare', href: 'compare/' }, { label: c.title }]);
    s += heading(`<span>${esc(c.title)}</span>`, esc(c.intro));
    s += dangerBanner(c.risk);
    s += `<div class="card"><table class="cmp-table"><thead><tr><th></th><th>${entryLink(c.a, '../../')}</th><th>${entryLink(c.b, '../../')}</th></tr></thead><tbody>${c.rows.map((r) => `<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>`;
    s += `<div class="two"><div class="card"><div class="card-title">Choose ${esc(c.a)} when</div><p>${esc(c.choose_a)}</p></div><div class="card"><div class="card-title">Choose ${esc(c.b)} when</div><p>${esc(c.choose_b)}</p></div></div>`;
    s += `<div class="card incident"><div class="card-title">&#9888; Caution</div><p>${esc(c.caution)}</p></div>`;
    s += `<p class="meta-line">Reviewed ${esc(REVIEWED)}.</p><p class="disclaimer" data-i18n="disclaimer">Local rule-based analysis can miss things. Read the command yourself, test on a non-production system and keep a backup.</p>`;
    w(`compare/${c.id}/index.html`, layout({ depth: 2, cur: 'compare/', title: `${c.title}: differences and when to use each | Linux Command Explainer`, description: `${c.intro} ${c.caution}`.slice(0, 300), canonical: url(`compare/${c.id}/`), body: s, jsonld: [breadcrumbLd([{ name: 'Home', url: BASE + '/' }, { name: 'Compare', url: url('compare/') }, { name: c.title, url: url(`compare/${c.id}/`) }]), { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: `When should I use ${c.a} instead of ${c.b}?`, acceptedAnswer: { '@type': 'Answer', text: c.choose_a } }, { '@type': 'Question', name: `When should I use ${c.b} instead of ${c.a}?`, acceptedAnswer: { '@type': 'Answer', text: c.choose_b } }] }] }));
  }
}

// ── errors ──
const errCard = (er) => `<div class="card err-card"><div class="card-title">${esc(er.title)} ${riskBadge(er.severity)}</div>${dangerBanner(er.severity)}<p><b data-i18n="err_causes">Likely cause</b>: ${esc(er.cause)}</p><div class="card-sub" data-i18n="err_check">Check first (read-only)</div>${er.check.map((c) => `<div class="safer-item"><code>${esc(c)}</code></div>`).join('')}<div class="card-sub" data-i18n="err_fix">Possible fixes</div>${er.fix.map((f) => `<div class="safer-item"><code>${esc(f.cmd)}</code>${f.risk && f.risk !== 'low' ? ' ' + riskBadge(f.risk) : ''}<span class="why">${esc(f.why)}</span>${f.caution ? `<span class="tok-caution">&#9888; ${esc(f.caution)}</span>` : ''}</div>`).join('')}</div>`;
{
  let b = crumbs(1, [{ label: 'Errors' }]);
  b += heading('Explain an <span>error</span>', 'Paste an error message or log line: likely causes, what to check first, and fixes &mdash; with cautions on every risky one.');
  b += `<div class="terminal-box"><div class="term-header"><div class="dot dot-r"></div><div class="dot dot-y"></div><div class="dot dot-g"></div><span class="term-title">paste error / log</span></div><div class="input-row"><textarea id="errInput" data-i18n-ph="err_placeholder" placeholder="Paste an error message or log line…" spellcheck="false"></textarea></div><div class="input-row" style="justify-content:flex-end"><button class="go-btn" id="goError" data-i18n="btn_diagnose">Diagnose</button></div></div><p class="trust" data-i18n="trust">${esc(UI_EN.trust)}</p><div id="errResult"></div>`;
  b += `<div class="card"><div class="card-title">All ${data.errors.length} known errors</div><ul class="dir-grid">${data.errors.map((er) => `<li><a href="${esc(er.id)}/">${esc(er.title)}<small>${esc(er.cause.slice(0, 90))}…</small></a></li>`).join('')}</ul></div>`;
  const extra = `<script>window.LCE_BASE=${JSON.stringify(basePath)};window.LCE_PAGE={};</script>\n<script src="../assets/data.js?v=${V}"></script>\n<script src="../assets/engine.js?v=${V}"></script>\n<script src="../assets/app.js?v=${V}"></script>`;
  w('errors/index.html', layout({ depth: 1, cur: 'errors/', title: 'Linux, Kubernetes & Docker error explainer: causes and safe fixes | Linux Command Explainer', description: 'Paste a stderr message and get likely causes, diagnostic commands and fixes with cautions. Runs in your browser.', canonical: url('errors/'), body: b, extra }));
  for (const er of data.errors) {
    let s = crumbs(2, [{ label: 'Errors', href: 'errors/' }, { label: er.title }]);
    s += heading(`<span>${esc(er.title)}</span>`);
    s += errCard(er);
    s += `<div class="actions"><a class="btn" href="../">Paste your own error &rarr;</a></div><p class="meta-line">Reviewed ${esc(REVIEWED)}.</p><p class="disclaimer" data-i18n="disclaimer">Local rule-based analysis can miss things. Read the command yourself, test on a non-production system and keep a backup.</p>`;
    w(`errors/${er.id}/index.html`, layout({ depth: 2, cur: 'errors/', title: `${er.title}: causes and fixes | Linux Command Explainer`, description: `${er.cause}`.slice(0, 300), canonical: url(`errors/${er.id}/`), body: s, jsonld: [breadcrumbLd([{ name: 'Home', url: BASE + '/' }, { name: 'Errors', url: url('errors/') }, { name: er.title, url: url(`errors/${er.id}/`) }]), { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: `What causes "${er.title}"?`, acceptedAnswer: { '@type': 'Answer', text: er.cause } }, { '@type': 'Question', name: `How do I fix "${er.title}"?`, acceptedAnswer: { '@type': 'Answer', text: er.fix.map((f) => `${f.cmd} — ${f.why}${f.caution ? ' Caution: ' + f.caution : ''}`).join(' ') } }] }] }));
  }
}

// ── play ──
{
  let b = crumbs(1, [{ label: 'Spot the danger' }]);
  b += heading('Spot the <span>danger</span>', 'Ten commands. Is each one safe, worth a caution, or dangerous? Keys <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>.');
  b += `<div id="game"><noscript><p class="banner">The game needs JavaScript.</p></noscript></div><p class="meta-line">${data.quiz.length} rounds. Answers come from the same rules engine as the explainer. Nothing you answer is sent anywhere.</p>`;
  const extra = `<script src="../assets/quiz.js?v=${V}"></script>\n<script src="../assets/play.js?v=${V}"></script>`;
  w('play/index.html', layout({ depth: 1, cur: 'play/', title: 'Spot the danger: a shell command safety quiz | Linux Command Explainer', description: 'Can you tell a safe command from one that takes down production? Ten rounds, with explanations and safer alternatives.', canonical: url('play/'), body: b, extra }));
}

// ── guard ──
{
  let b = crumbs(1, [{ label: 'Shell guard' }]);
  b += heading('Shell <span>guard</span>', 'Warns you &mdash; and asks for confirmation &mdash; before a dangerous command runs in your terminal. Offline, one file, no dependencies except Node 18+.');
  b += `<div class="danger-banner danger-high" role="alert"><span class="danger-ico">&#9760;</span><div><b>This is a safety net, not a security boundary.</b> It checks lines you type in an interactive bash/zsh and can be bypassed (scripts, other shells, <code>LCE_GUARD_OFF=1</code>). It uses the same local rules as this site, which can miss things.</div></div>`;
  b += `<div class="card"><div class="card-title">Install</div><div class="pre">mkdir -p ~/.local/bin
curl -fsSLo ~/.local/bin/lce ${BASE}/assets/lce
less ~/.local/bin/lce        # read it first — it is plain JavaScript
echo "${LCE_SHA}  $HOME/.local/bin/lce" | sha256sum -c -
chmod +x ~/.local/bin/lce

# bash (4+)
echo 'eval "$(lce guard-init bash)"' &gt;&gt; ~/.bashrc
# zsh
echo 'eval "$(lce guard-init zsh)"' &gt;&gt; ~/.zshrc</div><p class="hash">sha256: ${LCE_SHA}</p><p class="meta-line">We deliberately do not offer a <code>curl | bash</code> installer: download, read, verify, then run.</p></div>`;
  b += `<div class="card"><div class="card-title">What it does</div><ul class="caution-list"><li><b>Medium</b> risk: silent by default (set <code>LCE_GUARD_LEVEL=medium</code> to be asked).</li><li><b>High</b> risk: shows the warning, blast radius and safer version; you must type <code>yes</code>.</li><li><b>Critical</b> risk: same, and you must type <code>I understand</code>.</li><li>No terminal to ask on? It cancels (fail-closed). If the tool itself errors, the command is <em>not</em> blocked.</li><li>A cancelled line is saved to history, so &uarr; brings it back for editing.</li></ul></div>`;
  b += `<div class="card"><div class="card-title">Also a CLI</div><div class="pre">lce "kubectl delete pod web-1 -n production --force"   # full report
lce --check "terraform apply -auto-approve"            # exit code 0 low · 1 medium · 2 high · 3 critical
lce --json "rm -rf $DIR/"                              # for scripts and CI</div></div>`;
  b += `<p class="meta-line">bash is tested with a pseudo-terminal in this project&rsquo;s test-suite. The zsh hook follows the same design but has had less testing &mdash; try it somewhere safe first. English only.</p>`;
  w('guard/index.html', layout({ depth: 1, cur: 'guard/', title: 'Shell guard: confirm before dangerous commands (bash/zsh) | Linux Command Explainer', description: 'A one-file offline CLI that warns and asks for confirmation before dangerous shell commands run.', canonical: url('guard/'), body: b }));
}

// ── changelog ──
{
  let b = crumbs(1, [{ label: 'Changelog' }]);
  b += heading('<span>Changelog</span>');
  b += data.changelog.map((c) => `<div class="card"><div class="card-title">${esc(c.date)} &middot; ${esc(c.title)}</div><ul class="caution-list">${c.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('');
  w('changelog/index.html', layout({ depth: 1, title: 'Changelog | Linux Command Explainer', description: 'What changed in Linux Command Explainer.', canonical: url('changelog/'), body: b }));
}

// ── index ──
const POP = ['ls -lah /var/log', 'find /var/log -name "*.log" -mtime +30 -delete', 'rsync -avz /src/ user@host:/dest/', 'ss -tulnp', 'tar -czf backup.tar.gz /var/log', 'chmod -R 755 /var/www', 'kubectl get pods -A -o wide', 'kubectl delete pod web-1 -n production --force', 'terraform apply -auto-approve', 'git push --force', 'docker run -v /:/host --privileged ubuntu', 'ps aux | grep nginx | awk \'{print $2}\' | xargs kill -9', 'curl -fsSL https://get.example.com | sudo bash', 'iptables -F', 'journalctl -u nginx --since today', 'df -hT'];
const DESC = ['find files larger than 500MB', 'show what is using port 8080', 'delete log files older than 30 days', 'restart a pod in kubernetes', 'compress a folder into tar.gz', 'show top memory processes', 'undo last git commit', 'check disk usage by folder'];
const ERRS = ['permission denied', 'no space left on device', 'CrashLoopBackOff', 'connection refused', 'x509: certificate signed by unknown authority', 'Address already in use'];
const chips = POP.map((c) => `<span class="chip" onclick="quick(${esc(JSON.stringify(c))})">${esc(c.length > 28 ? c.slice(0, 26) + '…' : c)}</span>`).join('');
const dchips = DESC.map((c) => `<span class="chip" onclick="quickDesc(${esc(JSON.stringify(c))})">${esc(c)}</span>`).join('');
const echips = ERRS.map((c) => `<span class="chip" onclick="quickErr(${esc(JSON.stringify(c))})">${esc(c.length > 30 ? c.slice(0, 28) + '…' : c)}</span>`).join('');
const catLinks = cats.map((c) => `<li><a href="category/${c}/">${catIcon(c)} ${esc(catTitle(c))}<small>${byCat[c].length} entries</small></a></li>`).join('');
const demoCmds = ['ls -lah /var/log', 'kubectl delete pod web-1 -n production --force', 'rm -rf $BUILD_DIR/'];
const demos = demoCmds.map((cmd) => { const a = engine.analyze(cmd); const f = a.findings.find((x) => x.severity !== 'info'); const note = (f && f.message) || (a.cautions[0] && a.cautions[0].text) || a.entrySummary || ''; return { cmd, risk: a.risk, note: String(note || (a.risk === 'low' ? 'Read-only: safe to run.' : '')).slice(0, 140) }; });
const BAD = 'kubectl delete pods --all -n production';
const aBad = engine.analyze(BAD);
const goodCmd = 'kubectl delete pod web-1 -n staging --dry-run=server';
const aGood = engine.analyze(goodCmd);
const badNote = ((aBad.findings.find((f) => f.severity !== 'info') || aBad.signals[0] || {}).message) || (aBad.cautions[0] && aBad.cautions[0].text) || '';
const beforeAfter = `<div class="before-after"><div class="ba-col bad"><span class="chip-label">Before</span> ${riskBadge(aBad.risk)}<code>$ ${esc(BAD)}</code><small>${esc(badNote)}</small></div><div class="ba-col good"><span class="chip-label">After</span> ${riskBadge(aGood.risk)}<code>$ ${esc(goodCmd)}</code><small>Same intent: one named pod, a non-production namespace, and a server-side dry run that only previews what would be deleted.</small></div></div>`;
const features = [['errors/', 'nav_errors', 'Explain an error', 'Paste stderr; get causes, checks and cautioned fixes.'], ['compare/', 'nav_compare', 'Compare', 'rsync vs scp, iptables vs nftables and more.'], ['guides/', 'nav_guides', 'Guides', 'Commands that take down production, and what to run instead.'], ['play/', 'nav_play', 'Spot the danger', 'A 10-round quiz: safe, caution or dangerous?'], ['cheatsheet/', 'nav_cheat', 'Cheat sheets', 'Printable pages with risk badges.'], ['guard/', 'nav_guard', 'Shell guard', 'Confirm before dangerous commands run in your terminal.']].map(([p, k, t, d]) => `<a class="feature" href="${p}"><b data-i18n="${k}">${t}</b><span>${d}</span></a>`).join('');
const jsonld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: cfg.name, url: BASE + '/', applicationCategory: 'DeveloperApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@type': 'Organization', name: cfg.author, url: cfg.authorUrl } });
let home = rd('src/index.template.html');
const vars = { COUNT: String(COUNT), BASE, BASEPATH: basePath, V, CHIPS: chips, DESCCHIPS: dchips, ERRCHIPS: echips, CATLINKS: catLinks, JSONLD: jsonld, NAV: navHtml('', ''), FOOT: footHtml(''), THEME: THEME_JS, HEAD: headLinks(''), DEMOS: esc(JSON.stringify(demos)), BEFOREAFTER: beforeAfter, FEATURES: features, TRUST: esc(UI_EN.trust), HEROSUB: esc(UI_EN.hero_sub), HERO: esc(UI_EN.hero_title) };
for (const [k, v] of Object.entries(vars)) home = home.split(`{{${k}}}`).join(v);
w('index.html', home);

// ── 404, robots, sitemap ──
w('404.html', layout({ depth: 0, abs: true, title: 'Page not found | Linux Command Explainer', description: 'Page not found', canonical: BASE + '/', noindex: true, body: heading('<span>404</span>', `That page does not exist. Try the <a href="${basePath}">explainer</a> or the <a href="${basePath}cmd/">command directory</a>.`) }));
w('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);
const urls = ['', 'cmd/', 'errors/', 'compare/', 'guides/', 'play/', 'guard/', 'cheatsheet/', 'changelog/', ...cats.map((c) => `category/${c}/`), ...cats.map((c) => `cheatsheet/${c}/`), ...data.guides.map((g) => `guides/${g.id}/`), ...data.compare.map((c) => `compare/${c.id}/`), ...data.errors.map((er) => `errors/${er.id}/`), ...entries.map((e) => `cmd/${e.id}/`)];
w('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` + urls.map((u) => `  <url><loc>${BASE}/${u}</loc></url>`).join('\n') + '\n</urlset>\n');

console.log(`built: ${entries.length} entries (${COUNT} commands), ${cats.length} categories, ${data.errors.length} errors, ${data.compare.length} compare, ${data.guides.length} guides, ${urls.length} URLs, v=${V}`);
