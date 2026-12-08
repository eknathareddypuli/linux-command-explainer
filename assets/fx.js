/* Linux Command Explainer — site-wide behaviour: language, command palette, motion, PWA.
   Loaded on every page. No dependencies. All transitions < 400 ms and disabled under prefers-reduced-motion. */
(function () {
  'use strict';
  var UI_EN = {"nav_explain":"Explain","nav_errors":"Errors","nav_compare":"Compare","nav_guides":"Guides","nav_play":"Spot the danger","nav_cheat":"Cheat sheets","nav_guard":"Shell guard","nav_search":"Search (Ctrl+K)","install":"Install app","hero_title":"Know what a command will do before you run it","hero_sub":"Paste any command for a token-by-token breakdown, risk level, blast radius and a safer dry-run version.","trust":"Analysis runs in your browser. Nothing you type is sent anywhere.","tab_explain":"Explain a command","tab_describe":"Describe → command","tab_error":"Explain an error","btn_explain":"Explain","btn_get":"Get command","btn_diagnose":"Diagnose","btn_copy":"Copy","btn_copied":"Copied","btn_share":"Save as image","risk_low":"low risk","risk_medium":"medium risk","risk_high":"high risk","risk_critical":"critical risk","warn_medium":"Caution: this command can change or interrupt things. Read the details below and test first.","warn_high":"WARNING: high risk. This can cause data loss or an outage and may be impossible to undo. Use the safer version, take a backup and never run it on production without review.","warn_critical":"DANGER: critical risk. This can destroy data, systems or access in seconds and is usually irreversible. Do NOT run it unless you are certain of the target, have a verified backup and a second person has reviewed it.","warn_en_note":"Detailed rule messages below are in English.","blast_title":"Blast radius","blast_0":"Single object","blast_1":"Namespace / directory","blast_2":"Host / cluster","blast_3":"Account / fleet","safer_title":"Safer / dry-run version","caution_title":"Risks & cautions","when_title":"When you'd use it","mistake_title":"Common mistake","incident_title":"How it goes wrong","err_placeholder":"Paste an error message or log line…","err_causes":"Likely cause","err_check":"Check first (read-only)","err_fix":"Possible fixes","err_none":"No known match. Try a shorter, distinctive part of the message.","game_title":"Spot the danger","game_q":"How risky is this command?","game_safe":"Safe","game_caution":"Caution","game_danger":"Dangerous","game_right":"Correct!","game_wrong":"Not quite.","game_next":"Next","game_score":"Score","game_streak":"Streak","game_again":"Play again","game_share":"Copy result","disclaimer":"Local rule-based analysis can miss things. Read the command yourself, test on a non-production system and keep a backup.","translation_note":"Translations are machine-generated and not yet reviewed by native speakers; the English text is authoritative.","report":"Report a wrong explanation","offline_ready":"Ready to work offline","last_verified":"Last reviewed"};
  var SCRIPT = document.currentScript && document.currentScript.src || '';
  var ROOT = SCRIPT.replace(/assets\/fx\.js.*$/, '');
  var FILE = location.protocol === 'file:';
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LANGS = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी', ta: 'தமிழ்', kn: 'ಕನ್ನಡ' };
  var FONTS = { te: 'Noto+Sans+Telugu', hi: 'Noto+Sans+Devanagari', ta: 'Noto+Sans+Tamil', kn: 'Noto+Sans+Kannada' };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  document.documentElement.classList.add('js');
  var lang = 'en';
  try { lang = new URLSearchParams(location.search).get('lang') || localStorage.getItem('lce-lang') || 'en'; } catch (e) {}
  if (!LANGS[lang]) lang = 'en';
  var packs = (window.LCE_I18N = window.LCE_I18N || {});

  function href(p) { return ROOT + p + (FILE && (p === '' || /\/$/.test(p)) ? 'index.html' : ''); }
  function t(key) { var p = packs[lang]; return (p && p.ui && p.ui[key]) || (UI_EN[key]) || key; }
  function sum(id, fallback) { var p = packs[lang]; return (p && p.sum && p.sum[id]) || fallback || ''; }

  /* ── language ── */
  function loadPack(l, cb) {
    if (l === 'en' || packs[l]) return cb();
    var s = document.createElement('script'); s.src = ROOT + 'assets/i18n/' + l + '.js'; s.onload = cb; s.onerror = cb; document.head.appendChild(s);
    if (FONTS[l] && !FILE) { var f = document.createElement('link'); f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=' + FONTS[l] + ':wght@400;600&display=swap'; document.head.appendChild(f); }
  }
  function applyLang() {
    document.documentElement.lang = lang;
    [].forEach.call(document.querySelectorAll('[data-i18n]'), function (el) {
      if (el.dataset.en == null) el.dataset.en = el.textContent;
      el.textContent = lang === 'en' ? el.dataset.en : t(el.getAttribute('data-i18n'));
    });
    [].forEach.call(document.querySelectorAll('[data-i18n-ph]'), function (el) {
      if (el.dataset.enPh == null) el.dataset.enPh = el.getAttribute('placeholder') || '';
      el.setAttribute('placeholder', lang === 'en' ? el.dataset.enPh : t(el.getAttribute('data-i18n-ph')));
    });
    [].forEach.call(document.querySelectorAll('[data-i18n-title]'), function (el) {
      if (el.dataset.enTitle == null) el.dataset.enTitle = el.getAttribute('title') || '';
      el.setAttribute('title', lang === 'en' ? el.dataset.enTitle : t(el.getAttribute('data-i18n-title')));
    });
    [].forEach.call(document.querySelectorAll('[data-sum]'), function (el) {
      if (el.dataset.en == null) el.dataset.en = el.textContent;
      el.textContent = lang === 'en' ? el.dataset.en : (sum(el.getAttribute('data-sum')) || el.dataset.en);
    });
    var note = document.getElementById('i18nNote'); if (note) { note.hidden = lang === 'en'; note.textContent = lang === 'en' ? '' : t('translation_note'); }
    var sel = document.getElementById('langSel'); if (sel) sel.value = lang;
    tabs();
  }
  function setLang(l, silent) {
    if (!LANGS[l]) l = 'en';
    lang = l;
    try { localStorage.setItem('lce-lang', l); } catch (e) {}
    loadPack(l, function () { applyLang(); if (!silent) document.dispatchEvent(new CustomEvent('lce:lang', { detail: l })); });
  }

  /* ── sliding tab underline ── */
  function tabs() {
    [].forEach.call(document.querySelectorAll('.tabs'), function (bar) {
      var ind = bar.querySelector('.tab-ind');
      if (!ind) { ind = document.createElement('span'); ind.className = 'tab-ind'; bar.appendChild(ind); }
      var a = bar.querySelector('.tab.active'); if (!a) return;
      ind.style.width = a.offsetWidth + 'px'; ind.style.transform = 'translateX(' + a.offsetLeft + 'px)';
    });
  }

  /* ── scroll reveal ── */
  function reveal(root) {
    var els = [].slice.call((root || document).querySelectorAll('.card:not(.in), .feature:not(.in), .before-after:not(.in)'));
    if (REDUCED || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (ents) { ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }); }, { rootMargin: '0px 0px -5% 0px' });
    els.forEach(function (e) { e.classList.add('reveal'); io.observe(e); });
  }

  /* ── typing hero ── */
  function hero() {
    var box = document.getElementById('heroTerm'); if (!box) return;
    var demos; try { demos = JSON.parse(box.getAttribute('data-demos')); } catch (e) { return; }
    var line = box.querySelector('.hero-cmd'), badge = box.querySelector('.hero-badge'), note = box.querySelector('.hero-note');
    var i = 0;
    function show(d) { line.textContent = d.cmd; badge.className = 'hero-badge risk-badge risk-' + d.risk; badge.textContent = t('risk_' + d.risk); note.textContent = d.note; badge.classList.add('pop'); }
    if (REDUCED) { show(demos[0]); return; }
    function run() {
      var d = demos[i % demos.length], n = 0;
      badge.className = 'hero-badge risk-badge ghost'; badge.textContent = '…'; note.textContent = '';
      (function type() {
        line.textContent = d.cmd.slice(0, ++n);
        if (n < d.cmd.length) return setTimeout(type, 28);
        setTimeout(function () { show(d); setTimeout(function () { i++; run(); }, 3200); }, 250);
      })();
    }
    run();
  }

  /* ── command palette ── */
  var index = null, pal, palInput, palList, sel = 0, items = [];
  var PAGES = [['errors/', 'nav_errors'], ['compare/', 'nav_compare'], ['guides/', 'nav_guides'], ['play/', 'nav_play'], ['cheatsheet/', 'nav_cheat'], ['guard/', 'nav_guard'], ['cmd/', 'nav_explain']];
  function loadIndex(cb) {
    if (window.LCE_INDEX) { index = window.LCE_INDEX; return cb(); }
    var s = document.createElement('script'); s.src = ROOT + 'assets/search-index.js'; s.onload = function () { index = window.LCE_INDEX || []; cb(); }; s.onerror = function () { index = []; cb(); }; document.head.appendChild(s);
  }
  function score(q, name, text) {
    q = q.toLowerCase(); var n = name.toLowerCase();
    if (n === q) return 1000; if (n.indexOf(q) === 0) return 800 - n.length; if (n.indexOf(q) > -1) return 500 - n.length;
    var j = 0; for (var k = 0; k < n.length && j < q.length; k++) if (n[k] === q[j]) j++;
    if (j === q.length) return 300 - n.length;
    if (text.toLowerCase().indexOf(q) > -1) return 100;
    return 0;
  }
  function render() {
    palList.innerHTML = items.map(function (it, i) {
      return '<li role="option" class="' + (i === sel ? 'sel' : '') + '" data-i="' + i + '"><span class="pal-name">' + esc(it.name) + '</span>' + (it.risk ? '<span class="pal-risk risk-' + it.risk + '">' + esc(t('risk_' + it.risk)) + '</span>' : '') + '<span class="pal-sum">' + esc(it.sum) + '</span></li>';
    }).join('') || '<li class="pal-empty">—</li>';
    var s = palList.querySelector('.sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
  }
  function query() {
    var q = palInput.value.trim(); items = [];
    if (q && /\s/.test(q)) items.push({ name: '▶ ' + q, sum: t('tab_explain'), go: href('') + (FILE ? '' : '') + '?cmd=' + encodeURIComponent(q), risk: '' });
    if (!q) {
      PAGES.forEach(function (p) { items.push({ name: t(p[1]), sum: '', go: href(p[0]) }); });
    } else {
      PAGES.forEach(function (p) { if (t(p[1]).toLowerCase().indexOf(q.toLowerCase()) === 0) items.push({ name: t(p[1]), sum: '', go: href(p[0]) }); });
      var sc = [];
      (index || []).forEach(function (r) { var s = score(q.split(' ')[0], r[1], r[2]); if (s) sc.push([s, r]); });
      sc.sort(function (a, b) { return b[0] - a[0]; });
      sc.slice(0, 30).forEach(function (x) { var r = x[1]; items.push({ name: r[1], sum: sum(r[0], r[2]), risk: r[3], go: href('cmd/' + r[0] + '/') }); });
    }
    sel = 0; render();
  }
  function buildPalette() {
    pal = document.createElement('div'); pal.id = 'palette'; pal.hidden = true;
    pal.innerHTML = '<div class="pal-back"></div><div class="pal-box" role="dialog" aria-modal="true"><input id="palInput" type="text" autocomplete="off" spellcheck="false" aria-label="Search" /><ul id="palList" role="listbox"></ul><div class="pal-foot">↑↓ · Enter · Esc</div></div>';
    document.body.appendChild(pal);
    palInput = pal.querySelector('#palInput'); palList = pal.querySelector('#palList');
    palInput.addEventListener('input', query);
    palInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
      else if (e.key === 'Enter') { var it = items[sel]; if (it && it.go) location.href = it.go; }
      else if (e.key === 'Escape') closePal();
    });
    palList.addEventListener('click', function (e) { var li = e.target.closest('li[data-i]'); if (li) { var it = items[+li.dataset.i]; if (it && it.go) location.href = it.go; } });
    pal.querySelector('.pal-back').addEventListener('click', closePal);
  }
  var lastFocus = null;
  function openPal() { if (!pal) buildPalette(); lastFocus = document.activeElement; palInput.placeholder = t('nav_search'); pal.hidden = false; requestAnimationFrame(function () { pal.classList.add('open'); }); palInput.value = ''; palInput.focus(); loadIndex(query); query(); }
  function closePal() { if (!pal) return; pal.classList.remove('open'); pal.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  document.addEventListener('keydown', function (e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openPal(); }
    else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openPal(); }
  });

  /* ── copy tick ── */
  function copied(btn) { if (!btn) return; var o = btn.getAttribute('data-label') || btn.textContent; btn.setAttribute('data-label', o); btn.classList.add('copied'); btn.textContent = '✓ ' + t('btn_copied'); setTimeout(function () { btn.classList.remove('copied'); btn.textContent = o; }, 1300); }

  /* ── PWA: service worker + install ── */
  var deferred = null;
  function pwa() {
    if ('serviceWorker' in navigator && !FILE && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', function () { navigator.serviceWorker.register(ROOT + 'sw.js').then(function () { var o = document.getElementById('offlineState'); if (o) o.textContent = t('offline_ready'); }).catch(function () {}); });
    }
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; var b = document.getElementById('installBtn'); if (b) b.hidden = false; });
    window.addEventListener('appinstalled', function () { var b = document.getElementById('installBtn'); if (b) b.hidden = true; deferred = null; });
    var b = document.getElementById('installBtn');
    if (b) b.addEventListener('click', function () { if (deferred) { deferred.prompt(); deferred.userChoice.then(function () { deferred = null; b.hidden = true; }); } });
  }
  // "make everything available offline": cache every command page
  function cacheAll(btn) {
    if (!window.caches) return;
    loadIndex(function () {
      var urls = (index || []).map(function (r) { return ROOT + 'cmd/' + r[0] + '/'; });
      caches.open('lce-pages').then(function (c) {
        var done = 0; btn.disabled = true;
        (function next() {
          var batch = urls.slice(done, done + 25); if (!batch.length) { btn.textContent = '✓ ' + t('offline_ready'); return; }
          Promise.all(batch.map(function (u) { return c.add(u).catch(function () {}); })).then(function () { done += 25; btn.textContent = Math.min(done, urls.length) + ' / ' + urls.length; next(); });
        })();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var s = document.getElementById('langSel');
    if (s) { s.innerHTML = Object.keys(LANGS).map(function (k) { return '<option value="' + k + '">' + LANGS[k] + '</option>'; }).join(''); s.value = lang; s.addEventListener('change', function () { setLang(s.value); }); }
    var pb = document.getElementById('paletteBtn'); if (pb) pb.addEventListener('click', openPal);
    var oa = document.getElementById('offlineAll'); if (oa) oa.addEventListener('click', function () { cacheAll(oa); });
    [].forEach.call(document.querySelectorAll('[data-report]'), function (b) {
      b.addEventListener('click', function () {
        var txt = 'Linux Command Explainer — wrong or missing explanation\nPage: ' + location.href + '\nWhat is wrong:\nWhat it should say:\n';
        if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { copied(b); }, function () { copied(b); }); else copied(b);
      });
    });
    reveal(); hero(); pwa();
    if (lang !== 'en') setLang(lang); else applyLang();
    window.addEventListener('resize', tabs);
  });

  window.LCE_FX = { t: t, sum: sum, lang: function () { return lang; }, setLang: setLang, tabs: tabs, reveal: reveal, copied: copied, reduced: REDUCED, root: ROOT, href: href, loadPack: loadPack };
})();
