"""Playas, rampas, puertos deportivos y sitios de surf (OpenStreetMap, ODbL) y calidad del agua de baño (Agencia Europea de Medio Ambiente, CC BY).
Uso: python lugares.py osm.json banos.json   (sin archivos, los descarga). Escribe web/lugares.json"""
import json, math, pathlib, sys, urllib.request, urllib.parse, datetime
B = pathlib.Path(__file__).parent.parent / 'web'
CAJA = '41.8,-9.4,43.8,-6.95'
def baja(u, d=None):
    r = urllib.request.Request(u, d, {'User-Agent': 'app-nautica/0.1'}); return json.load(urllib.request.urlopen(r, timeout=90))
def osm():
    q = f'[out:json][timeout:60];(nwr[leisure=slipway]({CAJA});nwr[leisure=marina]({CAJA});nwr[natural=beach]({CAJA});nwr[sport~"surf"]({CAJA}););out tags center;'
    return baja('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode())
def banos():
    return baja('https://ows.emodnet-humanactivities.eu/wfs?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&typeName=emodnet:bathingwaters&outputFormat=application/json&srsName=EPSG:4326&bbox=-9.6,41.8,-6.95,43.9,EPSG:4326')
class Zona:
    def __init__(s, d):
        m = s.m = json.loads((d / 'meta.json').read_text(encoding='utf8')); import array
        s.e = array.array('h'); s.e.frombytes((d / 'dem.bin').read_bytes()); assert len(s.e) == m['w'] * m['h']
    def mar(s, la, lo, r):
        """¿hay mar a menos de r metros? None si queda fuera del mapa"""
        m = s.m; X = 6378137 * math.radians(lo); Y = 6378137 * math.log(math.tan(math.pi / 4 + math.radians(la) / 2))
        x = int((X - m['xW']) / (m['xE'] - m['xW']) * m['w']); y = int((m['yN'] - Y) / (m['yN'] - m['yS']) * m['h'])
        if not (0 <= x < m['w'] and 0 <= y < m['h']): return None
        n = math.ceil(r / m['res'] / math.cos(math.radians(la)))
        return any(s.e[j * m['w'] + i] < 0 for j in range(max(0, y - n), min(m['h'], y + n + 1)) for i in range(max(0, x - n), min(m['w'], x + n + 1)))
def dist(a, b, c, d): return math.hypot((a - c) * 111195, (b - d) * 111195 * math.cos(math.radians(a)))
CAL = {'1': 'Excelente', '2': 'Buena', '3': 'Suficiente', '4': 'Insuficiente', '0': 'Sin clasificar'}
def main(a):
    o = json.load(open(a[0], encoding='utf8')) if a else osm(); b = json.load(open(a[1], encoding='utf8')) if len(a) > 1 else banos()
    Z = [Zona(B / 'data')] + [Zona(d) for d in sorted((B / 'zonas').iterdir()) if (d / 'dem.bin').exists()]
    P, fuera = [], 0
    for e in o['elements']:
        t = e['tags']; c = e.get('center', e); la, lo = c['lat'], c['lon']
        k = 'rampa' if t.get('leisure') == 'slipway' else 'puerto' if t.get('leisure') == 'marina' else 'surf' if 'surf' in t.get('sport', '') else 'playa' if t.get('natural') == 'beach' else None
        if not k: continue
        if k == 'surf' and (t.get('shop') or t.get('office') or t.get('amenity')): continue
        if not any(z.mar(la, lo, 350 if k != 'puerto' else 600) for z in Z): fuera += 1; continue
        q = {'k': k, 'n': (t.get('name:gl') or t.get('name') or '')[:80], 'la': round(la, 5), 'lo': round(lo, 5)}
        if t.get('surface'): q['s'] = t['surface'][:30]
        if t.get('access') in ('private', 'no', 'customers'): q['priv'] = 1
        P.append(q)
    ult = max(x['properties']['year'] for x in b['features']); n = 0
    A = [x['properties'] for x in b['features'] if x['properties']['year'] == ult]
    playas = [p for p in P if p['k'] == 'playa']
    for w in A:
        la, lo = float(w['lat']), float(w['lon']); d, p = min(((dist(la, lo, q['la'], q['lo']), i) for i, q in enumerate(playas)), default=(9e9, 0))
        if d > 500: continue
        q = playas[p]; s = w['status'][0]
        if 'c' not in q or (s != '0' and (q['c'] == '0' or s > q['c'])): q['c'] = s  # con varios puntos en la playa manda el peor
        n += 1
    for p in playas:
        if 'c' in p: p['c'] = CAL[p['c']]
    # playas repetidas (misma, dibujada dos veces)
    S = []
    for p in sorted(P, key=lambda q: ('c' not in q, not q['n'])):
        if p['n'] and any(q['k'] == p['k'] and q['n'] == p['n'] and dist(q['la'], q['lo'], p['la'], p['lo']) < 300 for q in S): continue
        S.append(p)
    S.sort(key=lambda q: (q['la'], q['lo']))
    (B / 'lugares.json').write_text(json.dumps({'hecho': datetime.date.today().isoformat(), 'agua': int(ult), 'fuentes': ['© colaboradores de OpenStreetMap (ODbL)', 'Calidad del agua de baño: Agencia Europea de Medio Ambiente, vía EMODnet (CC BY 4.0)'], 'L': S}, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    import collections; print('guardados', len(S), collections.Counter(p['k'] for p in S), '| lejos del mar', fuera, '| puntos de baño', len(A), 'asignados', n, '| playas con calidad', collections.Counter(p.get('c') for p in S if p['k'] == 'playa'))
main(sys.argv[1:])
