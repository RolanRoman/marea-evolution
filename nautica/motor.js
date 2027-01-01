/* Marea Evolution · motor de cálculo.
   Solo cuentas: no toca la pantalla, ni la red, ni lo guardado. Se prueba en pruebas/pruebas.html.
   Unidades: viento y corriente en nudos, ola en metros, periodo en segundos, profundidad en metros. */
'use strict';
const Motor = (() => {
  const RAD = Math.PI / 180, G = 9.81, H = 36e5;
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const media = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const difAng = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);

  /* ------------------------------ cielo ------------------------------ */
  /* seno de la altura del sol */
  function solAlto(t, lat, lon) {
    const d = new Date(t), n = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1, h = d.getUTCHours() + d.getUTCMinutes() / 60;
    const g = 2 * Math.PI / 365 * (n - 1 + (h - 12) / 24), c = Math.cos, s = Math.sin;
    const dec = .006918 - .399912 * c(g) + .070257 * s(g) - .006758 * c(2 * g) + .000907 * s(2 * g);
    const eq = 229.18 * (.000075 + .001868 * c(g) - .032077 * s(g) - .014615 * c(2 * g) - .040849 * s(2 * g));
    const ha = ((h * 60 + eq + 4 * lon) / 4 - 180) * RAD;
    return s(lat * RAD) * s(dec) + c(lat * RAD) * c(dec) * c(ha);
  }
  const SOLMIN = 0.2; // por debajo el sol está tan bajo que la cuenta no es fiable
  const radLimpia = z => 1098 * z * Math.exp(-0.057 / z); // Haurwitz
  /* radiación prevista / radiación con cielo limpio. La radiación de las t es la media de la hora anterior, de ahí la media hora */
  function claridad(rad, t, lat, lon) {
    if (!num(rad)) return null;
    const z = solAlto(+new Date(t) - H / 2, lat, lon); return z > SOLMIN ? Math.min(1.2, rad / radLimpia(z)) : null;
  }
  /* rads: radiación de cada modelo, el primero es el de referencia (ECMWF, el que más acertó).
     nb, nm: nubes bajas y medias en %, para cuando no hay sol. antel: horas hasta el momento previsto */
  function cielo({ rads = [], t, lat, lon, nb, nm, antel = 0 }) {
    const ks = rads.map(r => claridad(r, t, lat, lon)), v = ks.filter(num);
    if (!v.length) {
      const n = Math.max(num(nb) ? nb : -1, num(nm) ? nm : -1); if (n < 0) return null;
      const noche = solAlto(+new Date(t) - H / 2, lat, lon) <= 0;
      return { k: n <= 25 ? 'despejado' : n <= 70 ? 'variable' : 'cubierto', conf: null, sol: false, noche, n: 0 };
    }
    const ref = num(ks[0]) ? ks[0] : v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
    const k = ref >= 0.8 ? 'despejado' : ref >= 0.4 ? 'variable' : 'cubierto', si = v.filter(x => x >= 0.8).length;
    const disc = k === 'despejado' ? v.length - si : si; // modelos que no opinan lo mismo sobre si estará despejado
    let c = v.length < 3 ? 1 : disc === 0 ? 2 : disc === 1 ? 1 : 0; if (antel > 72) c = Math.max(0, c - 1);
    return { k, idx: ref, conf: ['baja', 'media', 'alta'][c], sol: true, noche: false, si, n: v.length };
  }
  const CIELO = { despejado: 'Despejado', variable: 'Velado o variable', cubierto: 'Cubierto' };

  /* ------------------------------ vaivén en el fondo ------------------------------ */
  /* número de onda por Newton: w² = g·k·tanh(k·h) */
  function numOnda(T, h) {
    const w2 = (2 * Math.PI / T) ** 2; let k = Math.max(w2 / G, Math.sqrt(w2 / (G * h)));
    for (let i = 0; i < 30; i++) { const th = Math.tanh(k * h), f = G * k * th - w2, d = G * th + G * k * h * (1 - th * th), n = k - f / d; if (Math.abs(n - k) < 1e-9) { k = n; break; } k = n > 0 ? n : k / 2; }
    return k;
  }
  /* velocidad máxima del agua pegada al fondo (m/s) con ola de altura Hs y periodo T. En poca agua la ola rompe y no pasa de 0,6 veces la profundidad */
  function vaiven(Hs, T, h) {
    if (!num(Hs) || !num(T) || !num(h) || h <= 0 || T <= 0) return null;
    const Hl = Math.min(Hs, 0.6 * h), kh = numOnda(T, h) * h; return kh > 50 ? 0 : Math.PI * Hl / (T * Math.sinh(kh));
  }
  const rompe = (Hs, h) => num(Hs) && num(h) && Hs > 0.6 * h;
  const VAIVEN = [[0.15, 'Casi nada', '#3DBE7A'], [0.35, 'Suave', '#B6D957'], [0.6, 'Notable', '#F2B33D'], [1, 'Fuerte', '#F28C38'], [Infinity, 'Muy fuerte', '#E25B4B']];
  const vaivenTxt = u => num(u) ? VAIVEN.find(q => u < q[0]) : null;

  /* riesgo de que el agua esté removida: regla propia, sin comprobar con medidas. fondo: 1 fango, 2 arena, 3 grava, 4 mezcla, 5 roca */
  function removida({ u48, lluvia72, fondo, ria }) {
    if (!num(u48)) return null;
    const umbral = { 1: 0.15, 2: 0.25, 3: 0.5, 4: 0.3, 5: 0.5 }[fondo] || 0.3, por = [];
    let p = u48 >= 2 * umbral ? 2 : u48 >= umbral ? 1 : 0; if (p) por.push('la mar de los dos últimos días ha movido el fondo');
    if (num(lluvia72) && lluvia72 >= (ria ? 20 : 50)) { p++; por.push(`ha llovido ${Math.round(lluvia72)} mm en tres días`); }
    return { n: Math.min(2, p), t: ['Bajo', 'Medio', 'Alto'][Math.min(2, p)], por };
  }

  /* ------------------------------ viento, corriente y deriva ------------------------------ */
  /* viento (de dónde viene) contra corriente (hacia dónde va) */
  const contraCorriente = (ws, wd, cur, curd) => num(ws) && num(wd) && num(cur) && num(curd) && ws >= 10 && cur >= 0.4 && difAng(wd + 180, curd) >= 135;
  /* lo que se mueve algo a la deriva. f: parte del viento que empuja (barco parado ~0,03; tabla o kayak, más) */
  function deriva(ws, wd, cur, curd, min, f = 0.03) {
    if (!num(ws) || !num(wd)) return null; const c = num(cur) && num(curd) ? cur : 0, a = (wd + 180) * RAD, b = (curd || 0) * RAD;
    const x = f * ws * Math.sin(a) + c * Math.sin(b), y = f * ws * Math.cos(a) + c * Math.cos(b);
    return { m: Math.hypot(x, y) * 1852 / 60 * min, d: (Math.atan2(x, y) / RAD + 360) % 360, sinCor: !(num(cur) && num(curd)) };
  }
  /* cuánto te aleja el viento de la costa (0 a 1). a: km de agua libre hacia donde viene el viento; b: hacia donde va */
  const aleja = (a, b) => num(a) && num(b) ? clamp((b - 0.5) / 3) * clamp(1 - a / 3) : 0;

  /* ------------------------------ límites por actividad ------------------------------ */
  /* x: { viento, racha, ola, periodo, corriente, vaiven, agua, aleja }. lim: { viento, racha, ola, corriente, vaiven, tierra, vientoMin, olaMin, periodoMin }
     Nunca dice que sea seguro: dice si está dentro de los límites que ha elegido la persona. */
  const FACT = [['viento', 'Viento', 'kn'], ['racha', 'Rachas', 'kn'], ['ola', 'Ola', 'm'], ['corriente', 'Corriente', 'kn'], ['vaiven', 'Vaivén en el fondo', 'm/s']];
  const MINS = [['vientoMin', 'viento', 'Viento', 'kn'], ['olaMin', 'ola', 'Ola', 'm'], ['periodoMin', 'periodo', 'Periodo de la ola', 's']];
  function evaluar(lim, x) {
    const F = []; let falta = false;
    for (const [k, n, u] of FACT) {
      if (!num(lim[k])) continue; const v = x[k];
      if (!num(v)) { if (k === 'viento' || k === 'ola') falta = true; continue; }
      const r = v / lim[k]; F.push({ k, n, u, v, lim: lim[k], r, e: r > 1 ? 'fuera' : r > 0.8 ? 'justo' : 'ok' });
    }
    if (num(lim.tierra) && num(x.viento) && num(x.aleja) && x.aleja > 0.3) { const v = x.viento * x.aleja, r = v / lim.tierra; F.push({ k: 'tierra', n: 'Viento que te aleja de la costa', u: 'kn', v: x.viento, lim: lim.tierra, r, e: r > 1 ? 'fuera' : r > 0.6 ? 'justo' : 'ok' }); }
    for (const [k, c, n, u] of MINS) if (num(lim[k])) { const v = x[c]; if (!num(v)) continue; if (v < lim[k]) F.push({ k, n: n + ' flojo', u, v, lim: lim[k], min: true, r: 1 + (lim[k] - v) / lim[k], e: v < lim[k] * 0.8 ? 'poco' : 'justo' }); }
    const e = F.some(f => f.e === 'fuera') ? 'fuera' : falta ? 'sin' : F.some(f => f.e === 'poco') ? 'poco' : F.some(f => f.e === 'justo') ? 'justo' : 'ok';
    return { e, F: F.sort((a, b) => b.r - a.r), nota: nota(lim, x) };
  }
  /* la misma idea en un número de 0 a 100, rápida: se llama miles de veces para pintar el mapa */
  const parte = (v, l) => clamp(1.15 - Math.max(0, v / l - 0.35) * 1.1); // cuánto deja en la nota un factor frente a su límite
  function nota(lim, x) {
    if (!num(x.viento) || !num(x.ola)) return 0; let p = 1;
    for (const [k] of FACT) if (lim[k] > 0 && num(x[k])) p *= parte(x[k], lim[k]);
    if (lim.tierra > 0 && x.aleja > 0.3) p *= clamp(1.3 - x.viento * x.aleja / lim.tierra);
    for (const [k, c] of MINS) if (lim[k] > 0 && num(x[c]) && x[c] < lim[k]) p *= clamp(x[c] / lim[k]) ** 2;
    return Math.round(100 * clamp(p));
  }
  const ESTADO = { ok: ['Dentro de tus límites', '#3DBE7A'], justo: ['Justo: cerca de tus límites', '#F2B33D'], fuera: ['Fuera de tus límites', '#E25B4B'], poco: ['Flojo para esta actividad', '#7FA6BD'], sin: ['Faltan datos para valorarlo', '#7FA6BD'] };
  /* tramos seguidos de horas que valen. L: [{ t, e }] en orden, una por hora */
  function ventanas(L, min = 2) {
    const R = []; let a = null;
    const cierra = b => { if (a && b && (b - a.ini) / H + 1 >= min) R.push({ ini: a.ini, fin: new Date(+b + H), horas: (b - a.ini) / H + 1, justo: a.justo }); a = null; };
    let u = null;
    for (const q of L) { const ok = q.e === 'ok' || q.e === 'justo', sig = u && q.t - u === H; if (ok) { if (!a || !sig) { cierra(u); a = { ini: q.t, justo: false }; } if (q.e === 'justo') a.justo = true; u = q.t; } else { cierra(u); u = null; } }
    cierra(u); return R;
  }

  /* ------------------------------ avisos propios de temporal ------------------------------ */
  /* No son avisos oficiales. L: [{ t, viento, ola }] en mar abierto. U: [[nombre, viento, ola], ...] de menos a más */
  function temporal(L, U) {
    const niv = q => { let n = 0; U.forEach((u, i) => { if ((num(q.viento) && q.viento >= u[1]) || (num(q.ola) && q.ola >= u[2])) n = i + 1; }); return n; };
    const R = []; let a = null, hueco = 0;
    for (const q of L) {
      const n = niv(q);
      if (n) { if (!a) { a = { ini: q.t, n: 0, viento: 0, ola: 0 }; R.push(a); } hueco = 0; a.fin = new Date(+q.t + H); a.n = Math.max(a.n, n); a.viento = Math.max(a.viento, q.viento || 0); a.ola = Math.max(a.ola, q.ola || 0); }
      else if (a && ++hueco > 6) a = null; // pausas de hasta 6 h cuentan como el mismo temporal
    }
    return R.map(r => ({ ...r, t: U[r.n - 1][0] }));
  }

  /* ------------------------------ histórico de salidas ------------------------------ */
  /* azar repetible: el mismo diario da siempre el mismo resultado */
  const azar = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const baraja = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function rangos(a) { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = Array(a.length); for (let i = 0; i < o.length;) { let j = i; while (j < o.length && o[j][0] === o[i][0]) j++; for (let k = i; k < j; k++) r[o[k][1]] = (i + j - 1) / 2; i = j; } return r; }
  function pearson(a, b) { const ma = media(a), mb = media(b); let x = 0, y = 0, z = 0; for (let i = 0; i < a.length; i++) { const p = a[i] - ma, q = b[i] - mb; x += p * q; y += p * p; z += q * q; } return y && z ? x / Math.sqrt(y * z) : 0; }

  const RASGOS = [['viento', 'Viento', 'kn'], ['ola', 'Ola', 'm'], ['periodo', 'Periodo de la ola', 's'], ['vaiven', 'Vaivén en el fondo', 'm/s'], ['ola48', 'Mar de los dos días anteriores', 'm'], ['agua', 'Temperatura del agua', '°C'], ['marea', 'Altura de la marea', 'm sobre el nivel medio'], ['sube', 'Marea subiendo', ''], ['amp', 'Mareas vivas', 'm de diferencia'], ['corriente', 'Corriente', 'kn'], ['presion', 'Presión', 'hPa'], ['dpres', 'Cambio de presión en 24 h', 'hPa'], ['lluvia72', 'Lluvia de tres días', 'mm'], ['luz', 'Cielo despejado', ''], ['luna', 'Luz de la luna', '%'], ['prof', 'Profundidad', 'm']];
  /* de una salida guardada a números comparables. d = m.dia (las 24 h de ese día y los días anteriores) */
  /* altura, sentido y amplitud de la marea a partir del nivel del mar de las 24 h de ese día */
  function mareaDe(niv, h, n) {
    if (!niv || niv.filter(num).length < 20) return null; const v = niv.slice(h, h + n).filter(num), a = niv[Math.max(0, h - 1)], b = niv[Math.min(niv.length - 1, h + 1)], V = niv.filter(num); if (!v.length || !num(a) || !num(b)) return null;
    return { marea: media(v), sube: b - a > 0.15 ? 1 : b - a < -0.15 ? 0 : 0.5, amp: Math.max(...V) - Math.min(...V) };
  }
  function rasgos(m) {
    const c = m.cond || {}, d = m.dia || {}, h = new Date(m.t).getHours(), n = Math.max(1, Math.round(m.h || 2));
    const g = k => { const a = d.h && d.h[k]; if (!a) return null; const v = a.slice(h, h + n).filter(num); return v.length ? media(v) : null; }, o = (...a) => { const v = a.find(num); return num(v) ? v : null; };
    const ola = o(g('hs'), c.ola), T = o(g('tp'), c.periodo), swp = g('swp'), p = num(m.prof) ? m.prof : null;
    const mar = mareaDe(d.h && d.h.niv, h, n) || { marea: num(c.marea) ? c.marea - 2 : null, sube: c.mareaEs === 'subiendo' ? 1 : c.mareaEs === 'bajando' ? 0 : c.mareaEs ? 0.5 : null, amp: o(c.amp) };
    return { viento: o(g('ws'), c.viento), ola, periodo: T, vaiven: p ? vaiven(ola, Math.max(T || 0, swp || 0), p) : null, ola48: o(d.ola48), agua: o(g('sst'), c.agua), ...mar, corriente: o(g('cur')), presion: o(g('pm'), c.presion), dpres: o(d.dpres), lluvia72: o(d.lluvia72), luz: o(d.claridad && media(d.claridad.slice(h, h + n).filter(num))), luna: o(c.lunaPct), prof: p };
  }
  /* S: [{ x: rasgos, y: resultado, dia: 'AAAA-MM-DD' }]. Qué va unido a mejores salidas.
     p corregida: compara con el mejor de TODOS los factores al barajar, para no cazar casualidades por mirar muchas cosas */
  function factores(S, N = 999) {
    const F = RASGOS.map(([k, n, u]) => ({ k, n, u, v: S.map(s => s.x[k]) })).filter(f => { const v = f.v.filter(num); return v.length >= 0.8 * S.length && new Set(v).size > 2 || f.k === 'sube' && v.length >= 0.8 * S.length && new Set(v).size > 1; });
    if (S.length < MINIMO || !F.length || new Set(S.map(s => s.y)).size < 2) return [];
    for (const f of F) { const m = media(f.v.filter(num)); f.r = rangos(f.v.map(v => num(v) ? v : m)); }
    const y = rangos(S.map(s => s.y)), r0 = F.map(f => pearson(f.r, y)), mas = F.map(() => 1), R = azar(S.length * 7919 + 13), z = y.slice();
    for (let i = 0; i < N; i++) { baraja(z, R); const mx = Math.max(...F.map(f => Math.abs(pearson(f.r, z)))); r0.forEach((r, j) => { if (mx >= Math.abs(r) - 1e-12) mas[j]++; }); }
    return F.map((f, j) => {
      const o = S.map((s, i) => [f.v[i], s.y]).filter(q => num(q[0])).sort((a, b) => a[0] - b[0]), c = Math.ceil(o.length / 3);
      return { k: f.k, n: f.n, u: f.u, rho: r0[j], p: mas[j] / (N + 1), bajo: [o[0][0], o[c - 1][0], media(o.slice(0, c).map(q => q[1]))], alto: [o[o.length - c][0], o[o.length - 1][0], media(o.slice(-c).map(q => q[1]))] };
    }).sort((a, b) => a.p - b.p || Math.abs(b.rho) - Math.abs(a.rho));
  }
  const MINIMO = 20;
  /* previsión por parecido: media de las salidas más parecidas, y cuánto acierta con salidas que no ha visto */
  function parecidas(S) {
    if (S.length < MINIMO) return null;
    const K = RASGOS.map(r => r[0]).filter(k => S.filter(s => num(s.x[k])).length >= 0.8 * S.length), E = {};
    for (const k of K) { const v = S.map(s => s.x[k]).filter(num), m = media(v), s = Math.sqrt(media(v.map(a => (a - m) ** 2))); if (s > 1e-9) E[k] = [m, s]; }
    const ks = Object.keys(E); if (ks.length < 3) return null;
    const Z = x => ks.map(k => num(x[k]) ? (x[k] - E[k][0]) / E[k][1] : 0), A = S.map(s => Z(s.x)), kn = Math.max(5, Math.round(Math.sqrt(S.length)));
    const D = A.map(a => A.map(b => Math.sqrt(a.reduce((q, v, i) => q + (v - b[i]) ** 2, 0) / ks.length)));
    const pred = (d, fuera, Y) => { const o = []; for (let i = 0; i < S.length; i++) if (!fuera(i)) o.push([d[i], i]); o.sort((a, b) => a[0] - b[0]); let w = 0, s = 0; const v = o.slice(0, kn); for (const [q, i] of v) { const p = 1 / (0.3 + q); w += p; s += p * Y[i]; } return { y: w ? s / w : null, d: media(v.map(q => q[0])), v: v.map(q => q[1]) }; };
    const Y = S.map(s => s.y), loo = Yz => S.map((s, i) => pred(D[i], j => S[j].dia === s.dia, Yz).y), R = azar(S.length * 104729 + 7);
    const P = loo(Y), ok = P.every(num); if (!ok) return null;
    const mm = media(Y), mae = media(P.map((p, i) => Math.abs(p - Y[i]))), base = media(Y.map((y, i) => { const o = Y.filter((_, j) => S[j].dia !== S[i].dia); return Math.abs((o.length ? media(o) : mm) - y); }));
    const rho = pearson(rangos(P), rangos(Y)); let mas = 1; const z = Y.slice(), N = 199;
    for (let i = 0; i < N; i++) { baraja(z, R); if (pearson(rangos(loo(z)), rangos(z)) >= rho) mas++; }
    const p = mas / (N + 1), lejos = media(D.map((d, i) => pred(d, j => S[j].dia === S[i].dia, Y).d));
    return { util: p <= 0.05 && mae < 0.95 * base && rho > 0, rho, p, mae, base, media: mm, n: S.length, ks, para: x => { const a = Z(x), d = A.map(b => Math.sqrt(a.reduce((q, v, i) => q + (v - b[i]) ** 2, 0) / ks.length)), r = pred(d, () => false, Y); return { ...r, raro: r.d > 1.6 * lejos, faltan: ks.filter(k => !num(x[k])).length }; } };
  }

  return { num, clamp, media, difAng, solAlto, claridad, cielo, CIELO, numOnda, vaiven, rompe, VAIVEN, vaivenTxt, removida, contraCorriente, deriva, aleja, evaluar, nota, parte, ESTADO, ventanas, temporal, RASGOS, rasgos, mareaDe, factores, parecidas, MINIMO, azar };
})();
