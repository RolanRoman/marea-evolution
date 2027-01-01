"""Crea web/config.json con los valores de partida. No pisa uno existente salvo con --forzar."""
import json, pathlib, sys
S = pathlib.Path(__file__).parent.parent / 'web' / 'config.json'
def L(**k): return [{a: v[i] for a, v in k.items()} for i in range(3)]  # iniciación, medio, experto
C = {
 "version": 1, "revisado": "2027-01-01",
 "niveles": ["Iniciación", "Medio", "Experto"],
 "actividades": {
  "sub":     {"n": "Pesca submarina", "on": True, "pesca": True, "frase": "Vaivén en el fondo, marea y zonas cerradas", "prof": [2, 25], "uso": None,
              "lim": L(viento=[10, 14, 18], racha=[16, 21, 26], ola=[0.8, 1.3, 1.8], corriente=[0.6, 1, 1.5], vaiven=[0.25, 0.45, 0.7])},
  "cana":    {"n": "Pesca deportiva", "on": True, "pesca": True, "frase": "Marea, viento, ola y veriles", "prof": [2, 60], "uso": None,
              "lim": L(viento=[12, 17, 22], racha=[18, 25, 30], ola=[1, 1.5, 2], corriente=[1, 1.5, 2])},
  "snorkel": {"n": "Snorkel", "on": True, "pesca": False, "frase": "Calas tranquilas, temperatura y calidad del agua", "prof": [1, 8], "uso": 3,
              "lim": L(viento=[8, 12, 15], racha=[13, 18, 22], ola=[0.3, 0.5, 0.8], corriente=[0.4, 0.7, 1], vaiven=[0.3, 0.5, 0.75], tierra=[5, 8, 11])},
  "buceo":   {"n": "Buceo con botella", "on": True, "pesca": False, "frase": "Vaivén abajo, corriente y pecios", "prof": [6, 40], "uso": None,
              "lim": L(viento=[10, 15, 19], racha=[16, 22, 27], ola=[0.8, 1.3, 1.8], corriente=[0.5, 0.9, 1.3], vaiven=[0.2, 0.35, 0.55])},
  "kayak":   {"n": "Kayak y paddle surf", "on": True, "pesca": False, "frase": "Viento, rachas y si te aleja de la costa", "prof": [0.5, 200], "uso": None,
              "lim": L(viento=[7, 11, 15], racha=[11, 16, 21], ola=[0.3, 0.7, 1.2], corriente=[0.6, 1, 1.6], tierra=[4, 7, 10])},
  "surf":    {"n": "Surf y bodyboard", "on": True, "pesca": False, "frase": "Altura, periodo y dirección de la ola", "prof": [0.5, 6], "uso": None,
              "lim": L(viento=[10, 15, 20], racha=[16, 22, 28], ola=[1, 1.8, 3], olaMin=[0.3, 0.6, 1], periodoMin=[6, 8, 9])},
  "vela":    {"n": "Vela y windsurf", "on": True, "pesca": False, "frase": "Viento, rachas y mar", "prof": [3, 200], "uso": None,
              "lim": L(viento=[13, 20, 27], racha=[18, 26, 34], ola=[0.8, 1.5, 2.5], corriente=[1, 1.6, 2.2], vientoMin=[5, 7, 9], tierra=[9, 15, 22])},
 },
 "temporal": [["Mar y viento fuertes", 22, 3], ["Temporal", 34, 5], ["Temporal muy fuerte", 48, 8]],
 "festivos": ["01-01", "01-06", "05-01", "05-17", "07-25", "08-15", "10-12", "11-01", "12-06", "12-08", "12-25"],
 "pescarec": {"especies": ["Lubina", "Abadejo", "Bacalao", "Lenguado", "Lampuga"], "horas": 24, "fuente": "https://www.boe.es/buscar/act.php?id=BOE-A-2026-6401"},
 "normas": [
  {"id": "pescarec", "act": ["sub", "cana"], "t": "Declarar capturas en PescaREC", "x": "Lubina, abadejo, bacalao, lenguado y lampuga se declaran en la app oficial PescaREC dentro de las 24 horas siguientes a terminar, también si se devuelven al mar. Esta app no lo hace por ti.", "u": "https://www.boe.es/buscar/act.php?id=BOE-A-2026-6401", "rev": "2026-12-27"},
  {"id": "tallas", "act": ["sub", "cana"], "t": "Tallas mínimas y vedas", "x": "Cambian durante el año y la Xunta está actualizando la norma de pesca de recreo. Mira la lista oficial antes de salir.", "u": "https://www.pescadegalicia.gal/gl/tallas-minimas", "rev": "2026-12-27"},
  {"id": "parque", "act": ["snorkel", "buceo", "kayak", "vela"], "t": "Parque Nacional de las Illas Atlánticas", "x": "En Cíes, Ons, Sálvora y Cortegada, navegar, fondear o bucear puede necesitar autorización. Consúltalo con el parque antes de ir.", "u": "https://www.parquenacionalillasatlanticas.com", "rev": None},
  {"id": "playas", "act": ["surf", "kayak", "snorkel", "vela"], "t": "Zonas de baño", "x": "En verano, las playas balizadas separan bañistas y embarcaciones, y cada ayuntamiento puede tener sus normas. Respeta la señalización y las banderas.", "u": None, "rev": None},
 ],
 "satelite": {"dias_max": 10},
}
if __name__ == '__main__':
    if S.exists() and '--forzar' not in sys.argv: sys.exit('Ya existe. Usa --forzar para volver a los valores de partida.')
    S.write_text(json.dumps(C, ensure_ascii=False, indent=1), encoding='utf8'); print('Creado', S)
