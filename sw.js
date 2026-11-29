const CACHE = 'ignf-v3';
const ASSETS = ['./', 'index.html', 'styles.css', 'src/app.js', 'src/parser.js', 'src/i18n.js', 'src/store.js', 'src/analysis.js',
  'src/ui/dom.js', 'src/ui/lists.js', 'src/ui/fast.js', 'src/ui/changes.js', 'src/ui/stats.js',
  'vendor/jszip.min.js', 'fonts/bricolage.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first (fresh after deploys), cache as offline fallback. Only good responses are cached.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
