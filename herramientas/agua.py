"""Turbidez del agua vista por satélite (Copernicus Marine, Sentinel-2, 100 m). Guarda web/agua.json.
Uso: python agua.py [segundos]   Consulta solo los días que faltan; se puede repetir hasta completar el año.
Atribución obligatoria: «Generated using E.U. Copernicus Marine Service Information; https://doi.org/10.48670/moi-00109»"""
import concurrent.futures as cf, datetime as dt, json, math, pathlib, sys, time, urllib.parse, urllib.request
S = pathlib.Path(__file__).parent.parent / 'web' / 'agua.json'; T = pathlib.Path(__file__).parent.parent / 'datos-locales' / 'agua-dias.json'
LAY = 'OCEANCOLOUR_IBI_BGC_HR_L3_NRT_009_204/cmems_obs_oc_ibi_bgc_tur-spm-chl_nrt_l3-hr-mosaic_P1D-m_202107/TUR'
P = {'rias': ('Este de Cíes', 42.21, -8.88), 'arousa': ('Boca de Arousa', 42.48, -8.93), 'muros': ('Boca de Muros', 42.75, -9.05), 'morte': ('Ría de Corcubión', 42.92, -9.18), 'laxe': ('Ría de Corme y Laxe', 43.24, -8.98), 'coruna': ('Golfo Ártabro', 43.41, -8.30), 'ortegal': ('Boca de la ría de Viveiro', 43.74, -7.60), 'marina': ('Frente a Foz', 43.60, -7.24)}
def valor(la, lo, d, z=9):
    n = 2 ** z; X = (lo + 180) / 360 * n * 2; Y = (90 - la) / 180 * n
    q = dict(SERVICE='WMTS', REQUEST='GetFeatureInfo', VERSION='1.0.0', LAYER=LAY, TILEMATRIXSET='EPSG:4326', TILEMATRIX=z, TILEROW=int(Y), TILECOL=int(X), I=int((X % 1) * 256), J=int((Y % 1) * 256), INFOFORMAT='application/json', time=f'{d}T00:00:00Z')
    with urllib.request.urlopen('https://wmts.marine.copernicus.eu/teroWmts?' + urllib.parse.urlencode(q), timeout=30) as r: v = json.load(r)['features'][0]['properties'].get('value')
    return round(v, 3) if isinstance(v, (int, float)) and v == v and v > 0 else None
def main(tope=50):
    t0 = time.time(); D = json.loads(T.read_text()) if T.exists() else {}; hoy = dt.date.today(); cola = []
    for k in P:
        v = D.setdefault(k, {})
        for i in range(1, 366):
            d = str(hoy - dt.timedelta(i))
            if d not in v or (v[d] is None and i <= 8): cola.append((i, k, d))  # los últimos días pueden llegar con retraso
    cola.sort(); hechos = fallos = 0
    def uno(q):
        if time.time() - t0 > tope: return None
        try: return q, valor(P[q[1]][1], P[q[1]][2], q[2])
        except Exception: return q, 'ERR'
    with cf.ThreadPoolExecutor(4) as ex:
        for r in ex.map(uno, cola):
            if not r: continue
            if r[1] == 'ERR': fallos += 1
            else: D[r[0][1]][r[0][2]] = r[1]; hechos += 1
    T.parent.mkdir(exist_ok=True); T.write_text(json.dumps(D)); R = {}
    for k, v in D.items():
        o = sorted((d, x) for d, x in v.items() if x is not None and d >= str(hoy - dt.timedelta(365))); s = sorted(x for _, x in o)
        R[k] = {'n': P[k][0], 'la': P[k][1], 'lo': P[k][2], 'dias': len(v), 'datos': len(o), 'ult': o[-1] if o else None, 'terc': [s[len(s) // 3], s[2 * len(s) // 3]] if len(s) >= 30 else None}
    S.write_text(json.dumps({'hecho': dt.datetime.now().isoformat(timespec='minutes'), 'Z': R}, ensure_ascii=False, indent=1), encoding='utf8')
    print('pendientes', len(cola) - hechos, 'hechos', hechos, 'fallos', fallos, {k: (q['dias'], q['datos'], q['ult'] and q['ult'][0], q['terc']) for k, q in R.items()})
if __name__ == '__main__': main(int(sys.argv[1]) if len(sys.argv) > 1 else 50)
