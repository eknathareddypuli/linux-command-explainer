/* Linux Command Explainer — browser app. Analysis is local; only the visitor counter uses the network. */
(function () {
  'use strict';
  var engine = window.LCE.create(window.LCE_DATA);
  var PAGE = window.LCE_PAGE || null; // set on /cmd/<name>/ pages
  var $ = function (id) { return document.getElementById(id) || document.createElement('div'); }; // detached stub when a page lacks the element
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var BASE = (window.LCE_BASE || '/');
  var mode = 'explain';
  var FILE = location.protocol === 'file:';
  // links relative to the current page, so the site works at any base path and from file://
  function cmdHref(id) { return (PAGE ? '../../' : '') + 'cmd/' + id + '/' + (FILE ? 'index.html' : ''); }
  if (FILE) Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) { var h = a.getAttribute('href'); if (/\/$/.test(h) && !/^[a-z]+:/i.test(h)) a.setAttribute('href', h + 'index.html'); });
  var last = null;
  var FX = window.LCE_FX || { t: function (k) { return k; }, sum: function (id, f) { return f; }, copied: function () {}, tabs: function () {}, reveal: function () {} };
  var T = function (k) { return FX.t(k); };
  var RISKS = ['low', 'medium', 'high', 'critical'];

  /* ── theme ── */
  function applyTheme(t) {
    document.body.classList.toggle('light', t === 'light');
    $('togIcon').innerHTML = t === 'light' ? '&#9728;' : '&#9790;';
    $('togLabel').textContent = t === 'light' ? 'Dark' : 'Light';
  }
  window.toggleTheme = function () {
    var t = document.body.classList.contains('light') ? 'dark' : 'light';
    applyTheme(t); try { localStorage.setItem('lce-theme', t); } catch (e) {}
  };
  try { applyTheme(localStorage.getItem('lce-theme') || 'dark'); } catch (e) { applyTheme('dark'); }

  /* ── render helpers ── */
  function riskBadge(r) { return '<span class="risk-badge risk-' + esc(r) + '">' + esc(T('risk_' + r)) + '</span>'; }
  function dangerBanner(r) {
    if (r === 'low') return '';
    var k = 'warn_' + r;
    return '<div class="danger-banner danger-' + esc(r) + '" role="alert"><span class="danger-ico">' + (r === 'medium' ? '&#9888;' : '&#9760;') + '</span><div><b>' + esc(T(k)) + '</b>' + (FX.lang && FX.lang() !== 'en' ? '<div class="danger-note">' + esc(T('warn_en_note')) + '</div>' : '') + '</div></div>';
  }
  function gauge(r) {
    var i = RISKS.indexOf(r), ang = -78 + i * 52;
    return '<svg class="gauge gauge-' + esc(r) + '" viewBox="0 0 120 72" role="img" aria-label="' + esc(T('risk_' + r)) + '"><path d="M10 62 A50 50 0 0 1 110 62" class="g-track"/><path d="M10 62 A50 50 0 0 1 35 18.7" class="g-seg g-low"/><path d="M35 18.7 A50 50 0 0 1 60 12" class="g-seg g-medium"/><path d="M60 12 A50 50 0 0 1 85 18.7" class="g-seg g-high"/><path d="M85 18.7 A50 50 0 0 1 110 62" class="g-seg g-critical"/><g class="g-needle" style="transform:rotate(' + ang + 'deg)"><line x1="60" y1="62" x2="60" y2="22"/><circle cx="60" cy="62" r="4"/></g></svg>';
  }
  function blastHtml(a) {
    var b = engine.blast(a), h = '<div class="card blast"><div class="card-title">' + esc(T('blast_title')) + '</div><div class="blast-bar lvl-' + b.level + '">';
    for (var i = 0; i < 4; i++) h += '<div class="blast-step' + (i <= b.level ? ' on' : '') + '" style="--d:' + (i * 70) + 'ms"><span>' + esc(T('blast_' + i)) + '</span></div>';
    h += '</div><p class="blast-sum">' + esc(b.summary) + '</p><div class="blast-nodes">';
    b.nodes.forEach(function (n) { h += '<div class="blast-node sev-' + esc(n.sev) + '"><b>' + esc(n.label) + '</b><span>' + esc(n.detail) + '</span></div>'; });
    return h + '</div></div>';
  }
  function flowHtml(a) {
    var h = '<div class="card"><div class="card-title">How the chain flows</div><div class="flow">';
    a.chain.forEach(function (c, i) {
      var sg = a.segments[i], rk = sg && sg.entryRisk || 'low';
      if (i) h += '<div class="flow-pipe" aria-hidden="true"><i></i><i></i><i></i></div>';
      h += '<div class="flow-node risk-edge-' + esc(rk) + '"><code>' + esc(c.text) + '</code>' + (c.meaning ? '<small>' + esc(c.meaning) + '</small>' : '') + '</div>';
    });
    return h + '</div></div>';
  }
  function saferHtml(list) {
    return list.map(function (s) {
      return '<div class="safer-item"><code>' + esc(s.cmd) + '</code><span class="why">' + esc(s.why || '') + (s.derived ? ' <em>(your command, adjusted)</em>' : '') + '</span></div>';
    }).join('');
  }
  var segCounter = 0;
  function renderSegment(s, depth) {
    var h = '<div class="card"><div class="card-title">' + (depth ? 'Inner command' + (s.via ? ' · ' + esc(s.via) : '') : 'Breakdown') + '</div>';
    var sid = 'sg' + (++segCounter);
    h += '<div class="seg-title">' + s.tokens.map(function (t, i) { return '<span class="tk" data-k="' + sid + '-' + i + '">' + esc(t.part) + '</span>'; }).join(' ') + '</div>';
    if (s.entrySummary) h += '<p>' + esc(s.entryId ? FX.sum(s.entryId, s.entrySummary) : s.entrySummary) + '</p>';
    h += '<div class="tokens">';
    s.tokens.forEach(function (t, i) {
      h += '<div class="token" style="--i:' + i + '" data-k="' + sid + '-' + i + '"><span class="tok-part">' + esc(t.part) + '</span> <span class="tok-type">' + esc(t.type) + '</span><div class="tok-desc">' + esc(t.desc) + (t.caution ? '<span class="tok-caution">&#9888; ' + esc(t.caution) + '</span>' : '') + '</div></div>';
    });
    h += '</div>';
    if (s.entryId) h += '<div class="actions"><a class="btn" href="' + cmdHref(s.entryId) + '">Full reference for ' + esc(s.entryName || s.base) + ' &rarr;</a></div>';
    h += '</div>';
    (s.inner || []).forEach(function (a) { a.segments.forEach(function (x) { h += renderSegment(Object.assign({ via: a.via }, x), (depth || 0) + 1); }); });
    return h;
  }
  function renderAnalysis(a, opts) {
    opts = opts || {};
    var h = '';
    h += '<div class="result-header"><div class="result-cmd">' + esc(a.input) + '</div>' + gauge(a.risk) + riskBadge(a.risk) + '</div>';
    h += dangerBanner(a.risk);
    if (a.riskBumped) h += '<div class="banner prod"><b>Risk raised from ' + esc(a.baseRisk) + ' to ' + esc(a.risk) + '</b> because of production / blast-radius signals below.</div>';
    a.signals.forEach(function (s) {
      h += '<div class="banner ' + (s.kind === 'prod' ? 'prod' : 'sev-high') + '"><span class="sev">' + (s.kind === 'prod' ? 'production context' : 'blast radius') + '</span><b>' + esc(s.label) + '</b> — ' + esc(s.message) + (s.mitigation ? '<br><em>Do instead: ' + esc(s.mitigation) + '</em>' : '') + '</div>';
    });
    a.findings.forEach(function (f) {
      if (f.severity === 'info' && !opts.showInfo) return;
      h += '<div class="banner sev-' + esc(f.severity) + '"><span class="sev">' + esc(f.severity) + '</span><b>' + esc(f.title) + '</b> — ' + esc(f.message) + '</div>';
    });
    if (a.safer.length) h += '<div class="card"><div class="card-title">' + esc(T('safer_title')) + '</div>' + saferHtml(a.safer) + '</div>';
    if (a.saferNotes.length) h += '<div class="card"><div class="card-title">Safer practice</div><ul class="caution-list">' + a.saferNotes.map(function (n) { return '<li>' + esc(n.why) + '</li>'; }).join('') + '</ul></div>';
    h += blastHtml(a);
    if (a.isChain) h += flowHtml(a);
    a.segments.forEach(function (s) { h += renderSegment(s, 0); });
    if (a.cautions.length) h += '<div class="card"><div class="card-title">&#9888; ' + esc(T('caution_title')) + '</div><ul class="caution-list">' + a.cautions.map(function (c) { return '<li><b>' + esc(c.from) + ':</b> ' + esc(c.text) + '</li>'; }).join('') + '</ul></div>';
    if (a.entrySafer.length) h += '<div class="card"><div class="card-title">Safer habits</div>' + saferHtml(a.entrySafer) + '</div>';
    if (a.related.length) h += '<div class="card"><div class="card-title">Related</div>' + a.related.map(function (r) { return '<span class="sugg-chip" data-q="' + esc(r.name || r) + '">' + esc(r.name || r) + '</span>'; }).join(' ') + '</div>';
    h += '<div class="actions"><button class="btn" id="copyLink">Copy link</button><button class="btn" id="copyMd">Copy as Markdown</button><button class="btn" id="shareImg">' + esc(T('btn_share')) + '</button></div>';
    h += '<p class="disclaimer">' + esc(T('disclaimer')) + '</p>';
    return h;
  }

  function setUrl(k, v) {
    if (PAGE) return; // command pages keep their clean permalink
    try { var u = new URL(location.href); u.search = ''; if (v) u.searchParams.set(k, v); history.replaceState(null, '', u.toString()); } catch (e) {}
  }
  function copy(text, btn) {
    var done = function () { FX.copied(btn); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, done); else done();
  }

  function explain(q, noScroll) {
    q = (q == null ? $('cmdInput').value : q).trim();
    if (!q) return;
    $('cmdInput').value = q;
    var a = engine.analyze(q);
    last = a;
    setUrl('cmd', q);
    $('result').innerHTML = renderAnalysis(a);
    wire();
    if (!noScroll) $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function describe(q) {
    q = (q == null ? $('descInput').value : q).trim();
    if (!q) return;
    $('descInput').value = q;
    setUrl('d', q);
    var res = engine.reverse(q, { limit: 4 });
    var h = '';
    if (!res.length) h = '<div class="card"><div class="card-title">No match</div><p>No built-in recipe matches that yet. Try different words (e.g. &ldquo;find files larger than 100M&rdquo;), or press the report button to copy a request.</p><div class="actions"><button class="btn" data-report>' + esc(T('report')) + '</button></div></div>';
    res.forEach(function (r, i) {
      h += '<div class="rev-card"><h3>' + esc(r.title) + ' ' + riskBadge(r.analysis.risk) + '</h3>' + dangerBanner(r.analysis.risk) + '<div class="cmdline">' + esc(r.cmd) + '</div>';
      if (r.missing.length) h += '<div class="missing">Replace: ' + r.missing.map(function (m) { return '&lt;' + esc(m) + '&gt;'; }).join(', ') + '</div>';
      if (r.notes) h += '<div class="rev-notes">' + esc(r.notes) + '</div>';
      r.analysis.findings.filter(function (f) { return f.severity !== 'info'; }).forEach(function (f) { h += '<div class="banner sev-' + esc(f.severity) + '"><span class="sev">' + esc(f.severity) + '</span><b>' + esc(f.title) + '</b> — ' + esc(f.message) + '</div>'; });
      r.analysis.cautions.slice(0, 3).forEach(function (c) { h += '<div class="rev-notes">&#9888; ' + esc(c.text) + '</div>'; });
      if (r.analysis.safer.length) h += '<div class="rev-notes"><b>Safer:</b></div>' + saferHtml(r.analysis.safer.slice(0, 2));
      if (r.alts.length) h += '<div class="rev-notes"><b>Alternatives:</b></div>' + r.alts.map(function (x) { return '<div class="safer-item"><code>' + esc(x.cmd) + '</code><span class="why">' + esc(x.desc) + '</span></div>'; }).join('');
      h += '<div class="actions"><button class="btn" data-copy="' + i + '">Copy command</button><button class="btn" data-explain="' + i + '">Explain it &rarr;</button></div></div>';
    });
    h += '<p class="disclaimer">Suggestions are templates matched from your wording. Replace placeholders, read the command, and test before running — especially on production.</p>';
    $('result').innerHTML = h;
    $('result').querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { copy(res[+b.dataset.copy].cmd, b); }; });
    $('result').querySelectorAll('[data-explain]').forEach(function (b) { b.onclick = function () { setMode('explain'); explain(res[+b.dataset.explain].cmd); }; });
  }
  function wire() {
    var r = $('result');
    var l = r.querySelector('#copyLink'); if (l) l.onclick = function () { copy(location.href, l); };
    var m = r.querySelector('#copyMd'); if (m) m.onclick = function () { copy(engine.toMarkdown(last), m); };
    r.querySelectorAll('.sugg-chip').forEach(function (c) { c.onclick = function () { explain(c.dataset.q); }; });
    var si = r.querySelector('#shareImg'); if (si) si.onclick = function () { shareImage(last); };
    r.querySelectorAll('[data-k]').forEach(function (el) {
      el.addEventListener('mouseenter', function () { r.querySelectorAll('[data-k="' + el.getAttribute('data-k') + '"]').forEach(function (x) { x.classList.add('hl'); }); });
      el.addEventListener('mouseleave', function () { r.querySelectorAll('.hl').forEach(function (x) { x.classList.remove('hl'); }); });
    });
    r.querySelectorAll('[data-report]').forEach(function (b) { b.onclick = function () { copy('Linux Command Explainer — missing command or wrong explanation\nQuery: ' + (last ? last.input : '') + '\nWhat should it say:\n', b); }; });
    if (FX.reveal) FX.reveal(r);
  }
  function setMode(m) {
    mode = m;
    $('tabExplain').classList.toggle('active', m === 'explain');
    $('tabDescribe').classList.toggle('active', m === 'describe');
    $('tabError').classList.toggle('active', m === 'error');
    $('paneExplain').hidden = m !== 'explain';
    $('paneDescribe').hidden = m !== 'describe';
    $('paneError').hidden = m !== 'error';
    FX.tabs();
  }
  window.quick = function (c) { setMode('explain'); explain(c); };
  window.quickDesc = function (c) { setMode('describe'); describe(c); };
  window.randomCmd = function () {
    var pool = engine.entries.filter(function (e) { return e.kind !== 'topic' && e.examples.length; });
    var e = pool[Math.floor(Math.random() * pool.length)];
    setMode('explain'); explain(e.examples[0].cmd);
  };

  $('tabExplain').onclick = function () { setMode('explain'); };
  $('tabDescribe').onclick = function () { setMode('describe'); };
  $('tabError').onclick = function () { setMode('error'); };
  $('goError').onclick = function () { diagnose(); };
  $('goExplain').onclick = function () { explain(); };
  $('goDescribe').onclick = function () { describe(); };
  $('cmdInput').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); explain(); } });
  $('errInput').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); diagnose(); } });
  $('descInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); describe(); } });

  /* autocomplete: command names as you type the first word */
  $('cmdInput').addEventListener('input', function () {
    var v = this.value; if (/\s/.test(v)) return;
    var dl = $('cmdList'); dl.innerHTML = engine.completions(v, 10).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
  });

  /* command of the day */
  (function () {
    var pool = engine.entries.filter(function (e) { return e.kind !== 'topic' && e.examples.length; });
    var d = new Date(), seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
    var e = pool[seed % pool.length];
    $('cotdCmd').textContent = e.examples[0].cmd; $('cotdSummary').textContent = e.summary;
    $('cotdBanner').onclick = function () { setMode('explain'); explain(e.examples[0].cmd); };
  })();


  /* ── error explainer ── */
  function diagnose(text, silent) {
    text = (text == null ? $('errInput').value : text).trim();
    if (!text) return;
    $('errInput').value = text;
    var res = engine.explainError(text, 3), h = '';
    var out = document.getElementById('errResult') || $('result');
    if (!res.length) h = '<div class="card"><div class="card-title">' + esc(T('tab_error')) + '</div><p>' + esc(T('err_none')) + '</p><div class="actions"><button class="btn" data-report>' + esc(T('report')) + '</button></div></div>';
    res.forEach(function (m, i) {
      var er = m.error;
      h += '<div class="card err-card"><div class="card-title">' + (i === 0 ? '&#10003; ' : '') + esc(er.title) + ' ' + riskBadge(er.severity) + '</div>';
      h += dangerBanner(er.severity);
      h += '<p><b>' + esc(T('err_causes')) + ':</b> ' + esc(er.cause) + '</p>';
      h += '<div class="card-sub">' + esc(T('err_check')) + '</div>' + er.check.map(function (c) { return '<div class="safer-item"><code>' + esc(c) + '</code></div>'; }).join('');
      h += '<div class="card-sub">' + esc(T('err_fix')) + '</div>' + er.fix.map(function (f) {
        return '<div class="safer-item"><code>' + esc(f.cmd) + '</code> ' + (f.risk && f.risk !== 'low' ? riskBadge(f.risk) : '') + '<span class="why">' + esc(f.why) + '</span>' + (f.caution ? '<span class="tok-caution">&#9888; ' + esc(f.caution) + '</span>' : '') + '</div>';
      }).join('');
      h += '<p class="disclaimer">' + esc(T('disclaimer')) + '</p></div>';
    });
    out.innerHTML = h;
    if (!silent) setUrl('e', text);
    wire(); if (FX.reveal) FX.reveal(out);
  }
  window.quickErr = function (t) { setMode('error'); diagnose(t); };

  /* ── share image (canvas → PNG, nothing leaves the device) ── */
  function wrap(ctx, text, x, y, maxW, lh, maxLines) {
    var words = String(text).split(/(\s+)/), line = '', n = 0;
    for (var i = 0; i < words.length; i++) {
      var test = line + words[i];
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = words[i].trim() ? words[i] : ''; if (++n >= maxLines) { return y; } } else line = test;
    }
    if (line) { ctx.fillText(line, x, y); y += lh; }
    return y;
  }
  function shareImage(a) {
    if (!a) return;
    var c = document.createElement('canvas'); c.width = 1200; c.height = 630; var x = c.getContext('2d');
    var col = { low: '#00e5a0', medium: '#f5a623', high: '#ff7a45', critical: '#ff3b3b' }[a.risk];
    x.fillStyle = '#0a0d0f'; x.fillRect(0, 0, 1200, 630);
    x.fillStyle = col; x.fillRect(0, 0, 14, 630);
    x.fillStyle = '#6b8494'; x.font = '600 26px sans-serif'; x.fillText('LINUX COMMAND EXPLAINER', 60, 70);
    x.fillStyle = col; x.font = '700 30px monospace'; var lab = T('risk_' + a.risk).toUpperCase(); var w = x.measureText(lab).width + 40;
    x.fillRect(1140 - w, 40, w, 52); x.fillStyle = '#0a0d0f'; x.fillText(lab, 1160 - w, 77);
    x.fillStyle = '#111518'; x.fillRect(60, 120, 1080, 190); x.fillStyle = '#00e5a0'; x.font = '500 34px monospace';
    wrap(x, '$ ' + a.input, 90, 175, 1020, 46, 3);
    var b = engine.blast(a); x.fillStyle = '#d4e0e8'; x.font = '600 28px sans-serif'; x.fillText('Blast radius: ' + b.levelName, 60, 365);
    var notes = a.findings.filter(function (f) { return f.severity !== 'info'; }).map(function (f) { return f.title + ' — ' + f.message; }).concat(a.cautions.map(function (k) { return k.text; })).slice(0, 3);
    if (!notes.length) notes = [a.risk === 'low' ? 'No dangerous patterns detected.' : 'Review the details before running.'];
    x.font = '400 25px sans-serif'; var y = 415;
    notes.forEach(function (n) { x.fillStyle = col; x.fillText('⚠', 60, y); x.fillStyle = '#d4e0e8'; y = wrap(x, n.length > 150 ? n.slice(0, 147) + '…' : n, 100, y, 1030, 32, 2) + 8; });
    x.fillStyle = '#3d5060'; x.fillRect(0, 580, 1200, 1); x.fillStyle = '#6b8494'; x.font = '400 22px sans-serif';
    x.fillText('Linux Command Explainer · eknathalabs.com — a guide, not a guarantee', 60, 612);
    c.toBlob(function (blob) {
      var u = URL.createObjectURL(blob), l = document.createElement('a');
      l.href = u; l.download = 'command-risk-' + a.risk + '.png'; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    }, 'image/png');
  }
  window.LCE_shareImage = shareImage;

  document.addEventListener('lce:lang', function () { if (last && $('result').innerHTML && mode === 'explain') explain(last.input, true); });

  /* deep link */
  var p = new URLSearchParams(location.search);
  if (p.get('cmd')) { setMode('explain'); explain(p.get('cmd')); }
  else if (p.get('d')) { setMode('describe'); describe(p.get('d')); }
  else if (p.get('e')) { setMode('error'); diagnose(p.get('e'), true); }
  else if (PAGE && PAGE.cmd) explain(PAGE.cmd, true);
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('.ex-explain');
    if (a) { ev.preventDefault(); explain(a.getAttribute('data-cmd')); }
  });

  /* ── stars + visitors (the only network calls; home page only) ── */
  if (PAGE) return;
  (function () {
    function set(id, v) { var el = $(id); if (!el) return; el.textContent = (typeof v === 'number') ? v.toLocaleString() : v; el.classList.remove('loading'); }
    var today = new Date().toISOString().slice(0, 10), n = 1;
    try {
      if (localStorage.getItem('ek-seen-date') !== today) {
        n = (parseInt(localStorage.getItem('ek-today-count') || '0', 10) || 0) + 1;
        if (localStorage.getItem('ek-count-date') !== today) n = 1;
        localStorage.setItem('ek-today-count', n); localStorage.setItem('ek-count-date', today); localStorage.setItem('ek-seen-date', today);
      } else n = parseInt(localStorage.getItem('ek-today-count') || '1', 10);
    } catch (e) {}
    set('todayCount', n);
    var hit = true; try { hit = sessionStorage.getItem('ek-total-hit') !== '1'; } catch (e) {}
    var url = 'https://api.counterapi.dev/v1/eknathalabs/linux-explainer-total' + (hit ? '/up' : '');
    fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      var v = d.count || d.value || d.hits; if (v == null) throw 0;
      try { if (hit) sessionStorage.setItem('ek-total-hit', '1'); localStorage.setItem('ek-total-cache', v); } catch (e) {}
      set('totalCount', v);
    }).catch(function () { var c = null; try { c = localStorage.getItem('ek-total-cache'); } catch (e) {} set('totalCount', c ? Number(c).toLocaleString() : '—'); });
  })();
})();
