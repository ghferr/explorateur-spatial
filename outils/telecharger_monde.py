"""Télécharge les sources du monde entier dans ~/.builds/ExplorateurSpatial/sources/monde (reprise possible).

Usage : python outils/telecharger_monde.py
- photos : NASA, Blue Marble Next Generation, 500 m par point, par le service GIBS (tuiles de 2,25 degrés) ;
- villes : NASA / USGS, Landsat WELD, environ 122 m par point (tuiles de 0,5625 degré) autour des grandes villes ;
- relief : Terrain Tiles (Amazon), niveau 6 ;
- pays et villes : Natural Earth, domaine public.
"""
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from telecharger_france import RELIEF, RIVIERES, ZONE_FRANCE, prendre

SITE = Path(__file__).resolve().parent.parent / "site"
DOSSIER = Path.home() / ".builds" / "ExplorateurSpatial" / "sources" / "monde"
GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/"
PHOTOS = GIBS + "BlueMarble_NextGeneration/default/500m/7/{y}/{x}.jpeg"
LANDSAT = GIBS + "Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-12-01/31.25m/9/{y}/{x}.jpeg"
LISTES = ("ne_10m_populated_places", "ne_50m_admin_0_countries")
RAYON = (.55, .4)  # degrés détaillés autour d'une ville, en longitude (à l'équateur) et latitude


def terres():
    """Vrai là où il y a de la terre, d'après la carte des océans déjà préparée."""
    return np.asarray(Image.open(SITE / "textures" / "4k" / "terre_annexe.jpg"))[..., 1] < 110


def touche(carte, ouest, nord, dlon, dlat):
    h, l = carte.shape
    b = carte[max(0, int((90 - nord) / 180 * h)):int(math.ceil((90 - nord + dlat) / 180 * h)), max(0, int((ouest + 180) / 360 * l)):int(math.ceil((ouest + 180 + dlon) / 360 * l))]
    return b.size > 0 and b.mean() > .004


def lieux():
    lire = lambda n: json.loads((DOSSIER / f"{n}.geojson").read_text(encoding="utf8"))["features"]
    villes = []
    for o in lire(LISTES[0]):
        p = {k.lower(): v for k, v in o["properties"].items()}
        lon, lat = o["geometry"]["coordinates"][:2]
        villes.append(dict(nom=p.get("name_fr") or p["name"], lat=lat, lon=lon, pop=p["pop_max"] or 0, rang=p["scalerank"], capitale=p.get("adm0cap") == 1, pays=p.get("adm0name"),
                           france=ZONE_FRANCE[0] < lon < ZONE_FRANCE[2] and ZONE_FRANCE[1] < lat < ZONE_FRANCE[3]))
    return villes, lire(LISTES[1])


def grandes(villes):
    """Les villes photographiées de près : très peuplées, ou capitales d'au moins un million et demi d'habitants."""
    return [v for v in villes if not v["france"] and (v["pop"] >= 4e6 or v["capitale"] and v["pop"] >= 1.5e6)]


if __name__ == "__main__":
    for d in ("photos", "villes", "relief"):
        (DOSSIER / d).mkdir(parents=True, exist_ok=True)
    for n in LISTES:
        if prendre((RIVIERES.format(n=n), DOSSIER / f"{n}.geojson")):
            sys.exit(f"{n} manque")
    carte = terres()
    taches = []
    for y in range(80):
        for x in range(160):
            if 90 - (y + 1) * 2.25 >= -60 and touche(carte, x * 2.25 - 180, 90 - y * 2.25, 2.25, 2.25):
                taches.append((PHOTOS.format(x=x, y=y), DOSSIER / "photos" / f"{x}_{y}.jpg"))
    lat = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 64))))
    for y in range(64):
        for x in range(64):
            if touche(carte, x * 5.625 - 180, lat(y), 5.625, lat(y) - lat(y + 1)):
                taches.append((RELIEF.format(z=6, x=x, y=y), DOSSIER / "relief" / f"{x}_{y}.png"))
    choix = grandes(lieux()[0])
    pas, cases = .5625, set()
    for v in choix:
        dl = RAYON[0] / math.cos(math.radians(v["lat"])) + .36  # une tuile de l'application de marge
        dh = RAYON[1] + .26
        for y in range(int((90 - v["lat"] - dh) / pas), int((90 - v["lat"] + dh) / pas) + 1):
            for x in range(int((v["lon"] - dl + 180) / pas), int((v["lon"] + dl + 180) / pas) + 1):
                cases.add((x % 640, y))
    taches += [(LANDSAT.format(x=x, y=y), DOSSIER / "villes" / f"{x}_{y}.jpg") for x, y in sorted(cases)]
    print(len(choix), "villes ;", len(cases), "tuiles de villes ;", len(taches), "fichiers en tout", flush=True)
    with ThreadPoolExecutor(16) as ouvriers:
        rates = [r for r in ouvriers.map(prendre, taches) if r]
    print("terminé ; ratés", len(rates), rates[:5])
