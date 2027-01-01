"""Servidor local de pruebas de Marea Evolution (solo este ordenador).

  python servidor.py [puerto]      app en http://localhost:8010/  ·  panel en http://localhost:8010/panel/

Solo usa Python, sin instalar nada. Guarda en datos-locales/actividad.sqlite. NO es el servidor de producción:
para publicarlo hacen falta https, verificación en dos pasos, copias de seguridad y los textos legales.

Qué guarda de la gente: nada que la identifique. Ni nombre, ni IP, ni coordenadas, ni un número de dispositivo.
"""
import datetime as dt, hashlib, hmac, html, json, mimetypes, os, pathlib, re, secrets, sqlite3, sys, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RAIZ = pathlib.Path(__file__).resolve().parent
WEB, PANEL, PRUEBAS = RAIZ / 'web', RAIZ / 'panel', RAIZ / 'pruebas'
DATOS = pathlib.Path(os.environ.get('MAREA_DATOS') or RAIZ / 'datos-locales'); DATOS.mkdir(exist_ok=True)
CFG = pathlib.Path(os.environ.get('MAREA_CONFIG') or WEB / 'config.json')
MINIMO = 10  # no se enseñan datos de una zona con menos aportaciones que estas
ZONAS = {'rias', 'arousa', 'muros', 'morte', 'laxe', 'coruna', 'ortegal', 'marina'}
ACTS = {'sub', 'cana', 'snorkel', 'buceo', 'kayak', 'surf', 'vela'}
RASGOS = {'viento', 'ola', 'periodo', 'vaiven', 'ola48', 'agua', 'marea', 'sube', 'amp', 'corriente', 'presion', 'dpres', 'lluvia72', 'luz', 'luna', 'prof'}  # nada que sitúe a nadie
VIS = {'<2', '2-4', '4-7', '7-10', '>10'}
mimetypes.add_type('application/manifest+json', '.webmanifest'); mimetypes.add_type('image/webp', '.webp'); mimetypes.add_type('text/javascript', '.js')

# ---------------------------------------------------------------- base de datos
CERROJO = threading.Lock()
BD = sqlite3.connect(DATOS / 'actividad.sqlite', check_same_thread=False); BD.row_factory = sqlite3.Row
BD.executescript('''
create table if not exists uso(dia text, zona text, act text, que text, n integer, primary key(dia, zona, act, que));
create table if not exists informe(id integer primary key, dia text, franja text, zona text, act text, vis text, medusas integer, basura integer, estado text default 'pendiente');
create table if not exists resultado(id integer primary key, mes text, zona text, act text, y real, x text);
create table if not exists registro(t text, que text);
''')
def sql(q, *a):
    with CERROJO:
        c = BD.execute(q, a); r = [dict(x) for x in c.fetchall()]; BD.commit(); return r
def anota(q): sql('insert into registro values(?,?)', dt.datetime.now().isoformat(timespec='seconds'), q)

