// Guarda la app y sus datos para usarla sin cobertura.
const APP = 'marea-nautica-v1', TILES = 'teselas';
const CORE = ['./', 'index.html', 'style.css?v=101', 'motor.js', 'app.js', 'config.json', 'lugares.json', 'agua.json', 'abrigo.json', 'manifest.webmanifest', 'logo.png', 'icon-192.png', 'icon-512.png', 'fondo.json', 'habitat.json', 'obs.json', 'pesca.json', 'esfuerzo.json', 'puntos.json', 'foto.json', 'data/meta.json', 'data/dem.bin', 'data/fetch.bin', 'data/tides.json', 'data/meteosix.json', ...(location.hostname.endsWith('.pages.dev') ? ['https://rolanroman.github.io/marea-evolution/data/tides.json', 'https://rolanroman.github.io/marea-evolution/data/meteosix.json'] : location.pathname.includes('/nautica/') ? ['../data/tides.json', '../data/meteosix.json'] : []),
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/d3-array.js', 'vendor/d3-contour.js', 'vendor/suncalc.js',
  'guia/captura.webp', 'guia/descarga.webp', 'guia/especies.webp', 'guia/gps.webp', 'guia/ideal.webp', 'guia/perfil.webp', 'guia/prohibido.webp', 'guia/prohibido_cana.webp', 'guia/punto.webp', 'guia/rango.webp', 'guia/semana_cana.webp', 'guia/semana_sub.webp', 'guia/veriles.webp'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
let lento = 0; // última vez que la red no respondió a tiempo al abrir la app
const guarda = (e, r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(APP).then(x => x.put(e.request, c)).catch(() => {})); } return r; };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.pathname.endsWith('/privado.bin')) return; // cifrado: lo guarda la propia app
  if (u.origin === location.origin && /\/(api|panel)\//.test(u.pathname)) return; // avisos y panel: siempre de la red
  if (e.request.cache === 'no-store') return; // descarga por zonas: la guarda la propia app, para no tenerla dos veces
  const copia = () => caches.match(e.request, { ignoreVary: true }), red = () => fetch(e.request).then(r => guarda(e, r));
  if (u.origin === location.origin) {
    // la app: primero la red (para coger versiones nuevas); si no hay, la copia guardada
    if (e.request.mode === 'navigate') e.respondWith((async () => {
      const hit = await copia(); if (!hit) return red();
      let h; const r = await Promise.race([red().catch(() => null), new Promise(ok => { h = setTimeout(ok, 5000); })]); clearTimeout(h);
      if (r) return r;
      lento = Date.now(); return hit; // sin red o con muy mala señal: durante medio minuto manda la copia entera, sin mezclar versiones
    })());
    else e.respondWith((async () => (Date.now() - lento < 30000 && await copia()) || red().catch(async er => { const h = await copia(); if (h) return h; throw er; }))());
  } else if (/ign\.es|openseamap/.test(u.host)) {
    // teselas: la copia guardada (la de la descarga por zonas o la de haberla visto); si no, la red y se guarda
    e.respondWith(copia().then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(TILES).then(x => x.put(e.request, c)).catch(() => {})); } return r; })));
  } else if (/open-meteo|jsdelivr|rolanroman\.github\.io/.test(u.host)) {
    e.respondWith(red().catch(async er => { const h = await copia(); if (h) return h; throw er; }));
  }
});
