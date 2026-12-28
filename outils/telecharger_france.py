"""Télécharge les sources de la France détaillée dans ~/.builds/ExplorateurSpatial/sources/france (reprise possible).

Usage : python outils/telecharger_france.py
- photos : IGN, ORTHOIMAGERY.ORTHOPHOTOS, niveau 11 (environ 55 m par point), Géoplateforme ;
- relief : Terrain Tiles (Amazon), niveau 8 ;
- rivières : Natural Earth, domaine public.
"""
import math
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DOSSIER = Path.home() / ".builds" / "ExplorateurSpatial" / "sources" / "france"
OUEST, SUD, EST, NORD = -5.2, 41.3, 9.65, 51.15
ZONE_FRANCE = (OUEST, SUD, EST, NORD)
PHOTOS = ("https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS"
          "&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}")
RELIEF = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
RIVIERES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/{n}.geojson"


def tuile(lat, lon, z):
    n = 2 ** z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def plage(z):
    (x0, y0), (x1, y1) = tuile(NORD, OUEST, z), tuile(SUD, EST, z)
    return [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]


def prendre(tache):
    url, sortie = tache
    if sortie.exists():
        return None
    for essai in range(4):
        try:
            demande = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            contenu = urllib.request.urlopen(demande, timeout=30).read()
            provisoire = sortie.with_suffix(".tmp")
            provisoire.write_bytes(contenu)
            provisoire.replace(sortie)
            return None
        except Exception as e:  # réseau : on réessaie, puis on signale
            erreur = f"{sortie.name} : {e}"
            time.sleep(1 + 2 * essai)
    return erreur


if __name__ == "__main__":
    taches = [(RIVIERES.format(n=n), DOSSIER / f"{n}.geojson") for n in ("ne_10m_rivers_europe", "ne_10m_rivers_lake_centerlines")]
    for nom, url, z, ext in (("relief", RELIEF, 8, "png"), ("photos", PHOTOS, 11, "jpg")):
        (DOSSIER / nom).mkdir(parents=True, exist_ok=True)
        taches += [(url.format(z=z, x=x, y=y), DOSSIER / nom / f"{x}_{y}.{ext}") for x, y in plage(z)]
    with ThreadPoolExecutor(12) as ouvriers:
        rates = []
        for i, r in enumerate(ouvriers.map(prendre, taches), 1):
            if r:
                rates.append(r)
            if i % 1000 == 0:
                print(i, "/", len(taches), "ratés", len(rates), flush=True)
    print("terminé", len(taches), "ratés", len(rates), rates[:5])
    sys.exit(bool(rates))
