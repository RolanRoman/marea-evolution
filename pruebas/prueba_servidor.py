"""Prueba el servidor en una copia aislada. Uso: python prueba_servidor.py <puerto> <clave de prueba>"""
import http.client, json, sys, datetime as dt
P, K = int(sys.argv[1]), sys.argv[2]; mal = n = 0
def q(m, u, d=None, h=None, crudo=None):
    c = http.client.HTTPConnection('127.0.0.1', P, timeout=30); H = {'Host': f'localhost:{P}'}
    if m != 'GET': H.update({'Origin': f'http://localhost:{P}', 'Content-Type': 'application/json'})
    H.update(h or {}); c.request(m, u, crudo if crudo is not None else json.dumps(d) if d is not None else None, H); r = c.getresponse(); b = r.read(); return r.status, b, dict(r.getheaders())
def T(t, ok, x=''):
    global mal, n; n += 1; mal += not ok; print('✓' if ok else '✗ FALLA', t, x if not ok else '')
hoy = str(dt.date.today())
T('sirve la app', q('GET', '/')[0] == 200 and q('GET', '/motor.js')[0] == 200)
for u in ['/../servidor.py', '/..%2fservidor.py', '/%2e%2e/datos-locales/clave-panel.txt', '/panel/../datos-locales/clave-panel.txt', '/datos-locales/clave-panel.txt', '/C:/Windows/win.ini', '/..%5cservidor.py']: T('no deja salir de la carpeta ' + u, q('GET', u)[0] == 404, q('GET', u)[0])
T('otro anfitrión, fuera', q('GET', '/', h={'Host': 'malo.com'})[0] == 403)
T('otra web no puede escribir', q('POST', '/api/uso', [], {'Origin': 'https://malo.com'})[0] == 403)
for r in ['resumen', 'estado', 'config', 'informes', 'registro']: T('panel cerrado: ' + r, q('GET', '/panel/api/' + r)[0] == 401)
T('guardar sin entrar, no', q('POST', '/panel/api/config', {})[0] == 401)
a = json.loads(q('GET', '/api/avisos')[1]); T('avisos leídos', a['ok'] and isinstance(a['avisos'], list), a.get('err')); print('   avisos en Galicia:', len(a['avisos']))
U = lambda **k: {'zona': 'rias', 'act': 'sub', 'que': 'abre', 'n': 1, **k}
T('uso válido', q('POST', '/api/uso', [U(n=3), U(que='capa:vaiv'), U(que='pHoy'), U(zona='muros')])[0] == 200)
for t, d in [('zona inventada', [U(zona='x')]), ('texto', [U(que='<script>')]), ('n enorme', [U(n=9999)]), ('n texto', [U(n='1')]), ('n true', [U(n=True)]), ('no lista', {'a': 1}), ('lista rara', [1, 2])]: T('uso malo: ' + t, q('POST', '/api/uso', d)[0] == 400, q('POST', '/api/uso', d)[0])
I = {'zona': 'rias', 'act': 'sub', 'dia': hoy, 'franja': 'tarde', 'vis': '4-7', 'medusas': True, 'basura': False}
T('informe válido', q('POST', '/api/informe', {**I, 'lat': 42.1, 'nombre': 'x'})[0] == 200)
for t, d in [('visibilidad', {**I, 'vis': '99'}), ('fecha', {**I, 'dia': '2020-01-01'}), ('fecha rara', {**I, 'dia': 'x'}), ('vacío', {**I, 'vis': None, 'medusas': False}), ('sin campos', {})]: T('informe malo: ' + t, q('POST', '/api/informe', d)[0] == 400)
T('no se publica sin revisar', json.loads(q('GET', '/api/informes')[1]) == [])
T('resultado válido', q('POST', '/api/resultado', {'mes': '2026-12', 'zona': 'rias', 'act': 'sub', 'y': 3, 'x': {'viento': 5.1, 'ola': None}})[0] == 200)
T('resultado malo', q('POST', '/api/resultado', {'mes': '2026-12', 'zona': 'rias', 'act': 'sub', 'y': 3, 'x': {'lat': 42.123}})[0] == 400)
T('JSON roto', q('POST', '/api/uso', crudo='{{')[0] == 400); T('demasiado grande', q('POST', '/api/uso', crudo='[' + ' ' * 30000 + ']')[0] == 400)
T('clave mala', q('POST', '/panel/api/entrar', {'clave': 'no'})[0] == 401)
s, b, h = q('POST', '/panel/api/entrar', {'clave': K}); ck = h.get('Set-Cookie', ''); T('clave buena', s == 200 and 'HttpOnly' in ck and 'SameSite=Strict' in ck, s); G = {'Cookie': ck.split(';')[0]}
r = json.loads(q('GET', '/panel/api/resumen', h=G)[1]); T('resumen cuenta', r['abre'] == 4 and r['resultadosTotal'] == 1, r); T('oculta zonas con pocos usos', all(z['n'] is None for z in r['zonas']), r['zonas']); T('y resultados con pocas salidas', r['resultados'] == [])
L = json.loads(q('GET', '/panel/api/informes', h=G)[1]); T('el informe no guarda posición ni nombre', set(L[0]) == {'id', 'dia', 'franja', 'zona', 'act', 'vis', 'medusas', 'basura', 'estado'}, L[0])
q('POST', '/panel/api/informe', {'id': L[0]['id'], 'estado': 'visible'}, G); T('visible tras revisar', len(json.loads(q('GET', '/api/informes')[1])) == 1)
c = json.loads(q('GET', '/panel/api/config', h=G)[1]); import copy
def cam(f): d = copy.deepcopy(c); f(d); return q('POST', '/panel/api/config', d, G)[0]
T('config igual, se guarda', cam(lambda d: None) == 200)
for t, f in [('límite negativo', lambda d: d['actividades']['sub']['lim'][0].update(viento=-1)), ('límite vacío', lambda d: d['actividades']['sub']['lim'][0].update(viento=None)), ('experto menos que iniciación', lambda d: d['actividades']['sub']['lim'][2].update(viento=2)), ('enlace javascript', lambda d: d['normas'][0].update(u='javascript:alert(1)')), ('todo apagado', lambda d: [a.update(on=False) for a in d['actividades'].values()]), ('falta actividad', lambda d: d['actividades'].pop('surf')), ('temporal al revés', lambda d: d['temporal'].reverse()), ('festivo mal', lambda d: d['festivos'].append('31-12'))]: T('config mala: ' + t, cam(f) == 400, cam(f))
T('apagar una actividad', cam(lambda d: d['actividades']['surf'].update(on=False)) == 200 and json.loads(q('GET', '/config.json')[1])['actividades']['surf']['on'] is False); cam(lambda d: None)
E = json.loads(q('GET', '/panel/api/estado', h=G)[1]); T('estado de los datos', len(E) >= 18); print('   ', {e['n']: e['e'] for e in E})
q('POST', '/panel/api/salir', {}, G); T('al salir se cierra', q('GET', '/panel/api/resumen', h=G)[0] == 401)
for _ in range(9): s = q('POST', '/panel/api/entrar', {'clave': 'no'})[0]
T('frena a quien prueba claves', s == 429, s); print(f'\n{n - mal} de {n} correctas'); sys.exit(mal)
