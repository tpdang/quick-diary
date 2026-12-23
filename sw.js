// Keeps the app on the phone so it opens with no signal. The saved copy shows at once; a fresh one is fetched behind it.
// Bump VERSION with every change to the page. (places.txt is big and rarely changes: it's only fetched once per version.)
const VERSION = 'qd-12';
const FILES = ['./', 'index.html', 'core.js', 'places.txt', 'manifest.webmanifest', 'icon5-180.png', 'icon5-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('qd-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSION).then(async c => {
    const saved = await c.match(e.request, { ignoreSearch: true }); if (saved && /places\.txt$/.test(u.pathname)) return saved;
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return net; e.waitUntil(net.catch(() => {})); return saved;
  }));
});
