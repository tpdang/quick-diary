// Keeps the app on the phone so it opens with no signal. The saved copy shows at once; a fresh one is fetched behind it.
// Bump VERSION with every change to the page. The big files that hardly ever change (the map's code, outlines, town names) are kept apart in BIG
// and only fetched again when that name changes. The map's squares are in 'qdmap-1' (map.js looks after them).
const VERSION = 'qd-25', BIG = 'qdlib-1';
const FILES = ['./', 'index.html', 'core.js', 'story.js', 'map.js', 'mapstyle.js', 'map.css', 'manifest.webmanifest', 'icon5-180.png', 'icon5-512.png'];
const LARGE = ['places.txt', 'lib/maplibre-gl.mjs', 'lib/maplibre-gl-worker.mjs', 'geo/ocean.json', 'geo/borders.json', 'geo/airports.txt'], large = p => /\/(places\.txt|lib\/[^/]+|geo\/[^/]+)$/.test(p);
const later = ms => new Promise(r => setTimeout(r, ms));
/** The big ones that aren't here yet, one by one: a weak signal only means the rest come another time. */
async function big() { const c = await caches.open(BIG); for (const f of LARGE) if (!await c.match(f)) { const r = await fetch(new Request(f, { cache: 'no-cache' })); if (r.ok) await c.put(f, r); } }
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => Promise.race([big().catch(() => {}), later(6000)])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => (x.startsWith('qd-') && x !== VERSION) || (x.startsWith('qdlib-') && x !== BIG)).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'big') e.waitUntil(big().catch(() => {})); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (large(u.pathname)) return e.respondWith(caches.open(BIG).then(async c => { const had = await c.match(e.request, { ignoreSearch: true }); if (had) return had; const r = await fetch(e.request); if (r.ok) e.waitUntil(c.put(e.request, r.clone()).catch(() => {})); return r; }));
  e.respondWith(caches.open(VERSION).then(async c => {
    const saved = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return net; e.waitUntil(net.catch(() => {})); return saved;
  }));
});
