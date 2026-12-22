// Guarda la app y sus datos para usarla sin cobertura.
const APP = 'marea-evolution-v05', TILES = 'teselas';
const CORE = ['./', 'index.html', 'style.css?v=055', 'app.js', 'manifest.webmanifest', 'logo.png', 'icon-192.png', 'icon-512.png', 'fondo.json', 'habitat.json', 'obs.json', 'pesca.json', 'puntos.json', 'data/meta.json', 'data/dem.bin', 'data/fetch.bin', 'data/tides.json', 'data/meteosix.json',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/d3-array.js', 'vendor/d3-contour.js', 'vendor/suncalc.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.pathname.endsWith('/privado.bin')) return; // cifrado: lo guarda la propia app
  if (u.origin === location.origin) {
    // la app: primero la red (para coger versiones nuevas), si no hay, la copia guardada
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(APP).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
  } else if (/ign\.es|arcgisonline|openstreetmap|openseamap/.test(u.host)) {
    // teselas: la copia guardada si existe; si no, la red y se guarda
    e.respondWith(caches.open(TILES).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; }))));
  } else if (/open-meteo|jsdelivr|rolanroman\.github\.io/.test(u.host)) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(APP).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
  }
});
