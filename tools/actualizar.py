#!/usr/bin/env python3
"""Marea Evolution · actualiza data/tides.json y data/meteosix.json con datos de MeteoGalicia.

Lo ejecuta GitHub cada día (.github/workflows/actualizar.yml). Solo usa la biblioteca estándar.
La clave de MeteoSIX se lee de la variable METEOSIX_KEY y nunca se escribe en ningún archivo ni mensaje.
Si una descarga falla o llega incompleta, se conservan los datos anteriores y se vuelve a intentar al final, sin prisas.
Si aun así no llega, el programa termina con error.

Uso: python tools/actualizar.py [carpeta data]
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "data"
KEY = "".join(os.environ.get("METEOSIX_KEY", "").split())
NOW = datetime.now(ZoneInfo("Europe/Madrid")).replace(tzinfo=None)  # las mareas y la app usan hora local
UA = {"User-Agent": "marea-evolution/0.5"}
DAYS = 21
POINTS = [(la, lo) for la in (42.00, 42.15, 42.30, 42.44) for lo in (-8.98, -8.84, -8.70)] + [(42.24, -8.80), (42.37, -8.80), (42.12, -8.87), (42.20, -9.00)]
ZONAS = {  # carpeta: (puertos de marea, puntos de previsión). Han de coincidir con AREAS en app.js
    DATA: ((3, 15, 13, 10), POINTS),
    DATA.parent / "zonas/arousa": ((4, 11), [(42.43, -9.08), (42.43, -8.95), (42.43, -8.84), (42.52, -9.08), (42.52, -8.95), (42.52, -8.84), (42.61, -9.08), (42.61, -8.95), (42.61, -8.84), (42.55, -8.9), (42.48, -8.93), (42.6, -8.86), (42.47, -9.1)]),
    DATA.parent / "zonas/muros": ((12, 7), [(42.7, -9.2), (42.7, -9.06), (42.7, -8.94), (42.78, -9.2), (42.78, -9.06), (42.78, -8.94), (42.86, -9.2), (42.86, -9.06), (42.86, -8.94), (42.76, -9.0), (42.74, -9.08), (42.79, -8.94), (42.78, -9.22)]),
    DATA.parent / "zonas/morte": ((7, 8), [(42.9, -9.32), (42.9, -9.2), (42.9, -9.08), (43.04, -9.32), (43.04, -9.2), (43.04, -9.08), (43.18, -9.32), (43.18, -9.2), (43.18, -9.08), (42.92, -9.18), (43.11, -9.2), (42.98, -9.32), (43.1, -9.32)]),
    DATA.parent / "zonas/laxe": ((9, 1), [(43.2, -9.12), (43.2, -8.92), (43.2, -8.66), (43.28, -9.12), (43.28, -8.92), (43.28, -8.66), (43.36, -9.12), (43.36, -8.92), (43.36, -8.66), (43.24, -8.98), (43.34, -8.8), (43.33, -8.62), (43.38, -9.1)]),
    DATA.parent / "zonas/coruna": ((1, 14, 16), [(43.36, -8.46), (43.36, -8.32), (43.36, -8.2), (43.47, -8.46), (43.47, -8.32), (43.47, -8.2), (43.58, -8.46), (43.58, -8.32), (43.58, -8.2), (43.38, -8.38), (43.41, -8.24), (43.46, -8.3), (43.5, -8.48)]),
    DATA.parent / "zonas/ortegal": ((14, 6), [(43.62, -8.12), (43.62, -7.88), (43.62, -7.62), (43.7, -8.12), (43.7, -7.88), (43.7, -7.62), (43.79, -8.12), (43.79, -7.88), (43.79, -7.62), (43.66, -8.08), (43.72, -7.85), (43.73, -7.62), (43.8, -8.05)]),
    DATA.parent / "zonas/marina": ((6,), [(43.55, -7.5), (43.55, -7.3), (43.55, -7.06), (43.64, -7.5), (43.64, -7.3), (43.64, -7.06), (43.72, -7.5), (43.72, -7.3), (43.72, -7.06), (43.58, -7.24), (43.55, -7.03), (43.7, -7.46), (43.68, -7.15)]),
}
NAMES = {"significative_wave_height": "hs", "mean_wave_direction": "hd", "relative_peak_period": "tp", "sea_water_temperature": "sst"}


def get_json(url, timeout, tries=2):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return json.loads(r.read())
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(3 + 5 * i)


@lru_cache(None)  # varias zonas comparten puerto
def port_tides(port):
    ev = {}
    a, b = ((NOW + timedelta(days=k)).strftime("%d/%m/%Y") for k in (-1, DAYS - 1))
    j = get_json(f"https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto={port}&dataIni={a}&dataFin={b}", 30)
    for block in j.get("mareas") or []:
        for m in block.get("listaMareas") or []:
            hh, mm = str(m["hora"]).split(":")[:2]
            t = f"{str(m['data'])[:10]}T{int(hh):02d}:{int(mm):02d}"
            ev[t] = [t, round(float(str(m["altura"]).replace(",", ".")), 2), 1 if str(m.get("idTipoMarea")) == "1" else 0]
    out = [ev[t] for t in sorted(ev)]
    if len(out) < 3 * DAYS:
        raise RuntimeError(f"puerto {port}: solo {len(out)} mareas")
    return out


def tides(ports):
    with ThreadPoolExecutor(len(ports)) as ex:
        return dict(zip(map(str, ports), ex.map(port_tides, ports)))


def meteosix(points):
    t0 = NOW.replace(minute=0, second=0, microsecond=0)
    t1 = t0 + timedelta(days=7, hours=-1)
    q = urllib.parse.urlencode({
        "coords": ";".join(f"{lo},{la}" for la, lo in points), "variables": ",".join(["wind", *NAMES]), "units": "kt_deg,,,,",
        "startTime": t0.isoformat(), "endTime": t1.isoformat(), "lang": "es", "format": "application/json", "API_KEY": KEY})
    j = get_json("https://servizos.meteogalicia.gal/apiv5/getNumericForecastInfo?" + q, 90)
    if "features" not in j:
        raise RuntimeError(str(j)[:300])
    pts = []
    for (la, lo), f in zip(points, j["features"]):
        series = {}
        for day in f.get("properties", {}).get("days") or []:
            for v in day.get("variables") or []:
                for x in v.get("values") or []:
                    row = series.setdefault(str(x["timeInstant"])[:16], {})
                    if v["name"] == "wind":
                        row["ws"], row["wd"] = x.get("moduleValue"), x.get("directionValue")
                    elif v["name"] in NAMES:
                        row[NAMES[v["name"]]] = x.get("value")
        ts = sorted(series)
        pts.append({"lat": la, "lon": lo, "t": ts, **{k: [series[t].get(k) for t in ts] for k in ("ws", "wd", "hs", "hd", "tp", "sst")}})
    hours = [sum(v is not None for v in p["ws"]) for p in pts]
    if len(pts) != len(points) or min(hours) < 24:
        raise RuntimeError(f"predicción incompleta: {len(pts)} puntos, mínimo {min(hours, default=0)} horas de viento")
    return {"built": NOW.isoformat(timespec="minutes"), "points": pts}


def update(folder, name, fn):
    try:
        data = fn()
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {e}"
        print(f"{folder.name}/{name}: ERROR, se conservan los datos anteriores ({msg.replace(KEY, '***') if KEY else msg})")
        return False
    tmp = folder / (name + ".tmp")
    tmp.write_text(json.dumps(data), encoding="utf-8")
    tmp.replace(folder / name)
    print(f"{folder.name}/{name}: actualizado")
    return True


def tasks():
    for folder, (ports, points) in ZONAS.items():
        yield folder, "tides.json", lambda ports=ports: tides(ports)
        if KEY:
            yield folder, "meteosix.json", lambda points=points: meteosix(points)


START = time.monotonic()
todo = list(tasks())
with ThreadPoolExecutor(3) as ex:  # tres descargas a la vez, para no cargar el servidor
    todo = [a for a, ok in zip(todo, list(ex.map(lambda a: update(*a), todo))) if not ok]
for pausa in (30, 60, 60):  # lo que ha fallado se repite de uno en uno; GitHub corta a los 15 minutos
    if not todo or time.monotonic() - START > 480:
        break
    print(f"Reintento de {len(todo)} descargas dentro de {pausa} s", flush=True)
    time.sleep(pausa)
    todo = [a for a in todo if time.monotonic() - START > 600 or not update(*a)]
if todo:
    print("Sin actualizar: " + ", ".join(f"{f.name}/{n}" for f, n, _ in todo))
if not KEY:
    print("meteosix.json: falta el secreto METEOSIX_KEY, se conservan los datos anteriores")
sys.exit(1 if todo or not KEY else 0)
