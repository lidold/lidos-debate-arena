// Network first, so a new release shows at once; the saved copy keeps the arena open without Wi-Fi.
const CACHE = 'lidos-debate-arena-v3';
const FILES = ['./', 'index.html', 'student.html', 'css/app.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'vendor/exceljs.min.js',
  ...['app', 'store', 'scoring', 'draw', 'timer', 'excel', 'rules', 'share', 'student', 'ui', 'views/admin', 'views/present'].map((f) => `js/${f}.js`)];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('lidos-debate-arena-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? Response.error())));
});
