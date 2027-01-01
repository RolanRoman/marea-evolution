'use strict';
(async () => {
/* ============================== utilidades ============================== */
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const nf = (v, d = 1) => v == null || isNaN(v) ? '–' : (+v).toFixed(d).replace('.', ',');
const nf0 = v => v == null || isNaN(v) ? '–' : String(Math.round(v));
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (t, ms = 2000) => { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => e.style.display = 'none', ms); };
// Publicada en /nautica/, junto a la app de pesca: sin servidor propio, y con las mareas y la previsión que la principal renueva cada día.
// Todo lo que se guarda en el móvil lleva otro nombre («nautica.…», «nfoto-…»), porque las dos comparten dirección web y no deben mezclarse.
// Con acceso restringido (pages.dev) esos dos datos llegan de la web principal.
const PDEV = location.hostname.endsWith('.pages.dev'), DEMO = PDEV || location.pathname.includes('/nautica/'), vivo = n => DEMO && /(tides|meteosix)\.json$/.test(n) ? (PDEV ? 'https://rolanroman.github.io/marea-evolution/' : '../') + n : n;
const VIEJA = !PDEV && location.pathname.includes('/nautica/'); // misma dirección que la app anterior (Marea Evolution, retirada el 1-1-2027): sus marcas siguen en el móvil
if (DEMO) document.documentElement.classList.add('sinsrv');
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const card = d => d == null || isNaN(d) ? '–' : CARD[Math.round(d / 22.5) % 16];
const lerpC = (stops, v) => { if (v <= stops[0][0]) return stops[0][1]; for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) { const [a, ca] = stops[i - 1], [b, cb] = stops[i], t = (v - a) / (b - a); return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]; } return stops[stops.length - 1][1]; };
const scoreColor = s => s >= 70 ? '#3DBE7A' : s >= 45 ? '#F2B33D' : '#E25B4B';
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

/* ============================== ajustes ============================== */
const S = Object.assign({ mode: 'depth', step: 0, hl: 0, limit: 0, rmin: 8, rmax: 13, ex: 8, opa: 90, base: 'pnoa', orto: true, hd: true, ban: true, curves: true, cotas: true, places: true, tideCorr: true, acc: false, ideal: false, sea: false, wind: false, hs: true, strip: false, cross: false, unit: 'kn', legal: true, d3: true, zone: 0, port: '3', fish: 'sub', drop: false, dropMin: 4, fondo: false, habitat: false, praderas: false, obs: false, pecios: false, vertidos: false, vaiv: false, lugares: false, nivel: 1, notif: false, usoOk: false, resOk: false, per: {} }, store.get('nautica.ajustes4', store.get('nautica.ajustes', {})));
if (!store.get('nautica.ajustes4', null)) Object.assign(S, { base: 'pnoa', orto: true, limit: 0, wind: false, opa: 90 });
const save = () => store.set('nautica.ajustes4', S);
if (S.base === 'esri' || S.base === 'osm') S.base = S.base === 'osm' ? 'ign' : 'pnoa'; // mapas sustituidos por otros con licencia que permite uso comercial
/* actividades, límites, normas y umbrales: se cambian desde el panel (config.json), sin tocar la app */
let CF; try { const q = await fetch('config.json'); if (!q.ok) throw 0; CF = await q.json(); if (!CF.actividades) throw 0; } catch (e) {
  CF = { niveles: ['Iniciación', 'Medio', 'Experto'], temporal: [['Mar y viento fuertes', 22, 3], ['Temporal', 34, 5]], normas: [], pescarec: { especies: ['Lubina', 'Abadejo'], horas: 24 }, actividades: {
    sub: { n: 'Pesca submarina', on: true, pesca: true, prof: [2, 25], lim: [{ viento: 10, racha: 16, ola: 0.8 }, { viento: 14, racha: 21, ola: 1.3 }, { viento: 18, racha: 26, ola: 1.8 }] },
    cana: { n: 'Pesca deportiva', on: true, pesca: true, prof: [2, 60], lim: [{ viento: 12, racha: 18, ola: 1 }, { viento: 17, racha: 25, ola: 1.5 }, { viento: 22, racha: 30, ola: 2 }] } } };
}
const ACTOS = Object.keys(CF.actividades).filter(k => CF.actividades[k].on);
if (!ACTOS.includes(S.fish)) S.fish = ACTOS[0]; if (![0, 1, 2].includes(S.nivel)) S.nivel = 1;
/* zonas: cada una tiene su carpeta de datos (dir), caja [O, E, S, N], puertos de marea y puntos de previsión (el cuarto de mar es el de fuera de la ría).
   Los datos de las nuevas se generan con zona.py y capas_*.py <zona>. Las marcas y capturas son comunes a todas */
const AREAS = {
  rias: { n: 'Vigo, Pontevedra y Baiona', dir: '', caja: [-9.02, -8.60, 41.84, 42.46], puertos: [['3', 'Vigo'], ['15', 'Marín'], ['13', 'Pontevedra'], ['10', 'A Guarda']], v: [[42.00, 42.15, 42.30, 42.44], [-8.98, -8.84, -8.70]], m: [[42.24, -8.80], [42.37, -8.80], [42.12, -8.87], [42.20, -9.00]], pn: 'Cíes, Ons y Sálvora' },
  arousa: { n: 'Arousa', dir: 'zonas/arousa/', caja: [-9.15, -8.70, 42.40, 42.70], puertos: [['4', 'Vilagarcía'], ['11', 'Ribeira']], v: [[42.43, 42.52, 42.61], [-9.08, -8.95, -8.84]], m: [[42.55, -8.90], [42.48, -8.93], [42.60, -8.86], [42.47, -9.10]], pn: 'Sálvora, Cortegada y Ons' },
  muros: { n: 'Muros, Noia y Carnota', dir: 'zonas/muros/', caja: [-9.28, -8.86, 42.66, 42.92], puertos: [['12', 'Muros'], ['7', 'Corcubión']], v: [[42.70, 42.78, 42.86], [-9.20, -9.06, -8.94]], m: [[42.76, -9.00], [42.74, -9.08], [42.79, -8.94], [42.78, -9.22]], res: 'Os Miñarzos' },
  morte: { n: 'Fisterra, Corcubión y Muxía', dir: 'zonas/morte/', caja: [-9.36, -9.02, 42.84, 43.24], puertos: [['7', 'Corcubión'], ['8', 'Camariñas']], v: [[42.90, 43.04, 43.18], [-9.32, -9.20, -9.08]], m: [[42.92, -9.18], [43.11, -9.20], [42.98, -9.32], [43.10, -9.32]] },
  laxe: { n: 'Laxe, Corme y Malpica', dir: 'zonas/laxe/', caja: [-9.22, -8.52, 43.14, 43.42], puertos: [['9', 'Corme'], ['1', 'A Coruña']], v: [[43.20, 43.28, 43.36], [-9.12, -8.92, -8.66]], m: [[43.24, -8.98], [43.34, -8.80], [43.33, -8.62], [43.38, -9.10]], nota: 'Malpica no tiene predicción propia de marea: usa Corme o A Coruña, el más cercano.' },
  coruna: { n: 'A Coruña, Ares y Ferrol', dir: 'zonas/coruna/', caja: [-8.56, -8.10, 43.28, 43.64], puertos: [['1', 'A Coruña'], ['14', 'Ferrol, puerto exterior'], ['16', 'Ferrol']], v: [[43.36, 43.47, 43.58], [-8.46, -8.32, -8.20]], m: [[43.38, -8.38], [43.41, -8.24], [43.46, -8.30], [43.50, -8.48]] },
  ortegal: { n: 'Cedeira, Ortegal y Viveiro', dir: 'zonas/ortegal/', caja: [-8.24, -7.53, 43.54, 43.83], puertos: [['14', 'Ferrol, puerto exterior'], ['6', 'Foz']], v: [[43.62, 43.70, 43.79], [-8.12, -7.88, -7.62]], m: [[43.66, -8.08], [43.72, -7.85], [43.73, -7.62], [43.80, -8.05]], res: 'Ría de Cedeira', nota: 'Cedeira, Cariño y Viveiro no tienen predicción propia de marea: usa Ferrol para el oeste y Foz para el este.' },
  marina: { n: 'A Mariña y Ribadeo', dir: 'zonas/marina/', caja: [-7.62, -6.98, 43.50, 43.78], puertos: [['6', 'Foz']], v: [[43.55, 43.64, 43.72], [-7.50, -7.30, -7.06]], m: [[43.58, -7.24], [43.55, -7.03], [43.70, -7.46], [43.68, -7.15]], nota: 'Burela y Ribadeo no tienen predicción propia de marea: se usa la de Foz.' }
};
const ptsV = a => a.v[0].flatMap(la => a.v[1].map(lo => [la, lo]));
const ZONES = [['Ría de Vigo', -8.77, 42.235, 11.4], ['Cíes y boca de la ría', -8.88, 42.225, 12.6], ['Baiona y Silleiro', -8.86, 42.12, 12.4], ['Aldán, Bueu y Ons', -8.84, 42.31, 11.8], ['Ría de Pontevedra', -8.78, 42.37, 11.6], ['Interior: Rande y San Simón', -8.66, 42.29, 12.6], ['Oia y A Guarda', -8.88, 41.96, 11.6], ['Ría de Arousa', -8.92, 42.54, 11.2, 'arousa'], ['Illa de Arousa y Cambados', -8.86, 42.54, 12.4, 'arousa'], ['O Grove y A Lanzada', -8.90, 42.47, 12.4, 'arousa'], ['Sálvora y Aguiño', -9.00, 42.50, 12.6, 'arousa'], ['Corrubedo', -9.07, 42.57, 12.4, 'arousa'], ['Interior: Rianxo y Vilagarcía', -8.82, 42.62, 12.4, 'arousa'],
  ['Ría de Muros y Noia', -8.99, 42.765, 11.8, 'muros'], ['Carnota y Os Miñarzos', -9.13, 42.82, 12.2, 'muros'], ['Fisterra y Corcubión', -9.22, 42.92, 12.2, 'morte'], ['Touriñán y Nemiña', -9.28, 43.03, 12.4, 'morte'], ['Muxía, Camariñas y Vilán', -9.21, 43.13, 12.2, 'morte'], ['Laxe, Corme y Camelle', -9.02, 43.24, 11.8, 'laxe'], ['Malpica y Sisargas', -8.82, 43.34, 12.4, 'laxe'], ['Razo, Baldaio y Caión', -8.68, 43.32, 12.4, 'laxe'], ['Ría de A Coruña', -8.38, 43.38, 12.4, 'coruna'], ['Ares, Betanzos y Sada', -8.25, 43.4, 12, 'coruna'], ['Ría de Ferrol y Prioriño', -8.29, 43.47, 12, 'coruna'], ['Cabo Prior y Doniños', -8.33, 43.54, 12, 'coruna'], ['Cedeira y Valdoviño', -8.09, 43.66, 12, 'ortegal'], ['Ortegal, Cariño y Ortigueira', -7.87, 43.74, 11.8, 'ortegal'], ['Estaca de Bares y O Barqueiro', -7.68, 43.76, 12.4, 'ortegal'], ['Ría de Viveiro', -7.6, 43.7, 12.4, 'ortegal'], ['San Cibrao y Burela', -7.42, 43.7, 12, 'marina'], ['Foz y Fazouro', -7.27, 43.59, 12.4, 'marina'], ['Ribadeo y As Catedrais', -7.08, 43.565, 12.2, 'marina']];
if (!ZONES[S.zone]) S.zone = 0;
const arDe = z => z[4] || 'rias', AR = arDe(ZONES[S.zone]), AREA = AREAS[AR], ZD = n => AREA.dir ? AREA.dir + n.split('/').pop() : n;
const areaDe = (lat, lon) => [AR, ...Object.keys(AREAS)].find(k => { const c = AREAS[k].caja; return lon >= c[0] && lon <= c[1] && lat >= c[2] && lat <= c[3]; });
S.ports = S.ports || { rias: S.port }; S.port = AREA.puertos.some(q => q[0] === S.ports[AR]) ? S.ports[AR] : AREA.puertos[0][0];
/* cambiar de zona recarga la app. Antes se bajan todos sus datos: así, si no hay cobertura, no se queda a medias */
async function irZona(i, donde) {
  const a = AREAS[arDe(ZONES[i])];
  if (rec) { toast('Para antes el recorrido que estás grabando', 4000); return false; }
  toast('Cargando ' + a.n + '…', 20000);
  try {
    const L = ['data/meta.json', 'data/dem.bin', 'data/fetch.bin', 'data/tides.json', 'data/meteosix.json', 'fondo.json', 'habitat.json', 'obs.json', 'pesca.json', 'esfuerzo.json', 'puntos.json'].map(n => vivo(a.dir ? a.dir + n.split('/').pop() : n));
    for (const r of await Promise.all(L.map(u => fetch(u)))) { if (!r.ok) throw new Error(r.status); await r.arrayBuffer(); }
  } catch (e) { toast('No se pudo cargar esa zona. La primera vez necesita conexión.', 5000); return false; }
  S.zone = i; save(); if (donde) store.set('nautica.ir', donde); location.reload(); return true;
}
/* modo de pesca: cada uno recuerda qué capas tenía encendidas */
const FISH = {
  sub: { ban: true, acc: false, ideal: false, drop: false, vaiv: false, lugares: false },
  cana: { ban: true, acc: false, ideal: false, drop: true, vaiv: false, lugares: false },
  otra: { ban: false, acc: false, ideal: false, drop: false, vaiv: false, lugares: true }
};
const isCana = () => S.fish === 'cana', isSub = () => S.fish === 'sub', isPesca = () => isCana() || isSub();
const ACT = (k = S.fish) => CF.actividades[k] || CF.actividades[ACTOS[0]], LIM = (k = S.fish, n = S.nivel) => ACT(k).lim[n];
const legalOn = () => isSub() && S.legal; // el calendario gallego solo limita la pesca submarina

/* ============================== datos ============================== */
let meta, E, W, H;
/* versión privada: el fondo detallado viaja cifrado (cifrar.py) y solo se abre con la contraseña.
   En el dispositivo se guarda la clave derivada, no exportable; nunca la contraseña. */
const PV = {
  url: 'privado.bin?v=b59d0e5697', on: false, fallo: '',
  db: (n = 'marea-privada-nautica') => new Promise((ok, no) => { const q = indexedDB.open(n, 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }),
  async kv(modo, f, n) { const d = await PV.db(n); try { return await new Promise((ok, no) => { const t = d.transaction('k', modo), q = f(t.objectStore('k')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } },
  async leer() {
    const k = await PV.kv('readonly', s => s.get('clave')); if (k || !VIEJA || store.get('nautica.pv', 0)) return k;
    store.set('nautica.pv', 1); // una sola vez: la contraseña que ya se había puesto en la app anterior
    try { const v = await PV.kv('readonly', s => s.get('clave'), 'marea-privada'); if (v) await PV.guardar(v); return v; } catch (e) { return k; }
  },
  guardar: k => PV.kv('readwrite', s => s.put(k, 'clave')),
  borrar: () => PV.kv('readwrite', s => s.delete('clave')),
  async archivo() { // primero la copia guardada: así abre sin cobertura
    const hit = 'caches' in window && await caches.match(PV.url).catch(() => null);
    if (hit) return hit.arrayBuffer();
    const r = await fetch(PV.url); if (!r.ok) throw new Error('descarga');
    if ('caches' in window) try {
      const c = await caches.open('marea-nautica-v1');
      for (const q of await c.keys()) if (q.url.includes('/privado.bin')) await c.delete(q);
      await c.put(PV.url, r.clone());
    } catch (e) { }
    return r.arrayBuffer();
  },
  async derivar(txt, buf) {
    const d = new DataView(buf), b = await crypto.subtle.importKey('raw', new TextEncoder().encode(txt.toLowerCase().replace(/[^a-z0-9]/g, '')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(buf, 4, 16), iterations: d.getUint32(32, true) }, b, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  },
  async abrir(k, buf) {
    const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 20, 12), additionalData: new Uint8Array(buf, 0, 36) }, k, new Uint8Array(buf, 36));
    const p = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const n = new DataView(p).getUint32(0, true), m = JSON.parse(new TextDecoder().decode(new Uint8Array(p, 4, n))), a = 4 + n, b = a + m.w * m.h * 2;
    return { meta: m, dem: p.slice(a, b), fetch: p.slice(b) };
  }
};
let priv = null;
let pvOtra = false; // hay contraseña guardada, pero esta zona no tiene fondo privado
try { const k = await PV.leer(); if (k && AR !== 'rias') pvOtra = true; else if (k) { PV.fallo = 'No se pudo cargar la versión privada: estás viendo la pública'; priv = await PV.abrir(k, await PV.archivo()); PV.on = true; PV.fallo = ''; } }
catch (e) { if (e && e.name === 'OperationError') { PV.fallo = 'La contraseña ha cambiado: estás viendo la versión pública'; PV.borrar().catch(() => { }); } }
try {
  meta = priv ? priv.meta : await (await fetch(ZD('data/meta.json'))).json();
  const buf = priv ? priv.dem : await (await fetch(ZD('data/dem.bin'))).arrayBuffer();
  const I16 = new Int16Array(buf); W = meta.w; H = meta.h; E = new Float32Array(W * H);
  for (let i = 0; i < E.length; i++) E[i] = I16[i] * meta.scale;
} catch (e) { if (AR !== 'rias') { S.zone = 0; save(); location.reload(); return; } $('readout').textContent = 'Faltan los datos: ejecuta python buceo.py'; $('readout').classList.remove('hidden'); splashOff(); return; }
const datos = async (n, o) => {
  if (meta.remoto) try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), q = await fetch(meta.remoto + ZD('data/' + n), { ...o, signal: c.signal }); if (q.ok) { const j = await q.json(); clearTimeout(t); return j; } } catch (e) { }
  return (await fetch(vivo(ZD('data/' + n)), o)).json();
};
let TIDES = {}; try { TIDES = await datos('tides.json'); } catch (e) { }
let MSX = null;
try { MSX = await datos('meteosix.json'); if (!MSX.points || !MSX.points.length) MSX = null; else MSX.points.forEach(p => p.ix = new Map(p.t.map((s, i) => [s, i]))); } catch (e) { MSX = null; }
let FE = null;
try { const fb = new Uint8Array(priv ? priv.fetch : await (await fetch(ZD('data/fetch.bin'))).arrayBuffer()); FE = { ...meta.fetch, A: fb }; } catch (e) { }

/* tipo de fondo, pecios y vertidos (EMODnet). Se generan con capas_emodnet.py */
let FOND = null, PTS = { pecios: [], vertidos: [] };
try { const f = await (await fetch(ZD('fondo.json'))).json(), A = new Uint8Array(f.w * f.h); let i = 0; for (let k = 0; k < f.r.length; k += 2) { A.fill(f.r[k], i, i + f.r[k + 1]); i += f.r[k + 1]; } FOND = { w: f.w, h: f.h, A }; } catch (e) { }
try { PTS = await (await fetch(ZD('puntos.json'))).json(); } catch (e) { }
const FONDOS = [null, ['#8E6BB8', 'Fango'], ['#F4DC7A', 'Arena'], ['#F08A3C', 'Grava o arena gruesa'], ['#4FB58A', 'Mezcla'], ['#C8402F', 'Roca']];
/* hábitats, praderas y observaciones de especies. Se generan con capas_habitat.py; praderas y registros CC BY-NC solo van en la versión privada */
let HAB = null, OBS = { sp: [], o: [] };
try { const f = await (await fetch(ZD('habitat.json'))).json(), A = new Uint8Array(f.w * f.h); let i = 0; for (let k = 0; k < f.r.length; k += 2) { A.fill(f.r[k], i, i + f.r[k + 1]); i += f.r[k + 1]; } HAB = { w: f.w, h: f.h, A, est: f.est }; } catch (e) { }
try { OBS = await (await fetch(ZD('obs.json'))).json(); if (meta.obs) OBS.o = OBS.o.concat(meta.obs); } catch (e) { }
const PRAD = meta.praderas || null;
const HABS = [null, ['#C8402F', 'Roca con luz: puede tener algas'], ['#7A4A3A', 'Roca profunda'], ['#F4DC7A', 'Arena'], ['#F08A3C', 'Grava o arena gruesa'], ['#4F9FB5', 'Mezcla'], ['#8E6BB8', 'Fango'], ['#39D353', 'Pradera de zostera'], ['#F7A8C4', 'Maërl (algas calcáreas)'], ['#1F8A4C', 'Roca con laminarias']];
const habRaw = (x, y) => HAB ? HAB.A[Math.floor((y + 0.5) / H * HAB.h) * HAB.w + Math.floor((x + 0.5) / W * HAB.w)] : 0;
const habEn = (x, y) => habRaw(x, y) % 10; // +10: cartografía del Parque Nacional
const enAnillo = (r, x, y) => { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) d = !d; return d; };
const praderaEn = (x, y) => PRAD && PRAD.features.find(f => f.geometry.coordinates.some(p => enAnillo(p[0], x, y) && !p.slice(1).some(r => enAnillo(r, x, y))));
/* Idoneidad de cada punto para cada especie: estimación propia, no un porcentaje. Preferencia (0 a 1) por tipo de fondo (códigos de HABS),
   profundidad en metros [desde, óptima desde, óptima hasta, límite], exposición al mar abierto (1 la busca, -1 la evita) y lo común que es.
   Fuentes: Atlas da frota de baixura (Xunta), censos submarinos de Pita y Freire 2016, Guerra et al. 2014 y 2015 (pulpo en Cíes), FishBase y SeaLifeBase */
const ESP = [
  ['Maragota', { 1: 1, 9: 1, 2: 0.6, 5: 0.15 }, [0, 2, 20, 45], 0, 1], ['Abadejo', { 1: 0.9, 9: 1, 2: 0.8 }, [1, 4, 20, 90], 1, 0.95], ['Sargo', { 1: 1, 9: 0.8, 2: 0.4, 3: 0.15 }, [0, 1, 20, 50], 1, 0.85],
  ['Lubina', { 1: 1, 9: 0.9, 3: 0.6, 4: 0.4, 5: 0.4, 7: 0.5, 2: 0.3, 6: 0.25 }, [0, 0.5, 20, 80], 1, 0.8], ['Mojarra', { 1: 1, 9: 0.7, 2: 0.6, 3: 0.35, 4: 0.3, 7: 0.4 }, [0, 2, 30, 60], 0, 0.85], ['Porredana', { 1: 1, 9: 0.9, 7: 0.7, 2: 0.3 }, [0, 1, 15, 30], -1, 0.9],
  ['Chopa', { 2: 1, 1: 1, 9: 0.8, 7: 0.5, 3: 0.3, 4: 0.3 }, [2, 5, 40, 150], 0, 0.85], ['Congrio', { 2: 1, 1: 1, 9: 0.7, 5: 0.3, 4: 0.2, 3: 0.1 }, [0, 3, 40, 200], 0, 0.85], ['Faneca', { 2: 1, 1: 0.8, 9: 0.6, 5: 0.6, 4: 0.6, 3: 0.6, 6: 0.4 }, [3, 10, 100, 200], 0, 0.9],
  ['Cabrilla', { 2: 1, 1: 0.9, 9: 0.7, 4: 0.4, 5: 0.4, 7: 0.4 }, [3, 8, 60, 200], 0, 0.8], ['Pez ballesta', { 1: 1, 2: 0.9, 9: 0.7 }, [0, 3, 30, 55], 0, 0.7], ['Salmonete', { 4: 0.9, 5: 0.9, 3: 0.8, 8: 0.6, 6: 0.5, 2: 0.5, 1: 0.4 }, [2, 5, 20, 100], 0, 0.85],
  ['Dorada', { 3: 0.8, 7: 0.8, 5: 0.6, 4: 0.5, 1: 0.4, 6: 0.4 }, [0, 1, 20, 40], -1, 0.7], ['Lenguado', { 3: 1, 6: 0.9, 5: 0.6, 7: 0.5, 4: 0.4 }, [0, 2, 70, 100], 0, 0.8], ['Rodaballo', { 3: 1, 4: 0.9, 5: 0.7, 1: 0.1 }, [0, 5, 60, 90], 0, 0.6], ['Rémol', { 3: 1, 5: 0.6, 4: 0.5 }, [0, 3, 40, 60], 0, 0.6],
  ['Pulpo', { 1: 1, 2: 0.8, 9: 0.8, 4: 0.6, 5: 0.6, 3: 0.5, 8: 0.5, 6: 0.2 }, [0, 2, 30, 120], 0, 1], ['Sepia', { 3: 1, 7: 1, 5: 0.7, 6: 0.7, 4: 0.6, 8: 0.6, 1: 0.25 }, [0, 1, 20, 100], -1, 0.95], ['Centolla', { 9: 0.9, 1: 0.8, 3: 0.8, 2: 0.7, 4: 0.7, 5: 0.7, 8: 0.6, 7: 0.5 }, [0, 2, 30, 100], 0, 0.9], ['Nécora', { 1: 1, 9: 0.9, 5: 0.6, 2: 0.5, 4: 0.4, 3: 0.2 }, [0, 1, 20, 40], 0, 0.9]];
const esRoca = c => c === 1 || c === 2 || c === 9, NIV = [null, ['#F2D35B', 'Baja'], ['#F28C38', 'Media'], ['#C2185B', 'Alta']];
/* condiciones del punto: fondo, fondos a unos 60 m (por si la piedra está al lado), profundidad, exposición y relieve */
function sitio(x, y, pr, prof) {
  const k = y * W + x, d = prof ?? -E[k]; if (!(d > 0)) return null; const h = pr ? 7 : habEn(x, y); if (!h) return null;
  const n = Math.max(1, Math.round(60 / meta.res / 1.35)); let v = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = x + i * n, b = y + j * n; if ((i || j) && a >= 0 && b >= 0 && a < W && b < H && E[b * W + a] < 0) v |= 1 << habEn(a, b); }
  let ex = 0.5; if (FE) { const c = Math.min(FE.h - 1, Math.floor(y / FE.stride)) * FE.w + Math.min(FE.w - 1, Math.floor(x / FE.stride)); ex = 0; for (let q = 10; q <= 14; q++) ex = Math.max(ex, FE.A[q * FE.w * FE.h + c]); ex = Math.min(1, ex * FE.cellKm / 30); }
  return { d, h, v, ex, rel: SLOPE[k] >= 8 || Math.abs(BPI[k]) >= 2 };
}
function apto(e, s) {
  const [, f, [a, b, c, z], ab, com] = e; if (s.d < a || s.d > z) return 0;
  let p = f[s.h] || 0; for (let i = 1; i < 10; i++) if (s.v >> i & 1) p = Math.max(p, (f[i] || 0) * 0.7);
  const g = s.d < b ? 0.5 + 0.5 * (s.d - a) / (b - a) : s.d <= c ? 1 : 1 - 0.85 * (s.d - c) / (z - c);
  return Math.min(1, p * g * com * (ab > 0 ? 0.7 + 0.3 * s.ex : ab < 0 ? 1 - 0.3 * s.ex : 1) * (s.rel && (f[1] || 0) >= 0.8 ? 1.15 : 1));
}
const nivel = v => v >= 0.6 ? 3 : v >= 0.35 ? 2 : v >= 0.12 ? 1 : 0;
/* contraste del 23-12-2026 con 209 lugares con avistamientos: solo estas cinco aciertan claramente más que el azar. El resto no pasa de «Media» salvo que se haya visto cerca */
const CONTR = new Set(['Maragota', 'Mojarra', 'Porredana', 'Pulpo', 'Nécora']);
const nivE = (e, v) => Math.min(nivel(v), AR === 'rias' && CONTR.has(e[0]) ? 3 : 2);
function probHtml(s, ob) {
  const l = ESP.map(e => { const o = ob.find(q => OBS.sp[q.o[0]] === e[0] && q.d <= 300), v = apto(e, s); return { n: e[0], v, k: Math.min(3, nivE(e, v) + (o ? 1 : 0)), o }; }).filter(q => q.k).sort((a, b) => b.v - a.v);
  if (!l.length) return '';
  const pie = !esRoca(s.h) && [1, 2, 9].some(i => s.v >> i & 1), por = [`${HABS[s.h][1].split(':')[0].toLowerCase()} a ${nf0(s.d)} m`, pie && 'con piedra al lado', s.rel && 'relieve marcado', s.ex >= 0.7 ? 'zona abierta al mar' : s.ex < 0.25 ? 'zona resguardada' : ''].filter(Boolean).join(', ');
  return `<p><b>Por qué:</b> ${por}.</p>${[3, 2, 1].map(k => { const q = l.filter(o => o.k === k); return q.length ? `<p class="niv"><b><i style="background:${NIV[k][0]}"></i>${NIV[k][1]}:</b> ${q.map(o => o.n + (o.o ? '*' : '')).join(', ')}.</p>` : ''; }).join('')}<p><i>Estimación propia; cambia con la época. ${AR === 'rias' ? '«Alta» se reserva a las especies que coinciden con avistamientos reales (maragota, mojarra, porredana, pulpo y nécora) o a las vistas aquí cerca.' : 'En esta zona todavía no se ha contrastado con avistamientos: «Alta» solo sale si se ha visto aquí cerca.'}${l.some(o => o.o) ? ' * Vista a menos de 300 m.' : ''} No indica si está permitido capturarlas.</i></p>`;
}
/* esfuerzo de pesca dentro del Parque Nacional, cuadros de 500 m (Parada y Nieto 2024). Se genera con capas_parque.py */
let ESF = []; try { ESF = await (await fetch(ZD('esfuerzo.json'))).json(); } catch (e) { }
const esfEn = (lon, lat) => { const c = Math.cos(lat * RAD) * 111320; return ESF.find(q => Math.abs(q[0] - lon) * c <= 250 && Math.abs(q[1] - lat) * 111195 <= 250); };
/* pesca artesanal: cuadros de 5 km del Atlas da frota de baixura (Xunta de Galicia). Se genera con capas_atlas.py */
let PES = null; try { PES = await (await fetch(ZD('pesca.json'))).json(); } catch (e) { }
const PESC = [null, '#FFE98A', '#FF9F43', '#E8437A', '#7B1FA2'], pesN = v => String(v).replace(/\B(?=(\d{3})+$)/g, '.');
const pesK = () => PES && PES.c[S.pesK] ? S.pesK : 'lubina';
const pesCel = (lon, lat) => { const x = lon + 8.8, y = lat - 42.15, f = c => Math.floor(c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y), i = f(PES.ci), j = f(PES.cj); return i < 0 || j < 0 || i >= PES.ni || j >= PES.nj ? -1 : j * PES.ni + i; };
const pesTxt = (c, v) => v === 1 ? `Hasta ${pesN(c[2][0])}` : `${pesN(c[2][v - 2] + 1)} a ${pesN(c[2][v - 1])}`;
const pesUd = c => c[1] === 'a' ? 'lances' : 'ejemplares';
function pesHtml(lon, lat) {
  if (!S.pesca || !PES) return ''; const q = pesCel(lon, lat); if (q < 0) return '';
  const c = PES.c[pesK()]; if (c[3][q] === '-') return ''; const v = +c[3][q], top = Object.values(PES.c).filter(o => o !== c && o[1] === 'e' && +o[3][q] >= 3).sort((a, b) => b[3][q] - a[3][q]).map(o => o[0]);
  const es = esfEn(lon, lat);
  return `<p><b>${c[0]}:</b> ${v ? `${pesTxt(c, v).toLowerCase()} ${pesUd(c)} registrados en este cuadro de 5 km` : 'sin registros en este cuadro de 5 km'}.</p>${top.length ? `<p><b>Otras especies con muchos registros aquí:</b> ${top.join(', ')}.</p>` : ''}<p><i>Barcos profesionales, 2000 a 2018. No señala un punto concreto.</i></p>${es ? `<p><b>Artes más usadas en este cuadro de 500 m del Parque (2016-2017):</b> ${es[2].map(q => q[0]).join(', ')}.</p>` : ''}`;
}
const MESC = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function obsCerca(lon, lat, max = 500) { // la más próxima de cada especie
  const c = Math.cos(lat * RAD) * 111320, v = new Map();
  for (const o of OBS.o) { const d = Math.hypot((o[1] - lon) * c, (o[2] - lat) * 111195); if (d <= max && !(v.has(o[0]) && v.get(o[0]).d <= d)) v.set(o[0], { d, o }); }
  return [...v.values()].sort((a, b) => a.d - b.d).slice(0, 6);
}
function vidaHtml(lon, lat, e, x, y) {
  const pr = praderaEn(lon, lat), h = e < 0 ? habEn(x, y) : 0, ob = obsCerca(lon, lat), pe = e < 0 ? pesHtml(lon, lat) : ''; if (!pr && !h && !ob.length && !pe) return '';
  const st = pr || h ? sitio(x, y, !!pr, Math.max(0.1, -e)) : null, pq = h && habRaw(x, y) > 10;
  return `<details class="vida"${S.habitat || S.praderas || S.obs || S.pesca || S.prob ? ' open' : ''}><summary>Hábitat y especies</summary><div>${pe}${pr ? `<p><b>Pradera de zostera</b> (${esc(pr.properties.e)}${pr.properties.y ? ', dato de ' + esc(pr.properties.y) : ''}). Hábitat protegido: no fondees encima.</p>` : h ? `<p>${HABS[h][1]} <i>(${pq ? 'cartografía del Parque Nacional' : HAB.est ? 'estimación' : 'modelo de 100 m'})</i></p>` : ''}${st ? probHtml(st, ob) : ''}${ob.length ? `<p><b>Vistas a menos de 500 m:</b></p><ul>${ob.map(({ d, o }) => { const [a, m] = o[3].split('-'); return `<li><a href="https://www.gbif.org/occurrence/${+o[4]}" target="_blank" rel="noopener">${esc(OBS.sp[o[0]])}</a>, ${m ? MESC[m - 1] + ' ' : ''}${esc(a)}, a ${Math.round(d / 10) * 10} m</li>`; }).join('')}</ul>` : ''}</div></details>`;
}
const fondoEn = (x, y) => FOND ? FOND.A[Math.floor((y + 0.5) / H * FOND.h) * FOND.w + Math.floor((x + 0.5) / W * FOND.w)] : 0;

const R = 6378137, RAD = Math.PI / 180;
const mx = lon => R * lon * RAD, my = lat => R * Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2));
const ilon = x => x / R / RAD, ilat = y => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD;
const gx = lon => (mx(lon) - meta.xW) / (meta.xE - meta.xW) * W - 0.5;
const gy = lat => (meta.yN - my(lat)) / (meta.yN - meta.yS) * H - 0.5;
const edgeLon = x => ilon(meta.xW + x / W * (meta.xE - meta.xW));
const edgeLat = y => ilat(meta.yN - y / H * (meta.yN - meta.yS));
const COORDS = [[meta.lonW, meta.latN], [meta.lonE, meta.latN], [meta.lonE, meta.latS], [meta.lonW, meta.latS]];
function elev(fx, fy) {
  if (fx < -0.5 || fy < -0.5 || fx > W - 0.5 || fy > H - 0.5) return NaN;
  const x0 = Math.max(0, Math.min(W - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(fy)));
  const tx = clamp(fx - x0), ty = clamp(fy - y0), k = y0 * W + x0;
  return (E[k] * (1 - tx) + E[k + 1] * tx) * (1 - ty) + (E[k + W] * (1 - tx) + E[k + W + 1] * tx) * ty;
}
const elevAt = (lon, lat) => elev(gx(lon), gy(lat));

/* pendiente y relieve local (altura sobre la media en ~100 m) */
const SLOPE = new Float32Array(W * H), BPI = new Float32Array(W * H);
{
  const res = meta.res;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = y * W + x, dzx = (E[k + 1] - E[k - 1]) / (2 * res), dzy = (E[k + W] - E[k - W]) / (2 * res);
    SLOPE[k] = Math.atan(Math.hypot(dzx, dzy)) / RAD;
  }
  const r = Math.max(1, Math.round(100 / res)), II = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += E[y * W + x]; II[(y + 1) * (W + 1) + x + 1] = II[y * (W + 1) + x + 1] + s; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xa = Math.max(0, x - r), xb = Math.min(W, x + r + 1), ya = Math.max(0, y - r), yb = Math.min(H, y + r + 1);
    const sum = II[yb * (W + 1) + xb] - II[ya * (W + 1) + xb] - II[yb * (W + 1) + xa] + II[ya * (W + 1) + xa];
    BPI[y * W + x] = E[y * W + x] - sum / ((xb - xa) * (yb - ya));
  }
}

/* veriles: metros que cambia el fondo por cada 100 m. Solo cuenta celdas de mar, para que la orilla no parezca un escalón */
const DROP = new Float32Array(W * H);
{
  const res = meta.res, ax = (k, a, b, okA, okB) => { const A = okA && E[a] < 0, B = okB && E[b] < 0; return A && B ? (E[a] - E[b]) / (2 * res) : A ? (E[a] - E[k]) / res : B ? (E[k] - E[b]) / res : 0; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x; if (E[k] >= 0) continue;
    DROP[k] = 100 * Math.hypot(ax(k, k + 1, k - 1, x < W - 1, x > 0), ax(k, k + W, k - W, y < H - 1, y > 0));
  }
}
const DROPC = [[255, 242, 117], [255, 176, 31], [255, 90, 31]];
const dropLv = () => [S.dropMin, S.dropMin * 1.5, S.dropMin * 2];

/* ============================== paletas y leyenda ============================== */
const RAMP = {
  depth: [[0, [222, 236, 168]], [1.5, [150, 232, 200]], [5, [70, 226, 214]], [10, [40, 200, 214]], [20, [30, 146, 206]], [30, [26, 102, 186]], [40, [22, 68, 158]], [60, [14, 34, 98]]],
  slope: [[0, [24, 66, 150]], [2, [30, 128, 200]], [5, [48, 196, 208]], [10, [130, 214, 140]], [18, [244, 198, 64]], [25, [224, 78, 48]]],
  bpi: [[-3, [36, 88, 196]], [-1, [118, 176, 228]], [-0.3, [214, 232, 236]], [0.3, [240, 236, 214]], [1, [246, 200, 88]], [3, [214, 58, 40]]]
};
const LEG = { depth: ['Profundidad', 'm', [0, 5, 10, 20, 30, 40, '60+']], slope: ['Pendiente', '°', [0, 2, 5, 10, 18, '25+']], bpi: ['Relieve local', 'm', [-3, -1, '-0,3', '0,3', 1, 3]] };
const NOTES = { depth: 'Color por profundidad de la carta, corregida con la marea de la hora elegida.', slope: 'Inclinación del fondo en grados: cantiles y laderas en amarillo, naranja y rojo.', bpi: 'Altura sobre la media del fondo en 100 m de radio. Amarillo y rojo indican elevaciones (piedras, bajos), azul indica depresiones. Gris sin cálculo.' };
/* muestras de color para la leyenda */
const rgb = c => `rgb(${c.map(Math.round)})`;
const sq = (c, cls = '') => `<em class="q ${cls}" style="--c:${c}"></em>`;
const lgs = rows => `<em class="lgs">${rows.map(([c, t]) => `<em>${sq(c)}${t}</em>`).join('')}</em>`;
const dropRows = () => dropLv().map((v, i) => [rgb(DROPC[i]), `${nf(v, v % 1 ? 1 : 0)} m${i < 2 ? '' : ' o más'}`]);
function legend() {
  const [t, u, ticks] = LEG[S.mode], st = RAMP[S.mode], a = st[0][0], b = st[st.length - 1][0];
  const g = st.map(([v, c]) => `rgb(${c.map(Math.round)}) ${((v - a) / (b - a) * 100).toFixed(0)}%`).join(',');
  $('legend').innerHTML = `<b><span>${t}</span><span>${u}</span></b><div class="bar" style="background:linear-gradient(90deg,${g})"></div><div class="tk">${ticks.map(x => `<span>${x}</span>`).join('')}</div><div class="cv" id="cvTxt"></div>${isCana() && S.drop ? `<div class="dl"><b><span>Veriles</span><span>caída en 100 m</span></b>${lgs(dropRows())}</div>` : ''}${S.prob ? `<div class="dl"><b><span>${prE()[0]}</span><span>probabilidad</span></b>${lgs(prRows())}</div>` : ''}${S.vaiv ? `<div class="dl"><b><span>Vaivén en el fondo</span></b>${lgs(Motor.VAIVEN.map(q => [q[2], q[1]]))}</div>` : ''}${S.pesca && PES ? `<div class="dl"><b><span>${PES.c[pesK()][0]}</span><span>${pesUd(PES.c[pesK()])}</span></b>${lgs(pesRows())}</div>` : ''}`;
  $('modeBar').innerHTML = `<div class="bar" style="background:linear-gradient(90deg,${g})"></div><div class="tk">${ticks.map(x => `<span>${x} ${u}</span>`).join('')}</div>`;
  $('modeNote').textContent = NOTES[S.mode];
  updCvTxt();
}

/* ============================== mapa ============================== */
const EMPTY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const demSrc = () => ({ type: 'raster-dem', tiles: [`bati://{z}/{x}/{y}?e=${S.ex}`], tileSize: 256, encoding: 'terrarium', maxzoom: 14, bounds: [meta.lonW, meta.latS, meta.lonE, meta.latN] });
maplibregl.addProtocol('bati', async (params) => {
  const m = params.url.match(/bati:\/\/(\d+)\/(\d+)\/(\d+)\?e=([\d.]+)/), z = +m[1], tx = +m[2], ty = +m[3], ex = +m[4];
  const n = 2 ** z, world = 2 * Math.PI * R, size = 256, px = world / n / size, X0 = -world / 2 + tx * world / n, Y0 = world / 2 - ty * world / n;
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = cv.getContext('2d'), im = ctx.createImageData(size, size), p = im.data;
  const sx = W / (meta.xE - meta.xW), sy = H / (meta.yN - meta.yS);
  for (let j = 0; j < size; j++) {
    const fy = (meta.yN - (Y0 - (j + 0.5) * px)) * sy - 0.5;
    for (let i = 0; i < size; i++) {
      let e = elev((X0 + (i + 0.5) * px - meta.xW) * sx - 0.5, fy);
      if (isNaN(e)) e = 0; else if (e < 0) e *= ex;
      const v = e + 32768, o = (j * size + i) * 4;
      p[o] = Math.floor(v / 256); p[o + 1] = Math.floor(v) % 256; p[o + 2] = Math.floor((v - Math.floor(v)) * 256); p[o + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
  const blob = cv.convertToBlob ? await cv.convertToBlob({ type: 'image/png' }) : await new Promise(r => cv.toBlob(r, 'image/png'));
  return { data: await blob.arrayBuffer() };
});
$('zone').innerHTML = Object.keys(AREAS).map(k => `<optgroup label="${AREAS[k].n}">${ZONES.map((z, i) => arDe(z) === k ? `<option value="${i}">${z[0]}</option>` : '').join('')}</optgroup>`).join('');
$('zone').value = S.zone;
const IR = store.get('nautica.ir', null); try { localStorage.removeItem('nautica.ir'); } catch (e) { }
const raster = (tiles, attribution, maxzoom = 19) => ({ type: 'raster', tiles, tileSize: 256, attribution, maxzoom });
const map = new maplibregl.Map({
  container: 'map', attributionControl: meta.aviso ? { compact: false, customAttribution: meta.aviso } : { compact: true }, maxPitch: 80,
  center: IR ? [IR.lon, IR.lat] : [ZONES[S.zone][1], ZONES[S.zone][2]], zoom: IR ? 16 : ZONES[S.zone][3], pitch: S.d3 ? 55 : 0, bearing: 0,
  maxBounds: [[meta.lonW - 0.3, meta.latS - 0.2], [meta.lonE + 0.3, meta.latN + 0.2]],
  style: {
    version: 8,
    sources: {
      pnoa: raster(['https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}'], 'Ortofoto PNOA © IGN'),
      pnoalo: raster(['https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}'], 'Ortofoto PNOA © IGN', 15),
      ign: raster(['https://www.ign.es/wmts/ign-base?request=GetTile&service=WMTS&version=1.0.0&layer=IGNBaseTodo&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}'], 'Mapa base © IGN'),
      seamark: raster(['https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png'], 'Balizas © OpenSeaMap', 18),
      dem: demSrc(), hs: demSrc(),
      ov: { type: 'image', url: EMPTY, coordinates: COORDS },
      ideal: { type: 'image', url: EMPTY, coordinates: COORDS }, vaiv: { type: 'image', url: EMPTY, coordinates: COORDS }, lug: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      drop: { type: 'image', url: EMPTY, coordinates: COORDS },
      fondo: { type: 'image', url: EMPTY, coordinates: COORDS }, habitat: { type: 'image', url: EMPTY, coordinates: COORDS }, pesca: { type: 'image', url: EMPTY, coordinates: COORDS }, prob: { type: 'image', url: EMPTY, coordinates: COORDS },
      praderas: { type: 'geojson', data: PRAD || { type: 'FeatureCollection', features: [] } },
      obs: { type: 'geojson', data: { type: 'FeatureCollection', features: OBS.o.map(o => ({ type: 'Feature', properties: { a: OBS.sp[o[0]].startsWith('Alga') ? 1 : 0 }, geometry: { type: 'Point', coordinates: [o[1], o[2]] } })) } },
      cont: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      prof: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      track: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      banl: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#c9ccc4' } },
      { id: 'pnoa', type: 'raster', source: 'pnoa', layout: { visibility: 'none' } },
      { id: 'pnoalo', type: 'raster', source: 'pnoalo', layout: { visibility: 'none' } },
      { id: 'ign', type: 'raster', source: 'ign', layout: { visibility: 'none' } },
      { id: 'ov', type: 'raster', source: 'ov', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      { id: 'hs', type: 'hillshade', source: 'hs', paint: { 'hillshade-exaggeration': 0.7, 'hillshade-shadow-color': '#081620', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#203040' } },
      { id: 'fondo', type: 'raster', source: 'fondo', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear', 'raster-opacity': 0.6 } },
      { id: 'habitat', type: 'raster', source: 'habitat', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear', 'raster-opacity': 0.6 } },
      { id: 'pesca', type: 'raster', source: 'pesca', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-opacity': 0.75 } },
      { id: 'prob', type: 'raster', source: 'prob', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-opacity': 0.75 } },
      { id: 'praderas', type: 'fill', source: 'praderas', layout: { visibility: 'none' }, paint: { 'fill-color': '#39D353', 'fill-opacity': 0.75, 'fill-outline-color': '#0B3D14' } },
      { id: 'vaiv', type: 'raster', source: 'vaiv', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear', 'raster-opacity': 0.72 } },
      { id: 'ideal', type: 'raster', source: 'ideal', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear', 'raster-opacity': 0.85 } },
      { id: 'drop', type: 'raster', source: 'drop', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      { id: 'cont', type: 'line', source: 'cont', paint: { 'line-color': ['case', ['get', 'major'], 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0.42)'], 'line-width': ['case', ['get', 'major'], 1.3, 0.7] } },
      { id: 'banl-r', type: 'line', source: 'banl', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#E8335F', 'line-width': 3.2 } },
      { id: 'banl-w', type: 'line', source: 'banl', paint: { 'line-color': '#ffffff', 'line-width': 1.4, 'line-dasharray': [2, 2.2] } },
      { id: 'banl-p', type: 'circle', source: 'banl', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#E8335F', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
      { id: 'obs', type: 'circle', source: 'obs', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 6], 'circle-color': ['match', ['get', 'a'], 1, '#39D353', '#FFB547'], 'circle-stroke-color': '#0A1E2E', 'circle-stroke-width': 1.2 } },
      { id: 'lug', type: 'circle', source: 'lug', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 2.5, 13, 6, 16, 9], 'circle-color': ['match', ['get', 'k'], 'playa', '#F4DC7A', 'rampa', '#7FB7FF', 'puerto', '#C79BFF', '#4CE0B3'], 'circle-stroke-color': ['case', ['get', 'mala'], '#E25B4B', '#0A1E2E'], 'circle-stroke-width': ['case', ['get', 'mala'], 2.6, 1.2] } },
      { id: 'seamark', type: 'raster', source: 'seamark', layout: { visibility: 'none' } },
      { id: 'track', type: 'line', source: 'track', paint: { 'line-color': ['get', 'c'], 'line-width': 3 } },
      { id: 'prof', type: 'line', source: 'prof', paint: { 'line-color': '#FFB547', 'line-width': 3, 'line-dasharray': [2, 1] } }
    ]
  }
});
await new Promise(r => { map.on('load', r); map.once('style.load', () => setTimeout(r, 3500)); }); // con mala señal o un fondo lento no se espera a que bajen todas las imágenes
const setTerrain = () => map.setTerrain(S.d3 ? { source: 'dem', exaggeration: 1 } : null);
const setDem = debounce(() => {
  map.setTerrain(null);
  if (map.getLayer('hs')) map.removeLayer('hs');
  ['dem', 'hs'].forEach(s => map.getSource(s) && map.removeSource(s));
  map.addSource('dem', demSrc()); map.addSource('hs', demSrc());
  map.addLayer({ id: 'hs', type: 'hillshade', source: 'hs', layout: { visibility: S.hs ? 'visible' : 'none' }, paint: { 'hillshade-exaggeration': 0.7, 'hillshade-shadow-color': '#081620', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#203040' } }, 'ideal');
  setTerrain();
}, 350);

/* ============================== tiempo (hora del mapa) ============================== */
const WX = { ok: false, time: Array.from({ length: 24 * 8 }, (_, i) => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() - 24 + i); return d; }) };
const midnight = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
let selDay = midnight(new Date());
const tNow = () => new Date(selDay.getTime() + (+$('t').value) * 9e5);
function tI() {
  const t = tNow(); t.setMinutes(0, 0, 0); const ms = t.getTime();
  let b = 0, bd = Infinity; WX.time.forEach((d, i) => { const x = Math.abs(d.getTime() - ms); if (x < bd) { bd = x; b = i; } }); return b;
}
function setTime(d) { selDay = midnight(d); $('t').value = Math.round((d.getHours() * 60 + d.getMinutes()) / 15); onTime(); }

/* ============================== mareas ============================== */
const evDe = l => (l || []).map(e => ({ t: new Date(e[0]), h: e[1], high: e[2] === 1 }));
const tideEv = () => evDe(TIDES[S.port] || TIDES[AREA.puertos[0][0]]);
let EV = tideEv();
function tideAt(t, ev = EV) {
  for (let i = 0; i < ev.length - 1; i++) { const a = ev[i], b = ev[i + 1]; if (t >= a.t && t <= b.t) { const f = (t - a.t) / (b.t - a.t); return a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * f)) / 2; } }
  if (ev === EV && WX.ok) { const i = WX.time.findIndex(d => d >= t), m = WX.m.find(x => x && x.hourly && x.hourly.sea_level_height_msl); if (i >= 0 && m && m.hourly.sea_level_height_msl[i] != null) return m.hourly.sea_level_height_msl[i] + 2.0; }
  return null;
}
const nextTide = t => EV.find(e => e.t > t);
const tidePhase = t => { if (!EV.length) return 0.9; let b = 1e12; for (const e of EV) b = Math.min(b, Math.abs(e.t - t)); const h = b / 36e5; return h <= 1 ? 1 : h <= 2 ? 0.9 : 0.78; };

/* ============================== capa de color ============================== */
const OV = document.createElement('canvas'); OV.width = W; OV.height = H;
let ovUrl = null;
function render() {
  const ctx = OV.getContext('2d'), im = ctx.createImageData(W, H), p = im.data;
  const tide = S.tideCorr ? (tideAt(tNow()) ?? 0) : 0, A = Math.round(S.opa * 2.55), relieve = !S.orto || S.base === 'relieve';
  const st = RAMP[S.mode], RED = [222, 72, 58], CY = [46, 230, 240];
  for (let k = 0; k < W * H; k++) {
    const e = E[k], o = k * 4;
    if (e >= 0) { if (relieve) { p[o] = 206; p[o + 1] = 206; p[o + 2] = 198; p[o + 3] = 255; } continue; }
    const d = -e + tide;
    let c;
    if (S.mode === 'depth') c = d <= S.limit ? RED : lerpC(st, d);
    else if (S.mode === 'slope') c = lerpC(st, SLOPE[k]);
    else c = lerpC(st, BPI[k]);
    let a = A;
    if (S.hl && d > S.hl) { const g = (c[0] + c[1] + c[2]) / 3; c = [g * 0.6 + 20, g * 0.6 + 30, g * 0.6 + 40]; a = Math.round(A * 0.7); }
    else if (S.acc) { if (d >= S.rmin && d <= S.rmax) c = [c[0] * 0.15 + CY[0] * 0.85, c[1] * 0.15 + CY[1] * 0.85, c[2] * 0.15 + CY[2] * 0.85]; else { const g = (c[0] + c[1] + c[2]) / 3; c = [g * 0.3 + 14, g * 0.34 + 26, g * 0.4 + 40]; } } // fuera del rango, apagado
    p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = a;
  }
  ctx.putImageData(im, 0, 0);
  OV.toBlob(b => { const u = URL.createObjectURL(b), old = ovUrl; ovUrl = u; map.getSource('ov').updateImage({ url: u, coordinates: COORDS }); if (old) setTimeout(() => URL.revokeObjectURL(old), 4000); });
}
const renderSoon = debounce(render, 120);

/* ============================== capa de veriles (pesca deportiva) ============================== */
const DROPCV = document.createElement('canvas'); DROPCV.width = W; DROPCV.height = H;
let dropUrl = null;
function drawDrop() {
  const on = isCana() && S.drop;
  map.setLayoutProperty('drop', 'visibility', on ? 'visible' : 'none');
  if (!on) return;
  const ctx = DROPCV.getContext('2d'), im = ctx.createImageData(W, H), p = im.data, [a, b, c] = dropLv();
  for (let k = 0; k < W * H; k++) {
    const v = DROP[k]; if (v < a) continue;
    const col = DROPC[v >= c ? 2 : v >= b ? 1 : 0], o = k * 4;
    p[o] = col[0]; p[o + 1] = col[1]; p[o + 2] = col[2]; p[o + 3] = v >= b ? 235 : 185;
  }
  ctx.putImageData(im, 0, 0);
  DROPCV.toBlob(bl => { const u = URL.createObjectURL(bl), old = dropUrl; dropUrl = u; map.getSource('drop').updateImage({ url: u, coordinates: COORDS }); if (old) setTimeout(() => URL.revokeObjectURL(old), 4000); });
}

/* ============================== tipo de fondo, pecios y vertidos ============================== */
const listo = {};
function showFondo(id = 'fondo', dat = FOND, cls = FONDOS) {
  const on = S[id] && !!dat;
  map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  if (!on || listo[id]) return;
  listo[id] = true;
  // al doble de detalle: cada punto toma la clase que más pesa a su alrededor, y la costa igual. Redondea las esquinas sin inventar clases intermedias
  const z = W <= 900 ? 2 : 1, cw = W * z, ch = H * z, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d'), im = ctx.createImageData(cw, ch), p = im.data, col = cls.map(f => f && [1, 3, 5].map(i => parseInt(f[0].slice(i, i + 2), 16))), w = dat.w, peso = new Float32Array(10);
  for (let y = 0; y < ch; y++) {
    const v = clamp((y + 0.5) / ch * dat.h - 0.5, 0, dat.h - 1), y0 = v | 0, y1 = Math.min(dat.h - 1, y0 + 1), fy = v - y0, V = clamp((y + 0.5) / z - 0.5, 0, H - 1), Y0 = V | 0, Y1 = Math.min(H - 1, Y0 + 1), gy2 = V - Y0;
    for (let x = 0; x < cw; x++) {
      const U = clamp((x + 0.5) / z - 0.5, 0, W - 1), X0 = U | 0, X1 = Math.min(W - 1, X0 + 1), gx2 = U - X0;
      const mar = (E[Y0 * W + X0] < 0 ? (1 - gx2) * (1 - gy2) : 0) + (E[Y0 * W + X1] < 0 ? gx2 * (1 - gy2) : 0) + (E[Y1 * W + X0] < 0 ? (1 - gx2) * gy2 : 0) + (E[Y1 * W + X1] < 0 ? gx2 * gy2 : 0); if (mar < 0.5) continue;
      const u = clamp((x + 0.5) / cw * w - 0.5, 0, w - 1), x0 = u | 0, x1 = Math.min(w - 1, x0 + 1), fx = u - x0, a = dat.A[y0 * w + x0] % 10, b = dat.A[y0 * w + x1] % 10, c = dat.A[y1 * w + x0] % 10, d = dat.A[y1 * w + x1] % 10; let m = a;
      if (a !== b || a !== c || a !== d) { peso[a] = peso[b] = peso[c] = peso[d] = 0; peso[a] += (1 - fx) * (1 - fy); peso[b] += fx * (1 - fy); peso[c] += (1 - fx) * fy; peso[d] += fx * fy; for (const q of [b, c, d]) if (peso[q] > peso[m]) m = q; }
      const e = col[m]; if (!e) continue; const o = (y * cw + x) * 4; p[o] = e[0]; p[o + 1] = e[1]; p[o + 2] = e[2]; p[o + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
  cv.toBlob(bl => map.getSource(id).updateImage({ url: URL.createObjectURL(bl), coordinates: COORDS }));
}
const showHab = () => showFondo('habitat', HAB, HABS);
let pesUrl = null, pesDib = '', pesIdx = null;
function showPesca() {
  const on = S.pesca && !!PES, k = pesK(); map.setLayoutProperty('pesca', 'visibility', on ? 'visible' : 'none');
  if (!on || pesDib === k) return; pesDib = k;
  const n = Math.ceil(W / 900), w = Math.floor(W / n), h = Math.floor(H / n), g = PES.c[k][3];
  if (!pesIdx) { pesIdx = new Int16Array(w * h); const lo = Array.from({ length: w }, (_, x) => edgeLon((x + 0.5) * W / w)); for (let y = 0, o = 0; y < h; y++) { const la = edgeLat((y + 0.5) * H / h); for (let x = 0; x < w; x++, o++) pesIdx[o] = E[Math.floor((y + 0.5) * H / h) * W + Math.floor((x + 0.5) * W / w)] < 0 ? pesCel(lo[x], la) : -1; } }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h), p = im.data, col = PESC.map(c => c && [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
    const q = pesIdx[o]; if (q < 0) continue; const c = col[g[q]], b = (x + 1 < w && pesIdx[o + 1] >= 0 && pesIdx[o + 1] !== q) || (y + 1 < h && pesIdx[o + w] >= 0 && pesIdx[o + w] !== q);
    if (b) { p[o * 4] = p[o * 4 + 1] = p[o * 4 + 2] = 255; p[o * 4 + 3] = 170; } else if (c) { p[o * 4] = c[0]; p[o * 4 + 1] = c[1]; p[o * 4 + 2] = c[2]; p[o * 4 + 3] = 255; }
  }
  ctx.putImageData(im, 0, 0);
  cv.toBlob(bl => { if (pesDib !== k) return; const u = URL.createObjectURL(bl), old = pesUrl; pesUrl = u; map.getSource('pesca').updateImage({ url: u, coordinates: COORDS }); if (old) setTimeout(() => URL.revokeObjectURL(old), 4000); });
}
/* probabilidad de una especie en todo el mapa */
let prUrl = null, prDib = '';
const prE = () => ESP.find(e => e[0] === S.probK) || ESP[0];
function showProb() {
  const on = S.prob && !!HAB, sp = prE(); map.setLayoutProperty('prob', 'visibility', on ? 'visible' : 'none');
  if (!on || prDib === sp[0]) return; prDib = sp[0];
  const n = Math.ceil(W / 900), w = Math.floor(W / n), h = Math.floor(H / n), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h), p = im.data, col = NIV.map(c => c && [1, 3, 5].map(i => parseInt(c[0].slice(i, i + 2), 16)));
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) { const s = sitio(Math.floor((x + 0.5) * W / w), Math.floor((y + 0.5) * H / h)), c = s && col[nivE(sp, apto(sp, s))]; if (c) { p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = 255; } }
  ctx.putImageData(im, 0, 0);
  cv.toBlob(bl => { if (prDib !== sp[0]) return; const u = URL.createObjectURL(bl), old = prUrl; prUrl = u; map.getSource('prob').updateImage({ url: u, coordinates: COORDS }); if (old) setTimeout(() => URL.revokeObjectURL(old), 4000); });
}
const prRows = () => (CONTR.has(prE()[0]) ? [3, 2, 1] : [2, 1]).map(k => NIV[k]);
const prSel = () => `<select id="prSel" aria-label="Especie">${ESP.map(e => e[0]).sort((a, b) => a.localeCompare(b, 'es')).map(n => `<option${n === prE()[0] ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
$('checks').addEventListener('change', e => { if (e.target.id !== 'prSel') return; S.probK = e.target.value; save(); legend(); setTimeout(showProb, 30); });
const pesRows = () => [1, 2, 3, 4].map(v => [PESC[v], pesTxt(PES.c[pesK()], v)]);
const pesSel = () => { const o = g => Object.entries(PES.c).filter(([, c]) => c[1] === g).map(([k, c]) => `<option value="${k}"${k === pesK() ? ' selected' : ''}>${c[0]}</option>`).join(''); return `<select id="pesSel" aria-label="Especie o arte de pesca"><optgroup label="Capturas por especie">${o('e')}</optgroup><optgroup label="Dónde faena cada arte">${o('a')}</optgroup></select>`; };
$('checks').addEventListener('change', e => { if (e.target.id !== 'pesSel') return; S.pesK = e.target.value; save(); paintChecks(); legend(); showPesca(); });
const showVec = id => map.setLayoutProperty(id, 'visibility', S[id] ? 'visible' : 'none');
const puntoMk = (cls, q, html) => {
  const el = document.createElement('button'); el.className = 'pt ' + cls; el.setAttribute('aria-label', q.n || 'Pecio sin nombre');
  el.onclick = ev => { ev.stopPropagation(); new maplibregl.Popup({ offset: 10 }).setLngLat([q.lon, q.lat]).setHTML(html).addTo(map); };
  return new maplibregl.Marker({ element: el }).setLngLat([q.lon, q.lat]);
};
const PTMK = {
  pecios: PTS.pecios.map(q => puntoMk('pec' + (q.a ? ' apx' : ''), q, `<b>${esc(q.n || 'Pecio sin nombre')}</b>${q.t || q.y ? `<br>${esc([q.t, q.y && 'hundido en ' + q.y].filter(Boolean).join(', '))}` : ''}${q.d != null ? `<br>Punto más alto a ${nf(q.d)} m` : ''}${q.s != null ? `<br>Fondo alrededor: ${nf0(q.s)} m` : ''}<br><i>${q.a ? 'Posición aproximada: puede estar a más de 1 km' : 'Posición registrada, sin comprobar en el agua'}</i>`)),
  vertidos: PTS.vertidos.map(q => puntoMk('ver', q, `<b>Vertido de depuradora</b><br>${esc(q.n)}<br><i>Dato oficial de ${esc(q.y)}</i>`))
};
const showPts = k => PTMK[k].forEach(m => S[k] ? m.addTo(map) : m.remove());

/* ============================== curvas de profundidad ============================== */
const autoStep = z => z < 11 ? 10 : z < 12 ? 5 : z < 13 ? 2 : z < 14.5 ? 1 : 0.5;
let labelMk = [], curStep = 5;
function updCvTxt() { const e = $('cvTxt'); if (e) e.textContent = S.curves ? `Curvas cada ${nf(curStep, curStep < 1 ? 1 : 0)} m` : 'Curvas apagadas'; }
function contours() {
  if (!S.curves) { labelMk.forEach(m => m.remove()); labelMk = []; map.getSource('cont').setData({ type: 'FeatureCollection', features: [] }); const e = $('cvTxt'); if (e) e.textContent = 'Curvas apagadas'; return; }
  const b = map.getBounds();
  let x0 = Math.floor(gx(b.getWest())), x1 = Math.ceil(gx(b.getEast())), y0 = Math.floor(gy(b.getNorth())), y1 = Math.ceil(gy(b.getSouth()));
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
  labelMk.forEach(m => m.remove()); labelMk = [];
  if (x1 - x0 < 3 || y1 - y0 < 3) { map.getSource('cont').setData({ type: 'FeatureCollection', features: [] }); return; }
  const st = Math.max(1, Math.ceil(Math.sqrt((x1 - x0) * (y1 - y0) / 700000)));
  const ww = Math.floor((x1 - x0) / st) + 1, hh = Math.floor((y1 - y0) / st) + 1, v = new Float64Array(ww * hh);
  let mxd = 0;
  for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) { const d = Math.max(0, -E[(y0 + j * st) * W + x0 + i * st]); v[j * ww + i] = d; if (d > mxd) mxd = d; }
  let step = S.step || autoStep(map.getZoom());
  while (mxd / step > 160) step *= 2;
  curStep = step; updCvTxt();
  const lv = []; for (let z = step; z <= mxd; z += step) lv.push(+z.toFixed(2));
  const feats = [], onB = (X, Y) => X <= 0.01 || Y <= 0.01 || X >= ww - 0.01 || Y >= hh - 0.01;
  const majorEvery = step * 5;
  for (const c of d3.contours().size([ww, hh]).thresholds(lv)(v)) {
    const major = Math.abs(c.value / majorEvery - Math.round(c.value / majorEvery)) < 1e-6;
    for (const poly of c.coordinates) for (const ring of poly) {
      let seg = [];
      const flush = () => { if (seg.length > 2) feats.push({ type: 'Feature', properties: { v: c.value, major }, geometry: { type: 'LineString', coordinates: seg } }); seg = []; };
      for (const [X, Y] of ring) { if (onB(X, Y)) { flush(); continue; } seg.push([edgeLon(x0 + X * st), edgeLat(y0 + Y * st)]); }
      flush();
    }
  }
  map.getSource('cont').setData({ type: 'FeatureCollection', features: feats });
  if (S.cotas) {
    const cand = feats.filter(f => f.geometry.coordinates.length > 20).sort((a, b) => b.geometry.coordinates.length - a.geometry.coordinates.length).slice(0, 45);
    for (const f of cand) {
      const cs = f.geometry.coordinates, p = cs[Math.floor(cs.length / 2)];
      const el = document.createElement('div'); el.className = 'lbl'; el.textContent = nf(f.properties.v, f.properties.v % 1 ? 1 : 0);
      labelMk.push(new maplibregl.Marker({ element: el }).setLngLat(p).addTo(map));
    }
  }
}
const contoursSoon = debounce(contours, 250);

/* ============================== nombres de lugares ============================== */
const PLACES = [['Vigo', 42.2377, -8.7247], ['Teis', 42.2575, -8.6866], ['Rande', 42.2848, -8.6585], ['San Simón', 42.3075, -8.6286], ['Chapela', 42.2682, -8.6709], ['Domaio', 42.2909, -8.6779], ['Moaña', 42.2817, -8.7357], ['Cangas', 42.2647, -8.7796], ['Liméns', 42.2650, -8.8180], ['Cabo Udra', 42.3406, -8.8364], ['Hío', 42.2702, -8.8295], ['A Guía', 42.2562, -8.7024], ['O Vao', 42.1972, -8.7901], ['Monteferro', 42.1544, -8.8458], ['Pontevedra', 42.4319, -8.6432], ['Combarro', 42.4317, -8.7052], ['Raxó', 42.4049, -8.7540], ['Portonovo', 42.3937, -8.8255], ['Aldán', 42.282, -8.822], ['Bueu', 42.3273, -8.7864], ['Illas Cíes', 42.215, -8.905], ['Cabo de Home', 42.2532, -8.8733], ['Bouzas', 42.2264, -8.7530], ['Samil', 42.2112, -8.7777], ['Toralla', 42.2011, -8.8016], ['Canido', 42.1925, -8.7989], ['Patos', 42.1554, -8.8274], ['Nigrán', 42.1405, -8.8071], ['Baiona', 42.1195, -8.8502], ['Cabo Silleiro', 42.1120, -8.8990], ['Oia', 42.0030, -8.8762], ['A Guarda', 41.9012, -8.8741], ['Marín', 42.3922, -8.7029], ['Sanxenxo', 42.4004, -8.8066], ['Illa de Ons', 42.3774, -8.9342], ['San Vicente do Mar', 42.4553, -8.9248], ['A Lanzada', 42.4473, -8.8798], ['Ribeira', 42.5565, -8.9922], ['Aguiño', 42.5258, -9.0159], ['Castiñeiras', 42.5327, -8.9977], ['Corrubedo', 42.5762, -9.07], ['Cabo Corrubedo', 42.5778, -9.0908], ['Palmeira', 42.5783, -8.9605], ['A Pobra do Caramiñal', 42.6035, -8.938], ['Escarabote', 42.6338, -8.9049], ['Boiro', 42.6463, -8.8859], ['Rianxo', 42.6489, -8.8174], ['Catoira', 42.6672, -8.7219], ['Vilaxoán', 42.5878, -8.7884], ['Vilanova de Arousa', 42.5622, -8.8266], ['A Illa de Arousa', 42.5501, -8.8696], ['Punta do Carreirón', 42.5338, -8.8809], ['Areoso', 42.5415, -8.9006], ['Illa da Rúa', 42.5501, -8.9396], ['Cambados', 42.5144, -8.8138], ['O Grove', 42.4964, -8.8651], ['Meloxo', 42.4885, -8.8775], ['Sálvora', 42.4742, -9.0095], ['Vionta', 42.498, -9.005], ['Cortegada', 42.6184, -8.7843],
  ['Porto do Son', 42.7246, -9.0064], ['O Freixo', 42.7968, -8.9468], ['Esteiro', 42.7938, -8.9829], ['Muros', 42.7744, -9.0575], ['Louro', 42.7618, -9.0833], ['Lira', 42.7990, -9.1270], ['Carnota', 42.8220, -9.0878], ['Noia', 42.7851, -8.8877], ['Portosín', 42.7584, -8.9484], ['Baroña', 42.6957, -9.0294], ['Lariño', 42.7771, -9.1166], ['Caldebarcos', 42.8517, -9.1210], ['O Pindo', 42.8919, -9.1341], ['O Ézaro', 42.9115, -9.1333], ['Fisterra', 42.9065, -9.2638], ['Cabo Fisterra', 42.8825, -9.2722], ['Corcubión', 42.9445, -9.1942], ['Cee', 42.9576, -9.1917], ['Sardiñeiro', 42.9422, -9.2340], ['Lires', 42.9982, -9.2440], ['Nemiña', 43.0212, -9.2714], ['Cabo Touriñán', 43.0507, -9.2937], ['Muxía', 43.1068, -9.2185], ['Camariñas', 43.1311, -9.1826], ['Cabo Vilán', 43.1617, -9.2140], ['Arou', 43.1840, -9.1074], ['Camelle', 43.1851, -9.0912], ['Laxe', 43.2219, -9.0059], ['Corme', 43.2649, -8.9629], ['O Roncudo', 43.2747, -8.9912], ['Ponteceso', 43.2428, -8.9005], ['Barizo', 43.3086, -8.8655], ['Sisargas', 43.3590, -8.8428], ['Malpica', 43.3226, -8.8107], ['Razo', 43.2853, -8.7193], ['Baldaio', 43.2985, -8.6862], ['Caión', 43.3185, -8.6059], ['Suevos', 43.3401, -8.4814], ['A Coruña', 43.3710, -8.3959], ['Mera', 43.3795, -8.3375], ['Lorbé', 43.3904, -8.3069], ['Sada', 43.3516, -8.2535], ['Miño', 43.3473, -8.2049], ['Pontedeume', 43.4073, -8.1719], ['Redes', 43.4241, -8.2037], ['Ares', 43.4263, -8.2440], ['Mugardos', 43.4618, -8.2571], ['Ferrol', 43.4846, -8.2330], ['Cabo Prioriño', 43.4636, -8.3476], ['Doniños', 43.4915, -8.2931], ['Valdoviño', 43.6069, -8.1435], ['Pantín', 43.6407, -8.1142], ['Cedeira', 43.6602, -8.0547], ['Punta Candieira', 43.7119, -8.0471], ['San Andrés de Teixido', 43.7087, -7.9836], ['Cabo Ortegal', 43.7737, -7.8685], ['Cariño', 43.7412, -7.8698], ['Ortigueira', 43.6843, -7.8544], ['Espasante', 43.7213, -7.8062], ['O Barqueiro', 43.7388, -7.7012], ['Porto de Bares', 43.7728, -7.6692], ['Estaca de Bares', 43.7903, -7.6883], ['O Vicedo', 43.7323, -7.6737], ['Viveiro', 43.6622, -7.5955], ['Celeiro', 43.6798, -7.5933], ['Portocelo', 43.7201, -7.5163], ['San Cibrao', 43.6940, -7.4416], ['Burela', 43.6606, -7.3588], ['Fazouro', 43.5977, -7.2995], ['Foz', 43.5689, -7.2550], ['San Cosme', 43.5416, -7.2329], ['As Catedrais', 43.5543, -7.1597], ['Rinlo', 43.5567, -7.1043], ['Ribadeo', 43.5362, -7.0437], ['Castropol', 43.5277, -7.0301]];
const placeMk = PLACES.map(([n, la, lo]) => { const el = document.createElement('div'); el.className = 'place'; el.textContent = n; return new maplibregl.Marker({ element: el }).setLngLat([lo, la]); });
const showPlaces = () => placeMk.forEach(m => S.places ? m.addTo(map) : m.remove());
const near = (lat, lon) => { let b = null, bd = 1e9; for (const p of PLACES) { const d = (p[1] - lat) ** 2 + ((p[2] - lon) * 0.74) ** 2; if (d < bd) { bd = d; b = p[0]; } } return b; };

/* ============================== lectura de profundidad ============================== */
function readout() {
  const c = map.getCenter(), e = elevAt(c.lng, c.lat), t = tideAt(tNow());
  $('readout').textContent = isNaN(e) ? 'Fuera de la zona' : e >= 0 ? `Tierra · ${nf0(e)} m` : `Carta ${nf(-e)} m · ahora ${t != null ? nf(-e + t) : '–'} m`;
}
map.on('move', readout);
map.on('moveend', contoursSoon);
map.on('rotate', () => { $('needle').style.transform = `rotate(${-map.getBearing()}deg)`; $('sRot').value = Math.round(map.getBearing()); $('vRot').textContent = Math.round(map.getBearing()) + '°'; });

/* ============================== perfil ============================== */
let profPts = [];
function drawProfile() {
  map.getSource('prof').setData({ type: 'FeatureCollection', features: profPts.length === 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: profPts } }] : [] });
  const svg = $('profile');
  if (profPts.length < 2) { svg.innerHTML = ''; $('profNote').textContent = profPts.length ? 'Toca el segundo punto.' : 'Toca dos puntos en el mapa para trazar el perfil.'; return; }
  const [a, b] = profPts, N = 240, pts = [];
  const dist = Math.hypot((b[0] - a[0]) * 111320 * Math.cos(a[1] * RAD), (b[1] - a[1]) * 110540);
  for (let i = 0; i <= N; i++) { const f = i / N, e = elevAt(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); pts.push([f * dist, isNaN(e) ? 0 : e]); }
  const tide = S.tideCorr ? (tideAt(tNow()) ?? 0) : 0;
  const ys = pts.map(p => p[1]), mn = Math.min(...ys, -1), mxv = Math.max(...ys, 1), L = 34, T = 10, Wd = 316, Hd = 132;
  const X = d => L + d / dist * Wd, Y = e => T + (mxv - e) / (mxv - mn) * Hd;
  const line = pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const deep = Math.min(...ys), sea = Y(tide);
  svg.innerHTML = `<polygon points="${L},${T + Hd} ${line} ${L + Wd},${T + Hd}" fill="#2a4f63"/><line x1="${L}" x2="${L + Wd}" y1="${sea}" y2="${sea}" stroke="#4CE0B3" stroke-dasharray="4 3"/><polyline points="${line}" stroke="#EAF3F7" stroke-width="1.6" fill="none"/>`
    + `<text x="${L - 4}" y="${T + 8}" fill="#9DB7C6" font-size="10" text-anchor="end">${nf0(mxv)}</text><text x="${L - 4}" y="${T + Hd}" fill="#9DB7C6" font-size="10" text-anchor="end">${nf0(mn)}</text>`
    + `<text x="${L}" y="${T + Hd + 14}" fill="#9DB7C6" font-size="10">0</text><text x="${L + Wd}" y="${T + Hd + 14}" fill="#9DB7C6" font-size="10" text-anchor="end">${nf(dist / 1000, 2)} km</text>`;
  $('profNote').textContent = `Distancia ${nf(dist / 1000, 2)} km · máxima profundidad ${nf(-deep)} m (carta). Línea verde: superficie con la marea de la hora elegida.`;
}
$('bProfClear').onclick = () => { profPts = []; drawProfile(); };

/* ============================== toque en el mapa ============================== */
map.on('click', ev => {
  if (ev.originalEvent.target.closest?.('.pin')) return; // la propia marca abre su ficha
  if (S.lugares && !$('pPerfil').classList.contains('open')) { const q = map.queryRenderedFeatures([[ev.point.x - 9, ev.point.y - 9], [ev.point.x + 9, ev.point.y + 9]], { layers: ['lug'] })[0]; if (q) { lugarPop(LUG[q.properties.i]); return; } }
  const { lng, lat } = ev.lngLat;
  if ($('pPerfil').classList.contains('open')) { if (profPts.length >= 2) profPts = []; profPts.push([lng, lat]); drawProfile(); return; }
  const e = elevAt(lng, lat), t = tideAt(tNow()), fx = Math.round(gx(lng)), fy = Math.round(gy(lat)), k = fy * W + fx, inG = fx >= 0 && fy >= 0 && fx < W && fy < H;
  const div = document.createElement('div');
  div.innerHTML = isNaN(e) ? 'Fuera de la zona' : e >= 0 ? `<b>Tierra · ${nf0(e)} m</b>` : `<b>Profundidad carta ${nf(-e)} m</b>${t != null ? `<br>Ahora con marea: ${nf(-e + t)} m` : ''}${inG ? `<br>Pendiente ${nf0(SLOPE[k])}° · relieve local ${BPI[k] >= 0 ? '+' : ''}${nf(BPI[k])} m` : ''}${inG && fondoEn(fx, fy) ? `<br>Fondo: ${FONDOS[fondoEn(fx, fy)][1].toLowerCase()} (mapa general)` : ''}${inG && isCana() ? `<br>Veril: cambia ${nf(DROP[k])} m en 100 m` : ''}`;
  const bz = !isNaN(e) && e < 0 && banAt(lng, lat); if (bz) div.innerHTML += `<br><span class="bz">${isPesca() ? 'Zona prohibida' : 'Espacio protegido, consulta las normas'} · ${esc(bz.n)}</span>`;
  if (!isNaN(e) && e < 0 && inG) div.innerHTML += puntoHtml(lng, lat, -e, fx, fy);
  if (!isNaN(e) && inG) div.innerHTML += vidaHtml(lng, lat, e, fx, fy);
  div.innerHTML += `<br><span style="color:var(--mute)">${lat.toFixed(5)}, ${lng.toFixed(5)}</span><br>`;
  const gr = document.createElement('div'); gr.className = 'guardar'; gr.innerHTML = '<b>Guardar aquí</b>';
  for (const k of Object.keys(TIPOS)) { const b = document.createElement('button'); b.textContent = TIPOS[k][0]; b.style.setProperty('--c', TIPOS[k][1]); b.onclick = () => { pop.remove(); ficha({ k, lat, lon: lng, src: 'mapa' }); }; gr.appendChild(b); }
  div.appendChild(gr);
  const pop = new maplibregl.Popup({ offset: 8 }).setLngLat(ev.lngLat).setDOMContent(div).addTo(map);
  const vd = div.querySelector('.vida'); if (!vd) return;
  /* con la ficha desplegada, el mapa se mueve lo justo para que se lea entera entre los paneles */
  const encajar = otra => { if (!vd.open || !pop.isOpen()) return; const r = pop.getElement().getBoundingClientRect(), tope = 116, base = innerHeight - 104, dy = r.top < tope ? r.top - tope : r.bottom > base ? Math.min(r.bottom - base, r.top - tope) : 0, dx = r.left < 8 ? r.left - 8 : r.right > innerWidth - 66 ? Math.min(r.right - innerWidth + 66, r.left - 8) : 0; if (Math.abs(dy) + Math.abs(dx) > 2) { if (otra) map.once('moveend', () => encajar(false)); map.panBy([dx, dy], { duration: 250 }); } };
  const ver = () => { document.body.classList.toggle('ficha', vd.open); if (vd.open) { const c = vd.lastElementChild; c.style.maxHeight = ''; const sobra = pop.getElement().offsetHeight - (innerHeight - 220); if (sobra > 0) c.style.maxHeight = Math.max(90, c.offsetHeight - sobra) + 'px'; } encajar(true); };
  pop.on('close', () => setTimeout(() => { if (!document.querySelector('.vida[open]')) document.body.classList.remove('ficha'); }));
  vd.addEventListener('toggle', ver); if (vd.open) ver();
});
map.on('contextmenu', ev => ficha({ k: 'marca', lat: ev.lngLat.lat, lon: ev.lngLat.lng, src: 'mapa' }));

/* ============================== marcas, recorridos y GPS ============================== */
let marks = store.get('nautica.marcas', []), tracks = store.get('nautica.tracks', []), rec = null, pos = null, follow = false, meMk = null;
let markMk = [];
/* tres tipos: marca sin más, punto de interés y captura (una salida de pesca con lo pescado y las condiciones de ese momento) */
const TIPOS = {
  marca: ['Marca', '#FFB547', '<circle cx="13" cy="12.5" r="4.5"/>'],
  interes: ['Punto de interés', '#2EE6F0', '<path d="M13 5.6l2.1 4.4 4.8.6-3.5 3.3.9 4.8-4.3-2.4-4.3 2.4.9-4.8-3.5-3.3 4.8-.6z"/>'],
  captura: ['Salida o captura', '#5BE38A', '<path d="M5.5 12.5c2.2-3.4 6.4-4.6 10.2-1.6l4-2.6v8.4l-4-2.6c-3.8 3-8 1.8-10.2-1.6z"/>']
};
const tipo = m => TIPOS[m.k] ? m.k : 'marca';
const GRUPOS = [
  ['Pulpos, chocos y calamares', ['Pulpo', 'Pulpo cabezón (Eledone)', 'Choco o sepia', 'Choquito', 'Calamar (lura)', 'Pota']],
  ['Lubinas, sargos y parientes', ['Lubina (robaliza)', 'Baila (robaliza pinta)', 'Sargo', 'Mojarra', 'Dorada', 'Chopa', 'Boga', 'Salema', 'Besugo (ollomol)', 'Breca', 'Herrera', 'Aligote']],
  ['Peces de piedra', ['Maragota (pinto)', 'Porredana', 'Gallano', 'Julia', 'Abadejo', 'Carbonero', 'Faneca', 'Congrio', 'Cabrilla', 'Cabracho', 'Pez ballesta', 'Mero', 'Corvina', 'Verrugato', 'Bacaladilla (lirio)', 'Merluza o pescadilla']],
  ['Peces de arena', ['Salmonete', 'Lenguado', 'Rodaballo', 'Rémol', 'Solla o platija', 'Raya', 'Pez de San Pedro', 'Rubio (escacho)', 'Rape', 'Faneca brava (escarapote)']],
  ['De paso', ['Caballa (xarda)', 'Jurel (xurelo)', 'Sardina', 'Aguja', 'Lisa o mújel', 'Pejerrey (piarda)', 'Palometa', 'Bonito', 'Serviola']],
  ['Marisco', ['Centolla', 'Nécora', 'Buey de mar', 'Camarón', 'Bogavante', 'Santiaguiño', 'Percebe']]
];
const guardaMarcas = () => { try { localStorage.setItem('nautica.marcas', JSON.stringify(marks)); return true; } catch (e) { toast('No se pudo guardar: el teléfono no tiene espacio para la app', 5000); return false; } };
const pesTot = m => (m.c || []).reduce((a, q) => a + q[1], 0);
const pesLis = m => pesTot(m) ? m.c.map(q => `${q[1]} ${esc(q[0])}`).join(', ') : 'Sin capturas';
const pinEl = k => { const d = document.createElement('div'); d.innerHTML = `<svg class="pin" viewBox="0 0 26 34"><path d="M13 1C6.4 1 1 6.2 1 12.6 1 21.6 13 33 13 33s12-11.4 12-20.4C25 6.2 19.6 1 13 1z" fill="${TIPOS[k][1]}" stroke="#0A1E2E" stroke-width="2"/><g fill="#0A1E2E" stroke="none">${TIPOS[k][2]}</g></svg>`; return d; };

/* condiciones de una salida. Luna, sol y marea salen de la app; viento, ola y agua, de la previsión cargada o, si el día ya pasó, de Open-Meteo.
   Para no revelar el sitio de pesca solo se consulta el punto fijo de la malla más próximo, nunca la posición de la marca */
async function condiciones(t, lat, lon) {
  const c = { v: 1 }, ak = areaDe(lat, lon) || AR, otra = ak !== AR, A = AREAS[ak];
  if (window.SunCalc) { const m = SunCalc.getMoonIllumination(t); c.luna = +m.phase.toFixed(4); c.lunaPct = Math.round(m.fraction * 100); c.lunaAlt = Math.round(SunCalc.getMoonPosition(t, lat, lon).altitude / RAD); const s = SunCalc.getTimes(t, 42.2, -8.8); c.orto = hm(s.sunrise); c.ocaso = hm(s.sunset); c.noche = !(t >= s.sunrise && t <= s.sunset); }
  let ev = EV; if (otra) try { ev = evDe((await (await fetch(A.dir ? A.dir + 'tides.json' : 'data/tides.json')).json())[A.puertos[0][0]]); } catch (e) { ev = []; }
  const n = ev.findIndex(e => e.t > t);
  if (n > 0) { const a = ev[n - 1], b = ev[n], cer = t - a.t < 36e5 ? a : b.t - t < 36e5 ? b : null; c.marea = +tideAt(t, ev).toFixed(2); c.mareaEs = cer ? (cer.high ? 'pleamar' : 'bajamar') : b.high ? 'subiendo' : 'bajando'; c.amp = +Math.abs(b.h - a.h).toFixed(2); c.mareas = ev.filter(e => e.t.toDateString() === t.toDateString()).map(e => `${e.high ? 'pleamar' : 'bajamar'} ${hm(e.t)} (${nf(e.h)} m)`).join(', '); }
  const pone = (o, src) => { for (const [a, b] of [['ws', 'viento'], ['wg', 'racha'], ['wd', 'vdir'], ['ta', 'aire'], ['pr', 'lluvia'], ['cc', 'nubes'], ['hs', 'ola'], ['tp', 'periodo'], ['sst', 'agua'], ['pm', 'presion']]) if (Number.isFinite(o[a])) c[b] = +o[a].toFixed(1); c.fuente = src; };
  const H = 36e5, iw = WX.ok && !otra ? WX.time.findIndex(d => Math.abs(d - t) <= H / 2) : -1;
  if (iw >= 0) { const o = wxAt(iw, lat, lon); if (Number.isFinite(o.ws)) { o.pm = WX.w && WX.w[nearI(WPTS, lat, lon)].hourly.pressure_msl?.[iw]; pone(o, o.src); return c; } }
  const dia = new Date(Math.round(t / H) * H), f = dia.toISOString().slice(0, 10), viejo = Date.now() - t > 80 * 864e5, VP = ptsV(A), P = VP[nearI(VP, lat, lon)], M = A.m[nearI(A.m, lat, lon)], fin = `&start_date=${f}&end_date=${f}&timeformat=unixtime&timezone=GMT`, pide = u => fetch(u).then(q => { if (!q.ok) throw new Error(q.status); return q.json(); }).then(q => q.hourly);
  try {
    const [w, m] = await Promise.all([
      pide(`https://${viejo ? 'archive-api.open-meteo.com/v1/archive' : 'api.open-meteo.com/v1/forecast'}?latitude=${P[0]}&longitude=${P[1]}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation,cloud_cover,pressure_msl&wind_speed_unit=kn${fin}`),
      pide(`https://marine-api.open-meteo.com/v1/marine?latitude=${M[0]}&longitude=${M[1]}&hourly=wave_height,wave_period,sea_surface_temperature${fin}`).catch(() => null)]);
    const i = w.time.indexOf(dia / 1000), g = (o, k) => o && o[k] ? o[k][i] ?? undefined : undefined; if (i < 0 || g(w, 'wind_speed_10m') == null) throw new Error('sin datos');
    pone({ ws: g(w, 'wind_speed_10m'), wg: g(w, 'wind_gusts_10m'), wd: g(w, 'wind_direction_10m'), ta: g(w, 'temperature_2m'), pr: g(w, 'precipitation'), cc: g(w, 'cloud_cover'), pm: g(w, 'pressure_msl'), hs: g(m, 'wave_height'), tp: g(m, 'wave_period'), sst: g(m, 'sea_surface_temperature') }, 'Open-Meteo');
  } catch (e) { c.falta = true; }
  return c;
}
const vivas = a => a >= 2.6 ? 'vivas' : a <= 1.7 ? 'muertas' : 'medias';
const lunaTxt = c => { const p = c.luna; return `${p < 0.03 || p > 0.97 ? 'Luna nueva' : p < 0.22 ? 'Creciente' : p < 0.28 ? 'Cuarto creciente' : p < 0.47 ? 'Gibosa creciente' : p < 0.53 ? 'Luna llena' : p < 0.72 ? 'Gibosa menguante' : p < 0.78 ? 'Cuarto menguante' : 'Menguante'}, ${nf0(c.lunaPct)} %`; };
function condHtml(c) {
  if (!c) return ''; const l = [];
  if (c.viento != null) l.push(['Viento', `${card(c.vdir)} ${wsTxt(c.viento)}${c.racha != null ? `, rachas ${wsTxt(c.racha)}` : ''}`]);
  if (c.ola != null) l.push(['Mar', `ola ${nf(c.ola)} m${c.periodo != null ? ` cada ${nf0(c.periodo)} s` : ''}${c.agua != null ? `, agua ${nf(c.agua)} °C` : ''}`]);
  l.push(['Marea', c.marea != null ? `${nf(c.marea)} m, ${esc(c.mareaEs)}; mareas ${vivas(c.amp)} (${nf(c.amp)} m)${c.mareas ? `<br><small>${esc(c.mareas)}</small>` : ''}` : 'sin datos para ese día']);
  if (c.luna != null) l.push(['Luna', `${lunaTxt(c)}, ${c.lunaAlt > 0 ? 'sobre' : 'bajo'} el horizonte`]);
  if (c.orto) l.push(['Sol', `${esc(c.orto)} a ${esc(c.ocaso)}${c.noche ? ' · de noche' : ''}`]);
  if (c.aire != null) l.push(['Aire', `${nf0(c.aire)} °C${c.nubes != null ? `, nubes ${nf0(c.nubes)} %` : ''}${c.lluvia > 0 ? `, lluvia ${nf(c.lluvia)} mm` : ''}${c.presion != null ? `, ${nf0(c.presion)} hPa` : ''}`]);
  return `<dl class="cond">${l.map(q => `<dt>${q[0]}</dt><dd>${q[1]}</dd>`).join('')}</dl>${c.falta ? '<p class="note">Faltan viento y mar: se completarán solos cuando haya conexión.</p>' : c.fuente ? `<p class="note">Viento y mar: ${esc(c.fuente)}, previsión o modelo del momento, no medidos en el sitio.</p>` : ''}`;
}
const condCorto = c => !c ? '' : '<br>' + [c.luna != null && lunaTxt(c), c.mareaEs && `marea ${esc(c.mareaEs)}, ${vivas(c.amp)}`, c.viento != null && `viento ${card(c.vdir)} ${wsTxt(c.viento)}`, c.ola != null && `ola ${nf(c.ola)} m`].filter(Boolean).join('<br>');
let completando = false;
async function completar() { // capturas guardadas sin cobertura
  if (completando) return; completando = true; let n = 0;
  try { for (const m of marks.filter(q => q.k === 'captura' && (!q.cond || q.cond.falta)).slice(0, 10)) { const c = await condiciones(new Date(m.t), m.lat, m.lon); if (!c.falta) { m.cond = c; n++; } else { if (!m.cond) m.cond = c; break; } } } finally { completando = false; }
  if (n) { guardaMarcas(); drawMarks(); toast(`Condiciones completadas en ${n} ${n > 1 ? 'salidas' : 'salida'}`); }
  if (n === 10) setTimeout(completar, 5000);
  completarDias();
}
addEventListener('online', () => setTimeout(completar, 3000));

/* ficha para crear o editar */
let F = null, fSeq = 0;
const locTxt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hm(d)}`;
function ficha(o) {
  closePanels(); F = { ...o, k: tipo(o), n: new Map(o.c || []), mod: o.mod || S.fish, val: o.val || 0 };
  $('fName').value = o.name || ''; $('fNote').value = o.note || ''; $('fT').value = locTxt(new Date(o.t || Date.now())); $('fT').max = locTxt(new Date()); $('fH').value = o.h ?? ''; $('fKg').value = o.kg ?? ''; $('fQ').value = ''; $('fProf').value = o.prof ?? ''; $('fVis').value = o.vis || ''; $('fMed').checked = !!o.med; $('fBas').checked = !!o.bas; $('fComp').checked = false;
  fModo(); $('fTit').textContent = o.id ? 'Editar' : 'Guardar aquí'; const e = elevAt(o.lon, o.lat);
  $('fPos').textContent = `${o.lat.toFixed(5)}, ${o.lon.toFixed(5)}${isNaN(e) || e >= 0 ? '' : ` · ${nf(-e)} m en la carta`}${o.src === 'centro' ? ' · centro del mapa' : o.src === 'gps' ? ' · tu posición GPS' : ''}`;
  $('fEsp').innerHTML = GRUPOS.concat([['Otras', [...new Set(marks.flatMap(m => (m.c || []).map(q => q[0])).concat([...F.n.keys()]))].filter(n => !GRUPOS.some(g => g[1].includes(n)))]]).map(g => `<div class="eg"${g[1].length ? '' : ' hidden'}><h3>${g[0]}</h3>${g[1].map(espFila).join('')}</div>`).join('');
  fTipo(); fCuenta(); $('pFicha').classList.add('open'); $('pFicha').scrollTop = 0;
}
const espFila = n => `<div class="es" data-n="${esc(n)}"><button class="en" aria-pressed="false"><i></i>${esc(n)}</button><span class="ct"><button data-m="-1" aria-label="Quitar ${esc(n)}">−</button><b></b><button data-m="1" aria-label="Añadir ${esc(n)}">+</button></span></div>`;
function fTipo() { $('fTipo').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.k === F.k); b.setAttribute('aria-pressed', b.dataset.k === F.k); }); $('fCap').hidden = F.k !== 'captura'; fModo(); $('fName').placeholder = F.k === 'captura' ? 'Nombre del sitio (opcional)' : F.k === 'interes' ? 'Ej.: piedra alta, fondeo, entrada…' : 'Nombre (opcional)'; if (F.k === 'captura') fCond(); fBoton(); }
const fTot = () => [...F.n.values()].reduce((a, b) => a + b, 0);
function fBoton() { $('fOk').textContent = F.k !== 'captura' ? 'Guardar' : !ACT(F.mod).pesca ? 'Guardar salida' : fTot() ? `Guardar captura (${fTot()})` : 'Guardar salida sin capturas'; }
function fCuenta() {
  document.querySelectorAll('#fEsp .es').forEach(e => { const v = F.n.get(e.dataset.n) || 0; e.classList.toggle('on', v > 0); e.querySelector('.en').setAttribute('aria-pressed', v > 0); e.querySelector('.ct b').textContent = v || ''; });
  $('fSum').textContent = fTot() ? [...F.n].map(q => `${q[1]} ${q[0]}`).join(', ') : 'Nada marcado todavía. Guarda también los días sin pesca: sin ellos no se puede saber qué influye.'; fBoton(); fRec();
}
async function fCond() {
  const t = new Date($('fT').value), n = ++fSeq; if (isNaN(t)) { $('fCond').innerHTML = '<p class="note">Pon la fecha y la hora.</p>'; return; }
  $('fCond').innerHTML = '<p class="note">Buscando las condiciones…</p>'; const c = await condiciones(t, F.lat, F.lon); if (n !== fSeq) return; F.cond = c; F.condT = +t; $('fCond').innerHTML = condHtml(c);
}
$('fTipo').onclick = e => { const k = e.target.dataset.k; if (k) { F.k = k; fTipo(); } };
$('fT').onchange = fCond;
$('fMod').onchange = () => { F.mod = $('fMod').value; fModo(); };
const fModo = () => {
  $('fMod').innerHTML = ACTOS.concat(ACTOS.includes(F.mod) ? [] : [F.mod]).map(k => `<option value="${k}"${k === F.mod ? ' selected' : ''}>${esc(ACT(k).n)}</option>`).join('');
  const p = !!ACT(F.mod).pesca; $('fPesca').hidden = !p; $('fVal').querySelectorAll('button').forEach(b => { const on = +b.dataset.v <= F.val; b.classList.toggle('on', on); b.setAttribute('aria-pressed', +b.dataset.v === F.val); }); fBoton();
};
$('fVal').onclick = e => { const v = +e.target.dataset.v; if (v) { F.val = F.val === v ? 0 : v; fModo(); } };
const suma = (n, d) => { const v = Math.max(0, Math.min(999, (F.n.get(n) || 0) + d)); v ? F.n.set(n, v) : F.n.delete(n); fCuenta(); };
$('fEsp').onclick = e => { const es = e.target.closest('.es'); if (!es) return; const n = es.dataset.n, m = e.target.dataset.m; suma(n, m ? +m : F.n.has(n) ? -999 : 1); };
const llano = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
$('fQ').oninput = () => { const q = llano($('fQ').value.trim()); document.querySelectorAll('#fEsp .eg').forEach(g => { let v = 0; g.querySelectorAll('.es').forEach(e => { e.hidden = !llano(e.dataset.n).includes(q); v += !e.hidden; }); g.hidden = !v; }); $('fOtra').hidden = !q || [...document.querySelectorAll('#fEsp .es')].some(e => llano(e.dataset.n) === q); $('fOtra').textContent = `Añadir «${$('fQ').value.trim()}»`; };
$('fOtra').onclick = () => { const n = $('fQ').value.trim().slice(0, 40); if (!n) return; const g = $('fEsp').lastElementChild; g.insertAdjacentHTML('beforeend', espFila(n)); $('fQ').value = ''; $('fQ').oninput(); suma(n, 1); };
const numOpc = id => { const v = parseFloat($(id).value.replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : undefined; };
$('fOk').onclick = async () => {
  const cap = F.k === 'captura', t = cap ? new Date($('fT').value) : new Date(F.t || Date.now()); if (isNaN(t) || +t > Date.now() + 6e4) { toast('Revisa la fecha y la hora'); return; }
  const n = marks.filter(m => tipo(m) === F.k).length + 1, m = { id: F.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6), k: F.k, name: $('fName').value.trim() || F.name || (cap ? (ACT(F.mod).pesca ? 'Pesca ' : 'Salida ') : F.k === 'interes' ? 'Punto ' : 'Marca ') + n, lat: F.lat, lon: F.lon, t: +t, src: F.src };
  const nt = $('fNote').value.trim(); if (nt) m.note = nt;
  if (cap) { m.mod = F.mod; m.c = ACT(F.mod).pesca ? [...F.n] : []; m.h = numOpc('fH'); m.kg = ACT(F.mod).pesca ? numOpc('fKg') : undefined; m.val = F.val || undefined; m.vis = $('fVis').value || undefined; m.med = $('fMed').checked || undefined; m.bas = $('fBas').checked || undefined; const ez = elevAt(F.lon, F.lat); m.prof = numOpc('fProf') ?? (ez < 0 ? +(-ez).toFixed(1) : undefined); if (F.dia && Math.abs(F.t - t) < 6e4) m.dia = F.dia; if (recEsp(m).length) m.rec = F.rec === 'hecha' ? 'hecha' : 'pend'; m.cond = F.cond && F.condT === +t ? F.cond : await condiciones(t, F.lat, F.lon); navigator.storage?.persist?.().catch(() => { }); }
  const i = marks.findIndex(q => q.id && q.id === m.id), antes = marks.slice(); if (i >= 0) marks[i] = m; else marks.push(m);
  if (!guardaMarcas()) { marks = antes; return; }
  if (cap) { if (!m.dia) completarDias(); if ($('fComp').checked) comparte(m); if (!F.id) aporta(m); }
  closePanels(); drawMarks(); toast(cap ? (m.rec === 'pend' ? 'Guardada. Recuerda declararla en PescaREC: lo tienes en Marcas' : pesTot(m) ? 'Captura guardada con sus condiciones' : 'Salida guardada') : `${TIPOS[m.k][0]} guardad${m.k === 'interes' ? 'o' : 'a'}`);
};

/* diario: medias por salida y prueba de azar para la luna */
const FASES = [['Luna nueva', p => p < 0.125 || p >= 0.875], ['Creciente', p => p >= 0.125 && p < 0.375], ['Luna llena', p => p >= 0.375 && p < 0.625], ['Menguante', p => p >= 0.625 && p < 0.875]], MINSAL = 20;
function pruebaLuna(d) { // parte de la variación que explica el ciclo lunar (una y dos veces por mes) frente a 999 repartos al azar
  const n = d.length, y0 = d.reduce((a, q) => a + q.y, 0) / n, B = [];
  for (const f of [q => Math.cos(6.28319 * q.p), q => Math.sin(6.28319 * q.p), q => Math.cos(12.56637 * q.p), q => Math.sin(12.56637 * q.p)]) { const v = d.map(f), m = v.reduce((a, b) => a + b, 0) / n; let w = v.map(x => x - m); for (const b of B) { const k = w.reduce((a, x, i) => a + x * b[i], 0); w = w.map((x, i) => x - k * b[i]); } const l = Math.hypot(...w); if (l > 1e-6) B.push(w.map(x => x / l)); }
  const y = d.map(q => q.y - y0), ss = y.reduce((a, b) => a + b * b, 0); if (!ss) return null; const R = v => B.reduce((a, b) => a + v.reduce((c, x, i) => c + x * b[i], 0) ** 2, 0) / ss, r = R(y); let mas = 1;
  for (let k = 0; k < 999; k++) { for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [y[i], y[j]] = [y[j], y[i]]; } if (R(y) >= r) mas++; }
  return { r, p: mas / 1000 };
}
let dEsp = '';
function diario() {
  const C = marks.filter(m => m.k === 'captura' && (m.mod || 'sub') === S.fish && (isPesca() || m.val)), el = $('diario'); if (!C.length) { el.innerHTML = `<p class="note">Cuando guardes salidas de ${esc(ACT().n.toLowerCase())}${isPesca() ? '' : ' con su valoración'}, aquí verás con qué condiciones te va mejor.</p>`; return; }
  const tot = new Map(); C.forEach(m => m.c.forEach(q => tot.set(q[0], (tot.get(q[0]) || 0) + q[1]))); const esp = [...tot].sort((a, b) => b[1] - a[1]); if (!tot.has(dEsp)) dEsp = '';
  const hr = isPesca() && C.every(m => m.h > 0), y = m => !isPesca() ? m.val : (dEsp ? (m.c.find(q => q[0] === dEsp) || [0, 0])[1] : pesTot(m)) / (hr ? m.h : 1), ud = hr ? 'por hora' : 'por salida', cab = isPesca() ? `, <b>${C.reduce((a, m) => a + pesTot(m), 0)}</b> capturas, <b>${C.filter(m => !pesTot(m)).length}</b> sin pesca. Media de ejemplares ${ud}.` : '. Media de tu valoración, de 1 a 5.';
  const barras = (tit, G) => { const v = G.map(([n, f]) => { const l = C.filter(m => m.cond && f(m.cond)); return [n, l.length, l.length ? l.reduce((a, m) => a + y(m), 0) / l.length : 0]; }), mx = Math.max(...v.map(q => q[2]), 1e-9); return v.some(q => q[1]) ? `<h3>${tit}</h3>${v.map(q => `<div class="br"><span>${q[0]}</span><u><i style="width:${Math.round(q[2] / mx * 100)}%"></i></u><b>${q[1] ? nf(q[2]) : '–'}</b><small>${q[1]} sal.</small></div>`).join('')}` : ''; };
  const L = C.filter(m => m.cond && m.cond.luna != null), pr = L.length >= MINSAL ? pruebaLuna(L.map(m => ({ p: m.cond.luna, y: y(m) }))) : null;
  el.innerHTML = `<p><b>${C.length}</b> ${C.length === 1 ? 'salida' : 'salidas'}${cab}</p>`
    + (esp.length ? `<select id="dEsp" aria-label="Especie"><option value="">Todas las especies</option>${esp.map(q => `<option${q[0] === dEsp ? ' selected' : ''} value="${esc(q[0])}">${esc(q[0])} (${q[1]})</option>`).join('')}</select>` : '')
    + barras('Según la luna', FASES.map(([n, f]) => [n, c => c.luna != null && f(c.luna)])) + `<p class="note">${L.length < MINSAL ? `Aún no se puede sacar nada en claro de la luna: ${MINSAL - L.length === 1 ? 'falta 1 salida' : `faltan ${MINSAL - L.length} salidas`} para una primera comprobación.` : !pr ? 'Todas las salidas dan lo mismo: no hay nada que comparar.' : pr.p < 0.05 ? `La luna explica un ${nf0(pr.r * 100)} % de las diferencias entre salidas, y es raro que salga por casualidad. Puede deberse también a la época o a las mareas vivas.` : `Con estas ${L.length} salidas, la diferencia entre lunas no se distingue de la casualidad.`}</p>`
    + barras('Según la marea', [['Subiendo', c => c.mareaEs === 'subiendo'], ['Pleamar', c => c.mareaEs === 'pleamar'], ['Bajando', c => c.mareaEs === 'bajando'], ['Bajamar', c => c.mareaEs === 'bajamar']]) + barras('Mareas vivas o muertas', ['vivas', 'medias', 'muertas'].map(k => [k[0].toUpperCase() + k.slice(1), c => c.amp != null && vivas(c.amp) === k]))
    + barras('Según el viento', [['Flojo (menos de 8 kn)', c => c.viento < 8], ['Moderado (8 a 15 kn)', c => c.viento >= 8 && c.viento <= 15], ['Fuerte (más de 15 kn)', c => c.viento > 15]])
    + influyeHtml();
}
$('diario').addEventListener('change', e => { if (e.target.id === 'dEsp') { dEsp = e.target.value; diario(); } });

/* copia de seguridad en un archivo */
$('bCopia').onclick = () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'marea-evolution', v: 1, marcas: marks, recorridos: tracks })], { type: 'application/json' })); a.href = u; a.download = `marcas-marea-${locTxt(new Date()).slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('Copia guardada en Descargas'); };
const limpia = q => { // un archivo ajeno no se da por bueno: solo pasan los campos conocidos y con su tipo
  const N = v => Number.isFinite(v) ? v : undefined, T = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined; if (!q || N(q.lat) == null || N(q.lon) == null || Math.abs(q.lat) > 90 || Math.abs(q.lon) > 180 || N(q.t) == null || Math.abs(q.t) > 8e15) return null;
  const m = { id: T(q.id, 30), k: tipo(q), name: T(q.name, 80) || 'Marca', lat: q.lat, lon: q.lon, t: q.t, src: T(q.src, 10), note: T(q.note, 1000) };
  if (m.k === 'captura') { m.mod = CF.actividades[q.mod] ? q.mod : 'sub'; m.val = [1, 2, 3, 4, 5].includes(q.val) ? q.val : undefined; m.vis = VISIB.some(v => v[0] === q.vis) ? q.vis : undefined; m.med = q.med === true || undefined; m.bas = q.bas === true || undefined; m.prof = N(q.prof); m.rec = ['pend', 'hecha'].includes(q.rec) ? q.rec : undefined; m.dia = limpiaDia(q.dia); m.h = N(q.h); m.kg = N(q.kg); m.c = (Array.isArray(q.c) ? q.c : []).filter(z => Array.isArray(z) && typeof z[0] === 'string' && z[1] > 0 && Number.isFinite(z[1])).slice(0, 100).map(z => [z[0].slice(0, 40), Math.min(999, Math.round(z[1]) || 1)]); if (q.cond && typeof q.cond === 'object') { m.cond = {}; for (const k of ['v', 'luna', 'lunaPct', 'lunaAlt', 'marea', 'amp', 'viento', 'racha', 'vdir', 'aire', 'lluvia', 'nubes', 'ola', 'periodo', 'agua', 'presion']) if (N(q.cond[k]) != null) m.cond[k] = q.cond[k]; for (const k of ['orto', 'ocaso', 'mareaEs', 'mareas', 'fuente']) if (T(q.cond[k], 200)) m.cond[k] = T(q.cond[k], 200); for (const k of ['noche', 'falta']) if (q.cond[k] === true) m.cond[k] = true; if (m.cond.marea == null || m.cond.amp == null) { delete m.cond.marea; delete m.cond.amp; } if (m.cond.lunaPct == null) delete m.cond.luna; } }
  return m;
};
$('bTraer').onclick = () => $('fTraer').click();
$('fTraer').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.marcas)) throw 0; const cl = m => m.id || `${m.t}|${m.lat}|${m.lon}`, ya = new Set(marks.map(cl)), nu = j.marcas.map(limpia).filter(m => m && !ya.has(cl(m))), antes = marks; marks = marks.concat(nu); if (!guardaMarcas()) { marks = antes; return; } drawMarks(); toast(nu.length ? `Recuperadas: ${nu.length}` : 'Ya las tenías todas'); } catch (x) { toast('Ese archivo no es una copia de Marea Evolution', 3500); }
};
function drawMarks() {
  markMk.forEach(m => m.remove());
  const ver = m => !S.mkF || S.mkF === tipo(m);
  markMk = marks.filter(ver).map(m => { const e = elevAt(m.lon, m.lat), k = tipo(m), i = marks.indexOf(m), pp = new maplibregl.Popup({ offset: 24 }).setHTML(`<b>${esc(m.name)}</b><br><span style="color:${TIPOS[k][1]}">${TIPOS[k][0]}</span> · ${new Date(m.t).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}${isNaN(e) || e >= 0 ? '' : '<br>Carta ' + nf(-e) + ' m'}${k === 'captura' ? `<br>${esc(ACT(m.mod).n)}${m.val ? ' · ' + '★'.repeat(m.val) : ''}${m.vis ? ` · se veía ${esc(visTxt(m.vis))}` : ''}${ACT(m.mod).pesca ? `<br><b>${pesLis(m)}</b>` : ''}${m.kg ? ` · ${nf(m.kg)} kg` : ''}${condCorto(m.cond)}` : ''}${m.note ? `<br>${esc(m.note)}` : ''}<br><button data-ed="${i}">${k === 'captura' ? 'Ver todo y editar' : 'Editar'}</button>`); pp.on('open', () => requestAnimationFrame(() => { const t = pp.getElement()?.getBoundingClientRect().top; if (t < 118) map.panBy([0, t - 118], { duration: 250 }); })); return new maplibregl.Marker({ element: pinEl(k), anchor: 'bottom' }).setLngLat([m.lon, m.lat]).setPopup(pp).addTo(map); });
  const feats = tracks.map(tr => ({ type: 'Feature', properties: { c: '#FFB547' }, geometry: { type: 'LineString', coordinates: tr.pts.map(p => [p[1], p[0]]) } }));
  if (rec && rec.pts.length > 1) feats.push({ type: 'Feature', properties: { c: '#E25B4B' }, geometry: { type: 'LineString', coordinates: rec.pts.map(p => [p[1], p[0]]) } });
  map.getSource('track').setData({ type: 'FeatureCollection', features: feats });
  $('mkF').innerHTML = [['', 'Todas'], ['marca', 'Marcas'], ['interes', 'Interés'], ['captura', 'Salidas']].map(([k, n]) => `<button data-mf="${k}" class="${(S.mkF || '') === k ? 'on' : ''}" aria-pressed="${(S.mkF || '') === k}">${n} ${k ? marks.filter(m => tipo(m) === k).length : marks.length}</button>`).join('');
  $('mkList').innerHTML = marks.map((m, i) => [m, i]).filter(q => ver(q[0])).sort((a, b) => b[0].t - a[0].t).map(([m, i]) => `<div class="mk"><em style="background:${TIPOS[tipo(m)][1]}"></em><span>${esc(m.name)}<br><small class="note">${tipo(m) === 'captura' ? `${ACT(m.mod).pesca ? pesLis(m) : esc(ACT(m.mod).n) + (m.val ? ' · ' + '★'.repeat(m.val) : '')}${m.cond && m.cond.luna != null ? ' · ' + lunaTxt(m.cond) : ''}` : TIPOS[tipo(m)][0]} · ${new Date(m.t).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}</small></span><button data-go="${i}">Ir</button><button data-ed="${i}">Editar</button><button data-del="${i}" aria-label="Borrar ${esc(m.name)}">✕</button></div>`).join('') || '<p class="note">Aún no hay nada guardado aquí.</p>';
  diario(); pintaRec();
  $('trList').innerHTML = tracks.map((tr, i) => `<div class="mk"><span>${esc(tr.name)}<br><small class="note">${tr.pts.length} puntos</small></span><button data-tgo="${i}">Ver</button><button data-tdel="${i}">Borrar</button></div>`).join('');
}
const nueva = () => { if (pos) ficha({ k: 'marca', lat: pos.latitude, lon: pos.longitude, src: 'gps' }); else { const c = map.getCenter(); ficha({ k: 'marca', lat: c.lat, lon: c.lng, src: 'centro' }); } };
$('bMarkGps').onclick = () => { if (pos) nueva(); else { startGps(); toast('Buscando posición GPS… vuelve a pulsar en unos segundos', 3000); } };
$('bMark').onclick = nueva;
document.addEventListener('click', ev => {
  const d = ev.target.dataset || {};
  if (d.go != null) { const m = marks[d.go], ak = areaDe(m.lat, m.lon); closePanels(); if (ak && ak !== AR) irZona(ZONES.findIndex(z => arDe(z) === ak), { lat: m.lat, lon: m.lon }); else map.flyTo({ center: [m.lon, m.lat], zoom: 16 }); }
  if (d.del != null && confirm(`¿Borrar «${marks[d.del].name}»? No se puede deshacer.`)) { marks.splice(d.del, 1); guardaMarcas(); drawMarks(); }
  if (d.ed != null) { document.querySelectorAll('.maplibregl-popup-close-button').forEach(b => b.click()); const m = marks[d.ed]; if (!m.id) m.id = Date.now().toString(36) + d.ed; ficha(m); }
  if (d.mf != null) { S.mkF = d.mf; save(); drawMarks(); }
  if (d.tgo != null) { const b = new maplibregl.LngLatBounds(); tracks[d.tgo].pts.forEach(p => b.extend([p[1], p[0]])); closePanels(); map.fitBounds(b, { padding: 60 }); }
  if (d.tdel != null) { tracks.splice(d.tdel, 1); store.set('nautica.tracks', tracks); drawMarks(); }
});
let watchId = null;
function onPos(p) {
  const first = !pos; pos = p.coords;
  const ll = [pos.longitude, pos.latitude];
  if (!meMk) { const el = document.createElement('div'); el.className = 'me'; meMk = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map); } else meMk.setLngLat(ll);
  if (first || follow) map.easeTo({ center: ll, zoom: first ? Math.max(map.getZoom(), 14) : map.getZoom(), duration: first ? 800 : 300 });
  if (first) { const ak = areaDe(ll[1], ll[0]); if (ak && ak !== AR) toast('Estás en ' + AREAS[ak].n + '. Elige esa zona arriba para ver su fondo.', 6000); }
  $('nav').classList.remove('hidden');
  $('spd').textContent = pos.speed != null ? nf(pos.speed * 1.94384) : '–';
  $('hdg').textContent = (pos.heading != null && !isNaN(pos.heading) ? Math.round(pos.heading) : '–') + '°';
  const e = elevAt(ll[0], ll[1]), t = tideAt(new Date());
  $('navDepth').textContent = isNaN(e) || e >= 0 ? '' : `· fondo ${nf(-e + (t ?? 0))} m`;
  if (rec) { const l = rec.pts[rec.pts.length - 1]; if (!l || Math.hypot(l[0] - pos.latitude, (l[1] - pos.longitude) * 0.74) > 0.00005) { rec.pts.push([pos.latitude, pos.longitude, Date.now()]); drawMarks(); } }
}
function startGps() {
  if (!navigator.geolocation) { toast('Este navegador no da la posición'); return; }
  if (watchId == null) watchId = navigator.geolocation.watchPosition(onPos, er => toast(er.code === 1 ? 'Permite la ubicación (y usa https)' : 'Sin señal GPS'), { enableHighAccuracy: true, maximumAge: 2000 });
}
$('bGps').onclick = () => { if (!pos) { startGps(); follow = true; } else follow = !follow; $('bGps').classList.toggle('on', follow); $('bGps').querySelector('span').textContent = follow ? 'Siguiendo' : 'GPS activo'; if (follow && pos) map.easeTo({ center: [pos.longitude, pos.latitude] }); };
map.on('dragstart', () => { if (follow) { follow = false; $('bGps').classList.remove('on'); $('bGps').querySelector('span').textContent = 'GPS activo'; } });
$('bRec').onclick = () => {
  if (!rec) { rec = { name: 'Recorrido ' + new Date().toLocaleString('es-ES'), pts: [] }; $('bRec').textContent = 'Parar y guardar recorrido'; startGps(); toast('Grabando recorrido'); }
  else { if (rec.pts.length > 1) { tracks.push(rec); store.set('nautica.tracks', tracks); } rec = null; $('bRec').textContent = 'Empezar a grabar recorrido'; drawMarks(); toast('Recorrido guardado'); }
};
const copy = async (txt, ok) => { try { await navigator.clipboard.writeText(txt); toast(ok); } catch (e) { toast('No se pudo copiar'); } };
$('bGeo').onclick = () => copy(JSON.stringify({ type: 'FeatureCollection', features: marks.map(m => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [m.lon, m.lat] }, properties: { name: m.name, tipo: TIPOS[tipo(m)][0], t: new Date(m.t).toISOString(), nota: m.note, capturas: m.c, horas: m.h, kg: m.kg, condiciones: m.cond } })) }), 'Marcas copiadas');
$('bGpx').onclick = () => copy(`<?xml version="1.0"?><gpx version="1.1" creator="fondo-rias-baixas">${tracks.map(tr => `<trk><name>${esc(tr.name)}</name><trkseg>${tr.pts.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] ? `<time>${new Date(p[2]).toISOString()}</time>` : ''}</trkpt>`).join('')}</trkseg></trk>`).join('')}</gpx>`, 'Recorridos copiados');

/* ============================== tiempo y mar (Open-Meteo) ============================== */
const WPTS = ptsV(AREA), MPTS = AREA.m, WXK = 'nautica.wx' + (AREA.dir ? '.' + AR : '');
const nearI = (pts, la, lo) => { let b = 0, bd = 1e9; pts.forEach((p, i) => { const d = (p[0] - la) ** 2 + ((p[1] - lo) * 0.74) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
async function loadWx() {
  const q = pts => `latitude=${pts.map(p => p[0]).join(',')}&longitude=${pts.map(p => p[1]).join(',')}`;
  try {
    const [fw, fm, fr] = await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?${q(WPTS)}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation,cloud_cover,visibility,pressure_msl,uv_index&wind_speed_unit=kn&timezone=Europe%2FMadrid&forecast_days=7&past_days=3`).then(r => r.json()),
      fetch(`https://marine-api.open-meteo.com/v1/marine?${q(MPTS)}&hourly=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction,sea_level_height_msl&timezone=Europe%2FMadrid&forecast_days=7&past_days=3`).then(r => r.json()).catch(() => []),
      fetch(`https://api.open-meteo.com/v1/forecast?${q(RPTS)}&hourly=shortwave_radiation,cloud_cover_low,cloud_cover_mid&models=${MODS.join(',')}&timezone=Europe%2FMadrid&forecast_days=7&past_days=3`).then(r => r.json()).catch(() => [])
    ]);
    WX.w = [].concat(fw); WX.m = [].concat(fm); WX.r = [].concat(fr).filter(q => q && q.hourly && q.hourly.time.length === WX.w[0]?.hourly?.time.length);
    if (!WX.w[0] || !WX.w[0].hourly) throw new Error('sin datos');
    WX.time = WX.w[0].hourly.time.map(s => new Date(s)); WX.ok = true;
    WX.t = Date.now(); store.set(WXK, { t: WX.t, w: WX.w, m: WX.m, r: WX.r });
  } catch (e) {
    const c = store.get(WXK, null);
    if (c && Date.now() - c.t < 3 * 864e5) { WX.w = c.w; WX.m = c.m; WX.r = c.r || []; WX.t = c.t; WX.time = WX.w[0].hourly.time.map(s => new Date(s)); WX.ok = true; toast('Sin conexión: previsión guardada'); }
    else if (MSX) { WX.w = null; WX.m = []; WX.r = []; WX.time = MSX.points[0].t.map(s => new Date(s)); WX.ok = true; }
  }
  TMP = null; goNow(); PLAN = null; pintaAvisos(); if (isOpen('pSemana')) semanaFull();
  completar();
}
const okM = h => h && h.wave_height;
const tkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
function msx(k, la, lo, f) {
  if (!MSX) return null;
  let best = null, bd = 1e9;
  for (const p of MSX.points) { const i = p.ix.get(k); if (i == null || p[f][i] == null) continue; const d = (p.lat - la) ** 2 + ((p.lon - lo) * 0.74) ** 2; if (d < bd) { bd = d; best = p[f][i]; } }
  return best;
}
function wxAt(i, la, lo) {
  if (!WX.ok) return null;
  const g = (o, k) => o && o[k] ? o[k][i] : null;
  const w = WX.w ? WX.w[nearI(WPTS, la, lo)].hourly : null;
  let m = WX.m && WX.m[nearI(MPTS, la, lo)]; m = m && okM(m.hourly) && m.hourly.wave_height[i] != null ? m.hourly : ((WX.m || []).find(x => x && okM(x.hourly) && x.hourly.wave_height[i] != null) || {}).hourly;
  const off = WX.m && WX.m[3] && okM(WX.m[3].hourly) && WX.m[3].hourly.wave_height[i] != null ? WX.m[3].hourly : m;
  const o = { ws: g(w, 'wind_speed_10m'), wd: g(w, 'wind_direction_10m'), wg: g(w, 'wind_gusts_10m'), ta: g(w, 'temperature_2m'), pr: g(w, 'precipitation'), hs: g(m, 'wave_height'), hd: g(m, 'wave_direction'), tp: g(m, 'wave_period'), sw: g(m, 'swell_wave_height'), swd: g(m, 'swell_wave_direction'), swp: g(m, 'swell_wave_period'), cc: g(w, 'cloud_cover'), uv: g(w, 'uv_index'), pm: g(w, 'pressure_msl'), vis: g(w, 'visibility'), curd: g(m, 'ocean_current_direction'), sst: g(m, 'sea_surface_temperature'), cur: g(m, 'ocean_current_velocity') != null ? g(m, 'ocean_current_velocity') / 1.852 : null, hsOff: g(off, 'wave_height'), hdOff: g(off, 'wave_direction'), src: 'Open-Meteo' };
  if (MSX) {
    const k = tkey(WX.time[i]);
    // La dirección de la ola (hd, hdOff) se queda con Open-Meteo: MeteoSIX dice darla en grados, pero manda valores como -0.62
    for (const f of ['ws', 'wd', 'hs', 'tp', 'sst']) { const v = msx(k, la, lo, f); if (v != null) { o[f] = v; o.src = 'MeteoGalicia'; } }
    const ho = msx(k, MPTS[3][0], MPTS[3][1], 'hs'); if (ho != null) o.hsOff = ho;
  }
  if (o.wg != null && o.ws != null) o.wg = Math.max(o.wg, o.ws);
  return o;
}
let windMk = [];
function drawWind() {
  windMk.forEach(m => m.remove()); windMk = [];
  if (!WX.ok || !S.wind) return;
  const i = tI();
  WPTS.forEach((p, k) => {
    const x = wxAt(i, p[0], p[1]), ws = x.ws, wd = x.wd; if (ws == null) return;
    const col = WINDC[ws < 8 ? 0 : ws < 15 ? 1 : ws < 22 ? 2 : 3];
    const el = document.createElement('div'); el.className = 'warrow';
    el.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" style="transform:rotate(${wd + 180}deg)"><path d="M12 2 L18 14 L13 12 L13 22 L11 22 L11 12 L6 14 Z" fill="${col}"/></svg>${nf0(ws)}`;
    windMk.push(new maplibregl.Marker({ element: el }).setLngLat([p[1], p[0]]).addTo(map));
  });
}
function strip() {
  const t = tNow(), c = map.getCenter(), w = wxAt(tI(), c.lat, c.lng), td = tideAt(t), nt = nextTide(t);
  const day = t.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }) + ' ' + pad(t.getHours()) + ':00';
  const parts = [`<b>${day}</b>`];
  if (w) parts.push(`Viento ${card(w.wd)} <b>${wsTxt(w.ws)}</b> (${wsTxt(w.wg, false)})`, `Ola <b>${nf(w.hs)}</b> m`, `Agua ${nf(w.sst)} °C`);
  if (td != null) parts.push(`Marea <b>${nf(td)}</b> m ${nt ? (nt.high ? '↑' : '↓') + ' ' + (nt.high ? 'pleamar ' : 'bajamar ') + hm(nt.t) : ''}`);
  const [ok, why] = legalDay(t), light = isLight(t);
  if (isCana()) parts.push(light ? '<span style="color:#7BE3A6">Pesca con caña: todos los días</span>' : '<span style="color:#9DB7C6">De noche: no desde barco</span>');
  else if (!isPesca()) { const v = valora(tI(), puntoAct()); if (v) parts.push(`<span style="color:${Motor.ESTADO[v.e][1]}">${esc(ACT().n)}: ${Motor.ESTADO[v.e][0].toLowerCase()}</span>`); }
  else parts.push(ok && light ? '<span style="color:#7BE3A6">Pesca submarina permitida</span>' : `<span style="color:#9DB7C6">Pesca sub. no (${ok ? 'noche' : why})</span>`);
  $('strip').innerHTML = parts.map(x => `<span>${x}</span>`).join('');
}
function drawWxTable() {
  if (!WX.ok) { $('wxTable').innerHTML = '<p class="note">Sin previsión (sin conexión).</p>'; return; }
  const c = map.getCenter(), rows = [];
  for (let i = tI(); i < Math.min(WX.time.length, tI() + 48); i++) {
    const t = WX.time[i], w = wxAt(i, c.lat, c.lng);
    rows.push(`<tr${t.getHours() === 0 ? ' style="border-top:2px solid var(--accent)"' : ''}><td class="l">${t.toLocaleDateString('es-ES', { weekday: 'short' })} ${pad(t.getHours())}h</td><td><span style="display:inline-block;transform:rotate(${(w.wd || 0) + 180}deg)">↑</span> ${card(w.wd)}</td><td><b>${wsTxt(w.ws, false)}</b>/${wsTxt(w.wg, false)}</td><td>${nf(w.hs)}</td><td>${nf0(w.tp)}</td><td>${nf(w.sw)} ${card(w.swd)}</td><td>${nf(w.sst)}</td><td>${nf(w.cur)}</td><td>${nf(tideAt(t))}</td><td>${nf(w.pr)}</td></tr>`);
  }
  const src = wxAt(tI(), c.lat, c.lng).src;
  $('wxTable').innerHTML = `<p class="note">Viento, ola y agua de este punto: ${src === 'MeteoGalicia' ? 'MeteoGalicia (MeteoSIX, WRF 1 km y SWAN)' : 'Open-Meteo'}${MSX ? ' · predicción de MeteoGalicia del ' + esc(MSX.built.replace('T', ' ')) : ''}</p><table><thead><tr><th>Hora</th><th>Dir.</th><th>Viento/rachas ${S.unit === 'kmh' ? 'km/h' : 'kn'}</th><th>Ola m</th><th>Per. s</th><th>Mar fondo m</th><th>Agua °C</th><th>Corr. kn</th><th>Marea m</th><th>Lluvia mm</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/* ============================== días legales y luz ============================== */
const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451); return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1); };
const FIXED = CF.festivos || ['01-01', '01-06', '05-01', '05-17', '07-25', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'];
function legalDay(d) {
  const m = d.getMonth() + 1, wd = d.getDay();
  if (m >= 5 && m <= 9) return [true, 'temporada de verano'];
  if (wd === 0 || wd === 6) return [true, 'fin de semana'];
  if (FIXED.includes(pad(m) + '-' + pad(d.getDate()))) return [true, 'festivo'];
  const e = easter(d.getFullYear()), diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - e) / 864e5);
  if (diff >= -3 && diff <= 0) return [true, 'Semana Santa'];
  return [false, 'día laborable'];
}
const isLight = t => { if (!window.SunCalc) return t.getHours() >= 9 && t.getHours() < 18; const s = SunCalc.getTimes(t, 42.2, -8.8); return t >= s.sunrise && t <= s.sunset; };

/* ============================== zona ideal y planificador ============================== */
const fetchKm = (k, from) => FE.A[(Math.round((((from % 360) + 360) % 360) / 22.5) % 16) * FE.w * FE.h + k] * FE.cellKm;
/* mayor veril dentro de cada celda del modelo de abrigo, y celdas en zona prohibida (1 = submarina, 2 = también caña) */
let BM = null, DF = null;
if (FE) {
  DF = new Float32Array(FE.w * FE.h);
  for (let y = 0; y < FE.h; y++) for (let x = 0; x < FE.w; x++) {
    let m = 0; for (let j = y * FE.stride; j < Math.min(H, (y + 1) * FE.stride); j++) for (let i = x * FE.stride; i < Math.min(W, (x + 1) * FE.stride); i++) m = Math.max(m, DROP[j * W + i]);
    DF[y * FE.w + x] = m;
  }
}
/* temporal en mar abierto según la previsión (no es un aviso oficial): 2 = ola de 3,5 m o viento de 34 kn, no se recomienda; 1 = ola de 3 m o viento de 22 kn, se advierte. Se toma el peor punto de la zona: con 3,5 m caen todas las horas con aviso naranja de AEMET del temporal del 31-12-2026 al 2-1-2027 */
function marFuera(i) {
  const v = WPTS.map(p => wxAt(i, p[0], p[1])).filter(Boolean), ola = Math.max(0, ...v.map(w => w.hsOff ?? 0), ...(WX.m || []).map(m => m && m.hourly && m.hourly.wave_height ? m.hourly.wave_height[i] ?? 0 : 0)), vi = Math.max(0, ...v.map(w => w.ws ?? 0));
  return ola >= 3.5 || vi >= 34 ? 2 : ola >= 3 || vi >= 22 ? 1 : 0;
}
const freno = (i, t) => Math.max(avisoEn(t), marFuera(i) > 1 ? 2 : 0); // manda lo peor: el aviso oficial o nuestra previsión, que llega más lejos y sirve si no se pueden leer los avisos
function notaMar(w, k) { // pesca: viento, ola y corriente en una casilla, de 0 a 1
  const chop = (w.ws ?? 0) * Math.min(1, Math.sqrt(fetchKm(k, w.wd ?? 0) / 8)), exp = Math.min(1, fetchKm(k, w.hdOff ?? 290) / 15) ** 0.8;
  return clamp(1 - (chop - 6) / 14) * clamp(1 - ((w.hsOff ?? 0.5) * exp - 0.3) / 1.3) * (w.cur == null ? 1 : clamp(1 - (w.cur - 0.6) / 1.5));
}
function score(x, y, i, t, tide, cache) {
  const gxI = Math.min(W - 1, x * FE.stride), gyI = Math.min(H - 1, y * FE.stride), e = E[gyI * W + gxI];
  if (e >= 0) return -1;
  if (!isPesca()) return notaAct(x, y, i, -e + tide, cache);
  const cana = isCana(), d = -e + tide;
  if (BM && BM[y * FE.w + x] & (cana ? 2 : 1)) return -1; // no recomendar zonas prohibidas
  if (d < (cana ? 2 : 1) || d > (cana ? 60 : 35)) return 0;
  const lat = edgeLat(gyI + 0.5), lon = edgeLon(gxI + 0.5), key = nearI(WPTS, lat, lon) * 10 + nearI(MPTS, lat, lon);
  const w = cache[key] || (cache[key] = wxAt(i, lat, lon)); if (!w) return 0;
  const k = y * FE.w + x;
  const sDepth = cana ? 0.6 + 0.4 * clamp(DF[k] / (2 * S.dropMin)) : d >= 2 && d <= 25 ? 1 : 0.5;
  if (cache.av == null) cache.av = freno(i, t); // con temporal o aviso oficial naranja o rojo nunca sale como buena
  return Math.min(cache.av >= 2 ? 30 : 100, 100 * notaMar(w, k) * sDepth * (cana ? 1 : tidePhase(t)));
}
/* Capas finas: el viento, la ola y el abrigo cambian despacio y se calculan en casillas de 160 m; la costa y la profundidad, en la malla del fondo (40 m).
   Aquí se pasa de unas a otra mezclando las casillas vecinas, así que el detalle que se ve es el del fondo, no el de la previsión. */
let AGC = null;
function aguaCas() { // casillas con dato de abrigo. 1 = sí
  if (!AGC) { const n = FE.w * FE.h; AGC = new Uint8Array(n); for (let c = 0; c < 16; c++) for (let j = 0; j < n; j++) if (FE.A[c * n + j]) AGC[j] = 1; } return AGC;
}
function rellena(A) { // casillas de orilla sin dato: la media de sus vecinas (dos vueltas), para que la mezcla no las tome por cero
  let ok = Uint8Array.from(aguaCas()); const w = FE.w, h = FE.h;
  for (let v = 0; v < 2; v++) { const sig = ok.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; if (ok[k]) continue; let q = 0, n = 0; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) if (ok[b * w + a]) { q += A[b * w + a]; n++; } if (n) { A[k] = q / n; sig[k] = 1; } else A[k] = 0; } ok = sig; }
  return A;
}
/* pinta donde hay agua mezclando las casillas de 160 m. Primero a 40 m, de una vez; después a 20 m con la costa y la profundidad suavizadas, a trocitos para no parar el móvil.
   campos: casillas; pinta(valores, profundidad de la carta, p, o) */
const URLS = {}, TURNO = {}, respiro = () => new Promise(r => setTimeout(r, 0));
async function pintaFino(id, campos, pinta) {
  const mio = TURNO[id] = (TURNO[id] || 0) + 1, w = FE.w, n = campos.length, v = new Float32Array(n);
  for (const paso of [40, 20]) {
    if (paso === 20) { await new Promise(r => setTimeout(r, 350)); if (TURNO[id] !== mio) return; }
    const f = Math.min(2, meta.res / paso), cw = Math.round(W * f), ch = Math.round(H * f), suave = f > 1, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d'), im = ctx.createImageData(cw, ch), p = im.data, X0 = new Int32Array(cw), X1 = new Int32Array(cw), FX = new Float32Array(cw), A0 = new Int32Array(cw), A1 = new Int32Array(cw), GX = new Float32Array(cw); let reloj = performance.now();
    for (let x = 0; x < cw; x++) {
      const g = (x + 0.5) / f, u = clamp(g / FE.stride - 0.5, 0, w - 1), q = clamp(suave ? g - 0.5 : Math.floor(g), 0, W - 1);
      X0[x] = u | 0; X1[x] = Math.min(w - 1, X0[x] + 1); FX[x] = u - X0[x]; A0[x] = q | 0; A1[x] = Math.min(W - 1, A0[x] + 1); GX[x] = q - A0[x];
    }
    for (let y = 0; y < ch; y++) {
      if (suave && performance.now() - reloj > 10) { await respiro(); if (TURNO[id] !== mio) return; reloj = performance.now(); }
      const g = (y + 0.5) / f, u = clamp(g / FE.stride - 0.5, 0, FE.h - 1), a = (u | 0) * w, b = Math.min(FE.h - 1, (u | 0) + 1) * w, fy = u - (u | 0), q = clamp(suave ? g - 0.5 : Math.floor(g), 0, H - 1), ya = (q | 0) * W, yb = Math.min(H - 1, (q | 0) + 1) * W, gy2 = q - (q | 0);
      for (let x = 0; x < cw; x++) {
        let e = E[ya + A0[x]];
        if (suave) { // profundidad media de los puntos de agua de alrededor; es agua si pesan más de la mitad
          const e1 = E[ya + A1[x]], e2 = E[yb + A0[x]], e3 = E[yb + A1[x]], gx2 = GX[x]; if (!(e < 0 || e1 < 0 || e2 < 0 || e3 < 0)) continue; let m = 0, z = 0, c = (1 - gx2) * (1 - gy2);
          if (e < 0) { m += c; z += c * e; } c = gx2 * (1 - gy2); if (e1 < 0) { m += c; z += c * e1; } c = (1 - gx2) * gy2; if (e2 < 0) { m += c; z += c * e2; } c = gx2 * gy2; if (e3 < 0) { m += c; z += c * e3; }
          if (m < 0.5) continue; e = z / m;
        } else if (!(e < 0)) continue;
        const h = FX[x], c0 = (1 - h) * (1 - fy), c1 = h * (1 - fy), c2 = (1 - h) * fy, c3 = h * fy;
        for (let j = 0; j < n; j++) { const A = campos[j]; v[j] = A[a + X0[x]] * c0 + A[a + X1[x]] * c1 + A[b + X0[x]] * c2 + A[b + X1[x]] * c3; }
        pinta(v, -e, p, (y * cw + x) * 4);
      }
    }
    ctx.putImageData(im, 0, 0);
    const bl = await new Promise(r => cv.toBlob(r)); cv.width = 0; if (TURNO[id] !== mio) return;
    const u = URL.createObjectURL(bl), old = URLS[id]; URLS[id] = u; map.getSource(id).updateImage({ url: u, coordinates: COORDS }); if (old) setTimeout(() => URL.revokeObjectURL(old), 4000);
  }
}
function casillas(i, f) { // f(w, k): valor de cada casilla con dato
  const A = new Float32Array(FE.w * FE.h), ag = aguaCas(), cache = {};
  for (let y = 0, k = 0; y < FE.h; y++) { const la = edgeLat(Math.min(H - 1, y * FE.stride) + 0.5); for (let x = 0; x < FE.w; x++, k++) { if (!ag[k]) continue; const lo = edgeLon(Math.min(W - 1, x * FE.stride) + 0.5), q = nearI(WPTS, la, lo) * 10 + nearI(MPTS, la, lo), w = cache[q] === undefined ? (cache[q] = wxAt(i, la, lo)) : cache[q]; if (w) A[k] = f(w, k) || 0; } }
  return rellena(A);
}
function pintaIdeal() {
  const ver = S.ideal && FE && WX.ok; map.setLayoutProperty('ideal', 'visibility', ver ? 'visible' : 'none'); if (!ver) { TURNO.ideal = (TURNO.ideal || 0) + 1; return; }
  const i = tI(), t = tNow(), tide = tideAt(t) ?? 0, tope = freno(i, t) >= 2 ? 30 : 100, cana = isCana(), pesca = isPesca(), pr = ACT().prof || [0, 300], L = LIM(), sin = { ...L, vaiven: 0 }, campos = [];
  if (pesca) { const tp = cana ? 1 : tidePhase(t); campos.push(casillas(i, (w, k) => 100 * tp * notaMar(w, k))); if (BM) campos.push(Float32Array.from(BM, q => q & (cana ? 2 : 1) ? 1 : 0)); if (cana) campos.push(rellena(Float32Array.from(DF))); }
  else { campos.push(casillas(i, (w, k) => charco(k) ? 0 : Motor.nota(sin, factoresEn(w, k, 20)) * costaAbierta(w, k))); if (L.vaiven > 0) campos.push(casillas(i, olaEn), casillas(i, periodoEn)); }
  const iDF = BM ? 2 : 1;
  pintaFino('ideal', campos, (v, z, p, o) => {
    const d = z + tide; let s = v[0];
    if (pesca) { if (BM && v[1] > 0.5 || d < (cana ? 2 : 1) || d > (cana ? 60 : 35)) return; s *= cana ? 0.6 + 0.4 * clamp(v[iDF] / (2 * S.dropMin)) : d >= 2 && d <= 25 ? 1 : 0.5; }
    else { if (d < pr[0] || d > pr[1]) return; if (L.vaiven > 0) { const u = vaivenEn(v[1], v[2], profVale(d)); if (u != null) s *= Motor.parte(u, L.vaiven); } }
    s = Math.min(s, tope); if (s <= 0) return;
    const c = s >= 70 ? CID[0] : s >= 45 ? CID[1] : CID[2]; p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = s >= 45 ? 190 : 90;
  });
}
const CID = [[61, 190, 122], [242, 179, 61], [226, 91, 75]], drawIdeal = debounce(pintaIdeal, 120);
function bestAt(i, t) {
  const tide = tideAt(t) ?? 0, cache = {}; let best = 0, bx = -1, by = -1;
  for (let y = 0; y < FE.h; y += 2) for (let x = 0; x < FE.w; x += 2) { const s = score(x, y, i, t, tide, cache); if (s > best) { best = s; bx = x; by = y; } }
  return bx < 0 ? { s: 0 } : { s: best, lat: edgeLat(by * FE.stride + 0.5), lon: edgeLon(bx * FE.stride + 0.5) };
}
function buildPlan() {
  $('swLegal').setAttribute('aria-pressed', S.legal);
  $('legalTxt').textContent = S.legal ? 'Fines de semana, festivos, Semana Santa y 1 may–30 sep, con luz' : 'Todos los días (resto de España), con luz';
  if (!WX.ok || !FE) { $('planGrid').innerHTML = '<p class="note">Necesita la previsión (conexión) y el modelo de abrigo.</p>'; $('best').innerHTML = ''; return; }
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, k) => new Date(today.getTime() + k * 864e5)), hours = []; let quita = false; for (let h = 8; h <= 19; h++) hours.push(h);
  const DOW = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'], all = [];
  let html = '<div class="hd"></div>' + days.map(d => `<div class="hd" style="color:${legalOn() && !legalDay(d)[0] ? '#5f7888' : 'var(--ink)'}">${DOW[d.getDay()]}<br>${d.getDate()}</div>`).join('');
  for (const h of hours) {
    html += `<div class="hd" style="display:grid;place-items:center">${pad(h)}h</div>`;
    for (const d of days) {
      const t = new Date(d); t.setHours(h);
      const i = WX.time.findIndex(x => x.getTime() === t.getTime()), light = isLight(new Date(t.getTime() + 30 * 6e4));
      const past = t.getTime() + 36e5 <= Date.now(); // no recomendar horas que ya han pasado
      if (i < 0 || past || !light || (freno(i, t) >= 2 && (quita = true)) || (legalOn() && !legalDay(t)[0])) { html += `<div style="background:${light ? '#1d3546' : '#0d1c26'}"></div>`; continue; }
      const b = bestAt(i, t); all.push({ ...b, t, i });
      html += `<div class="c" data-i="${i}" style="background:${scoreColor(b.s)}">${nf0(b.s)}</div>`;
    }
  }
  $('planGrid').innerHTML = html;
  all.sort((a, b) => b.s - a.s);
  const picks = []; for (const a of all) { if (picks.length >= 3) break; if (a.lat != null && picks.every(p => p.t.toDateString() !== a.t.toDateString())) picks.push(a); }
  PLAN = { best: picks[0] || null, quita, key: planKey() };
  $('best').innerHTML = picks.length ? picks.map(p => { const w = wxAt(p.i, p.lat, p.lon); return `<button class="best" data-bi="${p.i}" data-lat="${p.lat}" data-lon="${p.lon}"><span class="s" style="background:${scoreColor(p.s)}">${nf0(p.s)}</span><span><b>${p.t.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })} · ${pad(p.t.getHours())}:00 · cerca de ${esc(near(p.lat, p.lon))}</b><i>Viento ${card(w.wd)} ${wsTxt(w.ws)} · ola fuera ${nf(w.hsOff)} m · marea ${nf(tideAt(p.t))} m</i></span></button>`; }).join('') : '<p class="note">No hay momentos permitidos con buena nota esta semana.</p>';
}
$('planGrid').addEventListener('click', e => { const i = e.target.dataset.i; if (i == null) return; S.ideal = true; save(); paintChecks(); closePanels(); setTime(WX.time[i]); });
$('best').addEventListener('click', e => { const b = e.target.closest('.best'); if (!b) return; S.ideal = true; save(); paintChecks(); closePanels(); setTime(WX.time[b.dataset.bi]); map.flyTo({ center: [+b.dataset.lon, +b.dataset.lat], zoom: 14 }); });
$('swLegal').onclick = () => { S.legal = !S.legal; save(); PLAN = null; semanaFull(); strip(); };

/* ============================== hora del mapa ============================== */
const isOpen = id => $(id).classList.contains('open');
function onTime() { strip(); drawWind(); vaivSoon(); if (isOpen('pHoy')) hoy(); if (S.tideCorr) renderSoon(); drawIdeal(); readout(); if (isOpen('pSemana')) drawSemana(); }
function goNow() { setTime(new Date()); }
$('t').addEventListener('input', onTime);
const shift = h => { const d = tNow(); d.setHours(d.getHours() + h); const t0 = midnight(new Date()); if (d < t0 || d >= new Date(t0.getTime() + 7 * 864e5)) return; setTime(d); };
$('bPrev').onclick = () => shift(-1); $('bNext').onclick = () => shift(1);
$('bNow').onclick = goNow;
$('port').innerHTML = AREA.puertos.map(q => `<option value="${q[0]}">${q[1]}</option>`).join(''); $('port').value = S.port; $('portNota').textContent = AREA.nota || ''; $('port').onchange = () => { S.port = S.ports[AR] = $('port').value; save(); EV = tideEv(); PLAN = null; onTime(); semanaFull(); };
map.on('moveend', debounce(strip, 300));

/* ============================== paneles y controles ============================== */
const closePanels = () => { document.querySelectorAll('.panel.open').forEach(p => p.classList.remove('open')); document.querySelectorAll('#tabs button').forEach(b => b.classList.remove('on')); };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  const p = $(b.dataset.p), was = p.classList.contains('open'); closePanels();
  if (was) return;
  p.classList.add('open'); b.classList.add('on'); cuenta(b.dataset.p);
  if (b.dataset.p === 'pHoy') hoy();
  if (b.dataset.p === 'pSemana') semanaFull();
  if (b.dataset.p === 'pMarcas') drawMarks();
  if (b.dataset.p === 'pPerfil') drawProfile();
});
document.querySelectorAll('.panel .x').forEach(x => x.onclick = closePanels);
$('strip').onclick = () => document.querySelector('[data-p=pSemana]').click();
const segs = [['mode', 'm', 'mode', v => v], ['step', 's', 'step', Number], ['hl', 'h', 'hl', Number], ['base', 'b', 'base', v => v], ['unit', 'u', 'unit', v => v]];
function paintSegs() { segs.forEach(([id, k, key]) => $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', String(S[key]) === b.dataset[k]))); }
segs.forEach(([id, k, key, cast]) => $(id).addEventListener('click', e => {
  const v = e.target.dataset[k]; if (v == null) return; S[key] = cast(v); save(); paintSegs();
  if (key === 'mode') { legend(); render(); }
  if (key === 'step') contours();
  if (key === 'hl') render();
  if (key === 'base') { S.orto = true; paintChecks(); applyBase(); }
  if (key === 'unit') { paintChecks(); strip(); drawWind(); if (isOpen('pSemana')) semanaFull(); }
}));
const WINDC = ['#9FE3B0', '#F2D35B', '#F2A33D', '#F0605A'];
const CHECKS = [['fondo', 'Tipo de fondo', 'Mapa general del IGME: no señala piedras sueltas', () => [5, 2, 3, 4, 1].map(i => FONDOS[i])], ['habitat', 'Hábitat', (HAB?.est ? 'Estimación nuestra con el mapa geológico y la profundidad: orienta, no confirma' : (AREA.pn ? 'Detallado en las aguas del Parque Nacional (' + AREA.pn + '). Fuera, modelo' : 'Modelo') + ' europeo de 100 m: orienta, no confirma'), () => [1, 9, 2, 3, 4, 5, 6, 8].map(i => HABS[i])], ...(PRAD ? [['praderas', 'Praderas de zostera', 'Atlas del IEO, 2026. Hábitat protegido: no fondees encima', () => [['#39D353', 'Pradera']]]] : []), ['prob', 'Dónde es probable cada especie', 'Estimación por fondo, profundidad, relieve y exposición al mar. ' + (AR === 'rias' ? '«Alta» solo en especies que coinciden con avistamientos reales' : 'Aquí aún no se ha contrastado con avistamientos: no pasa de «Media»'), () => S.prob ? prRows() : [], null, () => S.prob ? prSel() : ''], ...(PES ? [['pesca', 'Pesca artesanal', () => 'Atlas de la Xunta, 2000 a 2018. Cuadros de 5 km: orienta la zona, no el punto' + (S.pesca ? `. Número de ${pesUd(PES.c[pesK()])} registrados; en blanco, sin registros` : ''), () => S.pesca ? pesRows() : [], null, () => S.pesca ? pesSel() : '']] : []), ['obs', 'Especies observadas', () => `${OBS.o.length} avistamientos desde 2010. Donde no hay puntos puede que nadie haya mirado`, () => [['#FFB547', 'Peces y otros animales'], ['#39D353', 'Algas']]], ['pecios', 'Pecios', 'Barcos hundidos. Borde discontinuo: posición aproximada'], ['vertidos', 'Vertidos de depuradoras', 'Puntos de salida al mar o cerca de la costa'], ['drop', 'Veriles: caídas de profundidad', 'Donde el fondo baja mucho en pocos metros', () => dropRows(), 'cana'], ['hs', 'Sombreado del relieve', 'Luz rasante sobre tierra y fondo'], ['tideCorr', 'Corregir con la marea', 'Colores y lecturas con la marea de la hora elegida'], ['acc', 'Tu rango de buceo', 'Fondos dentro de tu rango a esa hora', () => [['#2EE6F0', `${S.rmin}–${S.rmax} m`]], 'sub'], ['vaiv', 'Vaivén en el fondo', 'Cuánto mueve la ola el agua pegada al fondo a la hora elegida. Estimación con el abrigo de la costa', () => Motor.VAIVEN.map((q, i) => [q[2], q[1]])], ['lugares', 'Playas, rampas y puertos', 'OpenStreetMap. Borde rojo: agua de baño insuficiente en el último informe anual', () => Object.values(LUGT).map(q => [q[1], q[0]])], ['ideal', 'Zona ideal del día', () => !isPesca() ? `Según los límites de ${ACT().n.toLowerCase()}, nivel ${CF.niveles[S.nivel].toLowerCase()}` : isCana() ? 'Abrigo de viento y ola, corriente y veriles cerca' : 'Abrigo de viento y ola, marea y corriente', () => [['#3DBE7A', 'Buena, 70 o más'], ['#F2B33D', 'Media, 45 a 69'], ['#E25B4B', 'Baja, menos de 45']]], ['wind', 'Flechas de viento', '', () => { const [a, b, c] = [8, 15, 22].map(v => wsTxt(v, false)), u = S.unit === 'kmh' ? 'km/h' : 'kn'; return [[WINDC[0], `Menos de ${a}`], [WINDC[1], `${a} a ${b}`], [WINDC[2], `${b} a ${c}`], [WINDC[3], `Más de ${c} ${u}`]]; }], ['sea', 'Balizas y luces', 'OpenSeaMap'], ['strip', 'Resumen del tiempo arriba', 'Viento, ola, marea y si se puede pescar'], ['cross', 'Cruz central con profundidad', '']];
const SOLO = ['fondo', 'habitat', 'prob', 'pesca', 'vaiv'], DEPESCA = ['prob', 'pesca']; // capas de relleno: solo una a la vez
function paintChecks() {
  $('checks').innerHTML = CHECKS.filter(c => (!c[4] || c[4] === S.fish || (c[0] === 'acc' && S.fish === 'buceo')) && (isPesca() || !DEPESCA.includes(c[0]))).map(([k, n, d, l, , x]) => `<div class="chk"><span>${n}${d ? `<i>${typeof d === 'function' ? d() : d}</i>` : ''}${x ? x() : ''}${l ? lgs(l()) : ''}</span><button class="sw" data-c="${k}" aria-label="${n}"></button></div>`).join('');
  document.querySelectorAll('.sw[data-c]').forEach(b => b.setAttribute('aria-pressed', !!S[b.dataset.c]));
}
document.addEventListener('click', e => {
  const b = e.target.closest('.sw[data-c]'); if (!b) return;
  const k = b.dataset.c; S[k] = !S[k]; if (S[k] && SOLO.includes(k)) { SOLO.forEach(o => { if (o !== k) S[o] = false; }); showFondo(); showHab(); showPesca(); showProb(); showVaiv(); legend(); } save(); paintChecks(); if (S[k]) cuenta('capa:' + k);
  if (k === 'vaiv') { showVaiv(); legend(); }
  if (k === 'lugares') showLug();
  if (k === 'hs') map.setLayoutProperty('hs', 'visibility', S.hs ? 'visible' : 'none');
  if (k === 'cotas' || k === 'curves') contours();
  if (k === 'places') showPlaces();
  if (k === 'tideCorr' || k === 'acc') render();
  if (k === 'ideal') drawIdeal();
  if (k === 'drop') { drawDrop(); legend(); }
  if (k === 'wind') drawWind();
  if (k === 'fondo') showFondo();
  if (k === 'habitat') showHab();
  if (k === 'prob') { showProb(); legend(); }
  if (k === 'pesca') { showPesca(); legend(); }
  if (k === 'praderas' || k === 'obs') showVec(k);
  if (k === 'pecios' || k === 'vertidos') showPts(k);
  if (k === 'sea') map.setLayoutProperty('seamark', 'visibility', S.sea ? 'visible' : 'none');
  if (k === 'orto' || k === 'hd') applyBase();
  if (k === 'ban') showBan();
  if (k === 'strip' || k === 'cross') showHud();
});
function applyBase() {
  const b = S.orto ? (S.base === 'pnoa' && !S.hd ? 'pnoalo' : S.base) : 'relieve';
  ['pnoa', 'pnoalo', 'ign'].forEach(x => map.setLayoutProperty(x, 'visibility', b === x ? 'visible' : 'none'));
  render(); srcChip();
}
const sliders = [['sLimit', 'limit', v => v ? '≤ ' + nf(v) + ' m' : 'apagado', render], ['sEx', 'ex', v => v + '×', () => { setDem(); exNote(); }], ['sOpa', 'opa', v => v + ' %', render], ['sDrop', 'dropMin', v => `${v} m en 100 m`, debounce(() => { drawDrop(); legend(); paintChecks(); drawIdeal(); PLAN = null; if (isOpen('pSemana')) semanaFull(); }, 150)]];
sliders.forEach(([id, key, fmt, fn]) => { const el = $(id), out = $('v' + id.slice(1)); el.value = S[key]; out.textContent = fmt(S[key]); el.addEventListener('input', () => { S[key] = +el.value; out.textContent = fmt(S[key]); save(); (fn === render ? renderSoon : fn)(); }); });
const rangeTxt = () => { $('vRange').textContent = `${S.rmin}–${S.rmax} m`; };
$('sRmin').value = S.rmin; $('sRmax').value = S.rmax; rangeTxt();
$('sRmin').addEventListener('input', () => { S.rmin = Math.min(+$('sRmin').value, S.rmax - 1); $('sRmin').value = S.rmin; rangeTxt(); paintChecks(); save(); if (S.acc) renderSoon(); });
$('sRmax').addEventListener('input', () => { S.rmax = Math.max(+$('sRmax').value, S.rmin + 1); $('sRmax').value = S.rmax; rangeTxt(); paintChecks(); save(); if (S.acc) renderSoon(); });
$('sRot').addEventListener('input', () => { map.setBearing(+$('sRot').value); });
$('sPitch').addEventListener('input', () => { const p = +$('sPitch').value; if (p > 0 && !S.d3) { S.d3 = true; save(); setTerrain(); paint3d(); } map.setPitch(p); });
map.on('pitch', () => { $('sPitch').value = Math.round(map.getPitch()); $('vPitch').textContent = Math.round(map.getPitch()) + '°'; exNote(); });
function exNote() { $('exNote').textContent = S.d3 ? `Relieve visible ×${S.ex} (solo el fondo; la tierra a escala real)` : 'En 2D el relieve se ve con el sombreado. Pulsa 3D o sube la inclinación.'; }
$('bNorth').onclick = () => map.easeTo({ bearing: 0, pitch: S.d3 ? map.getPitch() : 0 });
$('bIn').onclick = () => map.zoomIn(); $('bOut').onclick = () => map.zoomOut();
const paint3d = () => { $('b3d').textContent = S.d3 ? '2D' : '3D'; };
$('b3d').onclick = () => { S.d3 = !S.d3; save(); setTerrain(); map.easeTo({ pitch: S.d3 ? 60 : 0, duration: 700 }); paint3d(); exNote(); };
$('bReset').onclick = () => { const z = ZONES[S.zone]; map.flyTo({ center: [z[1], z[2]], zoom: z[3], bearing: 0, pitch: S.d3 ? 55 : 0 }); };
$('zone').onchange = async () => { const i = +$('zone').value; if (arDe(ZONES[i]) !== AR) { if (!await irZona(i)) $('zone').value = S.zone; return; } S.zone = i; save(); $('bReset').onclick(); };


/* ============================== modo de pesca ============================== */
function paintFish() {
  ACTOS.forEach(k => document.body.classList.toggle('f-' + k, k === S.fish)); document.body.classList.toggle('pesca', isPesca());
  $('bAct').innerHTML = `${icono(S.fish)}<span>${esc(ACT().n)}</span><i>cambiar</i>`; pintaActos();
}
function applyFish() { paintFish(); paintChecks(); legend(); showBan(); drawDrop(); drawIdeal(); showLug(); showVaiv(); showPesca(); showProb(); drawMarks(); strip(); }
function ponActo(f) {
  if (!CF.actividades[f] || f === S.fish) return;
  S.per[S.fish] = Object.fromEntries(Object.keys(FISH.sub).map(k => [k, S[k]]));
  S.fish = f; Object.assign(S, FISH[f] || FISH.otra, S.per[f]); if (!isPesca()) S.prob = S.pesca = false; save(); PLAN = null;
  applyFish(); render(); if (isOpen('pSemana')) semanaFull(); cuenta('abre');
}

/* ============================== unidades ============================== */
const wsTxt = (v, u = true) => v == null || isNaN(v) ? '–' : nf0(S.unit === 'kmh' ? v * 1.852 : v) + (u ? (S.unit === 'kmh' ? ' km/h' : ' kn') : '');
const DOWS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const fday = d => d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');

/* ============================== luna ============================== */
function moon(t) {
  if (!window.SunCalc) return '';
  const m = SunCalc.getMoonIllumination(t), p = m.phase, pct = Math.round(m.fraction * 100);
  const n = p < 0.03 || p > 0.97 ? 'Luna nueva' : p < 0.22 ? 'Creciente' : p < 0.28 ? 'Cuarto creciente' : p < 0.47 ? 'Gibosa creciente' : p < 0.53 ? 'Luna llena' : p < 0.72 ? 'Gibosa menguante' : p < 0.78 ? 'Cuarto menguante' : 'Menguante';
  return `${n} · ${pct} %`;
}
const sunT = d => window.SunCalc ? SunCalc.getTimes(new Date(d.getTime() + 12 * 36e5), 42.2, -8.8) : { sunrise: new Date(d.getTime() + 9 * 36e5), sunset: new Date(d.getTime() + 18 * 36e5) };

/* ============================== semana ============================== */
let PLAN = null;
const planKey = () => `${new Date().getHours()}|${S.fish}|${S.nivel}|${isCana() ? S.dropMin : ''}|${S.legal}|${WX.time[0] && WX.time[0].getTime()}|${S.port}|${MSX ? MSX.built : ''}`;
function semanaFull() {
  drawSemana();
  if ($('dTabla').open) drawWxTable();
  if (!PLAN || PLAN.key !== planKey()) {
    $('bestCard').innerHTML = 'Calculando la mejor combinación de la semana…';
    setTimeout(() => { buildPlan(); drawBest(); }, 30);
  } else drawBest();
}
$('dTabla').addEventListener('toggle', () => { if ($('dTabla').open) drawWxTable(); });
function drawBest() {
  $('swLegal').setAttribute('aria-pressed', S.legal);
  const b = PLAN && PLAN.best;
  if (!WX.ok) { $('bestCard').innerHTML = 'Sin previsión: conecta y pulsa Actualizar.'; return; }
  if (!b) { $('bestCard').innerHTML = `Mejor combinación relativa<b>No hay horas ${legalOn() ? 'permitidas ' : ''}con buena nota esta semana</b>${PLAN && PLAN.quita ? 'Se han descartado las horas con temporal o aviso naranja o rojo' : ''}`; return; }
  $('bestCard').innerHTML = `Mejor combinación relativa · revisa el mar<b>${fday(b.t)} · ${pad(b.t.getHours())}:00–${pad(b.t.getHours() + 1)}:00</b>Nota ${nf0(b.s)} · cerca de ${esc(near(b.lat, b.lon))}${avisoEn(b.t) ? '<br><span class="warnc">Con aviso oficial amarillo a esa hora</span>' : temporales().some(q => b.t >= q.ini && b.t < q.fin) ? '<br><span class="warnc">En mar abierto se espera mar o viento fuerte</span>' : ''}${PLAN.quita ? '<br>Se han descartado las horas con temporal o aviso naranja o rojo' : ''}${avViva() ? '' : '<br><span class="warnc">' + (DEMO ? 'Esta versión de pruebas no lee los avisos oficiales' : 'No se han podido leer los avisos oficiales') + ': míralos en AEMET</span>'}`;
  $('bestCard').onclick = () => { S.ideal = true; save(); paintChecks(); closePanels(); setTime(b.t); map.flyTo({ center: [b.lon, b.lat], zoom: 14 }); };
}
$('days').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; const d = new Date(midnight(new Date()).getTime() + b.dataset.k * 864e5); const q = +$('t').value; selDay = d; $('t').value = q; onTime(); });
function drawCurve() {
  const d0 = selDay, st = sunT(d0), X = m => m / 1440 * 360;
  const vals = []; let mx = 4.2, mn = 0;
  for (let m = 0; m <= 1440; m += 10) { const v = tideAt(new Date(d0.getTime() + m * 6e4)); vals.push([m, v]); if (v != null) { mx = Math.max(mx, v + 0.2); mn = Math.min(mn, v - 0.2); } }
  const Y = v => 86 - (v - mn) / (mx - mn) * 76;
  const pts = vals.filter(v => v[1] != null).map(([m, v]) => `${X(m).toFixed(1)},${Y(v).toFixed(1)}`);
  const sx = X((st.sunrise - d0) / 6e4), ex = X((st.sunset - d0) / 6e4), now = X((tNow() - d0) / 6e4);
  const ext = EV.filter(e => midnight(e.t).getTime() === d0.getTime());
  $('tideCurve').innerHTML = `<rect x="0" y="0" width="360" height="96" fill="#07161F"/><rect x="${sx}" y="0" width="${Math.max(0, ex - sx)}" height="96" fill="#123247"/>`
    + [6, 12, 18].map(h => `<line x1="${X(h * 60)}" x2="${X(h * 60)}" y1="0" y2="96" stroke="#ffffff14"/>`).join('')
    + (pts.length ? `<polygon points="0,96 ${pts.join(' ')} 360,96" fill="#4CE0B3" fill-opacity=".10"/><polyline points="${pts.join(' ')}" stroke="#5FF0C8" stroke-width="2.2" fill="none" vector-effect="non-scaling-stroke"/>` : `<text x="180" y="52" fill="#9DB7C6" font-size="12" text-anchor="middle">Sin datos de marea para este día</text>`)
    + ext.map(e => `<circle cx="${X((e.t - d0) / 6e4)}" cy="${Y(e.h)}" r="3.2" fill="#fff" stroke="#07161F" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`).join('')
    + `<line x1="${now}" x2="${now}" y1="0" y2="96" stroke="#F2A65A" stroke-width="2.2" vector-effect="non-scaling-stroke"/>`;
}
function drawSemana() {
  const t = tNow(), c = map.getCenter(), w = WX.ok ? wxAt(tI(), c.lat, c.lng) : null, today = midnight(new Date());
  $('semZona').textContent = $('port').selectedOptions[0].text;
  $('days').innerHTML = Array.from({ length: 7 }, (_, k) => { const d = new Date(today.getTime() + k * 864e5), ok = legalDay(d)[0]; return `<button data-k="${k}" class="${ok && isSub() ? 'cal' : ''}${legalOn() && !ok ? ' off' : ''}${d.getTime() === selDay.getTime() ? ' on' : ''}"><span>${DOWS[d.getDay()]}</span><b>${d.getDate()}</b></button>`; }).join('');
  $('daysNote').textContent = !isPesca() ? '' : isCana() ? 'Con caña se puede pescar todos los días del año, con licencia y fuera de las zonas cerradas.' : S.legal ? 'Subrayado · día de calendario gallego para pesca submarina. La zona requiere comprobación.' : 'Subrayado · día de calendario gallego. Filtro apagado: se comparan todos los días.';
  // bajamares de la semana
  const lows = [], bestLow = { h: 99 };
  for (let k = 0; k < 7; k++) { const d = new Date(today.getTime() + k * 864e5), st = sunT(d); const L = EV.filter(e => !e.high && midnight(e.t).getTime() === d.getTime()).map(e => ({ ...e, light: e.t >= st.sunrise && e.t <= st.sunset })); L.forEach(e => { if (e.light && (!legalOn() || legalDay(d)[0]) && e.h < bestLow.h) Object.assign(bestLow, e); }); lows.push([d, L]); }
  $('lows').innerHTML = lows.map(([d, L]) => `<div class="lw"><span class="d${legalDay(d)[0] && isSub() ? ' cal' : ''}">${DOWS[d.getDay()]} ${d.getDate()}</span><span class="lt">${L.length ? L.map(e => `<span class="${e.light ? '' : 'dk'}${e.t === bestLow.t ? ' top' : ''}">${hm(e.t)} · ${nf(e.h, 2)} m</span>`).join('') : '<span class="dk">sin datos</span>'}</span></div>`).join('') + '<p class="note">Atenuadas: de noche. Resaltada: la bajamar más baja con luz' + (!isSub() ? '' : ' en día permitido') + '.</p>';
  // marea a la hora elegida
  const td = tideAt(t), td2 = tideAt(new Date(t.getTime() + 6e5));
  $('semTime').textContent = hm(t);
  $('semTide').textContent = td == null ? 'Sin marea' : `${td2 != null && td2 > td ? 'Subiendo' : 'Bajando'} · ${nf(td, 2)} m`;
  drawCurve();
  const st = sunT(selDay);
  $('sunTxt').textContent = `Sol ${hm(st.sunrise)}–${hm(st.sunset)}`;
  $('moonTxt').textContent = moon(t);
  $('wxOne').textContent = w ? `${w.src} · viento ${wsTxt(w.ws)} · ola ${nf(w.hs)} m · ${nf0(w.tp)} s` : 'Sin previsión de tiempo';
  const [ok, why] = legalDay(t), light = isLight(t);
  $('dayLegal').textContent = !isPesca() ? (light ? '' : 'Ahora es de noche') : isCana() ? (light ? '' : 'Ahora es de noche: desde barco solo se puede pescar entre la salida y la puesta de sol') : !S.legal ? 'Filtro de calendario apagado · solo se exige luz de día' : ok ? `Día de calendario (${why})${light ? '' : ' · ahora es de noche: no se puede pescar'}` : 'Día fuera del calendario';
  $('dayLegal').style.color = legalOn() && ok && light ? '#7BE3A6' : '';
  const ext = EV.filter(e => midnight(e.t).getTime() === selDay.getTime());
  $('ext').innerHTML = ext.length ? ext.map(e => `<div class="${e.high ? '' : 'low'}${e.t < new Date() ? ' past' : ''}">${e.high ? 'Alta' : 'Baja'}<b>${hm(e.t)}</b>${nf(e.h, 2)} m</div>`).join('') : '<p class="note">Sin pleamares ni bajamares para este día.</p>';
  $('ext').style.gridTemplateColumns = `repeat(${Math.max(1, Math.min(4, ext.length))},1fr)`;
  const e = elevAt(c.lng, c.lat);
  if (isNaN(e)) { $('enPunto').textContent = 'Centro del mapa fuera de la zona'; $('enPuntoN').textContent = ''; }
  else if (e >= 0) { $('enPunto').textContent = 'El centro del mapa está en tierra'; $('enPuntoN').textContent = 'Mueve el mapa para leer el fondo en el centro.'; }
  else { $('enPunto').textContent = `En el punto ≈ ${nf(-e + (td ?? 0))} m`; $('enPuntoN').textContent = `Base ${nf(-e)} m + marea ${td == null ? '–' : nf(td, 2)} m. Referencias aproximadas.`; }
  $('msxBox').innerHTML = MSX ? `<b style="color:var(--ink)">MeteoGalicia · MeteoSIX</b> · predicción oficial descargada el ${esc(MSX.built.replace('T', ' '))} (WRF 1 km y SWAN). Viento, ola y agua salen de aquí; la dirección de la ola, de Open-Meteo.` : `<a href="https://www.meteogalicia.gal/web/predicion/maritima" target="_blank" rel="noopener">MeteoGalicia · MeteoSIX</a> · previsión oficial no descargada (sin clave o sin conexión al generar). Se usa Open-Meteo.`;
  const zn = ZONES[S.zone][0];
  $('modelHead').textContent = `Modelo de las ${pad(t.getHours())}:00 · ${fday(t)} · ${zn}`;
  $('wxCards').innerHTML = w ? [
    [`Viento · de ${card(w.wd)}`, wsTxt(w.ws)], ['Rachas', wsTxt(w.wg)],
    [`Ola · de ${card(w.hd)}`, `${nf(w.hs)} m · ${nf0(w.tp)} s`], ['Mar de fondo', w.sw == null ? '–' : `${nf(w.sw)} m · ${nf0(w.swp)} s`],
    [`Corriente hacia ${card(w.curd)}`, w.cur == null ? '–' : `${nf(w.cur * 1.852)} km/h`], ['Agua / aire', `${nf(w.sst)}° / ${nf0(w.ta)}°`],
    ['Cielo', cieloTxt(cieloEn(tI(), c.lat, c.lng))], ['Lluvia', `${nf(w.pr)} mm`], ['Índice UV', w.uv == null ? '–' : nf0(w.uv)], ['Visib. en aire', w.vis == null ? '–' : `${nf(w.vis / 1000)} km`]
  ].map(([a, b]) => `<div>${a}<b>${b}</b></div>`).join('') : '';
  $('consulta').innerHTML = `Consulta · ${fday(new Date())} ${hm(new Date())} · ${w ? w.src : '–'}<br>${c.lat.toFixed(5)}, ${c.lng.toFixed(5)} · <a href="https://www.aemet.es/es/eltiempo/prediccion/maritima" target="_blank" rel="noopener">Avisos y parte marítimo</a>`;
  $('orderNote').textContent = `El orden semanal se calcula con ${MSX ? 'MeteoGalicia (MeteoSIX) y Open-Meteo' : 'Open-Meteo'} y las mareas de MeteoGalicia durante las horas de luz disponibles.`;
  $('legalTxt').textContent = S.legal ? 'Fines de semana, festivos, Semana Santa y 1 may–30 sep, con luz' : 'Todos los días, con luz';
  $('swLegal').setAttribute('aria-pressed', S.legal);
}
$('bUpd').onclick = async () => {
  toast('Actualizando mareas y previsión…', 6000);
  let srv = null;
  try { const ctl = new AbortController(); setTimeout(() => ctl.abort(), 90000); srv = await (await fetch('api/actualizar', { signal: ctl.signal, cache: 'no-store' })).json(); } catch (e) { }
  try { TIDES = await datos('tides.json', { cache: 'no-store' }); EV = tideEv(); } catch (e) { }
  try { const m = await datos('meteosix.json', { cache: 'no-store' }); if (m.points && m.points.length) { MSX = m; MSX.points.forEach(p => p.ix = new Map(p.t.map((s, i) => [s, i]))); } } catch (e) { }
  await loadWx();
  toast(srv ? `Actualizado · mareas ${srv.mareas ? 'sí' : 'no'} · MeteoGalicia ${srv.meteosix ? 'sí' : 'no'}` : MSX ? `Actualizado · datos de MeteoGalicia del ${MSX.built.slice(8, 10)}/${MSX.built.slice(5, 7)} a las ${MSX.built.slice(11, 16)}` : 'Previsión actualizada', 3500);
};

/* ============================== zonas prohibidas ==============================
   Rías: Orden de 17/09/2009, anexo VI (DOG nº 188). Parque Nacional: anexo de la Ley 15/2002.
   Reservas marinas (ya en WGS84): Os Miñarzos, plan de gestión de 2022; Ría de Cedeira, plan de 2023. Franjas de 250 m: contorno de las islas (OpenStreetMap; As Basoñas y Os Aguillóns, sobre foto aérea).
   Coordenadas oficiales UTM 29 ED50 pasadas a WGS84 (GPS). `line` es la línea oficial; el resto de `poly` solo cierra la zona por tierra. */
const BAN = [
  { n: 'Interior de la ría de Vigo', d: 'Hacia el interior desde la línea Punta Rodeira (Cangas) – punta sur del muelle Pesquero de Vigo', line: [[-8.76571, 42.25779], [-8.73768, 42.23458]], poly: [[-8.76571, 42.25779], [-8.73768, 42.23458], [-8.73525, 42.23257], [-8.7265, 42.215], [-8.56, 42.215], [-8.56, 42.37], [-8.66, 42.37], [-8.68, 42.33], [-8.7, 42.31], [-8.775, 42.29], [-8.76814, 42.2598]] },
  { n: 'Ría de Baiona', d: 'Hacia el interior desde la línea Punta Lamela – Punta do Boi', line: [[-8.85023, 42.15647], [-8.85223, 42.12815]], poly: [[-8.85023, 42.15647], [-8.85223, 42.12815], [-8.85242, 42.12545], [-8.852, 42.1], [-8.79, 42.1], [-8.79, 42.151], [-8.838, 42.1515], [-8.847, 42.155]] },
  { n: 'Interior de la ría de Pontevedra', d: 'Hacia el interior desde la línea Punta Santa Marina – Punta Chirleu', line: [[-8.76442, 42.39324], [-8.73673, 42.37669]], poly: [[-8.76442, 42.39324], [-8.73673, 42.37669], [-8.73389, 42.375], [-8.72, 42.36], [-8.58, 42.36], [-8.58, 42.46], [-8.7, 42.46], [-8.765, 42.42], [-8.76726, 42.39493]] },
  { n: 'Fondo de la ría de Aldán', d: 'Hacia el interior desde la línea Punta Preguntoiro o do Bon – Punta Chirleu', line: [[-8.82333, 42.31373], [-8.83771, 42.29105]], poly: [[-8.82333, 42.31373], [-8.83771, 42.29105], [-8.83925, 42.28861], [-8.845, 42.27], [-8.8, 42.27], [-8.8, 42.315], [-8.82178, 42.31617]] },
  { n: 'Illas Cíes · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002)', ring: true, poly: [[-8.8948, 42.24987], [-8.87223, 42.18694], [-8.91735, 42.16492], [-8.93274, 42.25808]] },
  { n: 'Ons e Onza · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002)', ring: true, poly: [[-8.91918, 42.40527], [-8.90747, 42.39014], [-8.92712, 42.33802], [-8.95367, 42.323], [-8.96226, 42.37305], [-8.93926, 42.40812]] },
  { n: 'Sálvora · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002)', ring: true, poly: [[-9.06634, 42.51607], [-8.98346, 42.50353], [-9.00846, 42.43943]] },
  { n: 'Interior de la ría de Arousa', d: 'Hacia el interior desde las líneas Punta Cabío – Punta Barbafeita (Illa de Arousa) y Punta Castelo (Illa de Arousa) – Cabeza do Mouro (O Grove)', line: [[-8.91994, 42.58703], [-8.89182, 42.56909]], line2: [[-8.8743, 42.52584], [-8.89201, 42.49312]], poly: [[-8.91994, 42.58703], [-8.89182, 42.56909], [-8.8899, 42.56742], [-8.88843, 42.56706], [-8.88697, 42.56599], [-8.87966, 42.56563], [-8.8782, 42.56455], [-8.87332, 42.56455], [-8.86698, 42.55988], [-8.86698, 42.55234], [-8.86747, 42.55198], [-8.86747, 42.54838], [-8.86796, 42.54802], [-8.86796, 42.54623], [-8.86845, 42.54551], [-8.8704, 42.54407], [-8.8704, 42.5376], [-8.86991, 42.53724], [-8.86991, 42.53185], [-8.8704, 42.53149], [-8.8704, 42.52934], [-8.87186, 42.52718], [-8.8743, 42.52584], [-8.89201, 42.49312], [-8.88502, 42.49303], [-8.88015, 42.48943], [-8.88015, 42.45418], [-8.86893, 42.43906], [-8.8231, 42.43906], [-8.80897, 42.4495], [-8.80019, 42.44986], [-8.69, 42.45], [-8.69, 42.71], [-8.96, 42.71], [-8.9601, 42.67006], [-8.9601, 42.61446]] },
  // vértices de la Ley 15/2002; entre el 1 y el 2 la ley sigue la pleamar y ahí se usa la cartografía bionómica del propio parque (OAPN)
  { n: 'Cortegada · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002); el lado este, según la cartografía del parque', ring: true, poly: [[-8.80623, 42.61489], [-8.7863, 42.62177], [-8.78139, 42.62447], [-8.78044, 42.625], [-8.77973, 42.62502], [-8.78042, 42.62392], [-8.78037, 42.62333], [-8.77962, 42.62267], [-8.77913, 42.62159], [-8.77814, 42.62076], [-8.77818, 42.61951], [-8.77772, 42.61883], [-8.77795, 42.61837], [-8.77948, 42.61782], [-8.78025, 42.61699], [-8.78133, 42.61723], [-8.782, 42.61711], [-8.78303, 42.61532], [-8.78355, 42.61503], [-8.78512, 42.61491], [-8.78541, 42.61454], [-8.78545, 42.61382], [-8.78704, 42.61365], [-8.78762, 42.61409], [-8.7883, 42.61416], [-8.78934, 42.61472], [-8.79035, 42.61465], [-8.79048, 42.61074], [-8.79168, 42.61005], [-8.80394, 42.60795]] },
  { n: 'Ría de Ribadeo', d: 'Hacia el interior desde la línea Punta da Cruz – Illa Pancha', line: [[-7.02928, 43.55653], [-7.04079, 43.55606]], poly: [[-7.05399, 43.51007], [-7.05248, 43.51328], [-7.05319, 43.51486], [-7.05219, 43.51607], [-7.05192, 43.51732], [-7.05345, 43.51749], [-7.05408, 43.51877], [-7.05257, 43.52068], [-7.05169, 43.52125], [-7.04922, 43.52163], [-7.04669, 43.52429], [-7.04687, 43.52661], [-7.04933, 43.52723], [-7.04991, 43.52782], [-7.04985, 43.52853], [-7.04857, 43.5294], [-7.04548, 43.52998], [-7.04432, 43.5308], [-7.04074, 43.53171], [-7.039, 43.5333], [-7.03945, 43.53386], [-7.03915, 43.53466], [-7.03683, 43.53702], [-7.03852, 43.53834], [-7.03898, 43.54108], [-7.03851, 43.54297], [-7.03878, 43.54375], [-7.03785, 43.54517], [-7.03774, 43.54721], [-7.03717, 43.54825], [-7.03768, 43.54905], [-7.03708, 43.5499], [-7.0394, 43.55174], [-7.04139, 43.55221], [-7.04276, 43.55306], [-7.04327, 43.55595], [-7.0419, 43.55554], [-7.04156, 43.55571], [-7.04248, 43.55656], [-7.04178, 43.55684], [-7.04136, 43.55656], [-7.04114, 43.55679], [-7.04087, 43.55602], [-7.0293, 43.55653], [-7.02793, 43.55745], [-7.02683, 43.55666], [-7.02584, 43.55655], [-7.02457, 43.55501], [-7.02287, 43.5552], [-7.02141, 43.55452], [-7.01997, 43.55172], [-7.01989, 43.54926], [-7.02066, 43.54742], [-7.02195, 43.54625], [-7.02361, 43.54588], [-7.02382, 43.5453], [-7.02832, 43.54338], [-7.02873, 43.54282], [-7.02855, 43.54201], [-7.02785, 43.54115], [-7.02242, 43.53858], [-7.02149, 43.53726], [-7.02138, 43.53508], [-7.02054, 43.53463], [-7.0175, 43.53428], [-7.0148, 43.53617], [-7.01378, 43.53625], [-7.01245, 43.53546], [-7.01243, 43.5347], [-7.01324, 43.53373], [-7.01227, 43.53232], [-7.00708, 43.53306], [-7.0057, 43.53252], [-7.00489, 43.53043], [-7.00638, 43.5284], [-7.00442, 43.52781], [-7.00389, 43.52655], [-7.00564, 43.5257], [-7.00736, 43.5258], [-7.0086, 43.52628], [-7.0104, 43.52475], [-7.01313, 43.5235], [-7.01448, 43.52329], [-7.0156, 43.5235], [-7.01709, 43.52449], [-7.02039, 43.52368], [-7.02153, 43.52379], [-7.02218, 43.52424], [-7.02627, 43.52386], [-7.02771, 43.5241], [-7.02865, 43.52485], [-7.03025, 43.52754], [-7.03196, 43.52462], [-7.03353, 43.52339], [-7.03349, 43.52221], [-7.03519, 43.51854], [-7.03522, 43.51759], [-7.03643, 43.51683], [-7.03778, 43.51516], [-7.03804, 43.51376], [-7.03664, 43.5128], [-7.03665, 43.51157], [-7.03823, 43.51079], [-7.03965, 43.51083], [-7.03979, 43.50904], [-7.04126, 43.50744], [-7.04073, 43.5043], [-7.04121, 43.50116], [-7.04031, 43.50037], [-7.04062, 43.49947], [-7.04177, 43.49908], [-7.05472, 43.4991], [-7.05577, 43.49943], [-7.0562, 43.50021], [-7.05581, 43.50284], [-7.0544, 43.50576], [-7.05295, 43.50746]] },
  { n: 'Ría de Viveiro', d: 'Hacia el interior desde la línea Punta Socastro – Punta Faro', line: [[-7.60674, 43.71842], [-7.58463, 43.71153]], poly: [[-7.6161, 43.70582], [-7.61446, 43.70734], [-7.61452, 43.70822], [-7.61322, 43.70894], [-7.61309, 43.70979], [-7.61375, 43.7109], [-7.61342, 43.71196], [-7.61073, 43.71309], [-7.61085, 43.71393], [-7.60998, 43.71537], [-7.60968, 43.71751], [-7.60818, 43.71779], [-7.60791, 43.71852], [-7.60673, 43.71842], [-7.58469, 43.71155], [-7.58392, 43.71227], [-7.58335, 43.712], [-7.58325, 43.7108], [-7.58427, 43.70904], [-7.58403, 43.7065], [-7.58331, 43.70503], [-7.58245, 43.70461], [-7.58156, 43.70337], [-7.5814, 43.70251], [-7.57924, 43.70123], [-7.57917, 43.698], [-7.57684, 43.69703], [-7.57568, 43.69568], [-7.57555, 43.69399], [-7.57631, 43.69199], [-7.57977, 43.68856], [-7.58234, 43.68686], [-7.58488, 43.68669], [-7.58674, 43.68544], [-7.58943, 43.68565], [-7.589, 43.68449], [-7.59003, 43.68328], [-7.591, 43.68272], [-7.59273, 43.68301], [-7.59412, 43.68257], [-7.59539, 43.6812], [-7.59456, 43.68128], [-7.59364, 43.68074], [-7.59263, 43.67941], [-7.59329, 43.67656], [-7.59432, 43.676], [-7.59523, 43.67598], [-7.59338, 43.6734], [-7.59348, 43.67041], [-7.59232, 43.66837], [-7.59333, 43.66591], [-7.59455, 43.66551], [-7.59469, 43.66363], [-7.59593, 43.66103], [-7.59583, 43.65903], [-7.59713, 43.65763], [-7.59888, 43.65684], [-7.60227, 43.65724], [-7.6043, 43.65856], [-7.60479, 43.65957], [-7.60376, 43.66329], [-7.60263, 43.66431], [-7.60113, 43.66481], [-7.60077, 43.66724], [-7.59965, 43.6679], [-7.59819, 43.66811], [-7.59719, 43.67154], [-7.59744, 43.67288], [-7.60181, 43.67109], [-7.60582, 43.67064], [-7.60892, 43.67086], [-7.6125, 43.67185], [-7.61346, 43.6724], [-7.61386, 43.67322], [-7.6136, 43.6741], [-7.61408, 43.67518], [-7.6126, 43.67688], [-7.61481, 43.67807], [-7.61564, 43.67896], [-7.6161, 43.68118], [-7.61541, 43.68325], [-7.61586, 43.68391], [-7.61534, 43.68468], [-7.61608, 43.68588], [-7.61523, 43.68732], [-7.61559, 43.68895], [-7.61365, 43.69125], [-7.61054, 43.69285], [-7.61019, 43.69367], [-7.60786, 43.69506], [-7.60711, 43.69715], [-7.60715, 43.6992], [-7.60628, 43.70018], [-7.60714, 43.70035], [-7.60856, 43.69977], [-7.60989, 43.69825], [-7.6109, 43.69818], [-7.61174, 43.69859], [-7.61602, 43.7023], [-7.61629, 43.7029], [-7.61574, 43.70387]] },
  { n: 'Ría de O Barqueiro', d: 'Hacia el interior desde la línea Punta Almeiro – Punta Coba Baixa', line: [[-7.67493, 43.76213], [-7.67267, 43.74644]], poly: [[-7.70641, 43.71016], [-7.70555, 43.70902], [-7.70526, 43.70806], [-7.70578, 43.70735], [-7.70682, 43.70709], [-7.70974, 43.70721], [-7.71062, 43.70746], [-7.7117, 43.70934], [-7.71133, 43.71124], [-7.71073, 43.71237], [-7.7099, 43.71304], [-7.70738, 43.71372], [-7.706, 43.71382], [-7.70429, 43.71352], [-7.70242, 43.71552], [-7.6996, 43.71659], [-7.70305, 43.719], [-7.70354, 43.71996], [-7.70374, 43.72182], [-7.70319, 43.72293], [-7.70243, 43.72335], [-7.70215, 43.72444], [-7.70141, 43.72532], [-7.70186, 43.72667], [-7.70138, 43.72788], [-7.70184, 43.72912], [-7.70179, 43.73011], [-7.70339, 43.73187], [-7.70333, 43.73248], [-7.70212, 43.734], [-7.7022, 43.73437], [-7.70329, 43.73519], [-7.70347, 43.73614], [-7.70193, 43.7384], [-7.70132, 43.73875], [-7.70054, 43.73881], [-7.69944, 43.73977], [-7.69742, 43.74056], [-7.69425, 43.74125], [-7.69365, 43.74203], [-7.69216, 43.74245], [-7.69006, 43.74221], [-7.68938, 43.74321], [-7.689, 43.74335], [-7.68911, 43.74378], [-7.68988, 43.74396], [-7.69085, 43.7447], [-7.69077, 43.74497], [-7.69183, 43.74568], [-7.69216, 43.74636], [-7.69169, 43.74718], [-7.69267, 43.74772], [-7.69366, 43.74958], [-7.69272, 43.75178], [-7.69208, 43.75195], [-7.69169, 43.75256], [-7.69104, 43.75285], [-7.69141, 43.75434], [-7.69049, 43.75674], [-7.68945, 43.75746], [-7.68777, 43.75798], [-7.68651, 43.75888], [-7.68582, 43.75895], [-7.68567, 43.75957], [-7.68483, 43.76033], [-7.68301, 43.7601], [-7.68251, 43.76035], [-7.68127, 43.76044], [-7.67953, 43.76154], [-7.67761, 43.76238], [-7.6755, 43.76311], [-7.67475, 43.76307], [-7.67453, 43.76284], [-7.67493, 43.76211], [-7.6727, 43.74663], [-7.67125, 43.74693], [-7.67122, 43.74674], [-7.67152, 43.74456], [-7.6725, 43.74378], [-7.6719, 43.74196], [-7.67235, 43.74115], [-7.67311, 43.74065], [-7.67305, 43.73981], [-7.67374, 43.73869], [-7.67222, 43.73821], [-7.67135, 43.73746], [-7.67129, 43.73663], [-7.67187, 43.73493], [-7.67394, 43.73317], [-7.67569, 43.73276], [-7.67646, 43.73279], [-7.67804, 43.73216], [-7.67806, 43.73139], [-7.67903, 43.73029], [-7.6815, 43.7289], [-7.68269, 43.72854], [-7.68619, 43.7286], [-7.69047, 43.72947], [-7.69394, 43.73134], [-7.696, 43.73368], [-7.69702, 43.73337], [-7.69748, 43.73253], [-7.69608, 43.73083], [-7.69466, 43.72964], [-7.69393, 43.7281], [-7.69373, 43.72692], [-7.69277, 43.72606], [-7.69211, 43.72494], [-7.69235, 43.72265], [-7.69422, 43.7208], [-7.69019, 43.71748], [-7.68875, 43.71556], [-7.68745, 43.71609], [-7.68577, 43.71602], [-7.68504, 43.71551], [-7.68464, 43.71432], [-7.68608, 43.71279], [-7.68747, 43.71234], [-7.68857, 43.70838], [-7.68948, 43.70782], [-7.69014, 43.70687], [-7.69156, 43.70613], [-7.69368, 43.70619], [-7.69616, 43.70728], [-7.69743, 43.70984], [-7.69927, 43.71214], [-7.70028, 43.71045], [-7.70237, 43.70916], [-7.70341, 43.70899], [-7.7045, 43.70914]] },
  { n: 'Ría de Ortigueira', d: 'Hacia el interior desde la línea Punta do Castro – Punta Espasante', line: [[-7.86413, 43.7395], [-7.81192, 43.72649]], poly: [[-7.90682, 43.67096], [-7.90685, 43.67178], [-7.90618, 43.67245], [-7.90361, 43.67262], [-7.90132, 43.67327], [-7.89884, 43.67254], [-7.89678, 43.67476], [-7.89415, 43.67642], [-7.89104, 43.67735], [-7.88888, 43.67851], [-7.88608, 43.67866], [-7.88039, 43.67737], [-7.87917, 43.67646], [-7.8767, 43.67278], [-7.87302, 43.67274], [-7.87429, 43.67642], [-7.87247, 43.67964], [-7.87598, 43.68087], [-7.87785, 43.68063], [-7.87979, 43.68116], [-7.88246, 43.68124], [-7.88339, 43.68061], [-7.88758, 43.68086], [-7.88837, 43.68113], [-7.88894, 43.68205], [-7.89117, 43.68244], [-7.89268, 43.68406], [-7.89251, 43.68558], [-7.89166, 43.68657], [-7.89242, 43.69014], [-7.89147, 43.69113], [-7.88817, 43.69105], [-7.88591, 43.69056], [-7.88468, 43.69001], [-7.88378, 43.689], [-7.88158, 43.68928], [-7.88276, 43.69146], [-7.88332, 43.69393], [-7.88062, 43.6972], [-7.8813, 43.69907], [-7.88088, 43.70107], [-7.87956, 43.70225], [-7.87832, 43.70275], [-7.87768, 43.70421], [-7.87645, 43.70488], [-7.87598, 43.70603], [-7.8748, 43.7071], [-7.87356, 43.70789], [-7.87213, 43.70821], [-7.87287, 43.71032], [-7.87409, 43.71099], [-7.87611, 43.71128], [-7.87808, 43.71251], [-7.87709, 43.71596], [-7.87843, 43.71833], [-7.87876, 43.72137], [-7.8769, 43.72374], [-7.87562, 43.72396], [-7.87458, 43.72363], [-7.87346, 43.72183], [-7.87311, 43.71773], [-7.8707, 43.71684], [-7.86652, 43.71635], [-7.86473, 43.71504], [-7.86355, 43.71243], [-7.85928, 43.71207], [-7.85809, 43.71124], [-7.85748, 43.71013], [-7.85499, 43.71104], [-7.85321, 43.71076], [-7.85446, 43.71199], [-7.85475, 43.71452], [-7.85356, 43.71586], [-7.85218, 43.71612], [-7.8522, 43.71673], [-7.85378, 43.71707], [-7.85448, 43.71796], [-7.85591, 43.71821], [-7.8567, 43.71875], [-7.8569, 43.72023], [-7.85616, 43.72106], [-7.85755, 43.72314], [-7.85802, 43.72355], [-7.86007, 43.72331], [-7.86219, 43.724], [-7.86436, 43.72523], [-7.86802, 43.72826], [-7.87123, 43.72901], [-7.87202, 43.72969], [-7.87264, 43.73152], [-7.87267, 43.73358], [-7.87331, 43.73379], [-7.87408, 43.73525], [-7.87313, 43.73774], [-7.87122, 43.73928], [-7.86915, 43.73985], [-7.86613, 43.73945], [-7.86592, 43.7402], [-7.86428, 43.74065], [-7.8647, 43.74022], [-7.86409, 43.73969], [-7.86466, 43.73963], [-7.81192, 43.7265], [-7.81181, 43.72616], [-7.81042, 43.72659], [-7.81055, 43.72559], [-7.81205, 43.72367], [-7.80918, 43.72227], [-7.80707, 43.71993], [-7.80667, 43.71718], [-7.80748, 43.71519], [-7.81037, 43.71338], [-7.81369, 43.71309], [-7.81667, 43.71119], [-7.81762, 43.71109], [-7.81996, 43.71184], [-7.82121, 43.71166], [-7.82265, 43.71201], [-7.8234, 43.71265], [-7.82359, 43.71338], [-7.82316, 43.71395], [-7.82402, 43.71413], [-7.82637, 43.71302], [-7.82641, 43.71064], [-7.82764, 43.70977], [-7.82585, 43.70928], [-7.8244, 43.70722], [-7.82411, 43.70388], [-7.82457, 43.70299], [-7.82403, 43.70201], [-7.82096, 43.7024], [-7.81762, 43.70201], [-7.8147, 43.70044], [-7.81243, 43.69978], [-7.81149, 43.69861], [-7.80906, 43.69874], [-7.80725, 43.69822], [-7.80556, 43.69706], [-7.80355, 43.69396], [-7.80402, 43.69167], [-7.80571, 43.69098], [-7.80763, 43.69126], [-7.80807, 43.69201], [-7.80789, 43.69371], [-7.81, 43.69302], [-7.81153, 43.69308], [-7.81353, 43.69373], [-7.81716, 43.69357], [-7.82091, 43.69152], [-7.82247, 43.68969], [-7.8226, 43.68821], [-7.82457, 43.68706], [-7.82597, 43.68716], [-7.82702, 43.68823], [-7.82963, 43.68733], [-7.83289, 43.68789], [-7.83494, 43.68713], [-7.83697, 43.68725], [-7.8388, 43.68832], [-7.83685, 43.69285], [-7.83682, 43.69461], [-7.83717, 43.69504], [-7.83815, 43.69505], [-7.83986, 43.69304], [-7.84073, 43.69251], [-7.84187, 43.69258], [-7.84405, 43.69416], [-7.84455, 43.69691], [-7.8441, 43.69767], [-7.84322, 43.69807], [-7.83918, 43.69859], [-7.8399, 43.69968], [-7.83946, 43.70173], [-7.83849, 43.70256], [-7.83536, 43.70358], [-7.84116, 43.7025], [-7.84515, 43.70243], [-7.85026, 43.70296], [-7.85461, 43.70455], [-7.85811, 43.70535], [-7.85706, 43.70379], [-7.85786, 43.70202], [-7.86076, 43.70112], [-7.86629, 43.69832], [-7.86533, 43.69787], [-7.86307, 43.69498], [-7.86272, 43.6938], [-7.86084, 43.69244], [-7.86046, 43.69136], [-7.85938, 43.69032], [-7.85916, 43.68885], [-7.85802, 43.68792], [-7.85694, 43.68579], [-7.85809, 43.68452], [-7.85622, 43.68439], [-7.85332, 43.68343], [-7.85257, 43.68289], [-7.85278, 43.68149], [-7.8518, 43.68044], [-7.84822, 43.67859], [-7.84742, 43.67865], [-7.8452, 43.67792], [-7.843, 43.67612], [-7.84154, 43.67289], [-7.84163, 43.67121], [-7.84189, 43.67055], [-7.8442, 43.66872], [-7.84477, 43.66869], [-7.84604, 43.6675], [-7.84769, 43.66725], [-7.8489, 43.66762], [-7.8496, 43.66842], [-7.85141, 43.66848], [-7.85301, 43.66936], [-7.85498, 43.66835], [-7.85665, 43.66827], [-7.85864, 43.66869], [-7.86417, 43.66708], [-7.86402, 43.66557], [-7.86323, 43.66467], [-7.86459, 43.66304], [-7.86563, 43.66265], [-7.86717, 43.66271], [-7.86904, 43.66408], [-7.87094, 43.66432], [-7.87147, 43.6642], [-7.87125, 43.66271], [-7.87193, 43.66154], [-7.87282, 43.661], [-7.87434, 43.66089], [-7.8757, 43.66189], [-7.88, 43.6618], [-7.88081, 43.66237], [-7.88083, 43.66313], [-7.88406, 43.66191], [-7.88512, 43.66214], [-7.88937, 43.66544], [-7.8909, 43.66607], [-7.89263, 43.66512], [-7.89426, 43.66511], [-7.89741, 43.66576], [-7.90121, 43.6671], [-7.90451, 43.66972], [-7.90603, 43.67025]] },
  { n: 'Ría de Ferrol', d: 'Hacia el interior desde la línea Punta Redonda – Punta do Vispón', line: [[-8.27027, 43.46364], [-8.26769, 43.46745]], poly: [[-8.27279, 43.45878], [-8.2712, 43.46223], [-8.27173, 43.46306], [-8.27038, 43.46346], [-8.26765, 43.46752], [-8.26855, 43.46759], [-8.26897, 43.468], [-8.26699, 43.46939], [-8.26402, 43.47276], [-8.26293, 43.47322], [-8.26333, 43.47601], [-8.26274, 43.47704], [-8.26169, 43.47716], [-8.26126, 43.47761], [-8.26196, 43.47886], [-8.26185, 43.48007], [-8.26126, 43.48139], [-8.26036, 43.48215], [-8.26056, 43.48285], [-8.25983, 43.48385], [-8.26051, 43.48769], [-8.25935, 43.4896], [-8.25781, 43.49071], [-8.25499, 43.49147], [-8.25262, 43.49107], [-8.24998, 43.49362], [-8.24721, 43.49448], [-8.2439, 43.49394], [-8.24185, 43.49206], [-8.24131, 43.49017], [-8.24181, 43.48896], [-8.24651, 43.4856], [-8.24992, 43.48449], [-8.24893, 43.48374], [-8.24779, 43.4789], [-8.24665, 43.47959], [-8.2454, 43.47976], [-8.24333, 43.47915], [-8.24224, 43.47825], [-8.24116, 43.4787], [-8.24131, 43.47955], [-8.24061, 43.4802], [-8.23838, 43.48112], [-8.23558, 43.48154], [-8.23492, 43.48117], [-8.23261, 43.48225], [-8.23152, 43.48238], [-8.23045, 43.48184], [-8.22824, 43.47905], [-8.22813, 43.47821], [-8.2289, 43.47749], [-8.22766, 43.47614], [-8.22568, 43.47601], [-8.22401, 43.47516], [-8.2218, 43.47824], [-8.22068, 43.47841], [-8.21713, 43.47792], [-8.21555, 43.48148], [-8.21435, 43.48273], [-8.2142, 43.4842], [-8.21224, 43.4851], [-8.20972, 43.48441], [-8.2064, 43.48213], [-8.20632, 43.47969], [-8.20715, 43.47838], [-8.20394, 43.47789], [-8.20161, 43.47813], [-8.2005, 43.47902], [-8.20116, 43.4804], [-8.20084, 43.48126], [-8.19915, 43.48248], [-8.197, 43.48273], [-8.1937, 43.48207], [-8.19335, 43.48233], [-8.19483, 43.48396], [-8.19483, 43.48494], [-8.19761, 43.48431], [-8.19902, 43.48467], [-8.19998, 43.48547], [-8.20022, 43.4866], [-8.19952, 43.48834], [-8.19842, 43.48864], [-8.19763, 43.4884], [-8.19502, 43.49051], [-8.19307, 43.49139], [-8.18832, 43.49164], [-8.18631, 43.49413], [-8.18436, 43.49483], [-8.17702, 43.4954], [-8.17586, 43.49735], [-8.1739, 43.49827], [-8.17263, 43.50005], [-8.17356, 43.50189], [-8.17533, 43.50328], [-8.1753, 43.50484], [-8.17359, 43.50671], [-8.17033, 43.50802], [-8.16795, 43.5084], [-8.16698, 43.50931], [-8.16819, 43.51045], [-8.16829, 43.51184], [-8.16951, 43.51153], [-8.17048, 43.5118], [-8.17233, 43.5131], [-8.1715, 43.51475], [-8.16952, 43.5165], [-8.16823, 43.51692], [-8.16712, 43.51657], [-8.16673, 43.51565], [-8.16752, 43.51439], [-8.16557, 43.51365], [-8.16155, 43.51338], [-8.15323, 43.51608], [-8.15323, 43.51759], [-8.1519, 43.51866], [-8.15099, 43.51862], [-8.14995, 43.51785], [-8.14976, 43.51505], [-8.15128, 43.51372], [-8.15234, 43.51099], [-8.15432, 43.50924], [-8.15706, 43.50784], [-8.15826, 43.50671], [-8.15761, 43.50601], [-8.15798, 43.50511], [-8.15696, 43.50441], [-8.15707, 43.50391], [-8.15616, 43.50382], [-8.15547, 43.50328], [-8.15547, 43.50221], [-8.15666, 43.50163], [-8.16012, 43.50091], [-8.1615, 43.49568], [-8.16127, 43.49325], [-8.16401, 43.48901], [-8.16729, 43.48704], [-8.16672, 43.48415], [-8.16809, 43.48016], [-8.17277, 43.4763], [-8.17492, 43.47572], [-8.17819, 43.47664], [-8.18148, 43.47902], [-8.18324, 43.47678], [-8.17986, 43.47451], [-8.17969, 43.47331], [-8.18023, 43.47195], [-8.18144, 43.4707], [-8.18347, 43.47006], [-8.18527, 43.4686], [-8.18722, 43.46887], [-8.18908, 43.46959], [-8.18988, 43.46782], [-8.18945, 43.46703], [-8.18959, 43.46575], [-8.19118, 43.46345], [-8.19211, 43.46297], [-8.1968, 43.46246], [-8.20021, 43.45939], [-8.20256, 43.45853], [-8.2049, 43.45853], [-8.20798, 43.45946], [-8.2125, 43.45884], [-8.21758, 43.45947], [-8.21854, 43.45724], [-8.21963, 43.45638], [-8.22068, 43.45607], [-8.22281, 43.45617], [-8.22566, 43.45484], [-8.22928, 43.45533], [-8.22994, 43.45375], [-8.23085, 43.45317], [-8.23297, 43.45374], [-8.23381, 43.45511], [-8.2337, 43.45589], [-8.23461, 43.45665], [-8.23506, 43.45804], [-8.23433, 43.45917], [-8.23467, 43.46199], [-8.23917, 43.4625], [-8.23959, 43.46099], [-8.2407, 43.45962], [-8.24462, 43.45913], [-8.24562, 43.45951], [-8.24701, 43.45943], [-8.24943, 43.45993], [-8.25185, 43.46107], [-8.2528, 43.46291], [-8.25467, 43.46489], [-8.25503, 43.46476], [-8.2548, 43.46272], [-8.25519, 43.46195], [-8.25765, 43.46074], [-8.25932, 43.46064], [-8.26092, 43.46104], [-8.26343, 43.459], [-8.26521, 43.45411], [-8.26669, 43.45349], [-8.26883, 43.45418], [-8.27111, 43.45577]] },
  { n: 'Ría de Ares-Betanzos', d: 'Hacia el interior desde la línea Punta Miranda – Punta Redonda', line: [[-8.25909, 43.41787], [-8.29767, 43.39852]], poly: [[-8.30072, 43.39145], [-8.29969, 43.39377], [-8.29999, 43.39496], [-8.29926, 43.39582], [-8.29873, 43.3977], [-8.2991, 43.39878], [-8.2985, 43.39941], [-8.29809, 43.39799], [-8.29767, 43.39853], [-8.25908, 43.41787], [-8.25878, 43.41825], [-8.25933, 43.41828], [-8.25923, 43.41886], [-8.25863, 43.41887], [-8.25862, 43.41844], [-8.25762, 43.41966], [-8.25797, 43.42029], [-8.25751, 43.42094], [-8.25649, 43.42114], [-8.25538, 43.4221], [-8.25314, 43.42217], [-8.25148, 43.42194], [-8.25056, 43.42143], [-8.24663, 43.42097], [-8.24424, 43.41937], [-8.24158, 43.42007], [-8.24129, 43.42049], [-8.2434, 43.4204], [-8.2455, 43.42164], [-8.24594, 43.42262], [-8.24583, 43.4249], [-8.24427, 43.42715], [-8.24108, 43.42926], [-8.23937, 43.43144], [-8.23704, 43.43138], [-8.23581, 43.43039], [-8.23307, 43.43072], [-8.22853, 43.43038], [-8.22329, 43.42886], [-8.21981, 43.42699], [-8.21774, 43.42525], [-8.21523, 43.42229], [-8.21467, 43.42078], [-8.21375, 43.42155], [-8.21166, 43.42161], [-8.20991, 43.42237], [-8.20768, 43.42193], [-8.2067, 43.42116], [-8.20542, 43.42132], [-8.20486, 43.4216], [-8.20466, 43.42467], [-8.20358, 43.42542], [-8.20102, 43.42606], [-8.20005, 43.42701], [-8.19793, 43.42784], [-8.19487, 43.42726], [-8.19313, 43.42729], [-8.18993, 43.42552], [-8.18677, 43.42569], [-8.18415, 43.42439], [-8.18393, 43.42325], [-8.18304, 43.42292], [-8.17907, 43.4222], [-8.17824, 43.42148], [-8.17636, 43.42226], [-8.17543, 43.42225], [-8.17243, 43.42081], [-8.17113, 43.41828], [-8.17118, 43.41634], [-8.17215, 43.41308], [-8.17005, 43.41375], [-8.16872, 43.41322], [-8.16498, 43.41488], [-8.15708, 43.41397], [-8.15607, 43.41452], [-8.15282, 43.41472], [-8.15176, 43.41673], [-8.15211, 43.41741], [-8.15192, 43.421], [-8.15136, 43.42227], [-8.1504, 43.42279], [-8.14756, 43.42335], [-8.14217, 43.4229], [-8.13951, 43.42333], [-8.13684, 43.42465], [-8.13641, 43.42553], [-8.13677, 43.42651], [-8.1365, 43.42745], [-8.13523, 43.42866], [-8.13382, 43.42914], [-8.13211, 43.4291], [-8.13082, 43.4296], [-8.12901, 43.42972], [-8.12696, 43.42861], [-8.12604, 43.42643], [-8.12519, 43.42574], [-8.12003, 43.42675], [-8.11842, 43.42631], [-8.11808, 43.42564], [-8.1187, 43.42462], [-8.12085, 43.42446], [-8.12329, 43.42353], [-8.12559, 43.4233], [-8.12865, 43.42465], [-8.12969, 43.427], [-8.13285, 43.42651], [-8.13258, 43.4254], [-8.13309, 43.42359], [-8.1352, 43.42122], [-8.13975, 43.41963], [-8.14237, 43.41935], [-8.14543, 43.41966], [-8.14692, 43.41921], [-8.14755, 43.41813], [-8.14683, 43.41745], [-8.14654, 43.4163], [-8.14668, 43.41355], [-8.14844, 43.41168], [-8.14954, 43.41112], [-8.15314, 43.41006], [-8.15446, 43.40912], [-8.15594, 43.40885], [-8.15842, 43.40756], [-8.15924, 43.40518], [-8.15815, 43.4043], [-8.15809, 43.40335], [-8.15905, 43.40243], [-8.16032, 43.40245], [-8.16121, 43.40325], [-8.16317, 43.40382], [-8.1642, 43.405], [-8.17273, 43.40731], [-8.17489, 43.40872], [-8.17548, 43.41079], [-8.17837, 43.41084], [-8.17976, 43.41149], [-8.18079, 43.41128], [-8.18698, 43.41216], [-8.18833, 43.41204], [-8.18959, 43.41101], [-8.19378, 43.40967], [-8.19546, 43.40965], [-8.19611, 43.40931], [-8.19844, 43.40941], [-8.20305, 43.4078], [-8.2051, 43.40807], [-8.20498, 43.40679], [-8.206, 43.4062], [-8.20599, 43.40492], [-8.20714, 43.40383], [-8.20842, 43.40305], [-8.21154, 43.40218], [-8.21096, 43.39997], [-8.20995, 43.39947], [-8.20966, 43.39886], [-8.21021, 43.3969], [-8.21076, 43.39607], [-8.21317, 43.39454], [-8.21324, 43.39376], [-8.21446, 43.39286], [-8.21539, 43.39078], [-8.21697, 43.38993], [-8.21723, 43.38887], [-8.21834, 43.3883], [-8.21901, 43.38598], [-8.21802, 43.38472], [-8.21781, 43.38274], [-8.21571, 43.38107], [-8.21539, 43.3798], [-8.21398, 43.37901], [-8.21321, 43.37772], [-8.2136, 43.3749], [-8.21536, 43.37224], [-8.21653, 43.37134], [-8.21644, 43.36943], [-8.21599, 43.36825], [-8.21141, 43.36766], [-8.21041, 43.36706], [-8.20966, 43.36562], [-8.2085, 43.36627], [-8.20586, 43.36643], [-8.20448, 43.36567], [-8.204, 43.36501], [-8.20495, 43.36369], [-8.20211, 43.35972], [-8.20375, 43.35607], [-8.2027, 43.35475], [-8.20382, 43.35188], [-8.20473, 43.35114], [-8.20682, 43.35167], [-8.20974, 43.35446], [-8.21017, 43.35663], [-8.20644, 43.35913], [-8.20634, 43.35997], [-8.20749, 43.36081], [-8.20932, 43.35823], [-8.21193, 43.35591], [-8.21606, 43.35378], [-8.21897, 43.35367], [-8.21816, 43.35302], [-8.21555, 43.35231], [-8.21343, 43.35263], [-8.21182, 43.35232], [-8.20861, 43.34986], [-8.20817, 43.34842], [-8.2084, 43.34672], [-8.20699, 43.34464], [-8.20492, 43.3428], [-8.20415, 43.34107], [-8.20432, 43.34039], [-8.20325, 43.33955], [-8.20302, 43.33823], [-8.20407, 43.33644], [-8.20481, 43.33594], [-8.20582, 43.33591], [-8.20969, 43.33686], [-8.21189, 43.33937], [-8.21233, 43.33929], [-8.21234, 43.3383], [-8.21131, 43.33742], [-8.20999, 43.33512], [-8.20875, 43.3347], [-8.20696, 43.33292], [-8.20701, 43.33084], [-8.20644, 43.32994], [-8.20685, 43.3284], [-8.20393, 43.3283], [-8.20126, 43.32705], [-8.20032, 43.32248], [-8.20316, 43.31704], [-8.20697, 43.3154], [-8.20852, 43.31515], [-8.20803, 43.31359], [-8.20775, 43.30756], [-8.20946, 43.30499], [-8.20904, 43.30191], [-8.20951, 43.29958], [-8.21143, 43.29684], [-8.21232, 43.29358], [-8.21268, 43.28795], [-8.21316, 43.2873], [-8.21114, 43.28498], [-8.21202, 43.28401], [-8.2131, 43.28373], [-8.21542, 43.28524], [-8.21671, 43.28398], [-8.21834, 43.28406], [-8.21904, 43.28452], [-8.21997, 43.28655], [-8.21993, 43.29004], [-8.22086, 43.29252], [-8.22078, 43.29558], [-8.22189, 43.29678], [-8.22208, 43.29793], [-8.22583, 43.3005], [-8.22857, 43.30131], [-8.22895, 43.30215], [-8.22841, 43.30288], [-8.22627, 43.30381], [-8.22508, 43.30639], [-8.22397, 43.30717], [-8.22352, 43.30847], [-8.22145, 43.31046], [-8.22194, 43.31167], [-8.22167, 43.31235], [-8.21845, 43.31308], [-8.21701, 43.31516], [-8.21658, 43.31707], [-8.21473, 43.31842], [-8.21491, 43.31924], [-8.21426, 43.31995], [-8.21185, 43.32081], [-8.20919, 43.32069], [-8.20977, 43.32196], [-8.20963, 43.323], [-8.21065, 43.3243], [-8.21168, 43.32715], [-8.21383, 43.32787], [-8.21562, 43.32993], [-8.21799, 43.33038], [-8.21912, 43.33151], [-8.22248, 43.3314], [-8.2253, 43.33231], [-8.226, 43.33318], [-8.2262, 43.33555], [-8.22773, 43.33796], [-8.22763, 43.33888], [-8.23065, 43.34174], [-8.2339, 43.34123], [-8.24181, 43.34238], [-8.24336, 43.34332], [-8.2429, 43.34511], [-8.2441, 43.34615], [-8.24455, 43.3473], [-8.24738, 43.34665], [-8.24894, 43.34693], [-8.25169, 43.34904], [-8.25322, 43.35154], [-8.25419, 43.35432], [-8.25347, 43.35582], [-8.25143, 43.35697], [-8.25061, 43.35695], [-8.25162, 43.35773], [-8.25132, 43.35895], [-8.25222, 43.36162], [-8.2519, 43.36277], [-8.25122, 43.36341], [-8.25045, 43.36349], [-8.25195, 43.36438], [-8.25293, 43.3661], [-8.25746, 43.36734], [-8.25847, 43.36821], [-8.26048, 43.36875], [-8.26141, 43.36957], [-8.26268, 43.37189], [-8.26265, 43.37458], [-8.26611, 43.37774], [-8.26671, 43.37967], [-8.26621, 43.38134], [-8.26709, 43.38154], [-8.26833, 43.38325], [-8.2696, 43.38369], [-8.27097, 43.38316], [-8.27287, 43.38386], [-8.27455, 43.38372], [-8.276, 43.38459], [-8.27714, 43.38413], [-8.27942, 43.38447], [-8.28029, 43.38415], [-8.28272, 43.38475], [-8.28362, 43.38382], [-8.28702, 43.38198], [-8.29019, 43.38195], [-8.29149, 43.38315], [-8.29523, 43.38343], [-8.29815, 43.38486], [-8.29847, 43.38622], [-8.29927, 43.38699], [-8.29937, 43.38872], [-8.3004, 43.3901]] },
  { n: 'Ría de A Coruña', d: 'Hacia el interior desde la línea dique de Barrié – Punta Mera', line: [[-8.37427, 43.36516], [-8.35631, 43.38217]], poly: [[-8.40324, 43.36691], [-8.40203, 43.36805], [-8.39987, 43.36819], [-8.39973, 43.36973], [-8.39919, 43.3705], [-8.39814, 43.37075], [-8.39581, 43.37064], [-8.39454, 43.36999], [-8.3939, 43.36889], [-8.39181, 43.3687], [-8.38964, 43.3679], [-8.38819, 43.37028], [-8.37438, 43.36505], [-8.35535, 43.38296], [-8.35318, 43.38141], [-8.35193, 43.38115], [-8.34969, 43.38271], [-8.34737, 43.38279], [-8.3465, 43.38308], [-8.34603, 43.3839], [-8.3445, 43.3842], [-8.34083, 43.38359], [-8.33787, 43.38156], [-8.33686, 43.38025], [-8.33642, 43.37821], [-8.33646, 43.37644], [-8.33771, 43.3748], [-8.33696, 43.37163], [-8.33743, 43.37088], [-8.33879, 43.37035], [-8.34229, 43.37164], [-8.34301, 43.37108], [-8.34208, 43.37044], [-8.33839, 43.37014], [-8.33734, 43.36953], [-8.33692, 43.36831], [-8.33854, 43.36609], [-8.34, 43.3661], [-8.34326, 43.36427], [-8.3457, 43.36425], [-8.34467, 43.36316], [-8.34442, 43.36189], [-8.34566, 43.36011], [-8.34661, 43.35951], [-8.34656, 43.35858], [-8.3475, 43.35791], [-8.34799, 43.35629], [-8.34541, 43.35434], [-8.34543, 43.35248], [-8.34663, 43.35129], [-8.34563, 43.35077], [-8.34529, 43.35009], [-8.34545, 43.34829], [-8.34743, 43.34706], [-8.34887, 43.34514], [-8.34965, 43.3448], [-8.35149, 43.34477], [-8.35286, 43.3453], [-8.35319, 43.34433], [-8.35447, 43.34311], [-8.35603, 43.34252], [-8.3586, 43.34258], [-8.35873, 43.34169], [-8.35954, 43.34089], [-8.36056, 43.34055], [-8.36258, 43.34018], [-8.36646, 43.3402], [-8.36773, 43.34058], [-8.36883, 43.34182], [-8.36994, 43.3416], [-8.3713, 43.34191], [-8.37192, 43.34163], [-8.37241, 43.33996], [-8.37366, 43.33909], [-8.37639, 43.33851], [-8.3787, 43.33879], [-8.37898, 43.33726], [-8.37865, 43.33665], [-8.37943, 43.33471], [-8.3787, 43.33279], [-8.37598, 43.33253], [-8.37307, 43.33065], [-8.37059, 43.32986], [-8.36889, 43.3282], [-8.36796, 43.32536], [-8.36681, 43.32419], [-8.36375, 43.3228], [-8.3612, 43.32275], [-8.35793, 43.32079], [-8.35706, 43.31911], [-8.35686, 43.31694], [-8.35768, 43.31442], [-8.3558, 43.31279], [-8.35573, 43.31191], [-8.35403, 43.31169], [-8.35356, 43.31078], [-8.35416, 43.30928], [-8.35507, 43.30896], [-8.35718, 43.30938], [-8.35995, 43.3112], [-8.36194, 43.31422], [-8.36218, 43.31628], [-8.36416, 43.31863], [-8.36811, 43.32027], [-8.36953, 43.32042], [-8.37079, 43.31951], [-8.37201, 43.31971], [-8.37595, 43.32184], [-8.37684, 43.32133], [-8.3783, 43.32142], [-8.38052, 43.32298], [-8.38175, 43.32609], [-8.38057, 43.32839], [-8.38304, 43.32917], [-8.38478, 43.33301], [-8.38602, 43.33399], [-8.3876, 43.3342], [-8.38829, 43.33504], [-8.38839, 43.33687], [-8.38774, 43.33832], [-8.38879, 43.33996], [-8.38858, 43.34155], [-8.3865, 43.34404], [-8.38546, 43.34436], [-8.38445, 43.34419], [-8.38456, 43.34588], [-8.38413, 43.34634], [-8.38428, 43.34682], [-8.38736, 43.34839], [-8.3881, 43.34969], [-8.38764, 43.35165], [-8.38583, 43.35291], [-8.38812, 43.35492], [-8.39542, 43.35972], [-8.39593, 43.36044], [-8.39413, 43.36269], [-8.39463, 43.36288], [-8.39539, 43.36248], [-8.39673, 43.35897], [-8.40293, 43.35876], [-8.40539, 43.36328], [-8.40513, 43.36433], [-8.40328, 43.3648]] },
  { n: 'Ría de Corme y Laxe', d: 'Hacia el interior desde la línea Punta do Chans – Punta Cabalo', line: [[-8.97679, 43.26192], [-8.9808, 43.22936]], poly: [[-8.97741, 43.26337], [-8.97251, 43.26438], [-8.97118, 43.26429], [-8.96934, 43.26331], [-8.96851, 43.26378], [-8.96653, 43.26333], [-8.96631, 43.26471], [-8.96526, 43.26525], [-8.96272, 43.26495], [-8.96034, 43.26631], [-8.95857, 43.26579], [-8.95782, 43.26626], [-8.95642, 43.26622], [-8.954, 43.26478], [-8.95166, 43.2643], [-8.95067, 43.26152], [-8.95288, 43.25977], [-8.95223, 43.25893], [-8.95219, 43.25729], [-8.95137, 43.25588], [-8.9506, 43.25585], [-8.9489, 43.25495], [-8.94823, 43.25402], [-8.94831, 43.25336], [-8.95111, 43.24988], [-8.95116, 43.24897], [-8.94949, 43.24723], [-8.94933, 43.24632], [-8.94785, 43.24528], [-8.94737, 43.24261], [-8.94698, 43.24243], [-8.944, 43.24338], [-8.9406, 43.24183], [-8.93991, 43.24074], [-8.94049, 43.23938], [-8.94017, 43.2384], [-8.93851, 43.23617], [-8.9371, 43.23576], [-8.93656, 43.2351], [-8.93709, 43.23173], [-8.93651, 43.23108], [-8.93639, 43.22943], [-8.93939, 43.22581], [-8.94181, 43.22434], [-8.94067, 43.22384], [-8.93909, 43.2235], [-8.93499, 43.22494], [-8.93344, 43.22479], [-8.93234, 43.22379], [-8.93134, 43.22509], [-8.93196, 43.22598], [-8.93199, 43.22708], [-8.93011, 43.2306], [-8.92825, 43.23129], [-8.92616, 43.23273], [-8.92504, 43.23465], [-8.92332, 43.23599], [-8.92364, 43.23669], [-8.92337, 43.23761], [-8.9228, 43.23781], [-8.92307, 43.24216], [-8.92077, 43.2444], [-8.9178, 43.24541], [-8.91428, 43.24511], [-8.90866, 43.24277], [-8.90799, 43.24218], [-8.90686, 43.24206], [-8.90599, 43.2409], [-8.90631, 43.2396], [-8.90735, 43.23919], [-8.91007, 43.23897], [-8.91401, 43.24028], [-8.91531, 43.24025], [-8.91537, 43.23981], [-8.91447, 43.23894], [-8.91446, 43.23806], [-8.91658, 43.23408], [-8.91835, 43.2327], [-8.91796, 43.23082], [-8.91839, 43.22919], [-8.92159, 43.22674], [-8.92457, 43.22611], [-8.9253, 43.22412], [-8.92596, 43.2234], [-8.92714, 43.22306], [-8.92716, 43.2214], [-8.9283, 43.22017], [-8.93006, 43.2198], [-8.93264, 43.2184], [-8.93894, 43.21854], [-8.93971, 43.21728], [-8.94186, 43.21663], [-8.94339, 43.2155], [-8.94435, 43.21552], [-8.94571, 43.21452], [-8.9478, 43.21458], [-8.9487, 43.21609], [-8.94696, 43.21818], [-8.94972, 43.22075], [-8.94991, 43.22228], [-8.94913, 43.22401], [-8.94684, 43.22575], [-8.94614, 43.22694], [-8.94724, 43.22674], [-8.95125, 43.2272], [-8.95268, 43.22832], [-8.95448, 43.2271], [-8.95714, 43.22691], [-8.95815, 43.22745], [-8.95888, 43.22667], [-8.96024, 43.22656], [-8.96155, 43.22747], [-8.96278, 43.22768], [-8.96368, 43.22687], [-8.96519, 43.22709], [-8.96453, 43.22536], [-8.96624, 43.22388], [-8.96779, 43.22347], [-8.96912, 43.22388], [-8.9707, 43.22317], [-8.97209, 43.22308], [-8.97416, 43.22423], [-8.97567, 43.2243], [-8.97991, 43.22632], [-8.98046, 43.22784], [-8.98171, 43.22825], [-8.98191, 43.22861], [-8.98081, 43.22931], [-8.97677, 43.26204]] },
  { n: 'Ría de Camariñas', d: 'Hacia el interior desde la línea Punta Villueira – Punta Chorente', line: [[-9.19264, 43.122], [-9.19855, 43.10398]], poly: [[-9.19991, 43.10403], [-9.19891, 43.10405], [-9.19858, 43.10361], [-9.19262, 43.12209], [-9.1935, 43.123], [-9.19278, 43.12516], [-9.19191, 43.12585], [-9.19017, 43.12617], [-9.18884, 43.12573], [-9.18812, 43.12474], [-9.18566, 43.12477], [-9.18499, 43.12447], [-9.18411, 43.12495], [-9.18436, 43.12626], [-9.18539, 43.12679], [-9.18611, 43.12783], [-9.18609, 43.12894], [-9.18422, 43.1303], [-9.1827, 43.13078], [-9.18164, 43.13083], [-9.18042, 43.1302], [-9.18168, 43.13313], [-9.17976, 43.13524], [-9.17947, 43.13626], [-9.17992, 43.13763], [-9.1792, 43.1382], [-9.17659, 43.13896], [-9.17459, 43.13821], [-9.17249, 43.13834], [-9.17216, 43.14021], [-9.17037, 43.14254], [-9.17148, 43.14375], [-9.1718, 43.14499], [-9.1711, 43.14641], [-9.17133, 43.14756], [-9.16902, 43.14939], [-9.16865, 43.15127], [-9.1673, 43.15202], [-9.16734, 43.15284], [-9.16623, 43.15372], [-9.16496, 43.15393], [-9.16319, 43.15333], [-9.16288, 43.15235], [-9.16332, 43.15187], [-9.1621, 43.1501], [-9.16187, 43.14678], [-9.16264, 43.14498], [-9.16382, 43.14385], [-9.16347, 43.14197], [-9.1641, 43.13802], [-9.16516, 43.13666], [-9.16467, 43.13448], [-9.16557, 43.13229], [-9.16363, 43.13069], [-9.16367, 43.12957], [-9.16238, 43.12995], [-9.16038, 43.12973], [-9.15927, 43.1301], [-9.15825, 43.13078], [-9.15515, 43.13179], [-9.15032, 43.13504], [-9.14925, 43.13502], [-9.14801, 43.13426], [-9.14826, 43.13246], [-9.14661, 43.1305], [-9.14501, 43.12971], [-9.14486, 43.12822], [-9.14361, 43.12831], [-9.14286, 43.12928], [-9.14267, 43.13086], [-9.13757, 43.13631], [-9.13229, 43.13703], [-9.13126, 43.13649], [-9.13108, 43.13555], [-9.12919, 43.13572], [-9.12677, 43.13477], [-9.12457, 43.13469], [-9.12007, 43.13683], [-9.11803, 43.13733], [-9.11502, 43.13961], [-9.1137, 43.13936], [-9.11296, 43.13869], [-9.11312, 43.13784], [-9.11551, 43.13538], [-9.12325, 43.13177], [-9.12476, 43.1315], [-9.12608, 43.13191], [-9.13084, 43.13095], [-9.13469, 43.13156], [-9.13746, 43.13004], [-9.13808, 43.12759], [-9.1405, 43.12514], [-9.14493, 43.12507], [-9.14675, 43.12378], [-9.14785, 43.12393], [-9.14843, 43.1244], [-9.14864, 43.12566], [-9.1517, 43.12612], [-9.15562, 43.12547], [-9.15735, 43.1247], [-9.15739, 43.12391], [-9.15844, 43.12262], [-9.16071, 43.12189], [-9.161, 43.11932], [-9.16219, 43.11715], [-9.1619, 43.11569], [-9.16231, 43.11318], [-9.16424, 43.1101], [-9.16407, 43.10847], [-9.1656, 43.10444], [-9.16809, 43.10311], [-9.17056, 43.10324], [-9.17284, 43.10223], [-9.17401, 43.1025], [-9.17445, 43.10166], [-9.17553, 43.10113], [-9.17722, 43.1012], [-9.17912, 43.10209], [-9.18043, 43.1015], [-9.18208, 43.10194], [-9.18317, 43.10181], [-9.18331, 43.10145], [-9.18182, 43.10128], [-9.1813, 43.10072], [-9.18159, 43.09817], [-9.17999, 43.09558], [-9.18125, 43.09186], [-9.18241, 43.09122], [-9.18312, 43.09127], [-9.18453, 43.09006], [-9.18617, 43.08982], [-9.18587, 43.08903], [-9.18633, 43.08834], [-9.18763, 43.08796], [-9.19128, 43.08843], [-9.19462, 43.08981], [-9.19598, 43.09087], [-9.19613, 43.09364], [-9.19516, 43.09515], [-9.19848, 43.09638], [-9.19916, 43.09714], [-9.19964, 43.09889], [-9.19889, 43.10026]] },
  { n: 'Ría de Corcubión · Fisterra', d: 'Hacia el interior desde la línea Punta Bardullas – Punta da Nasa', line: [[-9.25964, 42.90313], [-9.20922, 42.91638]], poly: [[-9.26642, 42.91493], [-9.26641, 42.91542], [-9.26598, 42.91669], [-9.26448, 42.91947], [-9.26333, 42.92102], [-9.26164, 42.92289], [-9.25766, 42.92494], [-9.25511, 42.92586], [-9.25187, 42.92681], [-9.24999, 42.92721], [-9.24868, 42.9272], [-9.24798, 42.92696], [-9.24775, 42.92711], [-9.24738, 42.92707], [-9.24677, 42.92746], [-9.24585, 42.92743], [-9.24515, 42.92762], [-9.24517, 42.92775], [-9.24427, 42.92842], [-9.24382, 42.92838], [-9.24365, 42.92884], [-9.24311, 42.92929], [-9.24193, 42.92957], [-9.24054, 42.92948], [-9.23971, 42.92912], [-9.23961, 42.92894], [-9.23861, 42.92888], [-9.23843, 42.92869], [-9.23779, 42.92854], [-9.23764, 42.9283], [-9.23627, 42.92895], [-9.23502, 42.92884], [-9.23465, 42.92867], [-9.23413, 42.92801], [-9.23393, 42.92889], [-9.23466, 42.92963], [-9.23512, 42.93044], [-9.23514, 42.93123], [-9.23499, 42.93152], [-9.23357, 42.93234], [-9.2342, 42.93287], [-9.23454, 42.9338], [-9.23432, 42.93487], [-9.23455, 42.93519], [-9.23538, 42.93544], [-9.23581, 42.93621], [-9.2353, 42.93703], [-9.23549, 42.93753], [-9.23504, 42.93934], [-9.2354, 42.94051], [-9.23463, 42.94166], [-9.23411, 42.94208], [-9.23293, 42.94271], [-9.2293, 42.94315], [-9.2288, 42.94312], [-9.22796, 42.94286], [-9.22742, 42.9421], [-9.2264, 42.94238], [-9.22516, 42.94215], [-9.22426, 42.94261], [-9.22425, 42.94285], [-9.2237, 42.94366], [-9.22334, 42.94388], [-9.22239, 42.94415], [-9.2212, 42.94425], [-9.22002, 42.94415], [-9.21875, 42.94382], [-9.21731, 42.94321], [-9.2163, 42.94255], [-9.21599, 42.94205], [-9.21587, 42.94139], [-9.21616, 42.94064], [-9.21674, 42.93986], [-9.2168, 42.93829], [-9.21705, 42.93781], [-9.21705, 42.93745], [-9.21692, 42.93715], [-9.21627, 42.93715], [-9.21521, 42.93683], [-9.21484, 42.93656], [-9.21439, 42.93596], [-9.21447, 42.93523], [-9.2141, 42.93498], [-9.21364, 42.93421], [-9.21407, 42.93343], [-9.21527, 42.93242], [-9.2142, 42.93211], [-9.21315, 42.93117], [-9.21293, 42.9306], [-9.21305, 42.92985], [-9.21278, 42.92951], [-9.21191, 42.92957], [-9.2093, 42.93019], [-9.20814, 42.93014], [-9.20725, 42.92959], [-9.20697, 42.92849], [-9.20676, 42.92823], [-9.20659, 42.92768], [-9.20708, 42.92647], [-9.20693, 42.92588], [-9.20645, 42.92525], [-9.2063, 42.92464], [-9.2071, 42.92312], [-9.20696, 42.9224], [-9.2075, 42.92143], [-9.20764, 42.91864], [-9.2073, 42.91804], [-9.2073, 42.91737], [-9.20824, 42.91714], [-9.20893, 42.91675], [-9.20922, 42.91638], [-9.25964, 42.90313], [-9.25996, 42.90317], [-9.26004, 42.90279], [-9.2604, 42.90282], [-9.26039, 42.90238], [-9.2606, 42.90231], [-9.26142, 42.90271], [-9.26168, 42.90354], [-9.26223, 42.90357], [-9.26295, 42.90405], [-9.26326, 42.90447], [-9.26343, 42.90513], [-9.26329, 42.9056], [-9.26304, 42.90581], [-9.26338, 42.90595], [-9.26384, 42.90661], [-9.26395, 42.90723], [-9.26333, 42.90871], [-9.2627, 42.90953], [-9.26335, 42.91055], [-9.26415, 42.9109], [-9.2647, 42.91165], [-9.26519, 42.91244], [-9.26521, 42.91276], [-9.26563, 42.91302]] },
  { n: 'Ría de Corcubión', d: 'Hacia el interior desde la línea Cabo Cee – Punta Galera', line: [[-9.18336, 42.91611], [-9.15946, 42.91124]], poly: [[-9.19452, 42.94496], [-9.19412, 42.94811], [-9.19248, 42.94993], [-9.19231, 42.95264], [-9.19111, 42.95359], [-9.18935, 42.95391], [-9.18778, 42.95355], [-9.18625, 42.95229], [-9.18332, 42.94718], [-9.18072, 42.94682], [-9.18001, 42.94633], [-9.17905, 42.94685], [-9.17792, 42.94684], [-9.17154, 42.94504], [-9.17144, 42.94352], [-9.1727, 42.94158], [-9.17239, 42.93896], [-9.17114, 42.93722], [-9.17092, 42.93536], [-9.16994, 42.93473], [-9.16904, 42.93328], [-9.16889, 42.93142], [-9.16829, 42.93122], [-9.16765, 42.93002], [-9.16736, 42.92932], [-9.16773, 42.92793], [-9.16498, 42.92747], [-9.16426, 42.92688], [-9.16404, 42.92287], [-9.16143, 42.92066], [-9.16175, 42.91873], [-9.16092, 42.91768], [-9.1609, 42.91509], [-9.15993, 42.91313], [-9.15892, 42.91296], [-9.15809, 42.91204], [-9.15807, 42.91137], [-9.15875, 42.91193], [-9.15934, 42.91195], [-9.15946, 42.91124], [-9.18342, 42.91621], [-9.18459, 42.91609], [-9.18443, 42.91878], [-9.18623, 42.92028], [-9.18612, 42.921], [-9.18742, 42.92172], [-9.18848, 42.92509], [-9.18783, 42.92703], [-9.18702, 42.92744], [-9.18732, 42.92833], [-9.18683, 42.92957], [-9.18584, 42.93025], [-9.18677, 42.93116], [-9.1873, 42.93384], [-9.18841, 42.9354], [-9.18886, 42.93589], [-9.18978, 42.93576], [-9.19119, 42.9363], [-9.19192, 42.93748], [-9.192, 42.93892], [-9.19134, 42.94032], [-9.19245, 42.94181], [-9.19177, 42.94369], [-9.19341, 42.94383]] },
  { n: 'Ría de Muros y Noia', d: 'Hacia el interior desde la línea Punta Reburdiño – Illa de Santa Catalina – Punta Refins do Cons', line: [[-9.04799, 42.77018], [-9.01541, 42.78338], [-8.95168, 42.75875]], poly: [[-9.01527, 42.7849], [-9.01145, 42.7849], [-9.009, 42.78558], [-9.00791, 42.78553], [-9.00678, 42.78455], [-9.0055, 42.78438], [-9.00456, 42.78369], [-9.00224, 42.78401], [-9.00106, 42.78303], [-8.99855, 42.78337], [-8.99709, 42.78247], [-8.99488, 42.78263], [-8.99326, 42.78184], [-8.99164, 42.78162], [-8.99037, 42.78105], [-8.98854, 42.77936], [-8.9874, 42.78081], [-8.98611, 42.78124], [-8.98361, 42.78035], [-8.98297, 42.77949], [-8.98219, 42.77951], [-8.98333, 42.78288], [-8.98177, 42.78466], [-8.98226, 42.78523], [-8.98223, 42.7861], [-8.97939, 42.78863], [-8.97993, 42.78971], [-8.97903, 42.79099], [-8.97717, 42.79193], [-8.97446, 42.79223], [-8.97333, 42.79202], [-8.97236, 42.79068], [-8.96715, 42.78942], [-8.96495, 42.78795], [-8.9643, 42.78701], [-8.96437, 42.78581], [-8.96521, 42.78408], [-8.96503, 42.78296], [-8.96572, 42.78196], [-8.9646, 42.78007], [-8.96382, 42.77986], [-8.95983, 42.78069], [-8.9587, 42.78187], [-8.95713, 42.78184], [-8.9547, 42.7824], [-8.95394, 42.78419], [-8.95198, 42.78496], [-8.95121, 42.78867], [-8.94925, 42.79176], [-8.94819, 42.79254], [-8.94678, 42.7928], [-8.9477, 42.79723], [-8.94676, 42.79888], [-8.94465, 42.80054], [-8.94428, 42.80145], [-8.94225, 42.80275], [-8.93967, 42.8029], [-8.93767, 42.80376], [-8.93671, 42.80459], [-8.93594, 42.80632], [-8.93377, 42.80688], [-8.93194, 42.80831], [-8.93099, 42.80846], [-8.92919, 42.80805], [-8.92853, 42.80701], [-8.92918, 42.80633], [-8.92979, 42.8043], [-8.9309, 42.80324], [-8.92676, 42.80169], [-8.92533, 42.80077], [-8.9238, 42.79896], [-8.92217, 42.79834], [-8.91659, 42.79906], [-8.91701, 42.79971], [-8.91696, 42.80119], [-8.91578, 42.80246], [-8.9143, 42.80255], [-8.91231, 42.80197], [-8.90927, 42.8033], [-8.90812, 42.80588], [-8.90826, 42.8078], [-8.90739, 42.81241], [-8.90771, 42.81415], [-8.907, 42.81522], [-8.90749, 42.81635], [-8.90711, 42.81904], [-8.90565, 42.82086], [-8.90329, 42.82173], [-8.90285, 42.82361], [-8.90109, 42.82556], [-8.90247, 42.82566], [-8.9033, 42.82616], [-8.90344, 42.82695], [-8.90252, 42.82878], [-8.89876, 42.82884], [-8.89683, 42.82793], [-8.8949, 42.8261], [-8.89483, 42.82472], [-8.8953, 42.82423], [-8.89454, 42.82298], [-8.89524, 42.82205], [-8.89157, 42.82108], [-8.88967, 42.81996], [-8.88882, 42.81899], [-8.88655, 42.81803], [-8.88604, 42.81719], [-8.88616, 42.81245], [-8.88682, 42.81157], [-8.88819, 42.81147], [-8.89315, 42.81271], [-8.89487, 42.81359], [-8.89403, 42.81076], [-8.89507, 42.80931], [-8.89486, 42.80676], [-8.89611, 42.80587], [-8.89577, 42.80389], [-8.89692, 42.8028], [-8.89957, 42.80171], [-8.89696, 42.80044], [-8.89471, 42.79868], [-8.89365, 42.7959], [-8.89369, 42.79449], [-8.89465, 42.79291], [-8.8984, 42.79163], [-8.89454, 42.7908], [-8.89113, 42.79088], [-8.88963, 42.78977], [-8.88961, 42.78818], [-8.89065, 42.78621], [-8.89056, 42.78543], [-8.88875, 42.7842], [-8.88851, 42.78238], [-8.88711, 42.7816], [-8.88665, 42.7783], [-8.88746, 42.77691], [-8.88848, 42.77671], [-8.88941, 42.77708], [-8.89115, 42.77893], [-8.89241, 42.7786], [-8.8936, 42.77901], [-8.89424, 42.78011], [-8.89425, 42.78188], [-8.89626, 42.78279], [-8.89791, 42.78225], [-8.89832, 42.78168], [-8.8996, 42.78138], [-8.90045, 42.78174], [-8.90138, 42.78237], [-8.90241, 42.78472], [-8.90673, 42.78556], [-8.90803, 42.78624], [-8.9095, 42.78773], [-8.90942, 42.78878], [-8.91057, 42.7903], [-8.91294, 42.7901], [-8.9152, 42.7883], [-8.91695, 42.78785], [-8.91909, 42.78661], [-8.92184, 42.78605], [-8.92433, 42.78466], [-8.92626, 42.78292], [-8.92799, 42.7825], [-8.92842, 42.78073], [-8.92961, 42.77992], [-8.93087, 42.77706], [-8.93342, 42.77584], [-8.93547, 42.77631], [-8.93648, 42.77464], [-8.93877, 42.77344], [-8.93868, 42.76964], [-8.93824, 42.76859], [-8.93869, 42.76631], [-8.93908, 42.76562], [-8.94068, 42.76528], [-8.94088, 42.76447], [-8.94172, 42.76378], [-8.9431, 42.76338], [-8.94288, 42.76206], [-8.94435, 42.76072], [-8.94502, 42.7587], [-8.94632, 42.75796], [-8.94943, 42.75827], [-8.95019, 42.75776], [-8.95152, 42.75758], [-8.95165, 42.75873], [-9.01474, 42.78312], [-9.01452, 42.78235], [-9.0151, 42.78235], [-9.01619, 42.7833], [-9.01584, 42.78407], [-9.01481, 42.78403]] },
  { n: 'Reserva marina Os Miñarzos', d: 'Pesca submarina prohibida en toda la reserva (Decreto 87/2007; límites del plan de gestión de 2022)', line: [[-9.10598, 42.84013], [-9.15892, 42.8268], [-9.17483, 42.81013], [-9.17733, 42.79738], [-9.16078, 42.78453], [-9.1312, 42.78585]], poly: [[-9.14806, 42.79997], [-9.14599, 42.79955], [-9.14564, 42.79767], [-9.14481, 42.79681], [-9.1427, 42.79683], [-9.14084, 42.79761], [-9.13901, 42.79725], [-9.13818, 42.79582], [-9.13882, 42.7945], [-9.13838, 42.79328], [-9.13737, 42.79248], [-9.13599, 42.79211], [-9.13422, 42.79257], [-9.13308, 42.79212], [-9.13295, 42.78997], [-9.13052, 42.78862], [-9.13059, 42.78575], [-9.13102, 42.78505], [-9.13177, 42.78514], [-9.13206, 42.78581], [-9.16078, 42.78453], [-9.17734, 42.79738], [-9.17484, 42.81013], [-9.15892, 42.8268], [-9.10713, 42.83985], [-9.10755, 42.84086], [-9.10655, 42.84084], [-9.10576, 42.84026], [-9.10499, 42.83773], [-9.10407, 42.83045], [-9.10395, 42.8232], [-9.1046, 42.82007], [-9.10569, 42.81764], [-9.108, 42.81317], [-9.10924, 42.81175], [-9.11229, 42.80939], [-9.11816, 42.80811], [-9.12062, 42.80607], [-9.12201, 42.80552], [-9.12313, 42.80552], [-9.12377, 42.80488], [-9.12573, 42.8046], [-9.1302, 42.80312], [-9.13427, 42.80417], [-9.13535, 42.80255], [-9.13677, 42.80244], [-9.1385, 42.80295], [-9.14051, 42.80186], [-9.14171, 42.80196], [-9.14422, 42.80087], [-9.14641, 42.80089], [-9.14761, 42.80173], [-9.14822, 42.80141]] },
  { n: 'Os Miñarzos · reserva integral norte', d: 'Prohibida toda la pesca, también con caña', ring: true, line: [[-9.1184, 42.80915], [-9.11075, 42.82073], [-9.10568, 42.8205]], poly: [[-9.11684, 42.80829], [-9.11864, 42.80813], [-9.11945, 42.80865], [-9.11905, 42.80916], [-9.11834, 42.80924], [-9.11075, 42.82073], [-9.10599, 42.82052], [-9.10578, 42.82154], [-9.10485, 42.82119], [-9.1046, 42.82007], [-9.10569, 42.81764], [-9.108, 42.81317], [-9.10924, 42.81175], [-9.11229, 42.80939], [-9.1163, 42.80869]] },
  { n: 'Os Miñarzos · reserva integral sur', d: 'Prohibida toda la pesca, también con caña', ring: true, line: [[-9.14955, 42.80225], [-9.14898, 42.80663], [-9.13937, 42.80318]], poly: [[-9.14927, 42.80111], [-9.15034, 42.80186], [-9.14986, 42.80258], [-9.14954, 42.80231], [-9.14898, 42.80663], [-9.14026, 42.80351], [-9.13888, 42.80386], [-9.13931, 42.80247], [-9.14051, 42.80186], [-9.14171, 42.80196], [-9.14294, 42.80117], [-9.14641, 42.80089], [-9.14761, 42.80173]] },
  { n: 'Reserva marina Ría de Cedeira', d: 'Pesca submarina prohibida en toda la reserva (Decreto 28/2009; límites del plan de gestión de 2023)', line: [[-8.0753, 43.68025], [-8.09022, 43.66597]], poly: [[-8.09178, 43.66608], [-8.09048, 43.66554], [-8.09031, 43.66582], [-8.09156, 43.66636], [-8.0914, 43.66662], [-8.09016, 43.66627], [-8.0903, 43.66584], [-8.07508, 43.68047], [-8.0751, 43.68143], [-8.07128, 43.68075], [-8.07103, 43.67953], [-8.06972, 43.6782], [-8.07089, 43.67674], [-8.06962, 43.67603], [-8.06901, 43.67389], [-8.07053, 43.67241], [-8.07218, 43.67197], [-8.07119, 43.66953], [-8.07203, 43.66805], [-8.07028, 43.66615], [-8.07057, 43.66354], [-8.07119, 43.66272], [-8.06994, 43.66132], [-8.07036, 43.66044], [-8.07208, 43.66005], [-8.07117, 43.65946], [-8.06884, 43.66076], [-8.06714, 43.66075], [-8.0658, 43.66047], [-8.06344, 43.659], [-8.05894, 43.65922], [-8.05659, 43.66091], [-8.05533, 43.66079], [-8.05232, 43.65731], [-8.05058, 43.65418], [-8.05031, 43.65269], [-8.05071, 43.65011], [-8.05148, 43.64879], [-8.05376, 43.64744], [-8.05516, 43.64749], [-8.0573, 43.64857], [-8.06203, 43.64773], [-8.06993, 43.64902], [-8.06925, 43.64828], [-8.06695, 43.64756], [-8.06535, 43.64455], [-8.06168, 43.64214], [-8.06113, 43.64133], [-8.05837, 43.64082], [-8.05597, 43.64097], [-8.05325, 43.64006], [-8.05294, 43.6391], [-8.05336, 43.63853], [-8.05524, 43.63798], [-8.05363, 43.63609], [-8.05306, 43.63587], [-8.05241, 43.63671], [-8.05058, 43.63725], [-8.04815, 43.63681], [-8.04574, 43.63432], [-8.04568, 43.63322], [-8.04607, 43.63291], [-8.04678, 43.63244], [-8.04797, 43.63242], [-8.05014, 43.63404], [-8.05214, 43.63293], [-8.05352, 43.63295], [-8.05718, 43.6336], [-8.05942, 43.63505], [-8.06271, 43.63421], [-8.0659, 43.63504], [-8.06918, 43.63632], [-8.07128, 43.63806], [-8.07213, 43.64024], [-8.07114, 43.64154], [-8.0746, 43.64091], [-8.07818, 43.64098], [-8.08066, 43.64142], [-8.08522, 43.64307], [-8.08583, 43.64228], [-8.08519, 43.64009], [-8.08043, 43.63946], [-8.07854, 43.63767], [-8.07826, 43.63694], [-8.07871, 43.63589], [-8.0803, 43.6345], [-8.08224, 43.63465], [-8.08737, 43.63778], [-8.08928, 43.64045], [-8.08949, 43.64288], [-8.08842, 43.64432], [-8.08413, 43.64756], [-8.08352, 43.64898], [-8.08393, 43.65024], [-8.08367, 43.65135], [-8.08518, 43.65274], [-8.08738, 43.65308], [-8.08844, 43.65372], [-8.08912, 43.65578], [-8.08848, 43.65695], [-8.08921, 43.65718], [-8.09023, 43.65834], [-8.0892, 43.66124], [-8.09132, 43.66308]] },
  { n: 'Cedeira · reserva integral de Esteiro', d: 'Prohibida toda la pesca, también con caña', ring: true, line: [[-8.06828, 43.63983], [-8.06452, 43.63603], [-8.05865, 43.63605], [-8.05818, 43.63857], [-8.06608, 43.6412], [-8.06828, 43.63983]], poly: [[-8.06828, 43.63983], [-8.06452, 43.63603], [-8.05865, 43.63605], [-8.05818, 43.63857], [-8.06608, 43.6412]] },
  { n: 'Cedeira · Vilarrube (ZEP I)', d: 'Prohibida toda la pesca, también con caña', ring: true, line: [[-8.07038, 43.65095], [-8.08213, 43.65208]], poly: [[-8.08383, 43.65112], [-8.08353, 43.65154], [-8.08354, 43.65177], [-8.08365, 43.65194], [-8.08336, 43.65269], [-8.08269, 43.65292], [-8.08263, 43.65254], [-8.08276, 43.65224], [-8.08267, 43.65214], [-8.08243, 43.65207], [-8.08218, 43.65204], [-8.08213, 43.65208], [-8.07033, 43.65092], [-8.07011, 43.65113], [-8.0699, 43.65118], [-8.06951, 43.65094], [-8.06928, 43.65051], [-8.06928, 43.65015], [-8.06944, 43.65001], [-8.06969, 43.64931], [-8.06998, 43.64891], [-8.06986, 43.64857], [-8.06995, 43.64811], [-8.06974, 43.64782], [-8.07008, 43.64733], [-8.07065, 43.64778], [-8.07095, 43.6477], [-8.07098, 43.6478], [-8.07079, 43.64812], [-8.07092, 43.64819], [-8.07105, 43.64811], [-8.07121, 43.64781], [-8.0726, 43.6471], [-8.0748, 43.647], [-8.0789, 43.6475], [-8.0815, 43.6482], [-8.08231, 43.64832], [-8.08254, 43.648], [-8.08268, 43.6473], [-8.08365, 43.64787], [-8.08362, 43.64883], [-8.08352, 43.64898], [-8.08376, 43.64948], [-8.08391, 43.6501]] },
  { n: 'Cedeira · boca de la ría (ZEP II)', d: 'Prohibida toda la pesca, también con caña', ring: true, line: [[-8.0753, 43.68025], [-8.09022, 43.66597]], line2: [[-8.08707, 43.66218], [-8.07522, 43.6681]], poly: [[-8.09178, 43.66608], [-8.09048, 43.66554], [-8.09031, 43.66582], [-8.09156, 43.66636], [-8.0914, 43.66662], [-8.09016, 43.66627], [-8.0903, 43.66584], [-8.07508, 43.68047], [-8.0751, 43.68143], [-8.07128, 43.68075], [-8.07103, 43.67953], [-8.06972, 43.6782], [-8.07089, 43.67674], [-8.06962, 43.67603], [-8.06901, 43.67389], [-8.07053, 43.67241], [-8.07218, 43.67197], [-8.0712, 43.66972], [-8.07189, 43.66814], [-8.07369, 43.66784], [-8.07405, 43.66748], [-8.07511, 43.66815], [-8.08706, 43.66218], [-8.08759, 43.66229], [-8.0878, 43.66199], [-8.08711, 43.66171], [-8.08736, 43.66136], [-8.08685, 43.66145], [-8.08746, 43.66114], [-8.0897, 43.66143], [-8.0912, 43.66289]] },
  { n: 'Illa Coelleira', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-7.63583, 43.7555], [-7.63633, 43.75655], [-7.63637, 43.75706], [-7.63659, 43.75719], [-7.63709, 43.75771], [-7.63737, 43.75832], [-7.63743, 43.75897], [-7.63727, 43.75954], [-7.63692, 43.76005], [-7.63636, 43.76081], [-7.63577, 43.76126], [-7.63499, 43.76169], [-7.63414, 43.76238], [-7.6334, 43.76277], [-7.63262, 43.76302], [-7.63239, 43.76323], [-7.63179, 43.76356], [-7.63094, 43.76383], [-7.63015, 43.76392], [-7.62935, 43.76385], [-7.62846, 43.76358], [-7.62689, 43.76271], [-7.62638, 43.76224], [-7.62606, 43.76168], [-7.62595, 43.76109], [-7.62602, 43.76068], [-7.62543, 43.76014], [-7.62515, 43.75964], [-7.62497, 43.75875], [-7.62496, 43.75813], [-7.62518, 43.75753], [-7.62561, 43.757], [-7.62587, 43.75683], [-7.62655, 43.75599], [-7.62698, 43.75566], [-7.62748, 43.75536], [-7.62885, 43.75494], [-7.62995, 43.75481], [-7.63046, 43.75464], [-7.63115, 43.75454], [-7.63215, 43.75428], [-7.63285, 43.75424], [-7.6339, 43.75439], [-7.63468, 43.75462], [-7.63534, 43.755]] },
  { n: 'Illa Ansarón', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-7.4969, 43.73051], [-7.49694, 43.73146], [-7.49672, 43.73215], [-7.49622, 43.73285], [-7.49524, 43.73359], [-7.49483, 43.73379], [-7.49404, 43.73452], [-7.4933, 43.73486], [-7.49245, 43.73504], [-7.48996, 43.73514], [-7.48896, 43.73498], [-7.48828, 43.73471], [-7.48749, 43.73421], [-7.48732, 43.73402], [-7.4868, 43.73383], [-7.48611, 43.73339], [-7.48562, 43.73283], [-7.48503, 43.7312], [-7.48505, 43.73059], [-7.48515, 43.73006], [-7.4854, 43.72944], [-7.48575, 43.72894], [-7.48651, 43.72836], [-7.48748, 43.72794], [-7.48803, 43.72781], [-7.48861, 43.72754], [-7.48942, 43.72732], [-7.49053, 43.72727], [-7.49187, 43.72745], [-7.49283, 43.7277], [-7.49363, 43.72802], [-7.49446, 43.72857], [-7.49546, 43.7289], [-7.49611, 43.72933], [-7.49667, 43.72994]] },
  { n: 'Os Farallóns', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-7.44218, 43.71261], [-7.44355, 43.71316], [-7.44411, 43.71356], [-7.44451, 43.71404], [-7.44473, 43.71459], [-7.44472, 43.71533], [-7.44502, 43.71565], [-7.44535, 43.71624], [-7.44557, 43.71695], [-7.44552, 43.71753], [-7.44527, 43.71808], [-7.44483, 43.71857], [-7.44399, 43.7192], [-7.44362, 43.71935], [-7.44329, 43.71961], [-7.44267, 43.7199], [-7.44108, 43.72036], [-7.4404, 43.72044], [-7.44004, 43.72042], [-7.43922, 43.72059], [-7.43867, 43.72106], [-7.43796, 43.72145], [-7.43713, 43.72167], [-7.43624, 43.72172], [-7.43537, 43.72158], [-7.4346, 43.72127], [-7.43396, 43.72083], [-7.43346, 43.72025], [-7.43322, 43.71973], [-7.43315, 43.71919], [-7.43329, 43.7185], [-7.4338, 43.71774], [-7.4343, 43.71723], [-7.43513, 43.71677], [-7.43479, 43.71658], [-7.43424, 43.71602], [-7.43399, 43.71552], [-7.4339, 43.71499], [-7.43399, 43.71447], [-7.43424, 43.71397], [-7.43473, 43.71343], [-7.43529, 43.71307], [-7.43595, 43.71281], [-7.43817, 43.71248], [-7.43878, 43.71244], [-7.43936, 43.71249], [-7.44009, 43.71243], [-7.44149, 43.71246]] },
  { n: 'Os Aguillóns', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-7.87369, 43.7785], [-7.87346, 43.7791], [-7.87302, 43.77963], [-7.87239, 43.78005], [-7.87217, 43.78013], [-7.87188, 43.78091], [-7.87156, 43.78145], [-7.87107, 43.78191], [-7.87043, 43.78226], [-7.86968, 43.78248], [-7.86878, 43.78255], [-7.86806, 43.78288], [-7.86727, 43.78306], [-7.86645, 43.78308], [-7.86565, 43.78295], [-7.86493, 43.78266], [-7.86395, 43.78215], [-7.86342, 43.78179], [-7.86301, 43.78135], [-7.86276, 43.78085], [-7.86267, 43.77988], [-7.86275, 43.77936], [-7.863, 43.77887], [-7.86339, 43.77843], [-7.86478, 43.77745], [-7.86553, 43.77706], [-7.86557, 43.77643], [-7.8658, 43.77591], [-7.8662, 43.77544], [-7.86674, 43.77506], [-7.86739, 43.77479], [-7.86865, 43.77457], [-7.86948, 43.77455], [-7.87067, 43.77464], [-7.87147, 43.77478], [-7.87218, 43.77506], [-7.87277, 43.77547], [-7.8732, 43.77598], [-7.87342, 43.77655], [-7.87369, 43.77788]] },
  { n: 'Illas Sisargas', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-8.83863, 43.35252], [-8.83839, 43.35357], [-8.83874, 43.35463], [-8.83952, 43.35449], [-8.84008, 43.35428], [-8.8403, 43.35413], [-8.84115, 43.35383], [-8.84216, 43.35333], [-8.84386, 43.35286], [-8.84563, 43.35291], [-8.84648, 43.35309], [-8.84768, 43.35367], [-8.8483, 43.35405], [-8.84902, 43.35473], [-8.84948, 43.3554], [-8.84959, 43.35573], [-8.84996, 43.35638], [-8.85009, 43.35711], [-8.84994, 43.35775], [-8.85008, 43.35801], [-8.85042, 43.35825], [-8.85077, 43.35839], [-8.85136, 43.35883], [-8.85179, 43.35941], [-8.85216, 43.35972], [-8.85252, 43.36021], [-8.85284, 43.36125], [-8.85289, 43.3618], [-8.85275, 43.36234], [-8.85243, 43.36286], [-8.8518, 43.36338], [-8.85128, 43.36402], [-8.85063, 43.36444], [-8.8495, 43.3648], [-8.84861, 43.36485], [-8.84774, 43.36471], [-8.84696, 43.36439], [-8.84632, 43.36394], [-8.84604, 43.36412], [-8.84515, 43.36443], [-8.84462, 43.3645], [-8.84434, 43.36469], [-8.84362, 43.36496], [-8.84283, 43.36509], [-8.84207, 43.36508], [-8.84111, 43.36486], [-8.84096, 43.36492], [-8.8408, 43.3652], [-8.84032, 43.36566], [-8.83965, 43.36606], [-8.83898, 43.36629], [-8.83826, 43.36639], [-8.83771, 43.3664], [-8.83689, 43.36628], [-8.83614, 43.366], [-8.83552, 43.36559], [-8.83505, 43.36504], [-8.83481, 43.36444], [-8.8348, 43.36415], [-8.83413, 43.36428], [-8.83338, 43.36428], [-8.83246, 43.36411], [-8.83181, 43.36383], [-8.83042, 43.36289], [-8.82996, 43.36239], [-8.82986, 43.36218], [-8.8293, 43.36163], [-8.82888, 43.36089], [-8.82864, 43.3603], [-8.82861, 43.36006], [-8.82816, 43.35932], [-8.82799, 43.35857], [-8.82791, 43.35763], [-8.828, 43.35693], [-8.82858, 43.35597], [-8.82904, 43.35545], [-8.82869, 43.35458], [-8.8285, 43.35306], [-8.82866, 43.3524], [-8.82899, 43.35189], [-8.82952, 43.35144], [-8.8301, 43.35113], [-8.83077, 43.35093], [-8.83224, 43.3507], [-8.83302, 43.35044], [-8.83381, 43.35035], [-8.83427, 43.35039], [-8.83501, 43.35023], [-8.83585, 43.35022], [-8.83668, 43.35038], [-8.8375, 43.35074], [-8.8382, 43.35134], [-8.83853, 43.35191]] },
  { n: 'As Lobeiras', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-9.18451, 42.8765], [-9.18576, 42.87644], [-9.1864, 42.87654], [-9.18726, 42.87658], [-9.18856, 42.87685], [-9.18967, 42.87744], [-9.19024, 42.87783], [-9.19065, 42.87832], [-9.19088, 42.87886], [-9.19092, 42.87943], [-9.19076, 42.87999], [-9.19013, 42.88094], [-9.19047, 42.88136], [-9.19079, 42.88209], [-9.19083, 42.88286], [-9.19093, 42.88321], [-9.1909, 42.88379], [-9.19067, 42.88434], [-9.19021, 42.88492], [-9.18967, 42.88531], [-9.18901, 42.88559], [-9.18828, 42.88574], [-9.18752, 42.88576], [-9.18673, 42.88565], [-9.186, 42.88545], [-9.18537, 42.88512], [-9.18486, 42.88471], [-9.18399, 42.88462], [-9.18331, 42.88442], [-9.18272, 42.8841], [-9.18225, 42.88368], [-9.18162, 42.88272], [-9.18142, 42.88198], [-9.18091, 42.88127], [-9.18069, 42.88051], [-9.18078, 42.87825], [-9.18109, 42.87765], [-9.18161, 42.87714], [-9.18229, 42.87674], [-9.18303, 42.87652], [-9.18382, 42.87644]] },
  { n: 'As Lobeiras', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-9.17214, 42.86219], [-9.1727, 42.86256], [-9.17313, 42.86301], [-9.17347, 42.86379], [-9.17355, 42.86432], [-9.17346, 42.86485], [-9.17321, 42.86534], [-9.17335, 42.8656], [-9.17344, 42.86618], [-9.17343, 42.86672], [-9.1733, 42.86733], [-9.17296, 42.86788], [-9.17201, 42.8687], [-9.17139, 42.86908], [-9.17006, 42.86944], [-9.16924, 42.8695], [-9.16843, 42.86941], [-9.16768, 42.86915], [-9.16699, 42.86873], [-9.16646, 42.86831], [-9.16609, 42.86781], [-9.1659, 42.86725], [-9.16591, 42.86689], [-9.16573, 42.86665], [-9.16555, 42.86615], [-9.16553, 42.86581], [-9.16526, 42.86509], [-9.16521, 42.86454], [-9.16546, 42.8637], [-9.16582, 42.86314], [-9.16638, 42.86267], [-9.16708, 42.86233], [-9.16753, 42.86223], [-9.16787, 42.862], [-9.16854, 42.86173], [-9.16928, 42.8616], [-9.17047, 42.86164], [-9.17117, 42.86177]] },
  { n: 'As Basoñas', d: 'A menos de 250 m de las islas (Orden de 17/09/2009)', poly: [[-9.09591, 42.63494], [-9.09622, 42.6344], [-9.0967, 42.63393], [-9.09733, 42.63358], [-9.09807, 42.63335], [-9.09886, 42.63327], [-9.09981, 42.63327], [-9.10055, 42.63334], [-9.10125, 42.63354], [-9.10186, 42.63386], [-9.10218, 42.63414], [-9.10282, 42.63436], [-9.10344, 42.63475], [-9.1039, 42.63524], [-9.10416, 42.63581], [-9.10433, 42.63643], [-9.10438, 42.637], [-9.10425, 42.63755], [-9.10393, 42.63806], [-9.10345, 42.6385], [-9.10266, 42.63889], [-9.10313, 42.63935], [-9.10344, 42.63989], [-9.10354, 42.64047], [-9.10344, 42.64123], [-9.10313, 42.64178], [-9.10265, 42.64224], [-9.10201, 42.6426], [-9.10128, 42.64282], [-9.10049, 42.6429], [-9.09954, 42.6429], [-9.09875, 42.64282], [-9.09801, 42.6426], [-9.09738, 42.64224], [-9.0969, 42.64178], [-9.09659, 42.64123], [-9.09649, 42.64047], [-9.09659, 42.63989], [-9.0969, 42.63935], [-9.09738, 42.63888], [-9.0978, 42.63865], [-9.09726, 42.63837], [-9.09671, 42.63788], [-9.09644, 42.63837], [-9.09599, 42.63881], [-9.09541, 42.63916], [-9.09395, 42.63983], [-9.09321, 42.64008], [-9.09242, 42.64018], [-9.09162, 42.64011], [-9.08934, 42.63966], [-9.08881, 42.63943], [-9.08677, 42.6383], [-9.0862, 42.63789], [-9.08579, 42.63739], [-9.08557, 42.63683], [-9.08556, 42.63624], [-9.08566, 42.63559], [-9.08585, 42.63503], [-9.08622, 42.63453], [-9.08675, 42.63411], [-9.08741, 42.63381], [-9.08815, 42.63363], [-9.08893, 42.63361], [-9.09325, 42.63386], [-9.09401, 42.63397], [-9.09471, 42.63423], [-9.0953, 42.63461], [-9.09585, 42.63527]] },
].filter(z => { const o = z.poly.map(q => q[0]), a = z.poly.map(q => q[1]); return Math.min(...o) < meta.lonE && Math.max(...o) > meta.lonW && Math.min(...a) < meta.latN && Math.max(...a) > meta.latS; });
const banIds = [];
/* `ring`: también está prohibida la caña (Illas Atlánticas y áreas integrales o de especial protección de las reservas marinas); el resto solo afecta a la pesca submarina */
const banOn = z => isSub() || !!z.ring;
const inPoly = (lo, la, P) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > la) !== (P[j][1] > la) && lo < (P[j][0] - P[i][0]) * (la - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
const banAt = (lo, la) => { const L = BAN.filter(z => banOn(z) && inPoly(lo, la, z.poly)); return L.find(z => z.ring) || L[0]; }; // manda la más estricta
if (FE) {
  BM = new Uint8Array(FE.w * FE.h);
  for (let y = 0; y < FE.h; y++) for (let x = 0; x < FE.w; x++) { const lo = edgeLon(x * FE.stride + 0.5), la = edgeLat(y * FE.stride + 0.5); for (const z of BAN) if (inPoly(lo, la, z.poly)) BM[y * FE.w + x] |= z.ring ? 3 : 1; }
}
function buildBan() {
  const feats = [];
  BAN.forEach((z, n) => {
    const P = z.poly.map(([lo, la]) => [mx(lo), my(la)]), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), res = 15;
    const w = Math.ceil((x1 - x0) / res), h = Math.ceil((y1 - y0) / res);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d');
    ctx.beginPath(); P.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo']((x - x0) / res, (y1 - y) / res)); ctx.closePath(); ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(232,51,95,0.22)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,92,128,0.85)'; ctx.lineWidth = 3;
    for (let k = -h; k < w; k += 13) { ctx.beginPath(); ctx.moveTo(k, h); ctx.lineTo(k + h, 0); ctx.stroke(); }
    ctx.restore();
    const im = ctx.getImageData(0, 0, w, h), p = im.data, sx = W / (meta.xE - meta.xW), sy = H / (meta.yN - meta.yS);
    for (let j = 0; j < h; j++) { const fy = (meta.yN - (y1 - (j + 0.5) * res)) * sy - 0.5; for (let i = 0; i < w; i++) { const o = (j * w + i) * 4; if (!p[o + 3]) continue; const e = elev((x0 + (i + 0.5) * res - meta.xW) * sx - 0.5, fy); if (!(e < 0)) p[o + 3] = 0; } }
    ctx.putImageData(im, 0, 0);
    const id = 'ban' + n, co = [[ilon(x0), ilat(y1)], [ilon(x1), ilat(y1)], [ilon(x1), ilat(y0)], [ilon(x0), ilat(y0)]];
    map.addSource(id, { type: 'image', url: cv.toDataURL(), coordinates: co });
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'cont');
    banIds.push(id);
    for (const L of z.line ? [z.line, z.line2].filter(Boolean) : [[...z.poly, z.poly[0]]]) { // sin línea oficial: el contorno entero
      feats.push({ type: 'Feature', properties: { park: !!z.ring }, geometry: { type: 'LineString', coordinates: L } });
      if (z.line && !z.ring) L.forEach(c => feats.push({ type: 'Feature', properties: { park: false }, geometry: { type: 'Point', coordinates: c } }));
    }
  });
  map.getSource('banl').setData({ type: 'FeatureCollection', features: feats });
}
function normaTxt() {
  const list = `<ul>${BAN.filter(banOn).map(z => `<li><b>${esc(z.n)}</b> · ${esc(z.d)}</li>`).join('')}</ul>`;
  const parque = AREA.pn ? 'En el Parque Nacional no se permite la pesca deportiva ni recreativa (Ley 30/2014, art. 7, y normas de visita del parque). Límite del parque según la Ley 15/2002: no incluye puertos, canales, bateas ni playas. ' : '';
  const reserva = AREA.res === 'Os Miñarzos' ? 'Reserva marina Os Miñarzos: Decreto 87/2007 y plan de gestión de 2022, que cierra además dos franjas pequeñas junto a los islotes de Anguieiro y Carreiros. ' : AREA.res ? 'Reserva marina Ría de Cedeira: Decreto 28/2009 y plan de gestión de 2023. El borde sur de Vilarrube es la línea de bajamar y aquí es aproximado. Desde barco hay más restricciones dentro de la reserva: consulta el plan. ' : '';
  $('normaTxt').innerHTML = !isPesca() ? `${BAN.some(banOn) ? list : '<p>No nos constan parques ni reservas marinas en esta zona.</p>'}Son las áreas cerradas a la pesca. Para navegar, fondear o bucear dentro puede hacer falta autorización: confírmalo con quien gestiona el espacio.` : isCana() ? `${BAN.some(banOn) ? list : 'En esta zona no nos constan áreas cerradas a la caña por parque o reserva marina. '}${parque}${reserva}Las zonas del interior de las rías y las franjas de 250 m de la Orden de 17/09/2009 son solo para la pesca submarina, así que aquí no se muestran. Confirma la norma vigente con la Consellería do Mar.` : `${list}Límites según el anexo VI de la Orden de 17/09/2009 (DOG nº 188)${AREA.pn ? ' y la Ley 15/2002' : ''}, consultados en diciembre de 2026. ${reserva}${AR === 'marina' ? 'Estas normas son de Galicia: al este de la ría de Ribadeo manda la de Asturias, que aquí no está. ' : ''}<b>El rojo no lo marca todo:</b> tampoco se puede pescar en zonas portuarias y canales de navegación, ni a menos de 250 m de playas con bañistas, de artes de pesca o de barcos profesionales (Decreto 211/1999, art. 18). Calendario: fines de semana, festivos, Semana Santa y del 1 de mayo al 30 de septiembre, solo con luz. Confirma la norma vigente con la Consellería do Mar.<br>Precisión: las líneas y la foto aérea coinciden con la costa real; el fondo y las curvas (EMODnet, celdas de unos 115 m) pueden ir desplazados unos 40 m o más.`;
}
function showBan() {
  const v = S.ban ? 'visible' : 'none';
  banIds.forEach((id, n) => map.setLayoutProperty(id, 'visibility', S.ban && banOn(BAN[n]) ? 'visible' : 'none'));
  ['banl-r', 'banl-w', 'banl-p'].forEach(id => map.setLayoutProperty(id, 'visibility', v));
  const park = !isSub() ? [['==', ['get', 'park'], true]] : [], line = ['==', ['geometry-type'], 'LineString'];
  map.setFilter('banl-r', ['all', line, ...park]); map.setFilter('banl-w', ['all', line, ...park]);
  map.setFilter('banl-p', ['all', ['==', ['geometry-type'], 'Point'], ...park]);
  $('banTxt').textContent = !isPesca() ? (AREA.pn || AREA.res ? 'Rojo · Parque o reserva: consulta las normas' : 'Sin parque ni reserva marina aquí') : isCana() ? (AREA.pn ? 'Rojo · Parque Nacional, pesca prohibida' : AREA.res ? 'Rojo · reserva marina, pesca prohibida' : 'Sin áreas cerradas a la caña') : 'Rojo · pesca submarina prohibida';
  $('banSub').textContent = !isPesca() ? 'Parque Nacional y reservas marinas: pueden exigir autorización' : isCana() ? (AREA.pn ? `Parque Nacional (${AREA.pn}) · también con caña` : AREA.res ? `Áreas cerradas de la reserva ${AREA.res} · también con caña` : 'Que nos conste, ninguna en esta zona') : `Rías${AREA.pn ? ', Parque Nacional' : ''}${AREA.res ? ', reserva marina' : ''} e islas · no incluye puertos ni playas`;
  normaTxt();
  $('banChip').classList.toggle('hidden', !S.ban);
}
$('bNorma').onclick = () => $('normaTxt').classList.toggle('hidden');

/* ============================== avisos de la vista ============================== */
function srcChip() {
  const z = map.getZoom(), b = S.orto ? S.base : 'relieve';
  const name = b === 'pnoa' ? 'PNOA · IGN' : b === 'ign' ? 'Mapa · IGN' : 'Relieve';
  const hd = b === 'pnoa' && S.hd && z >= 15 ? ' · HD' : '';
  $('srcChip').textContent = name + hd + (map.areTilesLoaded() ? '' : ' · cargando' + (hd ? ' HD' : ''));
}
map.on('dataloading', debounce(srcChip, 100)); map.on('idle', srcChip); map.on('zoomend', srcChip);
function gmaps() { const c = map.getCenter(); $('gmaps').href = `https://www.google.com/maps/@${c.lat.toFixed(6)},${c.lng.toFixed(6)},${Math.round(map.getZoom())}z/data=!3m1!1e3`; }
map.on('moveend', gmaps);
function showHud() { $('strip').classList.toggle('hidden', !S.strip); $('cross').classList.toggle('hidden', !S.cross); $('readout').classList.toggle('hidden', !S.cross); }
map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-right');

/* ============================== uso y datos, sin conexión ============================== */
$('sources').innerHTML = `<p>Modelo generado el ${esc(meta.built)} · malla de ${W}×${H} celdas de ~${meta.res} m.</p><ul>${meta.sources.map(s => `<li>${esc(s)}</li>`).join('')}<li>Mareas: MeteoGalicia (predicción).</li>${MSX ? '<li>Viento, ola y agua en las rías: MeteoGalicia, API MeteoSIX (descargada al generar la app).</li>' : ''}<li>Tiempo y mar: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0), con modelos de ECMWF, DWD, NOAA y Météo-France.</li><li>Avisos oficiales: AEMET, a través de <a href="https://meteoalarm.org" target="_blank" rel="noopener">MeteoAlarm</a>.</li><li>Agua vista por satélite: generado con información del servicio marino de Copernicus de la Unión Europea, <a href="https://doi.org/10.48670/moi-00109" target="_blank" rel="noopener">doi 10.48670/moi-00109</a>.</li><li>Playas, rampas y puertos: © colaboradores de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> (ODbL). Calidad del agua de baño: Agencia Europea de Medio Ambiente (CC BY 4.0).</li><li>Mapa base: © Instituto Geográfico Nacional (CC BY 4.0).</li><li>Ortofoto: PNOA © Instituto Geográfico Nacional (CC BY 4.0).</li><li>Balizas: OpenSeaMap (CC BY-SA).</li><li>Tipo de fondo: EMODnet Geology, 1:250.000, datos del IGME (CC BY 4.0).</li>${HAB?.est ? '<li>Hábitat: estimación propia a partir del tipo de fondo (EMODnet Geology) y la profundidad; coincide en más del 90 % con el modelo europeo EUSeaMap en Vigo y Arousa.</li>' : '<li>Hábitat: EMODnet Seabed Habitats, EUSeaMap 2025 (CC BY 4.0), adaptado; en Cíes, Ons y Sálvora, cartografía bionómica del Organismo Autónomo Parques Nacionales (2011-2016), adaptada.</li>'}<li>Probabilidad por especie: estimación propia a partir de <a href="https://doi.org/10.3989/scimar.04352.15A" target="_blank" rel="noopener">Pita y Freire, 2016</a>, Guerra et al., 2014 y 2015, <a href="https://www.fishbase.se" target="_blank" rel="noopener">FishBase</a> y <a href="https://www.sealifebase.se" target="_blank" rel="noopener">SeaLifeBase</a>, con las profundidades de captura en Galicia del atlas de la Xunta.</li><li>Pesca artesanal: Xunta de Galicia, Consellería do Mar, <a href="https://www.pescadegalicia.gal/gl/publicacions/outras-publicacions" target="_blank" rel="noopener">Atlas da frota de baixura do litoral de Galicia (2000-2018)</a>, adaptado. Dentro del Parque, <a href="https://doi.org/10.5281/zenodo.10466886" target="_blank" rel="noopener">Parada y Nieto, 2024</a> (CC BY 4.0).</li><li>Especies observadas: iNaturalist y otros proyectos a través de <a href="https://www.gbif.org" target="_blank" rel="noopener">GBIF</a> (${meta.obs ? 'CC0, CC BY y CC BY-NC' : 'CC0 y CC BY'}); cada una enlaza con su autor y su licencia.</li>${PRAD ? '<li>Praderas de zostera: Instituto Español de Oceanografía, Atlas de Praderas Marinas de España, 2026.</li>' : ''}<li>Pecios: EMODnet Human Activities (CC BY 4.0), con datos del UK Hydrographic Office (Open Government Licence v3.0).</li><li>Vertidos: EMODnet Human Activities, AZTI (CC BY 4.0).</li></ul>`;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || meta.remoto)) navigator.serviceWorker.register('sw.js').catch(() => { });
else if (location.protocol !== 'https:') $('offTxt').textContent = 'Para guardarla sin conexión y usar el GPS en el móvil, ábrela desde una dirección https (por ejemplo, GitHub Pages).';
/* guía */
const GUIA_IMG = [...document.querySelectorAll('#pGuia img')].map(i => i.getAttribute('src'));
function guia(f) { document.querySelectorAll('#gSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g2 === f); b.setAttribute('aria-pressed', b.dataset.g2 === f); }); document.querySelectorAll('#gCont [data-g]').forEach(e => e.classList.toggle('hidden', e.dataset.g !== f)); $('pGuia').dataset.f = f; }
$('bGuia').onclick = () => { closePanels(); guia(isCana() ? 'cana' : 'sub'); $('pGuia').classList.add('open'); $('pGuia').scrollTop = 0; };
$('gSeg').onclick = e => { const b = e.target.closest('button'); if (b) { const p = $('pGuia').scrollTop; guia(b.dataset.g2); $('pGuia').scrollTop = Math.min(p, $('pGuia').scrollTop); } };
$('gCont').onclick = e => {
  const b = e.target.closest('[data-ir]'); if (!b) return; const [f, q] = b.dataset.ir.split(':'), modo = f || $('pGuia').dataset.f;
  if (S.fish !== modo && ACTOS.includes(modo)) ponActo(modo); closePanels();
  if (q === 'offTit') { document.querySelector('[data-p=pMas]').click(); $('pMas').scrollTop = $('offTit').offsetTop - 50; return; }
  if (q[0] === 'p' && $(q)) { document.querySelector(`[data-p=${q}]`).click(); return; }
  const s = document.querySelector(`.sw[data-c=${q}]`); if (s && s.getAttribute('aria-pressed') !== 'true') s.click();
  toast('Capa activada. Se quita en Capas.', 3500);
};
/* descarga por zonas: datos y foto aérea de la costa (PNOA, CC BY 4.0). Cada zona va en su propia caché, para poder borrarla */
const FOTO = {  // MB aproximados: normal y con más detalle
  rias: [49, 181], arousa: [35, 133], muros: [22, 86], morte: [23, 63], laxe: [31, 108], coruna: [45, 96], ortegal: [41, 143], marina: [28, 109]
};
const OFF = store.get('nautica.off', {}), offSave = () => store.set('nautica.off', OFF), offMB = b => nf(b / 1048576, 0) + ' MB', offDia = s => new Date(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const ARCH = ['data/meta.json', 'data/dem.bin', 'data/fetch.bin', 'data/tides.json', 'data/meteosix.json', 'fondo.json', 'habitat.json', 'obs.json', 'pesca.json', 'esfuerzo.json', 'puntos.json', 'foto.json'];
const archDe = k => ARCH.map(n => vivo(AREAS[k].dir ? AREAS[k].dir + n.split('/').pop() : n));
const pnoaURL = (z, x, y) => `https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}`;
let baja = null; // descarga en marcha: { k, n, total, para }
function fotosDe(f, hd) {
  const L = [], [w, e, s, n] = f.caja, v15 = new Set();
  for (let z = 9; z <= 14; z++) { // de lejos, la zona entera con un margen
    const N = 2 ** z, tx = lo => Math.floor((lo + 180) / 360 * N), ty = la => Math.floor((1 - Math.log(Math.tan(la * RAD) + 1 / Math.cos(la * RAD)) / Math.PI) / 2 * N);
    for (let x = tx(w - .03); x <= tx(e + .03); x++) for (let y = ty(n + .02); y <= ty(s - .02); y++) L.push(pnoaURL(z, x, y));
  }
  const a = [], b = [], c = [];
  for (let i = 0; i < f.z16.length; i += 3) for (let k = 0; k < f.z16[i + 2]; k++) {
    const y = f.z16[i], x = f.z16[i + 1] + k, q = (x >> 1) + ',' + (y >> 1); if (!v15.has(q)) { v15.add(q); a.push(pnoaURL(15, x >> 1, y >> 1)); }
    b.push(pnoaURL(16, x, y)); if (hd) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) c.push(pnoaURL(17, 2 * x + i, 2 * y + j));
  }
  return L.concat(a, b, c); // de menos a más detalle: si se corta, lo guardado ya sirve
}
async function bajaZona(k, hd) {
  const est = baja = { k, n: 0, total: 0, para: false }; let lock = null, r = OFF[k] || (OFF[k] = { b: 0 }); r.ok = false; offSave(); pintaOff();
  const vaya = async u => { for (let i = 0; ; i++) try { const q = await fetch(u, { cache: 'no-store' }); if (q.ok || q.status === 404 || q.status === 400) return q; throw new Error(q.status); } catch (e) { if (i || est.para) throw e; await new Promise(s => setTimeout(s, 1500)); } };
  try {
    try { lock = await navigator.wakeLock?.request('screen'); } catch (e) { }
    try { await navigator.storage?.persist?.(); } catch (e) { }
    const app = await caches.open('marea-nautica-v1');
    for (const u of ['./', 'index.html', 'app.js', ...document.querySelectorAll('link[rel=stylesheet],script[src]')].map(x => x.getAttribute ? x.getAttribute('href') || x.getAttribute('src') : x).concat(GUIA_IMG)) { const q = await vaya(u); if (q.ok) await app.put(u, q); }
    let f; for (const u of archDe(k)) { const q = await vaya(u); if (!q.ok) throw new Error('datos'); if (u.endsWith('foto.json')) f = await q.clone().json(); if (u.endsWith('meteosix.json')) r.prev = (await q.clone().json()).built; await app.put(u, q); }
    const c = await caches.open('nfoto-' + k), hay = new Set((await c.keys()).map(q => q.url)), L = fotosDe(f, hd), F = L.filter(u => !hay.has(new URL(u).href)); if (!hay.size) r.b = 0;
    est.total = L.length; est.n = L.length - F.length; let i = 0, mal = 0, seg = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (i < F.length && !est.para) {
        const u = F[i++]; let q; try { q = await vaya(u); } catch (e) { mal++; if (++seg > 12) { est.para = true; est.red = true; } continue; }
        seg = 0; if (q.ok) { const bl = await q.blob(); await c.put(u, new Response(bl, { headers: { 'Content-Type': bl.type || 'image/jpeg' } })); r.b += bl.size; }
        if (++est.n % 25 === 0) { offSave(); avanceOff(); }
      }
    }));
    r.hd = !!hd || (!!r.hd && est.para); r.t = Date.now(); r.ok = !est.para && mal === 0;
    toast(r.ok ? AREAS[k].n + ' ya funciona sin cobertura' : est.red ? 'Se cortó la conexión. Pulsa «Completar» para seguir donde estaba.' : est.para ? 'Descarga en pausa. Sigue cuando quieras.' : `Faltan ${mal} fotos. Pulsa «Completar».`, 5000);
  } catch (e) { est.para = true; toast(e.name === 'QuotaExceededError' ? 'No queda espacio en el teléfono para esta zona.' : 'No se pudo descargar. Comprueba la conexión.', 5000); }
  offSave(); try { await lock?.release(); } catch (e) { } baja = null; pintaOff(); return !est.para;
}
const avanceOff = () => { const e = $('offBar'); if (!e || !baja) return; const p = baja.total ? Math.floor(baja.n / baja.total * 100) : 0; e.firstElementChild.style.width = p + '%'; $('offPct').textContent = baja.total ? `${p} % · ${offMB(OFF[baja.k].b)}` : 'Preparando…'; };
async function pintaOff() {
  const hd = $('offHd').getAttribute('aria-pressed') === 'true';
  $('offList').innerHTML = Object.keys(AREAS).map(k => {
    const r = OFF[k], yo = baja && baja.k === k, tx = yo ? '<div class="offbar" id="offBar"><u></u></div><i id="offPct">Preparando…</i>' : r && r.ok ? `<i>${offMB(r.b)}${r.hd ? ' · más detalle' : ''} · fotos del ${offDia(r.t)}${r.prev ? ` · previsión del ${offDia(r.prev)}` : ''}</i>` : r ? `<i class="warnc">Incompleta · ${offMB(r.b)} guardados</i>` : `<i>Unos ${FOTO[k][hd ? 1 : 0]} MB</i>`;
    const bt = yo ? '<button class="ghost" data-para="1">Pausar</button>' : (!r || !r.ok || (hd && !r.hd) ? `<button class="ghost" data-baja="${k}"${baja ? ' disabled' : ''}>${!r ? 'Descargar' : r.ok ? 'Más detalle' : 'Completar'}</button>` : '') + (r ? `<button class="ghost" data-borra="${k}" aria-label="Borrar ${AREAS[k].n}"${baja ? ' disabled' : ''}>Borrar</button>` : '');
    return `<div class="offz"><span><b>${AREAS[k].n}</b>${tx}</span><span class="bts">${bt}</span></div>`;
  }).join('');
  avanceOff(); $('offTodo').disabled = !!baja;
  $('offTodo').textContent = `Descargar toda Galicia (unos ${Object.values(FOTO).reduce((a, v) => a + v[hd ? 1 : 0], 0)} MB)`;
  try { const e = await navigator.storage.estimate(); $('offEsp').textContent = `La app ocupa ${offMB(e.usage)} en este teléfono.`; } catch (e) { }
}
const conDatos = mb => { if (!navigator.onLine) { toast('Ahora no hay conexión. Descárgalo con wifi antes de salir.', 4000); return false; } return navigator.connection?.type !== 'cellular' || confirm(`Estás con datos móviles y son unos ${mb} MB. ¿Descargar igualmente?`); };
const offHD = () => $('offHd').getAttribute('aria-pressed') === 'true';
$('offHd').onclick = () => { $('offHd').setAttribute('aria-pressed', !offHD()); pintaOff(); };
$('offList').onclick = async ev => {
  const b = ev.target.closest('button'), d = b && b.dataset; if (!d) return;
  if (d.para && baja) { baja.para = true; b.disabled = true; b.textContent = 'Parando…'; }
  else if (d.baja && !baja) { if (conDatos(FOTO[d.baja][offHD() ? 1 : 0])) bajaZona(d.baja, offHD()); }
  else if (d.borra && !baja && confirm(`¿Borrar las fotos guardadas de ${AREAS[d.borra].n}? Tus marcas no se tocan.`)) { await caches.delete('nfoto-' + d.borra); if (VIEJA) await caches.delete('foto-' + d.borra); delete OFF[d.borra]; offSave(); pintaOff(); }
};
$('offTodo').onclick = async () => { const hd = offHD(); if (baja || !conDatos(Object.values(FOTO).reduce((a, v) => a + v[hd ? 1 : 0], 0))) return; for (const k of Object.keys(AREAS)) if (!(OFF[k]?.ok && (!hd || OFF[k].hd)) && !await bajaZona(k, hd)) break; };
if (!('caches' in window)) { $('offBox').classList.add('hidden'); $('offTxt').textContent = 'Para descargar las zonas y usar el GPS en el móvil, abre la app desde su dirección https.'; }
else { document.querySelector('[data-p=pMas]').addEventListener('click', pintaOff); pintaOff(); }
/* con conexión se renueva sola la previsión de las zonas descargadas */
setTimeout(async () => { if (!navigator.onLine) return; for (const k in OFF) if (AREAS[k] && Date.now() - (OFF[k].vis || 0) > 6 * 36e5) try { const [m, t] = archDe(k).filter(u => /meteosix|tides/.test(u)).reverse(), c = await caches.open('marea-nautica-v1'); const a = await fetch(m), b = await fetch(t); if (!a.ok || !b.ok) continue; OFF[k].prev = (await a.clone().json()).built; await c.put(m, a); await c.put(t, b); OFF[k].vis = Date.now(); offSave(); } catch (e) { } }, 9000);
if (!navigator.onLine && MSX) { const fin = new Date(MSX.points[0].t.at(-1)); setTimeout(() => toast(fin < Date.now() ? 'Sin conexión. La previsión guardada ha caducado: no te fíes del viento ni de la ola.' : `Sin conexión · previsión guardada del ${offDia(MSX.built)}, válida hasta el ${offDia(fin)}`, 7000), 2500); }

/* ============================== versión privada ============================== */
$('pvEstado').textContent = PV.on ? 'Estás usando la versión privada, con el fondo detallado de 20 m.' : pvOtra ? 'Tu contraseña está guardada. El fondo detallado de 20 m se abre en Vigo, Pontevedra y Baiona; aquí se usa el público, de 40 m.' : AR !== 'rias' ? 'Esta zona usa el fondo público, de 40 m. La contraseña abre el de 20 m solo en Vigo, Pontevedra y Baiona.' : 'Estás usando la versión pública. Con la contraseña se abre el fondo detallado de 20 m.';
$('pvForm').classList.toggle('hidden', PV.on || pvOtra); $('pvSalir').classList.toggle('hidden', !PV.on && !pvOtra);
if (PV.on) { $('dropNota').textContent = 'Más bajo señala más zonas; más alto, solo las caídas fuertes. No muestra piedras ni escalones pequeños.'; }
$('pvForm').onsubmit = async ev => {
  ev.preventDefault(); const b = $('pvEntrar'), m = $('pvMsg'), t = $('pvClave').value; if (!t.trim()) return;
  b.disabled = true; m.textContent = 'Comprobando…';
  try {
    if (!window.crypto || !crypto.subtle || !window.DecompressionStream) throw new Error('navegador');
    const buf = await PV.archivo(), k = await PV.derivar(t, buf); await PV.abrir(k, buf); await PV.guardar(k);
    $('pvClave').value = ''; m.textContent = 'Correcta. Abriendo la versión privada…'; location.reload(); return;
  } catch (e) { m.textContent = e.name === 'OperationError' ? 'Contraseña incorrecta.' : e.message === 'navegador' ? 'Este navegador no puede abrir la versión privada. Actualízalo.' : 'No se pudo cargar. Comprueba la conexión y prueba otra vez.'; }
  b.disabled = false;
};
$('pvSalir').onclick = async () => { try { await PV.borrar(); location.reload(); } catch (e) { toast('No se pudo cambiar de versión'); } };
if (PV.fallo) toast(PV.fallo, 6000);

/* ============================== náutica: actividades, cielo, vaivén, avisos e histórico ============================== */
const HR = 36e5, MODS = ['ecmwf_ifs025', 'icon_eu', 'gfs_seamless', 'meteofrance_arome_france'], RPTS = WPTS.filter((_, i) => i % 3 === 1);
const ICONOS = {
  sub: '<path d="M3 9c0-2 1.500-3 3.500-3h9C17.500 6 19 7 19 9v1.500c0 2-1.300 3.500-3 3.500-1.500 0-2.300-1-3-2.200-.6-1-1.400-1-2 0C10.300 13 9.500 14 8 14c-2.500 0-5-1.500-5-5z"/><path d="M21 3v10c0 4-2 6-6 6"/>',
  cana: '<path d="M4 21L17 3"/><path d="M17 3c3 3 3 7 2 11"/><path d="M19 14v3a2 2 0 01-4 0"/><path d="M8 12l3 2"/>',
  snorkel: '<path d="M2 10a3 3 0 013-3h8a3 3 0 013 3v1a3 3 0 01-3 3c-2 0-2-2-4-2s-2 2-4 2a3 3 0 01-3-3z"/><path d="M20 2v11a5 5 0 01-5 5h-2"/><path d="M2 21c3-1.500 5-1.500 8 0"/>',
  buceo: '<rect x="8" y="7" width="8" height="14" rx="4"/><path d="M12 7V4M9.500 4h5M16 5c3 0 4 2 4 5"/><path d="M8 12h8"/>',
  kayak: '<path d="M2 15c5 3.500 15 3.500 20 0-4-2-16-2-20 0z"/><path d="M6 21L18 5M17 2.500l3.500 2.500-2 2.500-3-2z"/>',
  surf: '<path d="M2 19c5 0 7-3 7-7 0-4 4-7 8-6 3 .8 4 3 4 5-1.500-2-5-2-5 1 0 4 3 7 6 7"/><path d="M2 22h20"/>',
  vela: '<path d="M12 2v15M12 3c5 3 7 8 7 12h-7M10 6c-3 3-5 6-5 9h5"/><path d="M3 18h18l-2 3H5z"/>'
};
const icono = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[k] || ICONOS.vela}</svg>`;
function pintaActos() {
  $('actos').innerHTML = ACTOS.map(k => `<button class="acto${k === S.fish ? ' on' : ''}" data-ac="${k}" aria-pressed="${k === S.fish}">${icono(k)}<span><b>${esc(ACT(k).n)}</b><small>${esc(ACT(k).frase || '')}</small></span></button>`).join('');
  $('nivel').innerHTML = CF.niveles.map((n, i) => `<button data-n="${i}" class="${i === S.nivel ? 'on' : ''}" aria-pressed="${i === S.nivel}">${esc(n)}</button>`).join('');
}
$('bAct').onclick = () => { const a = isOpen('pActo'); closePanels(); if (!a) { pintaActos(); $('pActo').classList.add('open'); } };
$('actos').onclick = e => { const b = e.target.closest('[data-ac]'); if (!b) return; ponActo(b.dataset.ac); closePanels(); document.querySelector('[data-p=pHoy]').click(); };
$('nivel').onclick = e => { const n = e.target.dataset.n; if (n == null) return; S.nivel = +n; save(); PLAN = null; pintaActos(); drawIdeal(); strip(); };

/* ---- condiciones en un punto concreto: abrigo de la costa, ola que llega y vaivén ---- */
const celda = (la, lo) => { if (!FE) return -1; const x = Math.floor(gx(lo) / FE.stride), y = Math.floor(gy(la) / FE.stride); return x >= 0 && y >= 0 && x < FE.w && y < FE.h ? conDato(x, y) : -1; };
const conDato = (x, y) => { // en la orilla, la casilla puede ser de tierra y daría «sin ola»: vale la vecina con más mar abierto
  const ag = aguaCas(), k = y * FE.w + x; if (ag[k]) return k; let m = k, q = 0; for (let b = Math.max(0, y - 1); b <= Math.min(FE.h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(FE.w - 1, x + 1); a++) { const c = b * FE.w + a; if (!ag[c]) continue; let n = 0; for (let i = 0; i < 16; i++) n += FE.A[i * FE.w * FE.h + c]; if (n > q) { q = n; m = c; } } return m;
};
/* parte de la ola de fuera que llega: la energía repartida por direcciones que tiene agua libre delante, corregida con MeteoGalicia en los puntos cercanos.
   Ver herramientas/calibra_abrigo.py: error medio de 0,11 (en tanto por uno) en puntos que no se usaron para ajustarla */
let ABC = null; const ABW = Array.from({ length: 36 }, (_, d) => { const w = Array.from({ length: 16 }, (_, i) => Math.max(0, Math.cos((i * 22.5 - d * 10) * RAD)) ** 8), n = w.reduce((a, b) => a + b); return w.map(v => v / n); });
function abrigo(k, dir) { if (k < 0 || dir == null) return 1; const w = ABW[Math.round(((dir % 360) + 360) % 360 / 10) % 36]; let q = 0; for (let i = 0; i < 16; i++) if (w[i]) q += w[i] * Math.min(1, FE.A[i * FE.w * FE.h + k] * FE.cellKm / 25); return Math.min(1, Math.sqrt(q) * (ABC ? ABC[k] : 1)); }
function ponAbrigo(j) {
  if (!j || !FE) return; ABC = new Float32Array(FE.w * FE.h); const c = Math.cos(meta.latN * RAD) * 111.2, L = j.L.filter(q => q[0] > meta.latS - 0.1 && q[0] < meta.latN + 0.1 && q[1] > meta.lonW - 0.1 && q[1] < meta.lonE + 0.1);
  for (let y = 0; y < FE.h; y++) for (let x = 0; x < FE.w; x++) { const la = edgeLat(y * FE.stride), lo = edgeLon(x * FE.stride); let n = j.peso0, q = 0; for (const p of L) { const a = (p[0] - la) * 111.2, b = (p[1] - lo) * c, w = Math.exp(-(a * a + b * b) / 2 / j.sig / j.sig); n += w; q += w * p[2]; } ABC[y * FE.w + x] = Math.exp(q / n); }
}
function olaEn(w, k) { // la mar de fuera que llega según el abrigo, o la que levanta el viento en el agua libre que tiene delante
  const f = w.hsOff ?? w.hs; if (f == null) return null; const v = w.ws == null || k < 0 || w.wd == null ? 0 : 0.0016 * Math.sqrt(fetchKm(k, w.wd) * 1000 / 9.81) * w.ws * 0.5144;
  return Math.max(f * abrigo(k, w.hdOff ?? w.hd), v, 0.03 * f);
}
const periodoEn = w => w.tp == null && w.swp == null ? null : Math.max(w.tp || 0, w.swp || 0), memoV = new Map();
function vaivenEn(ola, T, d) { // como Motor.vaiven, guardando la parte lenta: el mapa la pide miles de veces
  if (ola == null || !T || !(d > 0)) return null; const q = Math.max(1, Math.round(d * 2)), c = Math.round(T * 10) * 1000 + q; let s = memoV.get(c);
  if (s == null) { const h = q / 2, t = Math.round(T * 10) / 10; s = Motor.vaiven(1e-3, t, h) * 1e3; memoV.set(c, s); } return s * Math.min(ola, 0.6 * d);
}
const profVale = d => { const p = ACT().prof || [1, 60]; return clamp(d, Math.max(1.5, p[0]), p[1]); };
function factoresEn(w, k, d) {
  const ola = olaEn(w, k), T = periodoEn(w);
  return { viento: w.ws, racha: w.wg, ola, periodo: T, corriente: w.cur, vaiven: vaivenEn(ola, T, profVale(d)), agua: w.sst, aleja: k >= 0 && w.wd != null ? Motor.aleja(fetchKm(k, w.wd), fetchKm(k, w.wd + 180)) : 0 };
}
/* punto que se valora: el centro del mapa o, si cae en tierra, el agua más cercana */
let PA = null;
function puntoAct() {
  const c = map.getCenter(), cl = `${c.lat}|${c.lng}`; if (PA && PA.cl === cl) return PA.p; const e = elevAt(c.lng, c.lat); let p = null;
  if (e < 0) p = { lat: c.lat, lon: c.lng, d: -e, k: celda(c.lat, c.lng) };
  else if (FE && !isNaN(e)) { const x = gx(c.lng), y = gy(c.lat), R = 90; let m = 1e9; for (let j = -R; j <= R; j += 2) for (let i = -R; i <= R; i += 2) { const q = i * i + j * j; if (q >= m || q > R * R) continue; const X = Math.round(x + i), Y = Math.round(y + j); if (X >= 0 && Y >= 0 && X < W && Y < H && E[Y * W + X] < -0.5) { m = q; p = { lat: edgeLat(Y + 0.5), lon: edgeLon(X + 0.5), d: -E[Y * W + X], cerca: true }; } } if (p) p.k = celda(p.lat, p.lon); }
  PA = { cl, p }; return p;
}
function valora(i, P) {
  if (!P || !WX.ok || !WX.time[i]) return null; const t = WX.time[i], w = wxAt(i, P.lat, P.lon); if (!w) return null;
  const d = P.d + (tideAt(t) ?? 2), x = factoresEn(w, P.k, d), r = Motor.evaluar(LIM(), x), a = avisoEn(t); // un aviso oficial manda sobre la previsión
  if (a >= 2) { r.e = 'fuera'; r.av = a; } else if (a === 1) { if (r.e === 'ok') r.e = 'justo'; r.av = 1; }
  if (marFuera(i) > 1) { r.e = 'fuera'; r.mar = true; }
  return { ...r, x, w, d, t };
}
/* ríos, marismas y pozas: con menos de 0,7 km de agua libre de media alrededor, la previsión de mar no vale y no se recomiendan */
let CHAR = null;
const charco = k => { if (k < 0) return false; if (!CHAR) { const n = FE.w * FE.h; CHAR = new Uint8Array(n); for (let j = 0; j < n; j++) { let q = 0; for (let i = 0; i < 16; i++) q += FE.A[i * n + j]; CHAR[j] = q * FE.cellKm / 16 < 0.7 ? 1 : 0; } } return CHAR[k]; };
const costaAbierta = (w, k) => LIM().olaMin ? clamp((abrigo(k, w.hdOff ?? w.hd) - 0.4) / 0.25) : 1; // para surf, solo costa abierta al mar
function notaAct(x, y, i, d, cache) {
  const p = ACT().prof || [0, 300]; if (d < p[0] || d > p[1] || charco(y * FE.w + x)) return 0;
  const la = edgeLat(Math.min(H - 1, y * FE.stride) + 0.5), lo = edgeLon(Math.min(W - 1, x * FE.stride) + 0.5), q = nearI(WPTS, la, lo) * 10 + nearI(MPTS, la, lo), w = cache[q] || (cache[q] = wxAt(i, la, lo)); if (!w) return 0;
  if (cache.av == null) cache.av = freno(i, WX.time[i]); let n = Motor.nota(LIM(), factoresEn(w, y * FE.w + x, d)); n *= costaAbierta(w, y * FE.w + x);
  return cache.av >= 2 ? Math.min(n, 30) : n;
}

/* ---- cielo ---- */
function cieloEn(i, la, lo) {
  const t = WX.time[i]; if (!t) return null; const r = WX.r && WX.r.length ? WX.r[nearI(RPTS, la, lo)]?.hourly : null, v = k => { for (const m of MODS) { const q = r?.[`${k}_${m}`]?.[i]; if (q != null) return q; } return null; };
  if (!r) { const c = wxAt(i, la, lo)?.cc; return c == null ? null : Motor.cielo({ t, lat: la, lon: lo, nb: c }); }
  return Motor.cielo({ rads: MODS.map(m => r[`shortwave_radiation_${m}`]?.[i]), t, lat: la, lon: lo, nb: v('cloud_cover_low'), nm: v('cloud_cover_mid'), antel: (t - Date.now()) / HR });
}
const cieloTxt = c => !c ? '–' : Motor.CIELO[c.k];
const cieloMas = c => !c ? '' : c.noche ? 'Sin sol a esa hora: por las nubes previstas' : !c.sol ? 'Sol muy bajo, por las nubes previstas' : `Confianza ${c.conf}: ${c.si} de ${c.n} ${c.n === 1 ? 'modelo lo ve' : 'modelos lo ven'} despejado`;
const uvTxt = v => v == null ? '–' : `${nf0(v)} · ${v < 2.5 ? 'bajo' : v < 5.5 ? 'moderado' : v < 7.5 ? 'alto' : v < 10.5 ? 'muy alto' : 'extremo'}`;

/* ---- capa de vaivén ---- */
const VRGB = Motor.VAIVEN.map(q => [1, 3, 5].map(j => parseInt(q[2].slice(j, j + 2), 16)));
function showVaiv() {
  const v = !!(S.vaiv && FE && WX.ok); map.setLayoutProperty('vaiv', 'visibility', v ? 'visible' : 'none'); if (!v) { TURNO.vaiv = (TURNO.vaiv || 0) + 1; return; }
  const i = tI(), tide = tideAt(tNow()) ?? 2;
  pintaFino('vaiv', [casillas(i, olaEn), casillas(i, periodoEn)], (q, z, p, o) => { const u = vaivenEn(q[0], q[1], z + tide); if (u == null) return; const c = VRGB[Motor.VAIVEN.findIndex(z => u < z[0])]; p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = 255; });
}
const vaivSoon = debounce(showVaiv, 250);

/* ---- playas, rampas y puertos ---- */
let LUG = [], LUGA = null, AGUA = null, INF = [];
const LUGT = { playa: ['Playa', '#F4DC7A'], rampa: ['Rampa', '#7FB7FF'], puerto: ['Puerto deportivo', '#C79BFF'], surf: ['Surf', '#4CE0B3'] };
function showLug() {
  map.setLayoutProperty('lug', 'visibility', S.lugares ? 'visible' : 'none'); if (!S.lugares || !LUG.length) return;
  map.getSource('lug').setData({ type: 'FeatureCollection', features: LUG.map((q, i) => ({ type: 'Feature', properties: { k: q.k, i, mala: q.c === 'Insuficiente' }, geometry: { type: 'Point', coordinates: [q.lo, q.la] } })) });
}
const metros = (a, b, c, d) => Math.hypot((a - c) * 111195, (b - d) * 111195 * Math.cos(a * RAD)), km = m => m < 950 ? `${Math.round(m / 50) * 50} m` : `${nf(m / 1000)} km`;
const lugTxt = q => [LUGT[q.k][0], q.c ? `agua de baño ${q.c.toLowerCase()} (${LUGA.agua})` : '', q.priv ? 'acceso privado o restringido' : ''].filter(Boolean).join(' · ');
function lugarPop(q) {
  if (!q) return; new maplibregl.Popup({ offset: 10 }).setLngLat([q.lo, q.la]).setHTML(`<b>${esc(q.n || LUGT[q.k][0] + ' sin nombre')}</b><br>${esc(lugTxt(q))}${q.c ? '<br><small>Clasificación anual: no dice cómo está el agua hoy.</small>' : ''}<br><a style="color:#7CF0CF" href="https://www.google.com/maps/dir/?api=1&destination=${q.la},${q.lo}" target="_blank" rel="noopener">Cómo llegar</a>`).addTo(map);
}

/* ---- avisos: los oficiales de AEMET y los propios de la app ---- */
let AVI = { ok: false, t: 0, L: [] }; const AVURL = 'https://www.aemet.es/es/eltiempo/prediccion/avisos', VISTO = new Set(store.get('nautica.avisos', []));
const avViva = () => AVI.ok && Date.now() - AVI.t < 10 * 6e4; // nunca enseñar como vigente algo leído hace más de 10 minutos
const avMios = () => avViva() ? AVI.L.filter(a => (AVI.zonas[AR] || []).includes(a.z) && new Date(a.fin) > Date.now()) : [];
const AVMAR = /costa|Viento|Tormentas/; // los que cambian la valoración para estar en el mar
const avisoEn = t => Math.max(0, ...avMios().filter(a => (a.costa || AVMAR.test(a.f)) && t >= new Date(a.ini) - HR && t < new Date(a.fin)).map(a => a.n));
async function leeAvisos() {
  if (DEMO) return pintaAvisos();
  try { const q = await fetch('api/avisos', { cache: 'no-store' }); if (!q.ok) throw 0; const j = await q.json(); if (j.ok) AVI = { ok: true, t: j.leido, L: j.avisos, zonas: j.zonas }; else if (!avViva()) AVI = { ok: false, t: 0, L: [] }; } catch (e) { if (!avViva()) AVI = { ok: false, t: 0, L: [] }; }
  pintaAvisos(); avisaNuevos(); PLAN = null; drawIdeal(); strip(); if (isOpen('pHoy')) hoy(); if (isOpen('pSemana')) semanaFull();
}
let TMP = null;
function temporales() { // previsión de mar abierto de esta zona, de ahora en adelante
  if (!WX.ok) return []; const k = `${WX.t}|${new Date().getHours()}|${WX.w ? 1 : 0}`; if (TMP && TMP.k === k) return TMP.r; const L = [];
  for (let i = 0; i < WX.time.length; i++) if (WX.time[i] >= Date.now() - HR) { const v = WPTS.map(p => wxAt(i, p[0], p[1])); L.push({ t: WX.time[i], viento: Math.max(...v.map(w => w.ws ?? 0)), ola: Math.max(...v.map(w => w.hsOff ?? 0)) }); }
  TMP = { k, r: Motor.temporal(L, CF.temporal) }; return TMP.r;
}
const cuando = (a, b) => { const d = x => midnight(x).getTime() === midnight(new Date()).getTime() ? 'hoy' : midnight(x).getTime() === midnight(new Date()).getTime() + 864e5 ? 'mañana' : fday(x); a = new Date(a); b = new Date(b); return `${a <= new Date() ? 'ahora' : `${d(a)} ${hm(a)}`} – ${d(b)} ${hm(b)}`; };
function pintaAvisos() {
  const M = avMios(), m = M[0], p = temporales().filter(q => q.ini - Date.now() < 72 * HR).sort((a, b) => b.n - a.n)[0], b = $('avChip');
  b.className = m ? 'n' + m.n : p ? 'n1' : 'hidden'; document.body.classList.toggle('aviso', !!(m || p));
  if (m) b.textContent = `Aviso ${m.color} · ${m.f.toLowerCase()} · ${cuando(m.ini, m.fin)}`; else if (p) b.textContent = `${p.t} previsto · ${cuando(p.ini, p.fin)}`;
}
function avisaNuevos() { // solo mientras la app está abierta: avisar con la app cerrada necesita el servidor definitivo
  if (!S.notif || !('Notification' in window) || Notification.permission !== 'granted') return; const N = avMios().filter(a => !VISTO.has(a.z + a.original + a.ini)); if (!N.length) return;
  N.forEach(a => VISTO.add(a.z + a.original + a.ini)); store.set('nautica.avisos', [...VISTO].slice(-80)); const a = N[0], op = { body: `${a.zona}: ${cuando(a.ini, a.fin)}. Fuente: AEMET`, icon: 'icon-192.png', tag: 'aviso' }, t = `Aviso ${a.color}: ${a.f.toLowerCase()}`;
  navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification(t, op) : new Notification(t, op)).catch(() => { });
}
$('avChip').onclick = () => { if (!isOpen('pHoy')) document.querySelector('[data-p=pHoy]').click(); $('hAvisos')?.scrollIntoView({ block: 'start' }); };
function avisosHtml() {
  const T = temporales(), M = []; for (const a of avMios()) { const q = M.find(b => b.f === a.f && b.n === a.n && b.ini === a.ini && b.fin === a.fin); if (q) q.zona += ' y ' + a.zona.replace('Costa - ', ''); else M.push({ ...a }); }
  let h = M.map(a => `<div class="av n${a.n}"><b><span class="lv">${esc(a.color)}</span>${esc(a.f)}</b>${esc(a.zona)} · ${cuando(a.ini, a.fin)}<br><small class="note">Emitido el ${new Date(a.emitido).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}</small></div>`).join('');
  if (!h) h = avViva() ? '<p class="note">Sin avisos oficiales en esta zona ahora mismo.</p>' : `<p class="note warnc">${DEMO ? 'Esta versión de pruebas no lee los avisos oficiales' : 'No se han podido leer los avisos oficiales'}. Míralos en <a href="${AVURL}" target="_blank" rel="noopener">AEMET</a> antes de salir.</p>`;
  h += `<p class="note">Avisos de AEMET, leídos a través de MeteoAlarm${avViva() ? ` a las ${hm(new Date(AVI.t))}` : ''}. Puede haber retraso: lo último está en <a href="https://www.meteoalarm.org" target="_blank" rel="noopener">www.meteoalarm.org</a>.</p><details><summary>Texto de MeteoAlarm</summary><p class="note" lang="en">Time delays between this website and the www.meteoalarm.org website are possible. For the most up-to-date awareness information as published by the participating National Meteorological and Hydrological Services, please refer to www.meteoalarm.org.</p></details>`;
  if (T.length) h += T.map(q => `<div class="av"><b>${esc(q.t)}, según la previsión</b>${cuando(q.ini, q.fin)} · viento hasta ${wsTxt(q.viento)} y ola de hasta ${nf(q.ola)} m en mar abierto<br><small class="note">Cálculo de la app, no es un aviso oficial</small></div>`).join('');
  if ('Notification' in window) h += `<div class="chk"><span>Avisarme si sale uno nuevo<i>Solo mientras la app está abierta</i></span><button class="sw" id="swNotif" aria-label="Avisarme si sale uno nuevo" aria-pressed="${!!S.notif && Notification.permission === 'granted'}"></button></div>`;
  return h;
}

/* ---- pantalla Hoy ---- */
const CERCA = { snorkel: ['playa'], surf: ['surf', 'playa'], kayak: ['playa', 'rampa'], vela: ['puerto', 'rampa', 'playa'], buceo: ['rampa', 'puerto'], sub: ['rampa', 'playa'], cana: ['rampa', 'puerto'] };
const nudos = f => v => f.k === 'corriente' ? (S.unit === 'kmh' ? `${nf(v * 1.852)} km/h` : `${nf(v)} kn`) : wsTxt(v);
const facVal = f => f.u === 'kn' ? nudos(f)(f.v) : f.u === 's' ? `${nf0(f.v)} s` : f.u === 'm/s' ? `${nf(f.v, 2)} m/s` : `${nf(f.v)} ${f.u}`, facLim = f => f.u === 'kn' ? nudos(f)(f.lim) : f.u === 's' ? `${nf0(f.lim)} s` : f.u === 'm/s' ? `${nf(f.lim, 2)} m/s` : `${nf(f.lim)} ${f.u}`;
const FCOL = { ok: '#3DBE7A', justo: '#F2B33D', fuera: '#E25B4B', poco: '#7FA6BD' };
function previo(i, P) { // lo que ha pasado antes de la hora i: mar de 48 h, lluvia de 72 h, cambio de presión
  const a = (n, f) => { const v = []; for (let j = Math.max(0, i - n); j < i; j++) { const q = f(wxAt(j, P.lat, P.lon)); if (q != null) v.push(q); } return v.length >= n * 0.7 ? v : null; }, s = v => v && v.reduce((x, y) => x + y, 0);
  const o = a(48, w => w.hs), ll = a(72, w => w.pr), u = a(48, w => vaivenEn(olaEn(w, P.k), periodoEn(w), P.d + 2)), p0 = i >= 24 ? wxAt(i - 24, P.lat, P.lon).pm : null, p1 = wxAt(i, P.lat, P.lon).pm;
  return { ola48: o && Motor.media(o), lluvia72: s(ll), u48: u && u.slice().sort((x, y) => x - y)[Math.floor(u.length * 0.9)], dpres: p0 != null && p1 != null ? p1 - p0 : null };
}
function aguaHtml(v, P, i) {
  const T = periodoEn(v.w), ola = v.x.ola, D = [3, 5, 10, 15, 20, 30].filter(d => d <= Math.max(10, v.d * 1.6)), a = S.fish === 'kayak' || S.fish === 'vela'; let h = '';
  if (!a && ola != null && T) h += `<h3>Vaivén en el fondo</h3>${D.map(d => { const u = vaivenEn(ola, T, d), q = Motor.vaivenTxt(u); return `<div class="fac"><i style="--c:${q[2]}">A ${d} m</i><b>${q[1]} · ${nf(u, 2)} m/s</b></div>`; }).join('')}<p class="note">Con ola de ${nf(ola)} m cada ${nf0(T)} s en este punto. Es una estimación: cerca de piedras y en poca agua cambia mucho.</p>`;
  const fx = Math.round(gx(P.lon)), fy = Math.round(gy(P.lat)), pv = previo(i, P), r = Motor.removida({ u48: pv.u48, lluvia72: pv.lluvia72, fondo: fondoEn(fx, fy), ria: P.k >= 0 && fetchKm(P.k, 290) < 15 });
  const z = AGUA && AGUA.Z[AR], dd = z && z.ult ? Math.floor((Date.now() - new Date(z.ult[0] + 'T12:00')) / 864e5) : null, tope = CF.satelite?.dias_max || 10, I = INF.filter(q => q.zona === AR);
  if (!a) {
    h += `<h3>Claridad del agua</h3>`;
    if (r) h += `<div class="fac"><i style="--c:${['#3DBE7A', '#F2B33D', '#E25B4B'][r.n]}">Riesgo de agua removida</i><b>${r.t}</b><small>${r.por.length ? r.por[0][0].toUpperCase() + r.por.join(' y ').slice(1) : 'Poca mar y poca lluvia estos días'}. Regla nuestra, todavía sin comprobar</small></div>`;
    if (z) h += dd == null || dd > tope ? `<div class="fac"><i style="--c:#7FA6BD">Satélite</i><b>Sin dato reciente</b><small>${z.ult ? `Última imagen útil: ${fday(new Date(z.ult[0] + 'T12:00'))}. Las nubes lo tapan` : 'Las nubes lo tapan'}</small></div>` : `<div class="fac"><i style="--c:#7FA6BD">Satélite · hace ${dd} ${dd === 1 ? 'día' : 'días'}</i><b>${z.terc ? (z.ult[1] <= z.terc[0] ? 'Más clara de lo normal' : z.ult[1] <= z.terc[1] ? 'Normal' : 'Más turbia de lo normal') : `${nf(z.ult[1], 2)} FNU`}</b><small>${esc(z.n)}, en superficie. ${z.terc ? 'Comparada con el último año' : 'Aún faltan datos para compararla'}${dd > 5 ? '. Dato antiguo' : ''}</small></div>`;
    h += '<p class="note">No damos metros de visibilidad: todavía no hay datos fiables para eso. Apuntar lo que ves en cada salida ayuda a conseguirlo.</p>';
  }
  if (I.length) h += `<h3>Lo que cuenta la gente</h3>${I.slice(0, 6).map(q => `<div class="inf"><b>${fday(new Date(q.dia + 'T12:00'))}, ${esc(q.franja)}</b> · ${[q.vis && `se veía ${esc(visTxt(q.vis))}`, q.medusas && 'medusas', q.basura && 'redes o basura'].filter(Boolean).join(' · ')}</div>`).join('')}<p class="note">Avisos de usuarios de esta zona en la última semana. Sin el sitio exacto.</p>`;
  return h;
}
function semHtml(P) {
  const L = {}, hoy0 = midnight(new Date()).getTime(); let hay = 0;
  for (let i = 0; i < WX.time.length; i++) { const t = WX.time[i]; if (+t + HR <= Date.now() || t - hoy0 >= 7 * 864e5 || !isLight(new Date(+t + 18e5))) continue; const k = midnight(t).getTime(), d = L[k] || (L[k] = { h: [], c: [], uv: 0 }); d.h.push({ t, e: legalOn() && !legalDay(t)[0] ? 'fuera' : valora(i, P)?.e }); const c = cieloEn(i, P.lat, P.lon); if (c?.sol) d.c.push(c); d.uv = Math.max(d.uv, wxAt(i, P.lat, P.lon)?.uv || 0); }
  const f = Object.entries(L).map(([k, d]) => { const V = Motor.ventanas(d.h), dt = new Date(+k), de = d.c.filter(c => c.k === 'despejado').length, cu = d.c.filter(c => c.k === 'cubierto').length; hay += V.length; const ci = !d.c.length ? '' : de >= d.c.length * 0.6 ? 'despejado' : cu >= d.c.length * 0.6 ? 'cubierto' : 'cielo variable'; return `<div class="vent"><b>${DOWS[dt.getDay()]} ${dt.getDate()}</b><div>${V.map(v => `<button data-vt="${+v.ini}" class="${v.justo ? 'j' : ''}">${pad(v.ini.getHours())}–${pad(v.fin.getHours())} h</button>`).join('') || `<span>${legalOn() && !legalDay(dt)[0] ? 'no es día de calendario' : 'ninguna'}</span>`}<span>${ci}${d.uv >= 3 ? ` · UV ${nf0(d.uv)}` : ''}</span></div></div>`; }).join('');
  return `<h3>Horas que encajan esta semana</h3>${f}<p class="note">Ratos de 2 h o más con luz dentro de tus límites. ${hay ? 'En amarillo, alguna hora va justa. Toca una para verla. ' : ''}A partir del tercer día, la previsión falla más.</p>`;
}
function hoy() {
  const t = tNow(), hoyEs = midnight(t).getTime() === midnight(new Date()).getTime(), P = puntoAct(), i = tI(), v = valora(i, P), C = $('hoyC');
  $('hoyT').textContent = `${ACT().n} · ${hoyEs ? 'hoy' : fday(t)} ${pad(t.getHours())}:00`;
  const av = () => `<h3 id="hAvisos">Avisos de temporal</h3>${avisosHtml()}`, op = [...C.querySelectorAll('details[open]')].length;
  if (!P || !v) { C.innerHTML = `<p class="note">${!WX.ok ? 'Sin previsión: conecta y vuelve a abrir.' : 'Mueve el mapa para que el centro quede en el mar.'}</p>${av()}`; return; }
  const noche = !isLight(new Date(+t + 18e5)), [nom, col] = Motor.ESTADO[v.e], c = cieloEn(i, P.lat, P.lon), zona = near(P.lat, P.lon), ban = banAt(P.lon, P.lat), w = v.w, d = Motor.deriva(w.ws, w.wd, w.cur, w.curd, 30, S.fish === 'kayak' ? 0.05 : 0.03), N = CF.normas.filter(n => n.act.includes(S.fish)), sit = [];
  if (v.av) sit.push(`Hay aviso oficial ${['', 'amarillo', 'naranja', 'rojo'][v.av]} a esta hora.`);
  if (v.mar) sit.push('La previsión da temporal en mar abierto a esta hora (no es un aviso oficial).');
  if (charco(P.k)) sit.push('Parece un río o una zona muy cerrada: aquí la previsión de mar no sirve. Mira el caudal y la corriente.');
  if (noche) sit.push('A esta hora es de noche.');
  if (isSub() && S.legal && !legalDay(t)[0]) sit.push('No es día de calendario para pesca submarina.');
  if (ban) sit.push(isPesca() ? `Zona cerrada a esta pesca: ${ban.n}.` : `Espacio protegido (${ban.n}): puede hacer falta autorización.`);
  let h = `<div class="est" style="--c:${col}"><b>${nom}</b><small>Nivel ${esc(CF.niveles[S.nivel].toLowerCase())} · cerca de ${esc(zona)}${P.cerca ? ' (el agua más próxima al centro)' : ''}</small>${sit.map(q => `<small class="warnc">${esc(q)}</small>`).join('')}</div>`;
  h += v.F.map(f => `<div class="fac"><i style="--c:${FCOL[f.e]}">${f.n}</i><b>${facVal(f)}</b><small>${f.min ? 'Lo mínimo para tu nivel' : 'Tu límite'}: ${facLim(f)}${f.k === 'viento' ? ` · viene del ${card(w.wd)}` : f.k === 'corriente' ? ` · va hacia el ${card(w.curd)}` : f.k === 'ola' ? ` · fuera, ${nf(w.hsOff)} m del ${card(w.hdOff)} cada ${nf0(periodoEn(w))} s` : ''}</small></div>`).join('');
  if (Motor.contraCorriente(w.ws, w.wd, w.cur, w.curd)) h += '<p class="note warnc">El viento va contra la corriente: la ola se levanta más corta y de golpe.</p>';
  if (['kayak', 'vela', 'buceo', 'snorkel'].includes(S.fish) && d && d.m > 60) h += `<p class="note">Si te quedas parado media hora, te irías unos <b>${km(d.m)}</b> hacia el ${card(d.d)}${d.sinCor ? ', solo por el viento' : ''}. Cálculo aproximado.</p>`;
  h += `<h3>Cielo y agua</h3><div class="cards"><div>Cielo<b>${cieloTxt(c)}</b>${cieloMas(c)}</div><div>Índice UV<b>${uvTxt(w.uv)}</b>${w.uv >= 3 ? 'Protégete del sol' : ''}</div><div>Agua / aire<b>${nf(w.sst)}° / ${nf0(w.ta)}°</b></div><div>Marea<b>${tideAt(t) == null ? '–' : nf(tideAt(t)) + ' m'}</b>${nextTide(t) ? `${nextTide(t).high ? 'pleamar' : 'bajamar'} ${hm(nextTide(t).t)}` : ''}</div></div>`;
  h += semHtml(P) + av() + aguaHtml(v, P, i);
  const K = CERCA[S.fish] || ['playa'], R = LUG.filter(q => K.includes(q.k) && !q.priv && (q.n || q.k !== 'playa')).map(q => [metros(P.lat, P.lon, q.la, q.lo), q]).filter(q => q[0] < 12000).sort((a, b) => a[0] - b[0]).slice(0, 5);
  if (R.length) h += `<h3>Sitios cerca</h3>${R.map(([m, q]) => `<div class="luga"><span>${esc(q.n || LUGT[q.k][0] + ' sin nombre')}<small>${esc(lugTxt(q))} · a ${km(m)}</small></span><button class="ghost" data-lg="${LUG.indexOf(q)}">Ver</button></div>`).join('')}<p class="note">© colaboradores de OpenStreetMap. La calidad del agua es la del último informe anual europeo, no la de hoy.</p>`;
  if (N.length) h += `<h3>Normas</h3>${N.map(n => `<div class="inf"><b>${esc(n.t)}</b><br>${esc(n.x)}${n.u ? ` <a href="${esc(n.u)}" target="_blank" rel="noopener">Ver la fuente</a>` : ''}<br><small class="note">${n.rev ? `Revisado el ${new Date(n.rev + 'T12:00').toLocaleDateString('es-ES')}` : 'Pendiente de revisar con la fuente oficial'}</small></div>`).join('')}`;
  C.innerHTML = h; if (op) C.querySelectorAll('details').forEach(x => x.open = true);
}
$('hPrev').onclick = () => shift(-1); $('hNext').onclick = () => shift(1); $('hNow').onclick = goNow;
$('hoyC').onclick = async e => {
  const d = e.target.dataset; if (d.vt) { setTime(new Date(+d.vt)); $('pHoy').scrollTop = 0; }
  if (d.lg) { const q = LUG[d.lg]; closePanels(); map.flyTo({ center: [q.lo, q.la], zoom: 14.5 }); lugarPop(q); }
  if (e.target.id === 'swNotif') { if (S.notif && Notification.permission === 'granted') S.notif = false; else { const p = await Notification.requestPermission(); S.notif = p === 'granted'; if (!S.notif) toast('El navegador no permite los avisos. Actívalos en sus ajustes.', 4000); } save(); hoy(); avisaNuevos(); }
};
map.on('moveend', debounce(() => { if (isOpen('pHoy')) hoy(); }, 300));
function puntoHtml(lng, lat, d) {
  if (!WX.ok) return ''; const P = { lat, lon: lng, d, k: celda(lat, lng) }, v = valora(tI(), P); if (!v) return ''; const u = vaivenEn(v.x.ola, periodoEn(v.w), v.d), q = Motor.vaivenTxt(u);
  return `<br>Ola aquí: ${nf(v.x.ola)} m${q ? ` · vaivén en el fondo ${q[1].toLowerCase()} (${nf(u, 2)} m/s)` : ''}${isPesca() ? '' : `<br><span style="color:${Motor.ESTADO[v.e][1]}">${Motor.ESTADO[v.e][0]}</span>`}`;
}

/* ---- histórico: el día entero de cada salida ---- */
const VISIB = [['<2', 'menos de 2 m'], ['2-4', '2 a 4 m'], ['4-7', '4 a 7 m'], ['7-10', '7 a 10 m'], ['>10', 'más de 10 m']], visTxt = v => (VISIB.find(q => q[0] === v) || ['', ''])[1];
const DIAW = { ws: 'wind_speed_10m', wg: 'wind_gusts_10m', wd: 'wind_direction_10m', ta: 'temperature_2m', pr: 'precipitation', cc: 'cloud_cover', pm: 'pressure_msl', rad: 'shortwave_radiation' }, DIAM = { hs: 'wave_height', hd: 'wave_direction', tp: 'wave_period', sw: 'swell_wave_height', swp: 'swell_wave_period', sst: 'sea_surface_temperature', cur: 'ocean_current_velocity', curd: 'ocean_current_direction', niv: 'sea_level_height_msl' };
/* igual que en condiciones(): a la red solo sale el punto fijo de la malla, nunca el sitio */
async function diaDe(t, lat, lon) {
  const A = AREAS[areaDe(lat, lon) || AR], VP = ptsV(A), P = VP[nearI(VP, lat, lon)], M = A.m[nearI(A.m, lat, lon)], f = n => new Date(midnight(t).getTime() + n * 864e5 + HR * 12).toISOString().slice(0, 10), viejo = Date.now() - t > 80 * 864e5;
  const fin = `&start_date=${f(-4)}&end_date=${f(0)}&timeformat=unixtime&timezone=GMT`, pide = u => fetch(u).then(q => { if (!q.ok) throw new Error(q.status); return q.json(); }).then(q => q.hourly);
  const [w, m] = await Promise.all([pide(`https://${viejo ? 'archive-api.open-meteo.com/v1/archive' : 'api.open-meteo.com/v1/forecast'}?latitude=${P[0]}&longitude=${P[1]}&hourly=${Object.values(DIAW)}&wind_speed_unit=kn${fin}`), pide(`https://marine-api.open-meteo.com/v1/marine?latitude=${M[0]}&longitude=${M[1]}&hourly=${Object.values(DIAM)}${fin}`).catch(() => null)]);
  const ix = new Map(w.time.map((s, i) => [s, i])), im = new Map(((m && m.time) || []).map((s, i) => [s, i])), d0 = midnight(t), hh = Array.from({ length: 24 }, (_, h) => { const q = new Date(d0); q.setHours(h); return q / 1000; }), r = v => v == null ? null : +(+v).toFixed(2), D = { v: 1, h: {} };
  for (const k in DIAW) D.h[k] = hh.map(s => r(w[DIAW[k]]?.[ix.get(s)])); for (const k in DIAM) D.h[k] = hh.map(s => r(m?.[DIAM[k]]?.[im.get(s)])); D.h.cur = D.h.cur.map(v => v == null ? null : r(v / 1.852));
  if (D.h.ws.every(v => v == null)) return { v: 1, vacio: true };
  D.claridad = hh.map((s, h) => r(Motor.claridad(D.h.rad[h], s * 1000, P[0], P[1]))); delete D.h.rad;
  const s0 = Math.floor(t / HR) * 3600, antes = (o, k, mp, n) => { const v = []; for (let j = 1; j <= n; j++) { const q = o?.[k]?.[mp.get(s0 - j * 3600)]; if (q != null) v.push(q); } return v.length >= n * 0.7 ? v : null; }, a = antes(m, 'wave_height', im, 48), l = antes(w, 'precipitation', ix, 72), p = w.pressure_msl, p1 = p?.[ix.get(s0)], p0 = p?.[ix.get(s0 - 86400)];
  if (a) D.ola48 = r(Motor.media(a)); if (l) D.lluvia72 = r(l.reduce((x, y) => x + y, 0)); if (p1 != null && p0 != null) D.dpres = r(p1 - p0);
  if (Date.now() < d0.getTime() + 864e5 * 1.5) D.prov = true; // el día no ha terminado: se vuelve a pedir después
  return D;
}
const limpiaDia = d => { // copia importada: solo números y campos conocidos
  if (!d || typeof d !== 'object' || !d.h || typeof d.h !== 'object') return undefined; const V = a => Array.isArray(a) && a.length === 24 ? a.map(v => Number.isFinite(v) ? v : null) : undefined, D = { v: 1, h: {} };
  for (const k of [...Object.keys(DIAW), ...Object.keys(DIAM)]) { const v = V(d.h[k]); if (v) D.h[k] = v; } const c = V(d.claridad); if (c) D.claridad = c; for (const k of ['ola48', 'lluvia72', 'dpres']) if (Number.isFinite(d[k])) D[k] = d[k]; if (d.prov === true) D.prov = true; return D.h.ws ? D : undefined;
};
let diasYa = null;
const completarDias = () => diasYa || (diasYa = (async () => {
  await null; // sin esto, con nada pendiente, terminaría antes de quedar apuntada y no volvería a correr
  let n = 0; try {
    for (const m of marks.filter(q => q.k === 'captura' && (!q.dia || (q.dia.prov && Date.now() > midnight(new Date(q.t)).getTime() + 1.5 * 864e5))).slice(-25).reverse()) { m.dia = await diaDe(new Date(m.t), m.lat, m.lon); n++; }
  } catch (e) { /* sin conexión: se intenta la próxima vez */ } finally { diasYa = null; }
  if (n) { guardaMarcas(); if (isOpen('pMarcas')) diario(); }
  if (n === 25) setTimeout(completarDias, 5000); // quedan más: siguen por tandas
})());

/* qué va unido a mejores salidas, y previsión por parecido */
let INFL = { k: '', h: '' };
const facTxt = (k, v, u) => u === 'kn' ? wsTxt(v) : u === '' ? '' : `${nf(v, u === 'hPa' || u === '%' || u === 'mm' ? 0 : u === 'm/s' ? 2 : 1)} ${u}`;
function influyeHtml() {
  if (!isOpen('pMarcas')) return ''; const C = marks.filter(m => m.k === 'captura' && (m.mod || 'sub') === S.fish && (isPesca() || m.val) && m.cond), hr = isPesca() && C.every(m => m.h > 0);
  const y = m => !isPesca() ? m.val : (dEsp ? (m.c.find(q => q[0] === dEsp) || [0, 0])[1] : pesTot(m)) / (hr ? m.h : 1), L = C.map(m => ({ x: Motor.rasgos(m), y: y(m), dia: tkey(new Date(m.t)).slice(0, 10) })), falta = Motor.MINIMO - L.length, cab = '<h3>Qué influye en tus salidas</h3>';
  if (falta > 0) return `${cab}<p class="note">${falta === 1 ? 'Falta 1 salida' : `Faltan ${falta} salidas`} para poder comparar viento, ola, mar de fondo, marea, corriente, agua, presión, lluvia, cielo, luna y profundidad. Guarda también las malas.</p>`;
  const P = puntoAct(), i = tI(), k = `${S.fish}|${dEsp}|${S.unit}|${i}|${P && P.lat}|${P && P.lon}|${WX.t}|${C.map(m => m.id + y(m) + (m.dia ? 1 : 0)).join()}`; if (INFL.k === k) return INFL.h;
  const F = Motor.factores(L), si = F.filter(f => f.p <= 0.05), ud = isPesca() ? (hr ? 'por hora' : 'por salida') : 'de 5'; let h = cab;
  h += si.length ? si.map(f => { const [a, b] = [f.bajo, f.alto], r = q => f.u === '' ? '' : ` (${facTxt(f.k, q[0], f.u)} a ${facTxt(f.k, q[1], f.u)})`; return `<div class="fac"><i style="--c:#4CE0B3">${f.n}</i><b>mejor con ${f.rho > 0 ? 'más' : 'menos'}</b><small>Con menos${r(a)}: ${nf(a[2])} ${ud}. Con más${r(b)}: ${nf(b[2])} ${ud}.</small></div>`; }).join('') + '<p class="note">Es difícil que salga por casualidad, pero ir juntos no prueba que una cosa cause la otra: puede ser la época, el sitio o la hora.</p>' : F.length ? `<p class="note">Con ${L.length} salidas, ninguna de las ${F.length} condiciones comparadas se distingue todavía de la casualidad.</p>` : '<p class="note">Todas las salidas dan lo mismo: no hay nada que comparar.</p>';
  const M = Motor.parecidas(L); h += '<h3>Según tus días parecidos</h3>';
  if (!M) h += '<p class="note">Faltan datos para comparar días.</p>';
  else if (!M.util) h += `<p class="note">Todavía no acierta más que tu media (${nf(M.media)} ${ud}), así que no te damos un pronóstico.</p>`;
  else if (!P || !WX.ok) h += '<p class="note">Pon el centro del mapa en el mar para ver el pronóstico.</p>';
  else { const q = M.para(rasgosHora(i, P)); h += q.raro || q.faltan > M.ks.length / 3 ? '<p class="note">Ninguna de tus salidas se parece bastante a la hora elegida: mejor no opinar.</p>' : `<div class="est" style="--c:${q.y >= M.media ? '#3DBE7A' : '#F2B33D'}"><b>${nf(q.y)} ${ud}</b><small>${fday(tNow())} a las ${pad(tNow().getHours())}:00, en el centro del mapa. Tu media es ${nf(M.media)}.</small></div><p class="note">Calculado con tus ${q.v.length} salidas más parecidas. Probado con salidas que no había visto, se equivoca de media en ${nf(M.mae)}, frente a ${nf(M.base)} si dijera siempre tu media.</p>`; }
  INFL = { k, h }; return h;
}
function rasgosHora(i, P) { // los mismos datos que Motor.rasgos saca de una salida, para una hora prevista
  const t = WX.time[i], w = wxAt(i, P.lat, P.lon), pv = previo(i, P), c = cieloEn(i, P.lat, P.lon), p = P.d;
  return { viento: w.ws, ola: w.hs, periodo: w.tp, vaiven: Motor.vaiven(w.hs, periodoEn(w), p), ola48: pv.ola48, agua: w.sst, ...Motor.mareaDe(WX.time.map((q, j) => midnight(q).getTime() === midnight(t).getTime() ? j : -1).filter(j => j >= 0).map(j => (WX.m.find(m => m?.hourly?.sea_level_height_msl) || { hourly: {} }).hourly.sea_level_height_msl?.[j] ?? null), t.getHours(), 1) || { marea: null, sube: null, amp: null }, corriente: w.cur, presion: w.pm, dpres: pv.dpres, lluvia72: pv.lluvia72, luz: c?.idx ?? null, luna: window.SunCalc ? Math.round(SunCalc.getMoonIllumination(t).fraction * 100) : null, prof: p };
}

/* ---- recordatorio de PescaREC ---- */
const recEsp = m => ACT(m.mod).pesca ? (m.c || []).filter(q => q[1] > 0 && CF.pescarec.especies.some(e => llano(q[0]).startsWith(llano(e)))) : [];
const recFin = m => m.t + (m.h || 0) * HR, recTope = m => recFin(m) + CF.pescarec.horas * HR;
function fRec() {
  const e = F && F.k === 'captura' ? recEsp({ mod: F.mod, c: [...F.n] }) : [], b = $('fRec'); b.hidden = !e.length;
  if (e.length) b.innerHTML = `<b>${e.map(q => esc(q[0])).join(', ')}</b>: hay que declararlo en la app oficial PescaREC dentro de las ${CF.pescarec.horas} horas siguientes a terminar, también lo que devuelvas al mar. Aquí te lo recordamos, pero no se declara solo.`;
}
function pintaRec() {
  const L = marks.filter(m => m.rec === 'pend').sort((a, b) => a.t - b.t);
  $('recBox').innerHTML = L.map(m => { const q = recTope(m) - Date.now(), i = marks.indexOf(m); return `<div class="rec"><b>Pendiente de declarar en PescaREC</b>${esc(m.name)}, ${fday(new Date(m.t))}: ${recEsp(m).map(z => `${z[1]} ${esc(z[0])}`).join(', ')}.<br>${q > 0 ? `Quedan ${q > 2 * HR ? `${Math.floor(q / HR)} horas` : `${Math.max(1, Math.round(q / 6e4))} minutos`}.` : '<span class="warnc">El plazo ya ha pasado.</span>'}<div class="row"><button class="ghost" data-rcopia="${i}">Copiar resumen</button><button class="ghost" data-rhecha="${i}">Ya la he declarado</button></div></div>`; }).join('');
}
$('recBox').onclick = e => {
  const d = e.target.dataset, m = marks[d.rcopia ?? d.rhecha]; if (!m) return;
  if (d.rhecha != null) { m.rec = 'hecha'; guardaMarcas(); drawMarks(); toast('Marcada como declarada'); return; }
  const f = t => new Date(t).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }), ar = areaDe(m.lat, m.lon);
  copy([`Actividad: ${ACT(m.mod).n}`, `Inicio: ${f(m.t)}`, `Fin: ${m.h ? f(recFin(m)) : 'sin apuntar'}`, `Zona: ${ar ? AREAS[ar].n : 'sin zona'}`, ...recEsp(m).map(q => `${q[0]}: ${q[1]}`), 'Falta indicar: peso y talla de cada especie, y cuáles se han soltado'].join('\n'), 'Resumen copiado');
};

/* ---- datos para mejorar: apagado salvo que la persona lo encienda ---- */
let USO = {}; const manda = (u, d) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), keepalive: true }).then(r => { if (!r.ok) throw new Error(r.status); });
function cuenta(q) { if (!S.usoOk) return; const k = `${AR}|${S.fish}|${q}`; USO[k] = Math.min(200, (USO[k] || 0) + 1); }
async function sueltaUso() { const U = USO, k = Object.keys(U).slice(0, 60); if (!S.usoOk || !k.length || !navigator.onLine) return; USO = {}; try { await manda('api/uso', k.map(q => { const [zona, act, que] = q.split('|'); return { zona, act, que, n: U[q] }; })); } catch (e) { /* se pierde: no merece la pena guardarlo */ } }
setInterval(sueltaUso, 6e4); document.addEventListener('visibilitychange', () => { if (document.hidden) sueltaUso(); else if (Date.now() - AVI.t > 4 * 6e4) leeAvisos(); });
const pintaUso = () => { $('swUso').setAttribute('aria-pressed', !!S.usoOk); $('swRes').setAttribute('aria-pressed', !!S.resOk); $('usoNota').textContent = S.usoOk || S.resOk ? 'Gracias. Puedes apagarlo cuando quieras; desde ese momento no se envía nada más.' : 'Está apagado y la app funciona igual. Puedes cambiarlo cuando quieras.'; };
$('swUso').onclick = () => { S.usoOk = !S.usoOk; USO = {}; save(); pintaUso(); if (S.usoOk) cuenta('abre'); }; $('swRes').onclick = () => { S.resOk = !S.resOk; save(); pintaUso(); };
async function aporta(m) { // mes, zona, condiciones y resultado. Nunca posición, día, nombre ni notas
  const z = areaDe(m.lat, m.lon); if (!S.resOk || !z || (!ACT(m.mod).pesca && !m.val)) return; await completarDias(); const x = Motor.rasgos(m); for (const k in x) x[k] = x[k] == null ? null : +x[k].toFixed(k === 'prof' ? 0 : 2);
  try { await manda('api/resultado', { mes: tkey(new Date(m.t)).slice(0, 7), zona: z, act: m.mod, y: ACT(m.mod).pesca ? pesTot(m) : m.val, x }); } catch (e) { }
}
async function comparte(m) {
  const t = new Date(m.t), z = areaDe(m.lat, m.lon), h = t.getHours(); if (!z || !(m.vis || m.med || m.bas)) { toast('No hay nada que compartir: elige cuánto se veía, medusas o basura', 4000); return; } if (Date.now() - t > 7 * 864e5) { toast('Guardada. Solo se comparten salidas de la última semana', 4000); return; }
  try { await manda('api/informe', { zona: z, act: m.mod, dia: tkey(t).slice(0, 10), franja: h < 12 ? 'mañana' : h < 16 ? 'mediodía' : 'tarde', vis: m.vis || null, medusas: !!m.med, basura: !!m.bas }); } catch (e) { toast('Guardada, pero no se pudo compartir ahora', 4000); }
}

/* trae las marcas y recorridos de la app anterior. Solo copia: los originales no se tocan */
function traeVieja() {
  if (!VIEJA) return; const hechas = store.get('nautica.traida', null), H = new Set(hechas || []); // las ya traídas no vuelven aunque se borren aquí
  const L = store.get('fondo.marcas', []), T = store.get('fondo.tracks', []), cl = m => m.id || `${m.t}|${m.lat}|${m.lon}`, ya = new Set([...marks.map(cl), ...H]), antes = marks;
  const nu = (Array.isArray(L) ? L : []).map(limpia).filter(m => m && !ya.has(cl(m))), tr = hechas || tracks.length || !Array.isArray(T) ? [] : T;
  if (nu.length) { marks = marks.concat(nu); if (!guardaMarcas()) { marks = antes; return; } }
  if (tr.length) { tracks = tr; store.set('nautica.tracks', tracks); }
  store.set('nautica.traida', [...new Set([...H, ...nu.map(cl)])]); if (nu.length || tr.length) { drawMarks(); toast(`Traídas de Marea Evolution: ${nu.length} marcas y ${tr.length} recorridos`, 6000); }
}
async function arrancaNautica() {
  traeVieja();
  pintaUso(); cuenta('abre'); leeAvisos(); setInterval(() => { if (!document.hidden) leeAvisos(); }, 5 * 6e4); const j = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [l, a, n, ab] = await Promise.all([j('lugares.json'), j('agua.json'), DEMO ? null : j('api/informes'), j('abrigo.json')]); ponAbrigo(ab); PLAN = null; showVaiv(); drawIdeal(); AGUA = a; INF = Array.isArray(n) ? n : [];
  if (l) { LUGA = l; const c = AREA.caja; LUG = l.L.filter(q => q.lo >= c[0] && q.lo <= c[1] && q.la >= c[2] && q.la <= c[3]); showLug(); } if (isOpen('pHoy')) hoy();
}

/* ============================== arranque ============================== */
paintSegs(); paintFish(); paintChecks(); legend(); paint3d(); exNote(); buildBan(); showBan(); drawDrop(); showHud(); gmaps();
$('sPitch').value = Math.round(map.getPitch()); $('vPitch').textContent = Math.round(map.getPitch()) + '°';
map.setLayoutProperty('hs', 'visibility', S.hs ? 'visible' : 'none');
map.setLayoutProperty('seamark', 'visibility', S.sea ? 'visible' : 'none');
setTerrain(); applyBase(); showPlaces(); showFondo(); showHab(); showPesca(); showProb(); showVec('praderas'); showVec('obs'); showPts('pecios'); showPts('vertidos'); showLug(); drawMarks(); contours(); readout(); strip();
$('sRot').value = 0; $('vRot').textContent = '0°';
loadWx();
arrancaNautica();
splashOff();
})();
