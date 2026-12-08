/* Service worker: offline-first for the explainer. Cache names are versioned by the build hash. */
const V = 'af0397d1';
const CORE = 'lce-core-' + V;
const PAGES = 'lce-pages'; // persistent: command pages the user cached or visited
const PRECACHE = ["./","index.html","assets/style.css?v=af0397d1","assets/data.js?v=af0397d1","assets/engine.js?v=af0397d1","assets/app.js?v=af0397d1","assets/fx.js?v=af0397d1","assets/play.js?v=af0397d1","assets/quiz.js?v=af0397d1","assets/search-index.js","manifest.webmanifest","assets/icons/favicon.svg","assets/icons/icon-192.png","errors/","compare/","guides/","play/","cheatsheet/","guard/","cmd/"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CORE).then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CORE && k !== PAGES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // fonts & counter: let the network handle (fails gracefully offline)
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); if (res.ok) caches.open(PAGES).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html') || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CORE).then((c) => c.put(req, copy)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
