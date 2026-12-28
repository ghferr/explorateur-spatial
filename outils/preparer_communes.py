"""Télécharge les communes (geo.api.gouv.fr, Licence Ouverte) et fabrique, dans site/textures/france/ :

- communes.json     : [nom, latitude, longitude, classe], de la plus peuplée à la moins peuplée ; classe : voir SEUILS ;
- departements.json : [code, nom, cases], cases en suites [j, premier i, dernier i] de la grille des photos fines (site/js/ign.js).

Usage : python outils/preparer_communes.py
"""
import json
import urllib.request

from preparer_textures import SITE
from telecharger_france import DOSSIER

API = "https://geo.api.gouv.fr/"
SOURCES = {"communes": "communes?fields=nom,code,codeDepartement,population,mairie,centre,bbox&format=json", "departements": "departements?fields=nom,code"}
SEUILS = (20000, 5000, 2000, 500)  # habitants : classes 0 à 3, puis 4
PAS_LON, PAS_LAT = 360 / 4096, .0625  # à garder égaux à ceux de site/js/ign.js


def lire(nom):
    f = DOSSIER / f"{nom}.json"
    if not f.exists():
        with urllib.request.urlopen(API + SOURCES[nom], timeout=120) as r:
            f.write_bytes(r.read())
    return json.loads(f.read_text(encoding="utf8"))


def suites(cases):
    s = []
    for j, i in sorted((j, i) for i, j in cases):
        if s and s[-1][0] == j and s[-1][2] == i - 1:
            s[-1][2] = i
        else:
            s.append([j, i, i])
    return s


if __name__ == "__main__":
    ecrire = lambda nom, x: (SITE / "textures" / "france" / f"{nom}.json").write_text(json.dumps(x, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    noms = {d["code"]: d["nom"] for d in lire("departements") if len(d["code"]) == 2}
    communes = sorted((c for c in lire("communes") if c.get("codeDepartement") in noms), key=lambda c: -(c.get("population") or 0))
    liste, cases = [], {d: set() for d in noms}
    for c in communes:
        lon, lat = (c.get("mairie") or c["centre"])["coordinates"]
        classe = next((k for k, s in enumerate(SEUILS) if (c.get("population") or 0) >= s), len(SEUILS))
        liste.append([c["nom"], round(lat, 3), round(lon, 3), classe])
        x, y = zip(*c["bbox"]["coordinates"][0])
        rang = lambda v, origine, pas: int((v + origine) / pas)
        cases[c["codeDepartement"]] |= {(i, j) for i in range(rang(min(x), 180, PAS_LON), rang(max(x), 180, PAS_LON) + 1) for j in range(rang(min(y), 90, PAS_LAT), rang(max(y), 90, PAS_LAT) + 1)}
    ecrire("communes", liste)
    ecrire("departements", [[d, noms[d], suites(cases[d])] for d in sorted(noms)])
    t = sorted(len(v) for v in cases.values())
    print(len(liste), "communes ;", [sum(c[3] == k for c in liste) for k in range(5)], "par classe ;", len(noms), "départements de", t[0], "à", t[-1], "cases, médiane", t[len(t) // 2])