# ---------------------------------------------------------------- avisos oficiales (AEMET a través de MeteoAlarm)
COSTA = {'rias': ['ES849', 'ES850', 'ES215', 'ES217'], 'arousa': ['ES849', 'ES848', 'ES215', 'ES205'], 'muros': ['ES848', 'ES205'], 'morte': ['ES847', 'ES848', 'ES203'], 'laxe': ['ES847', 'ES846', 'ES203', 'ES202'], 'coruna': ['ES846', 'ES202'], 'ortegal': ['ES846', 'ES845', 'ES202', 'ES206'], 'marina': ['ES845', 'ES206']}
TODAS = {z for v in COSTA.values() for z in v}
FENOM = {'coastalevent': 'Mala mar en la costa', 'wind': 'Viento', 'rain': 'Lluvia', 'thunderstorm': 'Tormentas', 'fog': 'Niebla', 'snow-ice': 'Nieve o hielo', 'snow': 'Nieve', 'low-temperature': 'Frío', 'high-temperature': 'Calor', 'flooding': 'Inundaciones'}
NIVEL = {'Moderate': (1, 'amarillo'), 'Severe': (2, 'naranja'), 'Extreme': (3, 'rojo')}
AV = {'t': 0, 'd': None, 'err': None}; AVC = threading.Lock()
def lee_avisos(x):
    R, vistos = [], set()
    for e in re.findall(r'<entry>.*?</entry>', x, re.S):
        g = lambda k: html.unescape((re.search(rf'<cap:{k}>(.*?)</cap:{k}>', e, re.S) or [0, ''])[1].strip())
        z = re.search(r'<value>(ES\d+)</value>', e)
        if not z or z[1] not in TODAS or g('severity') not in NIVEL or g('status') not in ('Actual', ''): continue
        f = (re.match(r'\w+ ([\w-]+) warning', g('event')) or [0, ''])[1]
        k = (z[1], f, g('severity'), g('onset'), g('expires'))
        if k in vistos: continue
        vistos.add(k); n, c = NIVEL[g('severity')]
        R.append({'z': z[1], 'zona': g('areaDesc'), 'f': FENOM.get(f, f), 'costa': f == 'coastalevent', 'n': n, 'color': c, 'ini': g('onset'), 'fin': g('expires'), 'emitido': g('sent'), 'original': g('event')})
    return sorted(R, key=lambda a: (-a['n'], a['ini']))
def avisos():
    with AVC:
        if time.time() - AV['t'] > 240:  # las condiciones de MeteoAlarm piden menos de 5 min de retraso medio
            try:
                r = urllib.request.Request('https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-spain', headers={'User-Agent': 'app-nautica/0.1'})
                with urllib.request.urlopen(r, timeout=20) as q: x = q.read().decode('utf8')
                if '<feed' not in x: raise ValueError('respuesta inesperada')
                AV.update(t=time.time(), d=lee_avisos(x), err=None)
            except Exception as e:
                AV['err'] = type(e).__name__
                if time.time() - AV['t'] > 600: AV['d'] = None  # nunca enseñar avisos de hace más de 10 minutos
        return {'ok': AV['d'] is not None, 'leido': int(AV['t'] * 1000), 'avisos': AV['d'] or [], 'zonas': COSTA, 'err': AV['err']}

# ---------------------------------------------------------------- acceso al panel
CLAVE = DATOS / 'clave-panel.txt'
if not CLAVE.exists(): CLAVE.write_text(secrets.token_urlsafe(12), encoding='utf8')
SESION, INTENTOS = {}, []
def entra(c):
    a = time.time(); INTENTOS[:] = [t for t in INTENTOS if a - t < 300]
    if len(INTENTOS) >= 8: return None
    if hmac.compare_digest(hashlib.sha256(c.encode()).digest(), hashlib.sha256(CLAVE.read_text(encoding='utf8').strip().encode()).digest()):
        s = secrets.token_urlsafe(24); SESION[s] = a + 8 * 3600; anota('Entrada al panel'); return s
    INTENTOS.append(a); return None

# ---------------------------------------------------------------- comprobaciones
class Mal(Exception): pass
def exige(c, m):
    if not c: raise Mal(m)
