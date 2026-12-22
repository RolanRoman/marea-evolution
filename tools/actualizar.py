#!/usr/bin/env python3
"""Marea Evolution · actualiza data/tides.json y data/meteosix.json con datos de MeteoGalicia.

Lo ejecuta GitHub cada día (.github/workflows/actualizar.yml). Solo usa la biblioteca estándar.
La clave de MeteoSIX se lee de la variable METEOSIX_KEY y nunca se escribe en ningún archivo ni mensaje.
Si una descarga falla o llega incompleta, se conservan los datos anteriores y el programa termina con error.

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
from pathlib import Path
from zoneinfo import ZoneInfo

DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "data"
KEY = "".join(os.environ.get("METEOSIX_KEY", "").split())
NOW = datetime.now(ZoneInfo("Europe/Madrid")).replace(tzinfo=None)  # las mareas y la app usan hora local
UA = {"User-Agent": "marea-evolution/0.5"}
PORTS, DAYS = (3, 15, 13, 10), 21
POINTS = [(la, lo) for la in (42.00, 42.15, 42.30, 42.44) for lo in (-8.98, -8.84, -8.70)] + [(42.24, -8.80), (42.37, -8.80), (42.12, -8.87), (42.20, -9.00)]
NAMES = {"significative_wave_height": "hs", "mean_wave_direction": "hd", "relative_peak_period": "tp", "sea_water_temperature": "sst"}


def get_json(url, timeout, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return json.loads(r.read())
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(3 + 5 * i)


def port_tides(port):
    ev = {}
    for k in range(-1, DAYS):
        day = (NOW + timedelta(days=k)).strftime("%d/%m/%Y")
        j = get_json(f"https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto={port}&data={day}", 20)
        for block in j.get("mareas") or []:
            for m in block.get("listaMareas") or []:
                hh, mm = str(m["hora"]).split(":")[:2]
                t = f"{str(m['data'])[:10]}T{int(hh):02d}:{int(mm):02d}"
                ev[t] = [t, round(float(str(m["altura"]).replace(",", ".")), 2), 1 if str(m.get("idTipoMarea")) == "1" else 0]
    out = [ev[t] for t in sorted(ev)]
    if len(out) < 3 * DAYS:
        raise RuntimeError(f"puerto {port}: solo {len(out)} mareas")
    return out


def tides():
    with ThreadPoolExecutor(len(PORTS)) as ex:
        return dict(zip(map(str, PORTS), ex.map(port_tides, PORTS)))


def meteosix():
    t0 = NOW.replace(minute=0, second=0, microsecond=0)
    t1 = t0 + timedelta(days=7, hours=-1)
    q = urllib.parse.urlencode({
        "coords": ";".join(f"{lo},{la}" for la, lo in POINTS), "variables": ",".join(["wind", *NAMES]), "units": "kt_deg,,,,",
        "startTime": t0.isoformat(), "endTime": t1.isoformat(), "lang": "es", "format": "application/json", "API_KEY": KEY})
    j = get_json("https://servizos.meteogalicia.gal/apiv5/getNumericForecastInfo?" + q, 90)
    if "features" not in j:
        raise RuntimeError(str(j)[:300])
    pts = []
    for (la, lo), f in zip(POINTS, j["features"]):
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
    if len(pts) != len(POINTS) or min(hours) < 24:
        raise RuntimeError(f"predicción incompleta: {len(pts)} puntos, mínimo {min(hours, default=0)} horas de viento")
    return {"built": NOW.isoformat(timespec="minutes"), "points": pts}


def update(name, fn):
    try:
        data = fn()
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {e}"
        print(f"{name}: ERROR, se conservan los datos anteriores ({msg.replace(KEY, '***') if KEY else msg})")
        return False
    tmp = DATA / (name + ".tmp")
    tmp.write_text(json.dumps(data), encoding="utf-8")
    tmp.replace(DATA / name)
    print(f"{name}: actualizado")
    return True


ok = update("tides.json", tides)
if KEY:
    ok = update("meteosix.json", meteosix) and ok
else:
    print("meteosix.json: falta el secreto METEOSIX_KEY, se conservan los datos anteriores")
    ok = False
sys.exit(0 if ok else 1)
