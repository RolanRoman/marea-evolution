'use strict';
const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dice = (t, ms = 3500) => { const e = $('aviso'); e.textContent = t; e.classList.add('ve'); clearTimeout(dice.h); dice.h = setTimeout(() => e.classList.remove('ve'), ms); };
const nf = v => String(v).replace('.', ','), fec = s => s ? new Date(s).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca';
async function api(q, d) {
  const r = await fetch('api/' + q, d === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }), j = await r.json().catch(() => ({}));
  if (r.status === 401 && q !== 'entrar') { puerta(); throw new Error('La sesión ha caducado'); } if (!r.ok) throw new Error(j.error || 'No se ha podido'); return j;
}
const puerta = () => { $('dentro').hidden = true; $('puerta').hidden = false; $('clave').focus(); };
const ZN = { rias: 'Vigo y Pontevedra', arousa: 'Arousa', muros: 'Muros y Noia', morte: 'Costa da Morte', laxe: 'Laxe y Malpica', coruna: 'A Coruña y Ferrol', ortegal: 'Cedeira y Ortegal', marina: 'A Mariña' };
const PANT = { pHoy: 'Hoy', pSemana: 'Semana', pCapas: 'Capas', pPerfil: 'Perfil', pMarcas: 'Marcas', pMas: 'Más' };
const CAPAS = { vaiv: 'vaivén', lugares: 'playas y rampas', ideal: 'zona ideal', fondo: 'tipo de fondo', habitat: 'hábitat', prob: 'especies probables', pesca: 'pesca artesanal', obs: 'especies vistas', pecios: 'pecios', drop: 'veriles', wind: 'viento', ban: 'zonas prohibidas' };
const LIMN = { viento: 'Viento máx. (kn)', racha: 'Rachas máx. (kn)', ola: 'Ola máx. (m)', corriente: 'Corriente máx. (kn)', vaiven: 'Vaivén máx. (m/s)', tierra: 'Viento que aleja, máx. (kn)', vientoMin: 'Viento mín. (kn)', olaMin: 'Ola mín. (m)', periodoMin: 'Periodo mín. (s)' };
let C = null, vista = 'resumen', sucio = false;
const actN = k => C.actividades[k]?.n || k;
const barras = (L, f) => { const m = Math.max(1, ...L.map(q => q.n || 0)); return L.length ? L.map(q => `<div class="bar"><span>${esc(f(q.k))}</span>${q.n == null ? '<span></span><b></b>' : `<u data-w="${q.n / m * 100}"></u><b>${q.n}</b>`}</div>`).join('') : '<p class="nota">Aún no hay datos.</p>'; };
const V = {
  async resumen() {
    const r = await api('resumen'), pen = r.informes.find(q => q.k === 'pendiente')?.n || 0;
    return `<h1>Últimos 30 días</h1>${r.vacio ? '<p class="nota">Aún no ha llegado nada. Solo cuenta a quien enciende «Enviar uso anónimo» en la app, en Más.</p>' : ''}
    <div class="dos"><div class="caja"><h2>Veces que se abre cada actividad</h2>${barras(r.actividades, actN)}</div><div class="caja"><h2>Zonas</h2>${barras(r.zonas, k => ZN[k] || k)}</div><div class="caja"><h2>Pantallas y capas más usadas</h2>${barras(r.pantallas, k => PANT[k] || 'Capa: ' + (CAPAS[k.slice(5)] || k.slice(5)))}</div>
    <div class="caja"><h2>Salidas aportadas</h2><p>${r.resultadosTotal} en total${pen ? ` · <b class="ojo">${pen} avisos de usuarios por revisar</b>` : ''}</p>${r.resultados.map(q => `<p>${esc(actN(q.k))}: ${q.n} salidas, resultado medio ${nf(q.m)}</p>`).join('')}<p class="nota">La media aparece con 10 salidas o más de una actividad.</p></div></div>
    <p class="nota">Son recuentos sin personas detrás: no hay nombres, aparatos ni posiciones, así que no se puede saber cuánta gente distinta hay. Las marcas de los usuarios no llegan aquí.</p>`;
  },
  async datos() {
    const L = await api('estado'), t = { bien: 'Al día', ojo: 'Atención', mal: 'Caducado' };
    return `<h1>Estado de los datos</h1><div class="tab"><table><tr><th>Dato</th><th>Estado</th><th>Última fecha</th><th>Detalle</th></tr>${L.map(q => `<tr><td>${esc(q.n)}</td><td class="${q.e}">${t[q.e]}</td><td>${fec(q.f)}</td><td class="nota">${esc(q.det)}</td></tr>`).join('')}</table></div><p class="nota">En «Mareas», la fecha es hasta cuándo hay datos. Open-Meteo no sale aquí porque la app lo pide directamente.</p>`;
  },
  async acts() {
    return `<h1>Actividades y límites</h1><p class="nota">Una actividad apagada desaparece de la app. Los límites deciden los colores de «Hoy» y las horas que encajan. Son valores de partida nuestros: conviene que los revise alguien que practique cada deporte.</p>${Object.entries(C.actividades).map(([k, a]) => `<section class="caja"><div class="cab"><label class="chk"><input type="checkbox" data-p="actividades.${k}.on" ${a.on ? 'checked' : ''}> <b>${esc(a.n)}</b></label><label class="chk">Profundidad, de <input type="number" step="0.5" min="0" data-p="actividades.${k}.prof.0" value="${a.prof[0]}"> a <input type="number" step="0.5" min="0" data-p="actividades.${k}.prof.1" value="${a.prof[1]}"> m</label></div>
      <div class="tab"><table><tr><th>Límite</th>${C.niveles.map(n => `<th>${esc(n)}</th>`).join('')}</tr>${Object.keys(a.lim[0]).map(l => `<tr><td>${LIMN[l]}</td>${[0, 1, 2].map(i => `<td><input type="number" step="0.05" min="0" aria-label="${esc(a.n)}, ${LIMN[l]}, ${esc(C.niveles[i])}" data-p="actividades.${k}.lim.${i}.${l}" value="${a.lim[i][l]}"></td>`).join('')}</tr>`).join('')}</table></div></section>`).join('')}`;
  },
  async avisos() {
    return `<h1>Temporal y normas</h1><section class="caja"><h2>Aviso propio de temporal</h2><p class="nota">Salta cuando la previsión en mar abierto llega al viento <b>o</b> a la ola de cada fila. La app siempre aclara que no es oficial.</p><div class="tab"><table><tr><th>Nombre</th><th>Viento (kn)</th><th>Ola (m)</th></tr>${C.temporal.map((u, i) => `<tr><td><input data-p="temporal.${i}.0" value="${esc(u[0])}" class="an"></td><td><input type="number" data-p="temporal.${i}.1" value="${u[1]}"></td><td><input type="number" step="0.5" data-p="temporal.${i}.2" value="${u[2]}"></td></tr>`).join('')}</table></div></section>
    <section class="caja"><h2>PescaREC</h2><label>Especies que hay que declarar, separadas por comas<input data-l="pescarec.especies" value="${esc(C.pescarec.especies.join(', '))}"></label><label>Plazo en horas<input type="number" data-p="pescarec.horas" value="${C.pescarec.horas}"></label></section>
    <section class="caja"><h2>Días festivos del calendario de pesca submarina</h2><label>Mes-día, separados por comas<input data-l="festivos" value="${esc(C.festivos.join(', '))}"></label></section>
    <h2>Normas que ve la gente</h2>${C.normas.map((n, i) => `<section class="caja"><div class="dos"><label>Título<input data-p="normas.${i}.t" value="${esc(n.t)}"></label><label>Enlace oficial<input data-u="normas.${i}.u" value="${esc(n.u || '')}" placeholder="https://"></label><label>Revisado el<input type="date" data-u="normas.${i}.rev" value="${esc(n.rev || '')}"></label></div><label>Texto<textarea data-p="normas.${i}.x">${esc(n.x)}</textarea></label><div class="fila">${Object.keys(C.actividades).map(k => `<label class="chk"><input type="checkbox" data-act="${i}|${k}" ${n.act.includes(k) ? 'checked' : ''}> ${esc(actN(k))}</label>`).join('')}</div><div class="fila"><button data-quita="${i}">Quitar norma</button></div></section>`).join('')}<button id="mas">Añadir norma</button>`;
  },
  async informes() {
    const L = await api('informes');
    return `<h1>Avisos de usuarios</h1><p class="nota">Solo se ven en la app los que pongas visibles, durante 7 días y sin el sitio exacto.</p>${L.length ? `<div class="tab"><table><tr><th>Día</th><th>Zona</th><th>Actividad</th><th>Qué cuenta</th><th>Estado</th><th></th></tr>${L.map(q => `<tr><td>${esc(q.dia)}, ${esc(q.franja)}</td><td>${esc(ZN[q.zona] || q.zona)}</td><td>${esc(actN(q.act))}</td><td>${[q.vis && `se veía ${esc(q.vis)} m`, q.medusas && 'medusas', q.basura && 'redes o basura'].filter(Boolean).join(', ')}</td><td class="${q.estado === 'visible' ? 'bien' : q.estado === 'pendiente' ? 'ojo' : ''}">${q.estado}</td><td><button data-inf="${q.id}" data-e="${q.estado === 'visible' ? 'oculto' : 'visible'}">${q.estado === 'visible' ? 'Ocultar' : 'Mostrar'}</button>${q.estado === 'pendiente' ? ` <button data-inf="${q.id}" data-e="oculto">Descartar</button>` : ''}</td></tr>`).join('')}</table></div>` : '<p>No hay ninguno.</p>'}`;
  },
  async registro() { const L = await api('registro'); return `<h1>Registro del panel</h1><div class="tab"><table>${L.map(q => `<tr><td>${fec(q.t)}</td><td>${esc(q.que)}</td></tr>`).join('')}</table></div>`; }
};
async function ve(v) {
  if (sucio && !confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?')) return; if (sucio || !C) C = await api('config'); sucio = false; vista = v; await pinta();
}
async function pinta() {
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('on', b.dataset.v === vista));
  try { $('vista').innerHTML = await V[vista]() + (['acts', 'avisos'].includes(vista) ? '<div id="pie"><span class="nota" id="pieT"></span><button class="pri" id="guarda">Guardar cambios</button></div>' : ''); document.querySelectorAll('[data-w]').forEach(e => { e.style.width = e.dataset.w + '%'; }); marca(sucio); } catch (e) { dice(e.message); }
}
const marca = s => { sucio = s; if ($('pieT')) $('pieT').textContent = s ? 'Cambios sin guardar' : `Versión ${C.version}`; };
const pon = (ruta, v) => { const r = ruta.split('.'), u = r.pop(); let o = C; for (const k of r) o = o[k]; o[u] = v; marca(true); };
$('menu').onclick = e => { if (e.target.dataset.v) ve(e.target.dataset.v).catch(x => dice(x.message)); };
$('vista').addEventListener('input', e => {
  const t = e.target, d = t.dataset; if (d.p) pon(d.p, t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? null : +t.value) : t.value); if (d.u) pon(d.u, t.value.trim() || null); if (d.l) pon(d.l, t.value.split(',').map(x => x.trim()).filter(Boolean));
  if (d.act) { const [i, k] = d.act.split('|'), n = C.normas[i]; n.act = t.checked ? [...n.act, k] : n.act.filter(x => x !== k); marca(true); }
});
$('vista').onclick = async e => {
  const d = e.target.dataset; try {
    if (e.target.id === 'guarda') { const r = await api('config', C); C.version = r.version; marca(false); dice('Guardado. La app lo usa la próxima vez que se abra.'); }
    if (e.target.id === 'mas') { C.normas.push({ id: 'n' + Date.now().toString(36), act: ['sub', 'cana'], t: 'Norma nueva', x: '', u: null, rev: null }); await pinta(); marca(true); }
    if (d.quita && confirm(`¿Quitar «${C.normas[d.quita].t}»?`)) { C.normas.splice(d.quita, 1); await pinta(); marca(true); }
    if (d.inf) { await api('informe', { id: +d.inf, estado: d.e }); await pinta(); }
  } catch (x) { dice(x.message, 6000); }
};
$('fEntrar').onsubmit = async e => { e.preventDefault(); $('eMal').textContent = ''; try { await api('entrar', { clave: $('clave').value }); $('clave').value = ''; abre(); } catch (x) { $('eMal').textContent = x.message; } };
$('salir').onclick = async () => { if (sucio && !confirm('Hay cambios sin guardar. ¿Salir?')) return; try { await api('salir', {}); } catch (e) { } sucio = false; C = null; $('vista').innerHTML = ''; puerta(); };
addEventListener('beforeunload', e => { if (sucio) e.preventDefault(); });
async function abre() { try { C = await api('config'); $('puerta').hidden = true; $('dentro').hidden = false; await ve(vista); } catch (e) { puerta(); } }
abre();