def num(v, a, b): return isinstance(v, (int, float)) and not isinstance(v, bool) and a <= v <= b
def url(u): return u is None or (isinstance(u, str) and len(u) < 400 and re.match(r'https://[^\s"<>]+$', u))
CLAVES = {'viento': 80, 'racha': 100, 'ola': 15, 'corriente': 10, 'vaiven': 5, 'tierra': 60, 'vientoMin': 40, 'olaMin': 5, 'periodoMin': 25}
def valida(c):
    exige(isinstance(c, dict) and isinstance(c.get('actividades'), dict), 'Falta la lista de actividades')
    exige(set(c['actividades']) == ACTS, 'Las actividades no coinciden con las de la app')
    exige(any(a.get('on') for a in c['actividades'].values()), 'Deja al menos una actividad encendida')
    for k, a in c['actividades'].items():
        exige(isinstance(a.get('n'), str) and 0 < len(a['n']) <= 40 and isinstance(a.get('on'), bool) and isinstance(a.get('lim'), list) and len(a['lim']) == 3, f'Revisa la actividad {k}')
        exige(isinstance(a.get('prof'), list) and len(a['prof']) == 2 and num(a['prof'][0], 0, 200) and num(a['prof'][1], a['prof'][0], 300), f'{a["n"]}: revisa la profundidad')
        for l in a['lim']:
            exige('viento' in l and 'ola' in l, f'{a["n"]}: hacen falta límites de viento y de ola')
            for q, v in l.items(): exige(q in CLAVES and num(v, 0.01, CLAVES[q]), f'{a["n"]}: el límite «{q}» no es válido')
        for q in a['lim'][0]:
            v = [l.get(q) for l in a['lim']]; exige(None not in v and v == sorted(v), f'{a["n"]}: «{q}» debe subir o mantenerse de Iniciación a Experto')
    exige(isinstance(c.get('temporal'), list) and 1 <= len(c['temporal']) <= 4 and all(isinstance(u, list) and len(u) == 3 and isinstance(u[0], str) and num(u[1], 5, 120) and num(u[2], .5, 20) for u in c['temporal']), 'Revisa los umbrales de temporal')
    exige(all(a[1] < b[1] and a[2] < b[2] for a, b in zip(c['temporal'], c['temporal'][1:])), 'Los umbrales de temporal deben ir de menos a más')
    exige(isinstance(c.get('festivos'), list) and all(isinstance(f, str) and re.match(r'(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$', f) for f in c['festivos']), 'Los festivos van como MM-DD')
    exige(isinstance(c.get('normas'), list) and len(c['normas']) <= 60, 'Revisa las normas')
    for n in c['normas']: exige(isinstance(n.get('t'), str) and n['t'].strip() and isinstance(n.get('x'), str) and len(n['x']) < 1500 and url(n.get('u')) and isinstance(n.get('act'), list) and set(n['act']) <= ACTS and (n.get('rev') is None or re.match(r'\d{4}-\d\d-\d\d$', n['rev'])), f'Revisa la norma «{n.get("t", "")}»: el enlace debe empezar por https://')
    p = c.get('pescarec', {}); exige(isinstance(p.get('especies'), list) and all(isinstance(e, str) and len(e) < 40 for e in p['especies']) and num(p.get('horas'), 1, 240) and url(p.get('fuente')), 'Revisa PescaREC')
    exige(isinstance(c.get('niveles'), list) and len(c['niveles']) == 3, 'Faltan los niveles')
    return c
def escribe(p, t):
    q = p.with_suffix('.tmp'); q.write_text(t, encoding='utf8'); os.replace(q, p)

