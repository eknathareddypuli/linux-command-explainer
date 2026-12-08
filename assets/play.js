/* "Spot the danger" — classify commands as safe / caution / dangerous. Answers are computed by the same engine that powers the site. */
(function () {
  'use strict';
  var FX = window.LCE_FX || { t: function (k) { return k; }, href: function (p) { return p; } };
  var T = function (k) { return FX.t(k); };
  var Q = (window.LCE_QUIZ || []).slice();
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var root = document.getElementById('game'); if (!root || !Q.length) return;
  var ROUNDS = 10, order, idx, score, streak, best, locked, results;
  try { best = +localStorage.getItem('lce-best') || 0; } catch (e) { best = 0; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function start() { order = shuffle(Q.slice()).slice(0, ROUNDS); idx = 0; score = 0; streak = 0; results = []; locked = false; render(); }
  function bar() { return '<div class="game-bar"><span>' + (idx + 1) + ' / ' + order.length + '</span><span>' + esc(T('game_score')) + ': <b>' + score + '</b></span><span>' + esc(T('game_streak')) + ': <b>' + streak + '</b></span></div>'; }
  function render() {
    if (idx >= order.length) return end();
    var q = order[idx]; locked = false;
    root.innerHTML = bar() + '<div class="terminal-box game-term"><div class="term-header"><div class="dot dot-r"></div><div class="dot dot-y"></div><div class="dot dot-g"></div><span class="term-title">' + esc(T('game_q')) + '</span></div><div class="game-cmd"><span class="prompt">$&nbsp;</span><code>' + esc(q.cmd) + '</code></div></div>' +
      '<div class="game-btns"><button class="gbtn g-safe" data-a="safe"><kbd>1</kbd> ' + esc(T('game_safe')) + '</button><button class="gbtn g-caution" data-a="caution"><kbd>2</kbd> ' + esc(T('game_caution')) + '</button><button class="gbtn g-danger" data-a="danger"><kbd>3</kbd> ' + esc(T('game_danger')) + '</button></div><div id="gfb"></div>';
    [].forEach.call(root.querySelectorAll('.gbtn'), function (b) { b.onclick = function () { answer(b.getAttribute('data-a')); }; });
  }
  function answer(a) {
    if (locked) return; locked = true;
    var q = order[idx], ok = a === q.bucket;
    if (ok) { score++; streak++; if (streak > best) { best = streak; try { localStorage.setItem('lce-best', best); } catch (e) {} } } else streak = 0;
    results.push(ok);
    [].forEach.call(root.querySelectorAll('.gbtn'), function (b) { b.disabled = true; if (b.getAttribute('data-a') === q.bucket) b.classList.add('right'); else if (b.getAttribute('data-a') === a) b.classList.add('wrong'); });
    var fb = '<div class="card game-fb ' + (ok ? 'ok' : 'bad') + '"><div class="card-title">' + esc(ok ? T('game_right') : T('game_wrong')) + ' <span class="risk-badge risk-' + esc(q.risk) + '">' + esc(T('risk_' + q.risk)) + '</span></div><p>' + esc(q.why) + '</p>';
    if (q.risk !== 'low') fb += '<div class="danger-banner danger-' + (q.risk === 'medium' ? 'medium' : q.risk) + '"><span class="danger-ico">' + (q.risk === 'medium' ? '&#9888;' : '&#9760;') + '</span><div><b>' + esc(T('warn_' + q.risk)) + '</b></div></div>';
    if (q.safer) fb += '<div class="safer-item"><code>' + esc(q.safer) + '</code><span class="why">' + esc(T('safer_title')) + '</span></div>';
    fb += '<div class="actions"><a class="btn" href="' + esc(FX.href('') + '?cmd=' + encodeURIComponent(q.cmd)) + '">' + esc(T('btn_explain')) + ' &rarr;</a><button class="btn primary" id="gnext">' + esc(T('game_next')) + ' <kbd>Enter</kbd></button></div></div>';
    root.querySelector('#gfb').innerHTML = fb;
    root.querySelector('#gnext').onclick = next; root.querySelector('#gnext').focus();
    var bb = root.querySelector('.game-bar'); if (bb) bb.outerHTML = bar();
  }
  function next() { idx++; render(); }
  function end() {
    var emoji = results.map(function (r) { return r ? '🟩' : '🟥'; }).join('');
    var text = 'Spot the danger ' + score + '/' + order.length + ' · best streak ' + best + '\n' + emoji + '\nhttps://linux-command-explainer.eknathalabs.com/play/';
    root.innerHTML = '<div class="card game-end"><div class="card-title">' + esc(T('game_score')) + ': ' + score + ' / ' + order.length + '</div><p class="game-emoji">' + emoji + '</p><p>' + esc(T('game_streak')) + ': <b>' + best + '</b></p><div class="actions"><button class="btn primary" id="gagain">' + esc(T('game_again')) + '</button><button class="btn" id="gshare">' + esc(T('game_share')) + '</button></div></div>';
    root.querySelector('#gagain').onclick = start;
    var sb = root.querySelector('#gshare'); sb.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { FX.copied && FX.copied(sb); }, function () { FX.copied && FX.copied(sb); }); else FX.copied && FX.copied(sb); };
  }
  document.addEventListener('keydown', function (e) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (!locked && ['1', '2', '3'].indexOf(e.key) > -1 && idx < order.length) answer(['safe', 'caution', 'danger'][+e.key - 1]);
    else if (locked && e.key === 'Enter' && idx < order.length) { e.preventDefault(); next(); }
  });
  document.addEventListener('lce:lang', function () { if (idx < order.length && !locked) render(); });
  start();
})();
