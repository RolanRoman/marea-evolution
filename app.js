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
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const card = d => d == null || isNaN(d) ? '–' : CARD[Math.round(d / 22.5) % 16];
const lerpC = (stops, v) => { if (v <= stops[0][0]) return stops[0][1]; for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) { const [a, ca] = stops[i - 1], [b, cb] = stops[i], t = (v - a) / (b - a); return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]; } return stops[stops.length - 1][1]; };
const scoreColor = s => s >= 70 ? '#3DBE7A' : s >= 45 ? '#F2B33D' : '#E25B4B';
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

/* ============================== ajustes ============================== */
const S = Object.assign({ mode: 'depth', step: 0, hl: 0, limit: 0, rmin: 8, rmax: 13, ex: 8, opa: 90, base: 'pnoa', orto: true, hd: true, ban: true, curves: true, cotas: true, places: true, tideCorr: true, acc: false, ideal: false, sea: false, wind: false, hs: true, strip: false, cross: false, unit: 'kn', legal: true, d3: true, zone: 0, port: '3', fish: 'sub', drop: false, dropMin: 4, fondo: false, habitat: false, praderas: false, obs: false, pecios: false, vertidos: false, per: {} }, store.get('fondo.ajustes4', store.get('fondo.ajustes', {})));
if (!store.get('fondo.ajustes4', null)) Object.assign(S, { base: 'pnoa', orto: true, limit: 0, wind: false, opa: 90 });
const save = () => store.set('fondo.ajustes4', S);
/* modo de pesca: cada uno recuerda qué capas tenía encendidas */
const FISH = {
  sub: { ban: true, acc: false, ideal: false, drop: false },
  cana: { ban: true, acc: false, ideal: false, drop: true }
};
const isCana = () => S.fish === 'cana';
const legalOn = () => !isCana() && S.legal; // el calendario gallego solo limita la pesca submarina

/* ============================== datos ============================== */
let meta, E, W, H;
/* versión privada: el fondo detallado viaja cifrado (cifrar.py) y solo se abre con la contraseña.
   En el dispositivo se guarda la clave derivada, no exportable; nunca la contraseña. */