# ---------------------------------------------------------------- estado de los datos
def estado():
    R, hoy = [], dt.datetime.now()
    def dice(n, f, cada, det=''):
        h = None if f is None else (hoy - f).total_seconds() / 3600
        R.append({'n': n, 'f': f and f.isoformat(timespec='minutes'), 'h': h and round(h, 1), 'e': 'mal' if h is None or h > 3 * cada else 'ojo' if h > 1.5 * cada else 'bien', 'det': det})
    def lee(p):
        try: return json.loads(p.read_text(encoding='utf8'))
        except Exception: return None
    for z, d in [('rias', WEB / 'data')] + [(z, WEB / 'zonas' / z) for z in sorted(ZONAS - {'rias'})]:
        j = lee(d / 'meteosix.json'); f = None
        try: f = dt.datetime.fromisoformat(j['built'])
        except Exception: pass
        dice(f'MeteoGalicia · {z}', f, 24)
        j = lee(d / 'tides.json'); fin = None
        try: fin = min(dt.datetime.fromisoformat(v[-1][0]) for v in j.values() if v)
        except Exception: pass
        q = None if fin is None else (fin - hoy).total_seconds() / 86400
        R.append({'n': f'Mareas · {z}', 'f': fin and fin.isoformat(timespec='minutes'), 'h': None, 'e': 'mal' if q is None or q < 2 else 'ojo' if q < 7 else 'bien', 'det': 'sin datos' if q is None else f'quedan {max(0, q):.0f} días'})
    j = lee(WEB / 'agua.json'); dice('Satélite del agua (Copernicus)', j and dt.datetime.fromisoformat(j['hecho']), 24, ', '.join(f"{k}: {v['ult'][0] if v['ult'] else 'nunca'}" for k, v in (j or {}).get('Z', {}).items()))
    j = lee(WEB / 'lugares.json'); dice('Playas y accesos', j and dt.datetime.fromisoformat(j['hecho']), 24 * 180, f"calidad del agua de {j['agua']}" if j else '')
    a = avisos(); R.append({'n': 'Avisos oficiales (AEMET)', 'f': dt.datetime.fromtimestamp(a['leido'] / 1000).isoformat(timespec='minutes') if a['leido'] else None, 'h': None, 'e': 'bien' if a['ok'] and not a['err'] else 'mal', 'det': f"{len(a['avisos'])} avisos en Galicia" if a['ok'] else f"sin respuesta ({a['err']})"})
    return R
def resumen():
    c = sql('select count(*) n from uso')[0]['n']; d30 = str(dt.date.today() - dt.timedelta(30))
    V = lambda campo: [x for x in sql(f'select {campo} k, sum(n) n from uso where dia>=? and que=\'abre\' group by {campo} order by n desc', d30)]
    z = V('zona'); oc = [x for x in z if x['n'] < MINIMO]
    return {'abre': sum(x['n'] for x in z), 'actividades': V('act'), 'zonas': [x for x in z if x['n'] >= MINIMO] + ([{'k': f'otras ({len(oc)}), con menos de {MINIMO} usos', 'n': None}] if oc else []),
            'pantallas': sql("select que k, sum(n) n from uso where dia>=? and que<>'abre' group by que order by n desc limit 15", d30), 'dias': sql("select dia k, sum(n) n from uso where dia>=? and que='abre' group by dia order by dia", d30),
            'informes': sql('select estado k, count(*) n from informe group by estado'), 'resultados': sql('select act k, count(*) n, round(avg(y),2) m from resultado group by act having n>=?', MINIMO), 'resultadosTotal': sql('select count(*) n from resultado')[0]['n'], 'vacio': c == 0}

