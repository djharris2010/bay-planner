/* Bay Planner offline support.
 * Page and data (index.html, config.json, data/*.json): network first, cached copy when offline.
 * Versioned app files (js, css, vendor, icons): cache first. Map tiles: cache first, capped at 600 tiles. */
const VERSION = 'dev'; // replaced with the commit at deploy
const SHELL = 'bp-shell-' + VERSION, DATA = 'bp-data', TILES = 'bp-tiles', MAX_TILES = 600;
const PRECACHE = ['./', 'index.html', 'config.json', 'manifest.webmanifest', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('bp-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
async function cacheFirst(req, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    await cache.put(req, res.clone());
    if (max) cache.keys().then((keys) => { if (keys.length > max) keys.slice(0, keys.length - max).forEach((k) => cache.delete(k)); });
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate' || /\.(json|html)$/.test(url.pathname) || url.pathname.endsWith('/')) e.respondWith(networkFirst(req, DATA));
    else e.respondWith(cacheFirst(req, SHELL));
    return;
  }
  // Esri imagery is not stored offline (display-only license); NOAA chart and USGS tiles are public domain.
  if (/static-map-tiles-api\.arcgis\.com/.test(url.host)) return;
  if (/charttools|nationalmap/.test(url.href)) e.respondWith(cacheFirst(req, TILES, MAX_TILES));
});
