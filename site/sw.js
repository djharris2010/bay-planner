/* Bay Planner offline support.
 * Page and data (index.html, config.json, data/*.json): network first, cached copy when offline.
 * Versioned app files (js, css, vendor, icons): cache first. Map tiles are not handled here. */
const VERSION = 'dev'; // replaced with the commit at deploy
const SHELL = 'bp-shell-' + VERSION, DATA = 'bp-data';
const PRECACHE = ['./', 'index.html', 'config.json', 'manifest.webmanifest', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  // Drop the first version's tile cache before precaching: it could fill the storage quota, which made this
  // install fail and left the old worker (the one that broke chart tiles) in charge.
  e.waitUntil(caches.delete('bp-tiles')
    .then(() => caches.open(SHELL)).then((c) => c.addAll(PRECACHE)).catch(() => {})
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('bp-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-store' }));
    if (res.ok) { try { await cache.put(req, res.clone()); } catch { /* storage full */ } }
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { try { await cache.put(req, res.clone()); } catch { /* storage full: still serve the file */ } }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only this site's own files go through the worker. Map tiles from other hosts are left to the browser:
  // caching them here (opaque responses) filled the storage quota and blanked every map layer (Dec 5).
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate' || /\.(json|html)$/.test(url.pathname) || url.pathname.endsWith('/')) e.respondWith(networkFirst(req, DATA));
  else e.respondWith(cacheFirst(req, SHELL));
});

// Clear the old tile cache from the first offline version.
self.addEventListener('activate', (e) => { e.waitUntil(caches.delete('bp-tiles')); });