class S(BaseHTTPRequestHandler):
    server_version = 'Marea'; sys_version = ''
    def log_message(s, *a): pass
    def manda(s, c, b, t='application/json; charset=utf-8', h=()):
        if not isinstance(b, bytes): b = json.dumps(b, ensure_ascii=False).encode()
        s.send_response(c); s.send_header('Content-Type', t); s.send_header('Content-Length', str(len(b))); s.send_header('X-Content-Type-Options', 'nosniff'); s.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        if not any(k == 'Cache-Control' for k, _ in h): s.send_header('Cache-Control', 'no-store' if t.startswith('application/json') else 'no-cache')
        for k, v in h: s.send_header(k, v)
        s.end_headers()
        if s.command != 'HEAD': s.wfile.write(b)
    def dentro(s):
        m = re.search(r'(?:^|; )panel=([\w-]+)', s.headers.get('Cookie', '')); return bool(m and SESION.get(m[1], 0) > time.time())
    def anfitrion(s):  # solo este ordenador: corta páginas ajenas que intenten hablar con el servidor
        h = s.headers.get('Host', ''); return re.match(r'(localhost|127\.0\.0\.1)(:\d+)?$', h) is not None
    def origen(s):
        o = s.headers.get('Origin'); return o == f"http://{s.headers.get('Host')}"
    def cuerpo(s, tope=20000):
        n = int(s.headers.get('Content-Length') or 0); exige(0 < n <= tope, 'Tamaño no admitido'); exige('json' in s.headers.get('Content-Type', ''), 'Se esperaba JSON')
        try: return json.loads(s.rfile.read(n))
        except ValueError: raise Mal('JSON incorrecto')
    def do_HEAD(s): s.do_GET()
    def do_GET(s):
        if not s.anfitrion(): return s.manda(403, {'error': 'Solo en este ordenador'})
        p = s.path.split('?')[0]
        try:
            if p == '/api/avisos': return s.manda(200, avisos())
            if p == '/api/estado': return s.manda(200, {'ok': True})
            if p == '/api/informes':  # públicos: solo lo revisado, por zona y de los últimos 7 días
                return s.manda(200, sql("select dia, franja, zona, vis, medusas, basura from informe where estado='visible' and dia>=? order by dia desc limit 200", str(dt.date.today() - dt.timedelta(7))))
            if p.startswith('/panel/api/'):
                if not s.dentro(): return s.manda(401, {'error': 'Entra en el panel'})
                q = p[11:]
                if q == 'resumen': return s.manda(200, resumen())
                if q == 'estado': return s.manda(200, estado())
                if q == 'config': return s.manda(200, json.loads(CFG.read_text(encoding='utf8')))
                if q == 'informes': return s.manda(200, sql('select * from informe order by id desc limit 300'))
                if q == 'registro': return s.manda(200, sql('select * from registro order by rowid desc limit 200'))
                return s.manda(404, {'error': 'No existe'})
            if p == '/config.json': return s.manda(200, CFG.read_bytes())
            base, r = (PANEL, p[7:]) if p.startswith('/panel/') else (PRUEBAS, p[9:]) if p.startswith('/pruebas/') else (WEB, p[1:])
            if p in ('/panel', '/pruebas'): return s.manda(302, b'', 'text/plain', [('Location', p + '/')])
            f = (base / (urllib.request.unquote(r) or 'index.html')).resolve()
            if not f.is_relative_to(base) or not f.is_file(): return s.manda(404, b'No existe', 'text/plain; charset=utf-8')
            t = mimetypes.guess_type(f.name)[0] or 'application/octet-stream'
            if t.startswith('text/') or t.endswith(('javascript', 'json')): t += '; charset=utf-8'
            h = [('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")] if base is PANEL else []
            s.manda(200, f.read_bytes(), t, h + [('Cache-Control', 'no-cache')])
        except (ConnectionError, TimeoutError): pass
    def do_PUT(s): s.do_POST()
    def do_POST(s):
        if not s.anfitrion() or not s.origen(): return s.manda(403, {'error': 'Origen no permitido'})
        p = s.path.split('?')[0]
        try:
            j = s.cuerpo(200000 if p == '/panel/api/config' else 20000)
            if p == '/api/uso':
                exige(isinstance(j, list) and len(j) <= 60, 'Formato'); hoy = str(dt.date.today())
                for q in j:
                    exige(isinstance(q, dict) and q.get('zona') in ZONAS and q.get('act') in ACTS and isinstance(q.get('que'), str) and re.match(r'(abre|p[A-Z][a-z]{2,12}|capa:[A-Za-z]{2,12})$', q['que']) and type(q.get('n')) is int and 0 < q['n'] <= 200, 'Dato de uso no válido')
                for q in j: sql('insert into uso values(?,?,?,?,?) on conflict do update set n=n+excluded.n', hoy, q['zona'], q['act'], q['que'], q['n'])
                return s.manda(200, {'ok': True})
            if p == '/api/informe':
                exige(j.get('zona') in ZONAS and j.get('act') in ACTS and (j.get('vis') is None or j['vis'] in VIS) and j.get('franja') in ('mañana', 'mediodía', 'tarde'), 'Informe no válido')
                d = dt.date.fromisoformat(str(j.get('dia'))); exige(dt.timedelta(-1) <= dt.date.today() - d <= dt.timedelta(7), 'Solo de la última semana'); exige(j.get('vis') or j.get('medusas') or j.get('basura'), 'Está vacío')
                sql('insert into informe(dia,franja,zona,act,vis,medusas,basura) values(?,?,?,?,?,?,?)', str(d), j['franja'], j['zona'], j['act'], j.get('vis'), int(j.get('medusas') is True), int(j.get('basura') is True)); return s.manda(200, {'ok': True})
            if p == '/api/resultado':
                x = j.get('x'); exige(j.get('zona') in ZONAS and j.get('act') in ACTS and re.match(r'20\d\d-(0[1-9]|1[0-2])$', str(j.get('mes'))) and num(j.get('y'), 0, 999) and isinstance(x, dict) and all(k in RASGOS and (v is None or num(v, -1000, 2000)) for k, v in x.items()), 'Resultado no válido')
                sql('insert into resultado(mes,zona,act,y,x) values(?,?,?,?,?)', j['mes'], j['zona'], j['act'], j['y'], json.dumps(x)); return s.manda(200, {'ok': True})
            if p == '/panel/api/entrar':
                k = entra(str(j.get('clave', ''))[:200]);
                if not k: return s.manda(429 if len(INTENTOS) >= 8 else 401, {'error': 'Demasiados intentos. Espera 5 minutos.' if len(INTENTOS) >= 8 else 'Clave incorrecta'})
                return s.manda(200, {'ok': True}, h=[('Set-Cookie', f'panel={k}; HttpOnly; SameSite=Strict; Path=/panel; Max-Age=28800')])
            if p.startswith('/panel/api/'):
                if not s.dentro(): return s.manda(401, {'error': 'Entra en el panel'})
                if p == '/panel/api/config':
                    valida(j); viejo = CFG.read_text(encoding='utf8'); (DATOS / 'config-anteriores').mkdir(exist_ok=True)
                    (DATOS / 'config-anteriores' / f'{dt.datetime.now():%Y%m%d-%H%M%S-%f}.json').write_text(viejo, encoding='utf8')
                    a = json.loads(viejo); cam = [k for k in j if j[k] != a.get(k)]; j['version'] = int(a.get('version', 0)) + 1
                    escribe(CFG, json.dumps(j, ensure_ascii=False, indent=1)); anota('Configuración cambiada: ' + (', '.join(cam) or 'sin cambios')); return s.manda(200, {'ok': True, 'version': j['version']})
                if p == '/panel/api/informe':
                    exige(type(j.get('id')) is int and j.get('estado') in ('visible', 'oculto', 'pendiente'), 'Petición no válida'); sql('update informe set estado=? where id=?', j['estado'], j['id']); anota(f"Aviso {j['id']}: {j['estado']}"); return s.manda(200, {'ok': True})
                if p == '/panel/api/salir': SESION.clear(); return s.manda(200, {'ok': True})
            s.manda(404, {'error': 'No existe'})
        except Mal as e: s.manda(400, {'error': str(e)})
        except (ValueError, TypeError, AttributeError, KeyError, IndexError): s.manda(400, {'error': 'Datos no válidos'})
        except (ConnectionError, TimeoutError): pass

if __name__ == '__main__':
    P = int(sys.argv[1]) if len(sys.argv) > 1 else 8010
    srv = ThreadingHTTPServer(('127.0.0.1', P), S)
    print(f'App:   http://localhost:{P}/\nPanel: http://localhost:{P}/panel/\nLa clave del panel está en {CLAVE}\nCierra esta ventana para parar.', flush=True)
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