const PV = {
  url: 'privado.bin?v=b59d0e5697', on: false, fallo: '',
  db: () => new Promise((ok, no) => { const q = indexedDB.open('marea-privada', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }),
  async kv(modo, f) { const d = await PV.db(); try { return await new Promise((ok, no) => { const t = d.transaction('k', modo), q = f(t.objectStore('k')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } },
  leer: () => PV.kv('readonly', s => s.get('clave')),
  guardar: k => PV.kv('readwrite', s => s.put(k, 'clave')),
  borrar: () => PV.kv('readwrite', s => s.delete('clave')),
  async archivo() { // primero la copia guardada: así abre sin cobertura
    const hit = 'caches' in window && await caches.match(PV.url).catch(() => null);
    if (hit) return hit.arrayBuffer();
    const r = await fetch(PV.url); if (!r.ok) throw new Error('descarga');
    if ('caches' in window) try {
      const c = await caches.open('marea-evolution-v05');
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
try { const k = await PV.leer(); if (k) { PV.fallo = 'No se pudo cargar la versión privada: estás viendo la pública'; priv = await PV.abrir(k, await PV.archivo()); PV.on = true; PV.fallo = ''; } }
catch (e) { if (e && e.name === 'OperationError') { PV.fallo = 'La contraseña ha cambiado: estás viendo la versión pública'; PV.borrar().catch(() => { }); } }
try {
  meta = priv ? priv.meta : await (await fetch('data/meta.json')).json();
  const buf = priv ? priv.dem : await (await fetch('data/dem.bin')).arrayBuffer();
  const I16 = new Int16Array(buf); W = meta.w; H = meta.h; E = new Float32Array(W * H);
  for (let i = 0; i < E.length; i++) E[i] = I16[i] * meta.scale;
} catch (e) { $('readout').textContent = 'Faltan los datos: ejecuta python buceo.py'; $('readout').classList.remove('hidden'); splashOff(); return; }
const datos = async (n, o) => {
  if (meta.remoto) try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), q = await fetch(meta.remoto + 'data/' + n, { ...o, signal: c.signal }); if (q.ok) { const j = await q.json(); clearTimeout(t); return j; } } catch (e) { }
  return (await fetch('data/' + n, o)).json();
};
let TIDES = {}; try { TIDES = await datos('tides.json'); } catch (e) { }
let MSX = null;
try { MSX = await datos('meteosix.json'); if (!MSX.points || !MSX.points.length) MSX = null; else MSX.points.forEach(p => p.ix = new Map(p.t.map((s, i) => [s, i]))); } catch (e) { MSX = null; }
let FE = null;
try { const fb = new Uint8Array(priv ? priv.fetch : await (await fetch('data/fetch.bin')).arrayBuffer()); FE = { ...meta.fetch, A: fb }; } catch (e) { }

/* tipo de fondo, pecios y vertidos (EMODnet). Se generan con capas_emodnet.py */
let FOND = null, PTS = { pecios: [], vertidos: [] };
try { const f = await (await fetch('fondo.json')).json(), A = new Uint8Array(f.w * f.h); let i = 0; for (let k = 0; k < f.r.length; k += 2) { A.fill(f.r[k], i, i + f.r[k + 1]); i += f.r[k + 1]; } FOND = { w: f.w, h: f.h, A }; } catch (e) { }
try { PTS = await (await fetch('puntos.json')).json(); } catch (e) { }
const FONDOS = [null, ['#8E6BB8', 'Fango'], ['#F4DC7A', 'Arena'], ['#F08A3C', 'Grava o arena gruesa'], ['#4FB58A', 'Mezcla'], ['#C8402F', 'Roca']];
/* hábitats, praderas y observaciones de especies. Se generan con capas_habitat.py; praderas y registros CC BY-NC solo van en la versión privada */
let HAB = null, OBS = { sp: [], o: [] };
try { const f = await (await fetch('habitat.json')).json(), A = new Uint8Array(f.w * f.h); let i = 0; for (let k = 0; k < f.r.length; k += 2) { A.fill(f.r[k], i, i + f.r[k + 1]); i += f.r[k + 1]; } HAB = { w: f.w, h: f.h, A }; } catch (e) { }
try { OBS = await (await fetch('obs.json')).json(); if (meta.obs) OBS.o = OBS.o.concat(meta.obs); } catch (e) { }
const PRAD = meta.praderas || null;
const HABS = [null, ['#C8402F', 'Roca con luz: puede tener algas'], ['#7A4A3A', 'Roca profunda'], ['#F4DC7A', 'Arena'], ['#F08A3C', 'Grava o arena gruesa'], ['#4F9FB5', 'Mezcla'], ['#8E6BB8', 'Fango']];
const habEn = (x, y) => HAB ? HAB.A[Math.floor((y + 0.5) / H * HAB.h) * HAB.w + Math.floor((x + 0.5) / W * HAB.w)] : 0;
const enAnillo = (r, x, y) => { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) d = !d; return d; };
const praderaEn = (x, y) => PRAD && PRAD.features.find(f => f.geometry.coordinates.some(p => enAnillo(p[0], x, y) && !p.slice(1).some(r => enAnillo(r, x, y))));
/* especies por hábitat (1-6 como HABS, 7 pradera) y profundidad en metros. Hábitat y profundidad mínima y máxima: resumen propio de FishBase y SeaLifeBase;
   última cifra: hasta dónde se hace la mayor parte de las capturas en Galicia (Atlas da frota de baixura, 2000-2018) */
const ESP = [['Maragota', '12', 2, 30, 20], ['Porredana', '17', 1, 30], ['Sargo', '12', 0, 50, 20], ['Mojarra', '123', 0, 50], ['Dorada', '37', 1, 30], ['Abadejo', '12', 0, 100, 20], ['Faneca', '1236', 3, 100, 100], ['Congrio', '123', 0, 200, 40], ['Pez ballesta', '12', 0, 55],
  ['Salmonete', '23456', 5, 100, 20], ['Lenguado', '36', 0, 90, 90], ['Rodaballo', '1235', 0, 80, 80], ['Rémol', '35', 5, 50], ['Chopa', '1237', 5, 200], ['Cabrilla', '1236', 5, 200], ['Pulpo', '1236', 0, 150, 30], ['Sepia', '36', 0, 200, 20], ['Centolla', '12347', 0, 100, 30], ['Nécora', '1236', 0, 40, 20], ['Lubina', '123456', 0, 100, 30]];
const probables = (h, d) => { const l = ESP.filter(e => e[1].includes(h) && d >= e[2] && d <= e[3]).sort((a, b) => a[1].length - b[1].length), n = f => l.filter(f).map(e => e[0]); return [n(e => !e[4] || d <= e[4]), n(e => e[4] && d > e[4])]; };
/* pesca artesanal: cuadros de 5 km del Atlas da frota de baixura (Xunta de Galicia). Se genera con capas_atlas.py */
let PES = null; try { PES = await (await fetch('pesca.json')).json(); } catch (e) { }
const PESC = [null, '#FFE98A', '#FF9F43', '#E8437A', '#7B1FA2'], pesN = v => String(v).replace(/\B(?=(\d{3})+$)/g, '.');
const pesK = () => PES && PES.c[S.pesK] ? S.pesK : 'lubina';
const pesCel = (lon, lat) => { const x = lon + 8.8, y = lat - 42.15, f = c => Math.floor(c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y), i = f(PES.ci), j = f(PES.cj); return i < 0 || j < 0 || i >= PES.ni || j >= PES.nj ? -1 : j * PES.ni + i; };
const pesTxt = (c, v) => v === 1 ? `Hasta ${pesN(c[2][0])}` : `${pesN(c[2][v - 2] + 1)} a ${pesN(c[2][v - 1])}`;
const pesUd = c => c[1] === 'a' ? 'lances' : 'ejemplares';
function pesHtml(lon, lat) {
  if (!S.pesca || !PES) return ''; const q = pesCel(lon, lat); if (q < 0) return '';
  const c = PES.c[pesK()], v = +c[3][q], top = Object.values(PES.c).filter(o => o !== c && o[1] === 'e' && +o[3][q] >= 3).sort((a, b) => b[3][q] - a[3][q]).map(o => o[0]);
  return `<p><b>${c[0]}:</b> ${v ? `${pesTxt(c, v).toLowerCase()} ${pesUd(c)} registrados en este cuadro de 5 km` : 'sin registros en este cuadro de 5 km'}.</p>${top.length ? `<p><b>Otras especies con muchos registros aquí:</b> ${top.join(', ')}.</p>` : ''}<p><i>Barcos profesionales, 2000 a 2018. No señala un punto concreto.</i></p>`;
}
const MESC = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function obsCerca(lon, lat, max = 500) { // la más próxima de cada especie
  const c = Math.cos(lat * RAD) * 111320, v = new Map();
  for (const o of OBS.o) { const d = Math.hypot((o[1] - lon) * c, (o[2] - lat) * 111195); if (d <= max && !(v.has(o[0]) && v.get(o[0]).d <= d)) v.set(o[0], { d, o }); }
  return [...v.values()].sort((a, b) => a.d - b.d).slice(0, 6);
}
function vidaHtml(lon, lat, e, x, y) {
  const pr = praderaEn(lon, lat), h = e < 0 ? habEn(x, y) : 0, ob = obsCerca(lon, lat), pe = e < 0 ? pesHtml(lon, lat) : ''; if (!pr && !h && !ob.length && !pe) return '';
  const l = pr || h ? probables(pr ? '7' : String(h), Math.max(0, -e)) : [[], []];
  return `<details class="vida"${S.habitat || S.praderas || S.obs || S.pesca ? ' open' : ''}><summary>Hábitat y especies</summary><div>${pe}${pr ? `<p><b>Pradera de zostera</b> (${esc(pr.properties.e)}${pr.properties.y ? ', dato de ' + esc(pr.properties.y) : ''}). Hábitat protegido: no fondees encima.</p>` : h ? `<p>${HABS[h][1]} <i>(modelo de 100 m)</i></p>` : ''}${l[0].length ? `<p><b>Probables:</b> ${l[0].join(', ')}.</p>` : ''}${l[1].length ? `<p><b>Menos habituales a esta profundidad:</b> ${l[1].join(', ')}.</p>` : ''}${l[0].length || l[1].length ? '<p><i>Por hábitat y profundidad; cambian con la época. No indica si está permitido capturarlas.</i></p>' : ''}${ob.length ? `<p><b>Vistas a menos de 500 m:</b></p><ul>${ob.map(({ d, o }) => { const [a, m] = o[3].split('-'); return `<li><a href="https://www.gbif.org/occurrence/${+o[4]}" target="_blank" rel="noopener">${esc(OBS.sp[o[0]])}</a>, ${m ? MESC[m - 1] + ' ' : ''}${esc(a)}, a ${Math.round(d / 10) * 10} m</li>`; }).join('')}</ul>` : ''}</div></details>`;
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
  $('legend').innerHTML = `<b><span>${t}</span><span>${u}</span></b><div class="bar" style="background:linear-gradient(90deg,${g})"></div><div class="tk">${ticks.map(x => `<span>${x}</span>`).join('')}</div><div class="cv" id="cvTxt"></div>${isCana() && S.drop ? `<div class="dl"><b><span>Veriles</span><span>caída en 100 m</span></b>${lgs(dropRows())}</div>` : ''}${S.pesca && PES ? `<div class="dl"><b><span>${PES.c[pesK()][0]}</span><span>${pesUd(PES.c[pesK()])}</span></b>${lgs(pesRows())}</div>` : ''}`;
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
const ZONES = [['Ría de Vigo', -8.77, 42.235, 11.4], ['Cíes y boca de la ría', -8.88, 42.225, 12.6], ['Baiona y Silleiro', -8.86, 42.12, 12.4], ['Aldán, Bueu y Ons', -8.84, 42.31, 11.8], ['Ría de Pontevedra', -8.78, 42.37, 11.6], ['Interior: Rande y San Simón', -8.66, 42.29, 12.6], ['Oia y A Guarda', -8.88, 41.96, 11.6]];
$('zone').innerHTML = ZONES.map((z, i) => `<option value="${i}">${z[0]}</option>`).join('');
$('zone').value = S.zone;
const raster = (tiles, attribution, maxzoom = 19) => ({ type: 'raster', tiles, tileSize: 256, attribution, maxzoom });
const map = new maplibregl.Map({
  container: 'map', attributionControl: meta.aviso ? { compact: false, customAttribution: meta.aviso } : { compact: true }, maxPitch: 80,
  center: [ZONES[S.zone][1], ZONES[S.zone][2]], zoom: ZONES[S.zone][3], pitch: S.d3 ? 55 : 0, bearing: 0,
  maxBounds: [[meta.lonW - 0.3, meta.latS - 0.2], [meta.lonE + 0.3, meta.latN + 0.2]],
  style: {
    version: 8,
    sources: {
      pnoa: raster(['https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}'], 'Ortofoto PNOA © IGN'),
      pnoalo: raster(['https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}'], 'Ortofoto PNOA © IGN', 15),
      esri: raster(['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], 'Imágenes © Esri'),
      osm: raster(['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], '© OpenStreetMap'),
      seamark: raster(['https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png'], 'Balizas © OpenSeaMap', 18),
      dem: demSrc(), hs: demSrc(),
      ov: { type: 'image', url: EMPTY, coordinates: COORDS },
      ideal: { type: 'image', url: EMPTY, coordinates: COORDS },
      drop: { type: 'image', url: EMPTY, coordinates: COORDS },
      fondo: { type: 'image', url: EMPTY, coordinates: COORDS }, habitat: { type: 'image', url: EMPTY, coordinates: COORDS }, pesca: { type: 'image', url: EMPTY, coordinates: COORDS },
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
      { id: 'esri', type: 'raster', source: 'esri', layout: { visibility: 'none' } },
      { id: 'osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } },
      { id: 'ov', type: 'raster', source: 'ov', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      { id: 'hs', type: 'hillshade', source: 'hs', paint: { 'hillshade-exaggeration': 0.7, 'hillshade-shadow-color': '#081620', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#203040' } },
      { id: 'fondo', type: 'raster', source: 'fondo', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-opacity': 0.6 } },
      { id: 'habitat', type: 'raster', source: 'habitat', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-opacity': 0.6 } },
      { id: 'pesca', type: 'raster', source: 'pesca', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-opacity': 0.75 } },
      { id: 'praderas', type: 'fill', source: 'praderas', layout: { visibility: 'none' }, paint: { 'fill-color': '#39D353', 'fill-opacity': 0.75, 'fill-outline-color': '#0B3D14' } },
      { id: 'ideal', type: 'raster', source: 'ideal', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-opacity': 0.75 } },
      { id: 'drop', type: 'raster', source: 'drop', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      { id: 'cont', type: 'line', source: 'cont', paint: { 'line-color': ['case', ['get', 'major'], 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0.42)'], 'line-width': ['case', ['get', 'major'], 1.3, 0.7] } },
      { id: 'banl-r', type: 'line', source: 'banl', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#E8335F', 'line-width': 3.2 } },
      { id: 'banl-w', type: 'line', source: 'banl', paint: { 'line-color': '#ffffff', 'line-width': 1.4, 'line-dasharray': [2, 2.2] } },
      { id: 'banl-p', type: 'circle', source: 'banl', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#E8335F', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
      { id: 'obs', type: 'circle', source: 'obs', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 6], 'circle-color': ['match', ['get', 'a'], 1, '#39D353', '#FFB547'], 'circle-stroke-color': '#0A1E2E', 'circle-stroke-width': 1.2 } },
      { id: 'seamark', type: 'raster', source: 'seamark', layout: { visibility: 'none' } },
      { id: 'track', type: 'line', source: 'track', paint: { 'line-color': ['get', 'c'], 'line-width': 3 } },
      { id: 'prof', type: 'line', source: 'prof', paint: { 'line-color': '#FFB547', 'line-width': 3, 'line-dasharray': [2, 1] } }
    ]
  }
});
await new Promise(r => map.on('load', r));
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
const tideEv = () => (TIDES[S.port] || TIDES['3'] || []).map(e => ({ t: new Date(e[0]), h: e[1], high: e[2] === 1 }));
let EV = tideEv();
function tideAt(t) {
  for (let i = 0; i < EV.length - 1; i++) { const a = EV[i], b = EV[i + 1]; if (t >= a.t && t <= b.t) { const f = (t - a.t) / (b.t - a.t); return a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * f)) / 2; } }
  if (WX.ok) { const i = WX.time.findIndex(d => d >= t), m = WX.m.find(x => x && x.hourly && x.hourly.sea_level_height_msl); if (i >= 0 && m && m.hourly.sea_level_height_msl[i] != null) return m.hourly.sea_level_height_msl[i] + 2.0; }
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
    else if (S.acc && d >= S.rmin && d <= S.rmax) c = [c[0] * 0.35 + CY[0] * 0.65, c[1] * 0.35 + CY[1] * 0.65, c[2] * 0.35 + CY[2] * 0.65];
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
function showFondo(id = 'fondo', dat = FOND, cls = FONDOS, en = fondoEn) {
  const on = S[id] && !!dat;
  map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  if (!on || listo[id]) return;
  listo[id] = true;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), im = ctx.createImageData(W, H), p = im.data, col = cls.map(f => f && [1, 3, 5].map(i => parseInt(f[0].slice(i, i + 2), 16)));
  for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) { const c = E[k] < 0 ? col[en(x, y)] : null; if (c) { const o = k * 4; p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = 255; } }
  ctx.putImageData(im, 0, 0);
  cv.toBlob(bl => map.getSource(id).updateImage({ url: URL.createObjectURL(bl), coordinates: COORDS }));
}
const showHab = () => showFondo('habitat', HAB, HABS, habEn);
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
const PLACES = [['Vigo', 42.2377, -8.7247], ['Teis', 42.2575, -8.6866], ['Rande', 42.2848, -8.6585], ['San Simón', 42.3075, -8.6286], ['Chapela', 42.2682, -8.6709], ['Domaio', 42.2909, -8.6779], ['Moaña', 42.2817, -8.7357], ['Cangas', 42.2647, -8.7796], ['Liméns', 42.2650, -8.8180], ['Cabo Udra', 42.3406, -8.8364], ['Hío', 42.2702, -8.8295], ['A Guía', 42.2562, -8.7024], ['O Vao', 42.1972, -8.7901], ['Monteferro', 42.1544, -8.8458], ['Pontevedra', 42.4319, -8.6432], ['Combarro', 42.4317, -8.7052], ['Raxó', 42.4049, -8.7540], ['Portonovo', 42.3937, -8.8255], ['Aldán', 42.282, -8.822], ['Bueu', 42.3273, -8.7864], ['Illas Cíes', 42.215, -8.905], ['Cabo de Home', 42.2532, -8.8733], ['Bouzas', 42.2264, -8.7530], ['Samil', 42.2112, -8.7777], ['Toralla', 42.2011, -8.8016], ['Canido', 42.1925, -8.7989], ['Patos', 42.1554, -8.8274], ['Nigrán', 42.1405, -8.8071], ['Baiona', 42.1195, -8.8502], ['Cabo Silleiro', 42.1120, -8.8990], ['Oia', 42.0030, -8.8762], ['A Guarda', 41.9012, -8.8741], ['Marín', 42.3922, -8.7029], ['Sanxenxo', 42.4004, -8.8066], ['Illa de Ons', 42.3774, -8.9342], ['San Vicente do Mar', 42.4553, -8.9248], ['A Lanzada', 42.4473, -8.8798]];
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
  const { lng, lat } = ev.lngLat;
  if ($('pPerfil').classList.contains('open')) { if (profPts.length >= 2) profPts = []; profPts.push([lng, lat]); drawProfile(); return; }
  const e = elevAt(lng, lat), t = tideAt(tNow()), fx = Math.round(gx(lng)), fy = Math.round(gy(lat)), k = fy * W + fx, inG = fx >= 0 && fy >= 0 && fx < W && fy < H;
  const div = document.createElement('div');
  div.innerHTML = isNaN(e) ? 'Fuera de la zona' : e >= 0 ? `<b>Tierra · ${nf0(e)} m</b>` : `<b>Profundidad carta ${nf(-e)} m</b>${t != null ? `<br>Ahora con marea: ${nf(-e + t)} m` : ''}${inG ? `<br>Pendiente ${nf0(SLOPE[k])}° · relieve local ${BPI[k] >= 0 ? '+' : ''}${nf(BPI[k])} m` : ''}${inG && fondoEn(fx, fy) ? `<br>Fondo: ${FONDOS[fondoEn(fx, fy)][1].toLowerCase()} (mapa general)` : ''}${inG && isCana() ? `<br>Veril: cambia ${nf(DROP[k])} m en 100 m` : ''}`;
  const bz = !isNaN(e) && e < 0 && banAt(lng, lat); if (bz) div.innerHTML += `<br><span class="bz">Zona prohibida · ${esc(bz.n)}</span>`;
  if (!isNaN(e) && inG) div.innerHTML += vidaHtml(lng, lat, e, fx, fy);
  div.innerHTML += `<br><span style="color:var(--mute)">${lat.toFixed(5)}, ${lng.toFixed(5)}</span><br>`;
  const inp = document.createElement('input'); inp.className = 'mkname'; inp.placeholder = 'Nombre (opcional)'; inp.setAttribute('aria-label', 'Nombre de la marca'); div.appendChild(inp);
  const btn = document.createElement('button'); btn.textContent = 'Guardar marca'; btn.onclick = () => { addMark(lat, lng, 'mapa', inp.value.trim()); pop.remove(); }; div.appendChild(btn);
  const pop = new maplibregl.Popup({ offset: 8 }).setLngLat(ev.lngLat).setDOMContent(div).addTo(map);
  const vd = div.querySelector('.vida'); if (!vd) return;
  /* con la ficha desplegada, el mapa se mueve lo justo para que se lea entera entre los paneles */
  const encajar = otra => { if (!vd.open || !pop.isOpen()) return; const r = pop.getElement().getBoundingClientRect(), tope = 116, base = innerHeight - 104, dy = r.top < tope ? r.top - tope : r.bottom > base ? Math.min(r.bottom - base, r.top - tope) : 0, dx = r.left < 8 ? r.left - 8 : r.right > innerWidth - 66 ? Math.min(r.right - innerWidth + 66, r.left - 8) : 0; if (Math.abs(dy) + Math.abs(dx) > 2) { if (otra) map.once('moveend', () => encajar(false)); map.panBy([dx, dy], { duration: 250 }); } };
  const ver = () => { document.body.classList.toggle('ficha', vd.open); if (vd.open) { const c = vd.lastElementChild; c.style.maxHeight = ''; const sobra = pop.getElement().offsetHeight - (innerHeight - 220); if (sobra > 0) c.style.maxHeight = Math.max(90, c.offsetHeight - sobra) + 'px'; } encajar(true); };
  pop.on('close', () => setTimeout(() => { if (!document.querySelector('.vida[open]')) document.body.classList.remove('ficha'); }));
  vd.addEventListener('toggle', ver); if (vd.open) ver();
});
map.on('contextmenu', ev => addMark(ev.lngLat.lat, ev.lngLat.lng, 'mapa'));

/* ============================== marcas, recorridos y GPS ============================== */
let marks = store.get('fondo.marcas', []), tracks = store.get('fondo.tracks', []), rec = null, pos = null, follow = false, meMk = null;
let markMk = [];
const pinEl = () => { const d = document.createElement('div'); d.innerHTML = '<svg class="pin" viewBox="0 0 26 34"><path d="M13 1C6.4 1 1 6.2 1 12.6 1 21.6 13 33 13 33s12-11.4 12-20.4C25 6.2 19.6 1 13 1z" fill="#FFB547" stroke="#0A1E2E" stroke-width="2"/><circle cx="13" cy="12.5" r="4.5" fill="#0A1E2E" stroke="none"/></svg>'; return d; };
function drawMarks() {
  markMk.forEach(m => m.remove());
  markMk = marks.map(m => { const e = elevAt(m.lon, m.lat); return new maplibregl.Marker({ element: pinEl(), anchor: 'bottom' }).setLngLat([m.lon, m.lat]).setPopup(new maplibregl.Popup({ offset: 24 }).setHTML(`<b>${esc(m.name)}</b><br>${new Date(m.t).toLocaleString('es-ES')}${isNaN(e) || e >= 0 ? '' : '<br>Carta ' + nf(-e) + ' m'}`)).addTo(map); });
  const feats = tracks.map(tr => ({ type: 'Feature', properties: { c: '#FFB547' }, geometry: { type: 'LineString', coordinates: tr.pts.map(p => [p[1], p[0]]) } }));
  if (rec && rec.pts.length > 1) feats.push({ type: 'Feature', properties: { c: '#E25B4B' }, geometry: { type: 'LineString', coordinates: rec.pts.map(p => [p[1], p[0]]) } });
  map.getSource('track').setData({ type: 'FeatureCollection', features: feats });
  $('mkList').innerHTML = marks.length ? marks.map((m, i) => `<div class="mk"><span>${esc(m.name)}<br><small class="note">${m.lat.toFixed(5)}, ${m.lon.toFixed(5)} · ${new Date(m.t).toLocaleString('es-ES')}</small></span><button data-go="${i}">Ir</button><button data-del="${i}">Borrar</button></div>`).join('') : '<p class="note">Aún no hay marcas.</p>';
  $('trList').innerHTML = tracks.map((tr, i) => `<div class="mk"><span>${esc(tr.name)}<br><small class="note">${tr.pts.length} puntos</small></span><button data-tgo="${i}">Ver</button><button data-tdel="${i}">Borrar</button></div>`).join('');
}
function addMark(lat, lon, src, name) { marks.push({ name: name || 'Marca ' + (marks.length + 1), lat, lon, t: Date.now(), src }); store.set('fondo.marcas', marks); drawMarks(); toast('Marca guardada' + (src === 'centro' ? ' en la cruz' : '')); }
$('bMarkGps').onclick = () => { if (pos) addMark(pos.latitude, pos.longitude, 'gps', 'GPS ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })); else { startGps(); toast('Buscando posición GPS… vuelve a pulsar en unos segundos', 3000); } };
$('bMark').onclick = () => { if (pos) addMark(pos.latitude, pos.longitude, 'gps'); else { const c = map.getCenter(); addMark(c.lat, c.lng, 'centro'); } };
document.addEventListener('click', ev => {
  const d = ev.target.dataset || {};
  if (d.go != null) { const m = marks[d.go]; closePanels(); map.flyTo({ center: [m.lon, m.lat], zoom: 16 }); }
  if (d.del != null) { marks.splice(d.del, 1); store.set('fondo.marcas', marks); drawMarks(); }
  if (d.tgo != null) { const b = new maplibregl.LngLatBounds(); tracks[d.tgo].pts.forEach(p => b.extend([p[1], p[0]])); closePanels(); map.fitBounds(b, { padding: 60 }); }
  if (d.tdel != null) { tracks.splice(d.tdel, 1); store.set('fondo.tracks', tracks); drawMarks(); }
});
let watchId = null;
function onPos(p) {
  const first = !pos; pos = p.coords;
  const ll = [pos.longitude, pos.latitude];
  if (!meMk) { const el = document.createElement('div'); el.className = 'me'; meMk = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map); } else meMk.setLngLat(ll);
  if (first || follow) map.easeTo({ center: ll, zoom: first ? Math.max(map.getZoom(), 14) : map.getZoom(), duration: first ? 800 : 300 });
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
  else { if (rec.pts.length > 1) { tracks.push(rec); store.set('fondo.tracks', tracks); } rec = null; $('bRec').textContent = 'Empezar a grabar recorrido'; drawMarks(); toast('Recorrido guardado'); }
};
const copy = async (txt, ok) => { try { await navigator.clipboard.writeText(txt); toast(ok); } catch (e) { toast('No se pudo copiar'); } };
$('bGeo').onclick = () => copy(JSON.stringify({ type: 'FeatureCollection', features: marks.map(m => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [m.lon, m.lat] }, properties: { name: m.name, t: new Date(m.t).toISOString() } })) }), 'Marcas copiadas');
$('bGpx').onclick = () => copy(`<?xml version="1.0"?><gpx version="1.1" creator="fondo-rias-baixas">${tracks.map(tr => `<trk><name>${esc(tr.name)}</name><trkseg>${tr.pts.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] ? `<time>${new Date(p[2]).toISOString()}</time>` : ''}</trkpt>`).join('')}</trkseg></trk>`).join('')}</gpx>`, 'Recorridos copiados');

/* ============================== tiempo y mar (Open-Meteo) ============================== */
const WPTS = []; for (const la of [42.00, 42.15, 42.30, 42.44]) for (const lo of [-8.98, -8.84, -8.70]) WPTS.push([la, lo]);
const MPTS = [[42.24, -8.80], [42.37, -8.80], [42.12, -8.87], [42.20, -9.00]];
const nearI = (pts, la, lo) => { let b = 0, bd = 1e9; pts.forEach((p, i) => { const d = (p[0] - la) ** 2 + ((p[1] - lo) * 0.74) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
async function loadWx() {
  const q = pts => `latitude=${pts.map(p => p[0]).join(',')}&longitude=${pts.map(p => p[1]).join(',')}`;
  try {
    const [fw, fm] = await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?${q(WPTS)}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation,cloud_cover,visibility&wind_speed_unit=kn&timezone=Europe%2FMadrid&forecast_days=7&past_days=1`).then(r => r.json()),
      fetch(`https://marine-api.open-meteo.com/v1/marine?${q(MPTS)}&hourly=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction,sea_level_height_msl&timezone=Europe%2FMadrid&forecast_days=7&past_days=1`).then(r => r.json()).catch(() => [])
    ]);
    WX.w = [].concat(fw); WX.m = [].concat(fm);
    if (!WX.w[0] || !WX.w[0].hourly) throw new Error('sin datos');
    WX.time = WX.w[0].hourly.time.map(s => new Date(s)); WX.ok = true;
    store.set('fondo.wx', { t: Date.now(), w: WX.w, m: WX.m });
  } catch (e) {
    const c = store.get('fondo.wx', null);
    if (c && Date.now() - c.t < 3 * 864e5) { WX.w = c.w; WX.m = c.m; WX.time = WX.w[0].hourly.time.map(s => new Date(s)); WX.ok = true; toast('Sin conexión: previsión guardada'); }
    else if (MSX) { WX.w = null; WX.m = []; WX.time = MSX.points[0].t.map(s => new Date(s)); WX.ok = true; }
  }
  goNow(); PLAN = null; if (isOpen('pSemana')) semanaFull();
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
  const o = { ws: g(w, 'wind_speed_10m'), wd: g(w, 'wind_direction_10m'), wg: g(w, 'wind_gusts_10m'), ta: g(w, 'temperature_2m'), pr: g(w, 'precipitation'), hs: g(m, 'wave_height'), hd: g(m, 'wave_direction'), tp: g(m, 'wave_period'), sw: g(m, 'swell_wave_height'), swd: g(m, 'swell_wave_direction'), swp: g(m, 'swell_wave_period'), cc: g(w, 'cloud_cover'), vis: g(w, 'visibility'), curd: g(m, 'ocean_current_direction'), sst: g(m, 'sea_surface_temperature'), cur: g(m, 'ocean_current_velocity') != null ? g(m, 'ocean_current_velocity') / 1.852 : null, hsOff: g(off, 'wave_height'), hdOff: g(off, 'wave_direction'), src: 'Open-Meteo' };
  if (MSX) {
    const k = tkey(WX.time[i]);
    // La dirección de la ola (hd, hdOff) se queda con Open-Meteo: MeteoSIX dice darla en grados, pero manda valores como -0.62
    for (const f of ['ws', 'wd', 'hs', 'tp', 'sst']) { const v = msx(k, la, lo, f); if (v != null) { o[f] = v; o.src = 'MeteoGalicia'; } }
    const ho = msx(k, 42.20, -9.00, 'hs'); if (ho != null) o.hsOff = ho;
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
const FIXED = ['01-01', '01-06', '05-01', '05-17', '07-25', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'];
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
const IDEAL = document.createElement('canvas');
let idealCoords = COORDS;
if (FE) { IDEAL.width = FE.w; IDEAL.height = FE.h; idealCoords = [[meta.lonW, meta.latN], [edgeLon(FE.w * FE.stride), meta.latN], [edgeLon(FE.w * FE.stride), edgeLat(FE.h * FE.stride)], [meta.lonW, edgeLat(FE.h * FE.stride)]]; }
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
function score(x, y, i, t, tide, cache) {
  const gxI = Math.min(W - 1, x * FE.stride), gyI = Math.min(H - 1, y * FE.stride), e = E[gyI * W + gxI];
  if (e >= 0) return -1;
  const cana = isCana(), d = -e + tide;
  if (BM && BM[y * FE.w + x] & (cana ? 2 : 1)) return -1; // no recomendar zonas prohibidas
  if (d < (cana ? 2 : 1) || d > (cana ? 60 : 35)) return 0;
  const lat = edgeLat(gyI + 0.5), lon = edgeLon(gxI + 0.5), key = nearI(WPTS, lat, lon) * 10 + nearI(MPTS, lat, lon);
  const w = cache[key] || (cache[key] = wxAt(i, lat, lon)); if (!w) return 0;
  const k = y * FE.w + x;
  const chop = (w.ws ?? 0) * Math.min(1, Math.sqrt(fetchKm(k, w.wd ?? 0) / 8));
  const sWind = clamp(1 - (chop - 6) / 14);
  const exp = Math.min(1, fetchKm(k, w.hdOff ?? 290) / 15) ** 0.8;
  const sWave = clamp(1 - ((w.hsOff ?? 0.5) * exp - 0.3) / 1.3);
  const sDepth = cana ? 0.6 + 0.4 * clamp(DF[k] / (2 * S.dropMin)) : d >= 2 && d <= 25 ? 1 : 0.5;
  const sCur = w.cur == null ? 1 : clamp(1 - (w.cur - 0.6) / 1.5);
  return 100 * sWind * sWave * sDepth * sCur * (cana ? 1 : tidePhase(t));
}
function drawIdeal() {
  map.setLayoutProperty('ideal', 'visibility', S.ideal && FE && WX.ok ? 'visible' : 'none');
  if (!S.ideal || !FE || !WX.ok) return;
  const i = tI(), t = tNow(), tide = tideAt(t) ?? 0, cache = {}, ctx = IDEAL.getContext('2d'), im = ctx.createImageData(FE.w, FE.h), p = im.data;
  for (let y = 0; y < FE.h; y++) for (let x = 0; x < FE.w; x++) {
    const s = score(x, y, i, t, tide, cache); if (s <= 0) continue;
    const c = s >= 70 ? [61, 190, 122] : s >= 45 ? [242, 179, 61] : [226, 91, 75], o = (y * FE.w + x) * 4;
    p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = s >= 45 ? 190 : 90;
  }
  ctx.putImageData(im, 0, 0);
  map.getSource('ideal').updateImage({ url: IDEAL.toDataURL(), coordinates: idealCoords });
}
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
  const days = Array.from({ length: 7 }, (_, k) => new Date(today.getTime() + k * 864e5)), hours = []; for (let h = 8; h <= 19; h++) hours.push(h);
  const DOW = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'], all = [];
  let html = '<div class="hd"></div>' + days.map(d => `<div class="hd" style="color:${legalOn() && !legalDay(d)[0] ? '#5f7888' : 'var(--ink)'}">${DOW[d.getDay()]}<br>${d.getDate()}</div>`).join('');
  for (const h of hours) {
    html += `<div class="hd" style="display:grid;place-items:center">${pad(h)}h</div>`;
    for (const d of days) {
      const t = new Date(d); t.setHours(h);
      const i = WX.time.findIndex(x => x.getTime() === t.getTime()), light = isLight(new Date(t.getTime() + 30 * 6e4));
      const past = t.getTime() + 36e5 <= Date.now(); // no recomendar horas que ya han pasado
      if (i < 0 || past || !light || (legalOn() && !legalDay(t)[0])) { html += `<div style="background:${light ? '#1d3546' : '#0d1c26'}"></div>`; continue; }
      const b = bestAt(i, t); all.push({ ...b, t, i });
      html += `<div class="c" data-i="${i}" style="background:${scoreColor(b.s)}">${nf0(b.s)}</div>`;
    }
  }
  $('planGrid').innerHTML = html;
  all.sort((a, b) => b.s - a.s);
  const picks = []; for (const a of all) { if (picks.length >= 3) break; if (a.lat != null && picks.every(p => p.t.toDateString() !== a.t.toDateString())) picks.push(a); }
  PLAN = { best: picks[0] || null, key: planKey() };
  $('best').innerHTML = picks.length ? picks.map(p => { const w = wxAt(p.i, p.lat, p.lon); return `<button class="best" data-bi="${p.i}" data-lat="${p.lat}" data-lon="${p.lon}"><span class="s" style="background:${scoreColor(p.s)}">${nf0(p.s)}</span><span><b>${p.t.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })} · ${pad(p.t.getHours())}:00 · cerca de ${esc(near(p.lat, p.lon))}</b><i>Viento ${card(w.wd)} ${wsTxt(w.ws)} · ola fuera ${nf(w.hsOff)} m · marea ${nf(tideAt(p.t))} m</i></span></button>`; }).join('') : '<p class="note">No hay momentos permitidos con buena nota esta semana.</p>';
}
$('planGrid').addEventListener('click', e => { const i = e.target.dataset.i; if (i == null) return; S.ideal = true; save(); paintChecks(); closePanels(); setTime(WX.time[i]); });
$('best').addEventListener('click', e => { const b = e.target.closest('.best'); if (!b) return; S.ideal = true; save(); paintChecks(); closePanels(); setTime(WX.time[b.dataset.bi]); map.flyTo({ center: [+b.dataset.lon, +b.dataset.lat], zoom: 14 }); });
$('swLegal').onclick = () => { S.legal = !S.legal; save(); PLAN = null; semanaFull(); strip(); };

/* ============================== hora del mapa ============================== */
const isOpen = id => $(id).classList.contains('open');
function onTime() { strip(); drawWind(); if (S.tideCorr) renderSoon(); drawIdeal(); readout(); if (isOpen('pSemana')) drawSemana(); }
function goNow() { setTime(new Date()); }
$('t').addEventListener('input', onTime);
const shift = h => { const d = tNow(); d.setHours(d.getHours() + h); const t0 = midnight(new Date()); if (d < t0 || d >= new Date(t0.getTime() + 7 * 864e5)) return; setTime(d); };
$('bPrev').onclick = () => shift(-1); $('bNext').onclick = () => shift(1);
$('bNow').onclick = goNow;
$('port').value = S.port; $('port').onchange = () => { S.port = $('port').value; save(); EV = tideEv(); PLAN = null; onTime(); semanaFull(); };
map.on('moveend', debounce(strip, 300));

/* ============================== paneles y controles ============================== */
const closePanels = () => { document.querySelectorAll('.panel.open').forEach(p => p.classList.remove('open')); document.querySelectorAll('#tabs button').forEach(b => b.classList.remove('on')); };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  const p = $(b.dataset.p), was = p.classList.contains('open'); closePanels();
  if (was) return;
  p.classList.add('open'); b.classList.add('on');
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
const CHECKS = [['fondo', 'Tipo de fondo', 'Mapa general del IGME: no señala piedras sueltas', () => [5, 2, 3, 4, 1].map(i => FONDOS[i])], ['habitat', 'Hábitat', 'Modelo europeo con celdas de 100 m: orienta, no confirma que haya algas', () => [1, 2, 3, 4, 5, 6].map(i => HABS[i])], ...(PRAD ? [['praderas', 'Praderas de zostera', 'Atlas del IEO, 2026. Hábitat protegido: no fondees encima', () => [['#39D353', 'Pradera']]]] : []), ...(PES ? [['pesca', 'Pesca artesanal', () => 'Atlas de la Xunta, 2000 a 2018. Cuadros de 5 km: orienta la zona, no el punto' + (S.pesca ? `. Número de ${pesUd(PES.c[pesK()])} registrados; en blanco, sin registros` : ''), () => S.pesca ? pesRows() : [], null, () => S.pesca ? pesSel() : '']] : []), ['obs', 'Especies observadas', () => `${OBS.o.length} avistamientos desde 2010. Donde no hay puntos puede que nadie haya mirado`, () => [['#FFB547', 'Peces y otros animales'], ['#39D353', 'Algas']]], ['pecios', 'Pecios', 'Barcos hundidos. Borde discontinuo: posición aproximada'], ['vertidos', 'Vertidos de depuradoras', 'Puntos de salida al mar o cerca de la costa'], ['drop', 'Veriles: caídas de profundidad', 'Donde el fondo baja mucho en pocos metros', () => dropRows(), 'cana'], ['hs', 'Sombreado del relieve', 'Luz rasante sobre tierra y fondo'], ['tideCorr', 'Corregir con la marea', 'Colores y lecturas con la marea de la hora elegida'], ['acc', 'Tu rango de buceo', 'Fondos dentro de tu rango a esa hora', () => [['#2EE6F0', `${S.rmin}–${S.rmax} m`]], 'sub'], ['ideal', 'Zona ideal del día', () => isCana() ? 'Abrigo de viento y ola, corriente y veriles cerca' : 'Abrigo de viento y ola, marea y corriente', () => [['#3DBE7A', 'Buena, 70 o más'], ['#F2B33D', 'Media, 45 a 69'], ['#E25B4B', 'Baja, menos de 45']]], ['wind', 'Flechas de viento', '', () => { const [a, b, c] = [8, 15, 22].map(v => wsTxt(v, false)), u = S.unit === 'kmh' ? 'km/h' : 'kn'; return [[WINDC[0], `Menos de ${a}`], [WINDC[1], `${a} a ${b}`], [WINDC[2], `${b} a ${c}`], [WINDC[3], `Más de ${c} ${u}`]]; }], ['sea', 'Balizas y luces', 'OpenSeaMap'], ['strip', 'Resumen del tiempo arriba', 'Viento, ola, marea y si se puede pescar'], ['cross', 'Cruz central con profundidad', '']];
const SOLO = ['fondo', 'habitat', 'pesca']; // capas de relleno: solo una a la vez
function paintChecks() {
  $('checks').innerHTML = CHECKS.filter(c => !c[4] || c[4] === S.fish).map(([k, n, d, l, , x]) => `<div class="chk"><span>${n}${d ? `<i>${typeof d === 'function' ? d() : d}</i>` : ''}${x ? x() : ''}${l ? lgs(l()) : ''}</span><button class="sw" data-c="${k}" aria-label="${n}"></button></div>`).join('');
  document.querySelectorAll('.sw[data-c]').forEach(b => b.setAttribute('aria-pressed', !!S[b.dataset.c]));
}
document.addEventListener('click', e => {
  const b = e.target.closest('.sw[data-c]'); if (!b) return;
  const k = b.dataset.c; S[k] = !S[k]; if (S[k] && SOLO.includes(k)) { SOLO.forEach(o => { if (o !== k) S[o] = false; }); showFondo(); showHab(); showPesca(); legend(); } save(); paintChecks();
  if (k === 'hs') map.setLayoutProperty('hs', 'visibility', S.hs ? 'visible' : 'none');
  if (k === 'cotas' || k === 'curves') contours();
  if (k === 'places') showPlaces();
  if (k === 'tideCorr' || k === 'acc') render();
  if (k === 'ideal') drawIdeal();
  if (k === 'drop') { drawDrop(); legend(); }
  if (k === 'wind') drawWind();
  if (k === 'fondo') showFondo();
  if (k === 'habitat') showHab();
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
  ['pnoa', 'pnoalo', 'esri', 'osm'].forEach(x => map.setLayoutProperty(x, 'visibility', b === x ? 'visible' : 'none'));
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
$('zone').onchange = () => { S.zone = +$('zone').value; save(); $('bReset').onclick(); };


/* ============================== modo de pesca ============================== */
function paintFish() {
  document.body.classList.toggle('f-sub', !isCana()); document.body.classList.toggle('f-cana', isCana());
  document.querySelectorAll('#fish button').forEach(b => { const on = b.dataset.f === S.fish; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
function applyFish() { paintFish(); paintChecks(); legend(); showBan(); drawDrop(); drawIdeal(); strip(); }
$('fish').addEventListener('click', e => {
  const f = e.target.dataset.f; if (!f || f === S.fish) return;
  S.per[S.fish] = Object.fromEntries(Object.keys(FISH.sub).map(k => [k, S[k]]));
  S.fish = f; Object.assign(S, FISH[f], S.per[f]); save(); PLAN = null;
  applyFish(); render(); if (isOpen('pSemana')) semanaFull();
  toast(isCana() ? 'Modo pesca deportiva' : 'Modo pesca submarina');
});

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
const planKey = () => `${new Date().getHours()}|${S.fish}|${isCana() ? S.dropMin : ''}|${S.legal}|${WX.time[0] && WX.time[0].getTime()}|${S.port}|${MSX ? MSX.built : ''}`;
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
  if (!b) { $('bestCard').innerHTML = `Mejor combinación relativa<b>No hay horas ${legalOn() ? 'permitidas ' : ''}con buena nota esta semana</b>`; return; }
  $('bestCard').innerHTML = `Mejor combinación relativa · revisa el mar<b>${fday(b.t)} · ${pad(b.t.getHours())}:00–${pad(b.t.getHours() + 1)}:00</b>Nota ${nf0(b.s)} · cerca de ${esc(near(b.lat, b.lon))}`;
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
  $('days').innerHTML = Array.from({ length: 7 }, (_, k) => { const d = new Date(today.getTime() + k * 864e5), ok = legalDay(d)[0]; return `<button data-k="${k}" class="${ok && !isCana() ? 'cal' : ''}${legalOn() && !ok ? ' off' : ''}${d.getTime() === selDay.getTime() ? ' on' : ''}"><span>${DOWS[d.getDay()]}</span><b>${d.getDate()}</b></button>`; }).join('');
  $('daysNote').textContent = isCana() ? 'Con caña se puede pescar todos los días del año, con licencia y fuera del Parque Nacional.' : S.legal ? 'Subrayado · día de calendario gallego para pesca submarina. La zona requiere comprobación.' : 'Subrayado · día de calendario gallego. Filtro apagado: se comparan todos los días.';
  // bajamares de la semana
  const lows = [], bestLow = { h: 99 };
  for (let k = 0; k < 7; k++) { const d = new Date(today.getTime() + k * 864e5), st = sunT(d); const L = EV.filter(e => !e.high && midnight(e.t).getTime() === d.getTime()).map(e => ({ ...e, light: e.t >= st.sunrise && e.t <= st.sunset })); L.forEach(e => { if (e.light && (!legalOn() || legalDay(d)[0]) && e.h < bestLow.h) Object.assign(bestLow, e); }); lows.push([d, L]); }
  $('lows').innerHTML = lows.map(([d, L]) => `<div class="lw"><span class="d${legalDay(d)[0] && !isCana() ? ' cal' : ''}">${DOWS[d.getDay()]} ${d.getDate()}</span><span class="lt">${L.length ? L.map(e => `<span class="${e.light ? '' : 'dk'}${e.t === bestLow.t ? ' top' : ''}">${hm(e.t)} · ${nf(e.h, 2)} m</span>`).join('') : '<span class="dk">sin datos</span>'}</span></div>`).join('') + '<p class="note">Atenuadas: de noche. Resaltada: la bajamar más baja con luz' + (isCana() ? '' : ' en día permitido') + '.</p>';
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
  $('dayLegal').textContent = isCana() ? (light ? '' : 'Ahora es de noche: desde barco solo se puede pescar entre la salida y la puesta de sol') : !S.legal ? 'Filtro de calendario apagado · solo se exige luz de día' : ok ? `Día de calendario (${why})${light ? '' : ' · ahora es de noche: no se puede pescar'}` : 'Día fuera del calendario';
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
    ['Lluvia / nubes', `${nf(w.pr)} mm · ${nf0(w.cc)} %`], ['Visib. en aire', w.vis == null ? '–' : `${nf(w.vis / 1000)} km`]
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
   Coordenadas oficiales UTM 29 ED50 pasadas a WGS84 (GPS). `line` es la línea oficial; el resto de `poly` solo cierra la zona por tierra. */
const BAN = [
  { n: 'Interior de la ría de Vigo', d: 'Hacia el interior desde la línea Punta Rodeira (Cangas) – punta sur del muelle Pesquero de Vigo', line: [[-8.76571, 42.25779], [-8.73768, 42.23458]], poly: [[-8.76571, 42.25779], [-8.73768, 42.23458], [-8.73525, 42.23257], [-8.7265, 42.215], [-8.56, 42.215], [-8.56, 42.37], [-8.66, 42.37], [-8.68, 42.33], [-8.7, 42.31], [-8.775, 42.29], [-8.76814, 42.2598]] },
  { n: 'Ría de Baiona', d: 'Hacia el interior desde la línea Punta Lamela – Punta do Boi', line: [[-8.85023, 42.15647], [-8.85223, 42.12815]], poly: [[-8.85023, 42.15647], [-8.85223, 42.12815], [-8.85242, 42.12545], [-8.852, 42.1], [-8.79, 42.1], [-8.79, 42.151], [-8.838, 42.1515], [-8.847, 42.155]] },
  { n: 'Interior de la ría de Pontevedra', d: 'Hacia el interior desde la línea Punta Santa Marina – Punta Chirleu', line: [[-8.76442, 42.39324], [-8.73673, 42.37669]], poly: [[-8.76442, 42.39324], [-8.73673, 42.37669], [-8.73389, 42.375], [-8.72, 42.36], [-8.58, 42.36], [-8.58, 42.46], [-8.7, 42.46], [-8.765, 42.42], [-8.76726, 42.39493]] },
  { n: 'Fondo de la ría de Aldán', d: 'Hacia el interior desde la línea Punta Preguntoiro o do Bon – Punta Chirleu', line: [[-8.82333, 42.31373], [-8.83771, 42.29105]], poly: [[-8.82333, 42.31373], [-8.83771, 42.29105], [-8.83925, 42.28861], [-8.845, 42.27], [-8.8, 42.27], [-8.8, 42.315], [-8.82178, 42.31617]] },
  { n: 'Illas Cíes · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002)', ring: true, poly: [[-8.8948, 42.24987], [-8.87223, 42.18694], [-8.91735, 42.16492], [-8.93274, 42.25808]] },
  { n: 'Ons e Onza · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002)', ring: true, poly: [[-8.91918, 42.40527], [-8.90747, 42.39014], [-8.92712, 42.33802], [-8.95367, 42.323], [-8.96226, 42.37305], [-8.93926, 42.40812]] },
  { n: 'Sálvora · Parque Nacional', d: 'Polígono oficial del parque (Ley 15/2002); el mapa solo cubre su extremo sur', ring: true, poly: [[-9.06634, 42.51607], [-8.98346, 42.50353], [-9.00846, 42.43943]] }
];
const banIds = [];
/* en las Illas Atlánticas (ring) también está prohibida la caña; el resto de zonas solo afecta a la pesca submarina */
const banOn = z => !isCana() || !!z.ring;
const inPoly = (lo, la, P) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > la) !== (P[j][1] > la) && lo < (P[j][0] - P[i][0]) * (la - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
const banAt = (lo, la) => BAN.find(z => banOn(z) && inPoly(lo, la, z.poly));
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
    const L = z.ring ? [...z.poly, z.poly[0]] : z.line;
    feats.push({ type: 'Feature', properties: { park: !!z.ring }, geometry: { type: 'LineString', coordinates: L } });
    if (!z.ring) L.forEach(c => feats.push({ type: 'Feature', properties: { park: false }, geometry: { type: 'Point', coordinates: c } }));
  });
  map.getSource('banl').setData({ type: 'FeatureCollection', features: feats });
}
function normaTxt() {
  const list = `<ul>${BAN.filter(banOn).map(z => `<li><b>${esc(z.n)}</b> · ${esc(z.d)}</li>`).join('')}</ul>`;
  $('normaTxt').innerHTML = isCana() ? `${list}En el Parque Nacional no se permite la pesca deportiva ni recreativa (Ley 30/2014, art. 7, y normas de visita del parque). Las zonas del interior de las rías de la Orden de 17/09/2009 son solo para la pesca submarina, así que aquí no se muestran. Límite del parque según la Ley 15/2002: no incluye puertos, canales, bateas ni playas. Confirma la norma vigente con la Consellería do Mar.` : `${list}Límites según el anexo VI de la Orden de 17/09/2009 (DOG nº 188) y la Ley 15/2002, consultados en diciembre de 2026. <b>El rojo no lo marca todo:</b> tampoco se puede pescar en zonas portuarias y canales de navegación, ni a menos de 250 m de playas con bañistas, de artes de pesca o de barcos profesionales (Decreto 211/1999, art. 18). Calendario: fines de semana, festivos, Semana Santa y del 1 de mayo al 30 de septiembre, solo con luz. Confirma la norma vigente con la Consellería do Mar.<br>Precisión: las líneas y la foto aérea coinciden con la costa real; el fondo y las curvas (EMODnet, celdas de unos 115 m) pueden ir desplazados unos 40 m o más.`;
}
function showBan() {
  const v = S.ban ? 'visible' : 'none';
  banIds.forEach((id, n) => map.setLayoutProperty(id, 'visibility', S.ban && banOn(BAN[n]) ? 'visible' : 'none'));
  ['banl-r', 'banl-w', 'banl-p'].forEach(id => map.setLayoutProperty(id, 'visibility', v));
  const park = isCana() ? [['==', ['get', 'park'], true]] : [], line = ['==', ['geometry-type'], 'LineString'];
  map.setFilter('banl-r', ['all', line, ...park]); map.setFilter('banl-w', ['all', line, ...park]);
  map.setFilter('banl-p', ['all', ['==', ['geometry-type'], 'Point'], ...park]);
  $('banTxt').textContent = isCana() ? 'Rojo · Parque Nacional, pesca prohibida' : 'Rojo · pesca submarina prohibida';
  $('banSub').textContent = isCana() ? 'Parque Nacional (Cíes, Ons y Sálvora) · también con caña' : 'Rías y Parque Nacional · no incluye puertos ni playas';
  normaTxt();
  $('banChip').classList.toggle('hidden', !S.ban);
}
$('bNorma').onclick = () => $('normaTxt').classList.toggle('hidden');

/* ============================== avisos de la vista ============================== */
function srcChip() {
  const z = map.getZoom(), b = S.orto ? S.base : 'relieve';
  const name = b === 'pnoa' ? 'PNOA · IGN' : b === 'esri' ? 'Satélite · Esri' : b === 'osm' ? 'OpenStreetMap' : 'Relieve';
  const hd = b === 'pnoa' && S.hd && z >= 15 ? ' · HD' : '';
  $('srcChip').textContent = name + hd + (map.areTilesLoaded() ? '' : ' · cargando' + (hd ? ' HD' : ''));
}
map.on('dataloading', debounce(srcChip, 100)); map.on('idle', srcChip); map.on('zoomend', srcChip);
function gmaps() { const c = map.getCenter(); $('gmaps').href = `https://www.google.com/maps/@${c.lat.toFixed(6)},${c.lng.toFixed(6)},${Math.round(map.getZoom())}z/data=!3m1!1e3`; }
map.on('moveend', gmaps);
function showHud() { $('strip').classList.toggle('hidden', !S.strip); $('cross').classList.toggle('hidden', !S.cross); $('readout').classList.toggle('hidden', !S.cross); }
map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-right');

/* ============================== uso y datos, sin conexión ============================== */
$('sources').innerHTML = `<p>Modelo generado el ${esc(meta.built)} · malla de ${W}×${H} celdas de ~${meta.res} m.</p><ul>${meta.sources.map(s => `<li>${esc(s)}</li>`).join('')}<li>Mareas: MeteoGalicia (predicción).</li>${MSX ? '<li>Viento, ola y agua en las rías: MeteoGalicia, API MeteoSIX (descargada al generar la app).</li>' : ''}<li>Tiempo y mar: Open-Meteo (CC BY 4.0).</li><li>Ortofoto: PNOA © Instituto Geográfico Nacional (CC BY 4.0).</li><li>Balizas: OpenSeaMap (CC BY-SA).</li><li>Tipo de fondo: EMODnet Geology, 1:250.000, datos del IGME (CC BY 4.0).</li><li>Hábitat: EMODnet Seabed Habitats, EUSeaMap 2025 (CC BY 4.0), adaptado.</li><li>Especies probables: resumen propio a partir de <a href="https://www.fishbase.se" target="_blank" rel="noopener">FishBase</a> y <a href="https://www.sealifebase.se" target="_blank" rel="noopener">SeaLifeBase</a>, con las profundidades de captura en Galicia del atlas de la Xunta.</li><li>Pesca artesanal: Xunta de Galicia, Consellería do Mar, <a href="https://www.pescadegalicia.gal/gl/publicacions/outras-publicacions" target="_blank" rel="noopener">Atlas da frota de baixura do litoral de Galicia (2000-2018)</a>, adaptado.</li><li>Especies observadas: iNaturalist y otros proyectos a través de <a href="https://www.gbif.org" target="_blank" rel="noopener">GBIF</a> (${meta.obs ? 'CC0, CC BY y CC BY-NC' : 'CC0 y CC BY'}); cada una enlaza con su autor y su licencia.</li>${PRAD ? '<li>Praderas de zostera: Instituto Español de Oceanografía, Atlas de Praderas Marinas de España, 2026.</li>' : ''}<li>Pecios: EMODnet Human Activities (CC BY 4.0), con datos del UK Hydrographic Office (Open Government Licence v3.0).</li><li>Vertidos: EMODnet Human Activities, AZTI (CC BY 4.0).</li></ul>`;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || meta.remoto)) navigator.serviceWorker.register('sw.js').catch(() => { });
else if (location.protocol !== 'https:') $('offTxt').textContent = 'Para guardarla sin conexión y usar el GPS en el móvil, ábrela desde una dirección https (por ejemplo, GitHub Pages).';
$('bOffline').onclick = async () => {
  if (!('caches' in window)) { toast('Este navegador no permite guardar teselas'); return; }
  const b = map.getBounds(), z0 = Math.floor(map.getZoom()), urls = [];
  for (let z = z0; z <= Math.min(17, z0 + 2); z++) {
    const n = 2 ** z, tx = lon => Math.floor((lon + 180) / 360 * n), ty = lat => Math.floor((1 - Math.log(Math.tan(lat * RAD) + 1 / Math.cos(lat * RAD)) / Math.PI) / 2 * n);
    for (let x = tx(b.getWest()); x <= tx(b.getEast()); x++) for (let y = ty(b.getNorth()); y <= ty(b.getSouth()); y++)
      urls.push(`https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}`);
  }
  if (urls.length > 600) { toast('Acércate más: zona demasiado grande'); return; }
  const c = await caches.open('teselas'); let n = 0;
  for (const u of urls) { try { const r = await fetch(u, { mode: 'no-cors' }); await c.put(u, r); n++; if (n % 20 === 0) toast(`Guardando ${n}/${urls.length}…`, 800); } catch (e) { } }
  toast(`Guardadas ${n} teselas de ortofoto`);
};

/* ============================== versión privada ============================== */
$('pvEstado').textContent = PV.on ? 'Estás usando la versión privada, con el fondo detallado de 20 m.' : 'Estás usando la versión pública. Con la contraseña se abre el fondo detallado de 20 m.';
$('pvForm').classList.toggle('hidden', PV.on); $('pvSalir').classList.toggle('hidden', !PV.on);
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

/* ============================== arranque ============================== */
paintSegs(); paintFish(); paintChecks(); legend(); paint3d(); exNote(); buildBan(); showBan(); drawDrop(); showHud(); gmaps();
$('sPitch').value = Math.round(map.getPitch()); $('vPitch').textContent = Math.round(map.getPitch()) + '°';
map.setLayoutProperty('hs', 'visibility', S.hs ? 'visible' : 'none');
map.setLayoutProperty('seamark', 'visibility', S.sea ? 'visible' : 'none');
setTerrain(); applyBase(); showPlaces(); showFondo(); showHab(); showPesca(); showVec('praderas'); showVec('obs'); showPts('pecios'); showPts('vertidos'); drawMarks(); contours(); readout(); strip();
$('sRot').value = 0; $('vRot').textContent = '0°';
loadWx();
splashOff();
})();
