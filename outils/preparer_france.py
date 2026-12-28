"""Fabrique site/textures/france/ à partir des sources de telecharger_france.py.

Usage : python outils/preparer_france.py
Tout est ramené en longitude / latitude régulières :
- fin/i_j.jpg    : 512 px pour 0,3515625° x 0,25° (environ 54 m par point) ; i = (lon+180)/0,3515625, j = (lat+90)/0,25 ;
- moyen/i_j.jpg  : quatre fois plus large (environ 215 m par point) ;
- ensemble.jpg   : toute la zone, 2048 px ;
- relief.jpg     : même zone ; R pente vers l'est, G pente vers le nord, B rivières.
"""
import json
import math
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from preparer_textures import SITE
from telecharger_france import DOSSIER, plage

SORTIE = SITE / "textures" / "france"
T, PAS_LON, PAS_LAT = 512, 360 / 1024, .25
I0, I1, J0, J1 = 124, 134, 131, 141  # tuiles moyennes comprises ; à recopier dans site/js/terre.js
OUEST, EST, SUD, NORD = I0 * 4 * PAS_LON - 180, (I1 + 1) * 4 * PAS_LON - 180, J0 - 90, J1 + 1 - 90


def rangs(lat, z, y0):
    """Ligne (fractionnaire) de la mosaïque Mercator pour chaque latitude."""
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * 2 ** z
    return (y - y0) * 256 - .5


def lignes(source, r):
    r = np.clip(r, 0, source.shape[0] - 1.001)
    a = r.astype(int)
    f = (r - a).reshape(-1, *[1] * (source.ndim - 1)).astype(np.float32)
    return source[a] * (1 - f) + source[a + 1] * f


def colonne(i):
    """Une colonne de tuiles fines : deux tuiles Mercator de large, donc aucune retouche horizontale."""
    p = plage(11)
    (_, y0), (_, y1) = p[0], p[-1]
    bande = np.zeros(((y1 - y0 + 1) * 256, T, 3), np.uint8)
    for k in (0, 1):
        for y in range(y0, y1 + 1):
            f = DOSSIER / "photos" / f"{2 * i + k}_{y}.jpg"
            if f.exists():
                bande[(y - y0) * 256:(y - y0 + 1) * 256, k * 256:(k + 1) * 256] = Image.open(f).convert("RGB")
    petites = {}
    for j in range(J0 * 4, (J1 + 1) * 4):
        lat = j * PAS_LAT - 90 + PAS_LAT * (1 - (np.arange(T) + .5) / T)
        r = rangs(lat, 11, y0)
        if r[0] > bande.shape[0] or r[-1] < 0:
            continue
        image = Image.fromarray((lignes(bande, r) + .5).astype(np.uint8))
        image.save(SORTIE / "fin" / f"{i}_{j}.jpg", quality=80)
        petites[i, j] = image.resize((T // 4, T // 4), Image.BOX)
    return petites


def relief():
    p = plage(8)
    (x0, y0), (x1, y1) = p[0], p[-1]
    alt = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for x, y in p:
        t = np.asarray(Image.open(DOSSIER / "relief" / f"{x}_{y}.png").convert("RGB")).astype(np.float32)
        alt[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    alt = np.maximum(alt, 0)
    n = 2048
    lat = NORD - (np.arange(n) + .5) / n * (NORD - SUD)
    lon = OUEST + (np.arange(n) + .5) / n * (EST - OUEST)
    a = lignes(alt, rangs(lat, 8, y0))
    a = lignes(a.T, ((lon + 180) / 360 * 256 - x0) * 256 - .5).T
    m = 111320
    dy = np.gradient(a, axis=0) / ((NORD - SUD) / n * m) * -1
    dx = np.gradient(a, axis=1) / ((EST - OUEST) / n * m * np.cos(np.radians(lat))[:, None])
    # Les pentes faibles comptent aussi : une racine les rehausse avant la mise en huit bits.
    code = lambda s: Image.fromarray((127.5 + 127.5 * np.tanh(-np.sign(s) * np.abs(s) ** .75 * 2.2)).round().astype(np.uint8))
    cours = Image.new("L", (2 * n, 2 * n))
    d = ImageDraw.Draw(cours)
    for f in ("ne_10m_rivers_europe", "ne_10m_rivers_lake_centerlines"):
        for o in json.loads((DOSSIER / f"{f}.geojson").read_text(encoding="utf8"))["features"]:
            g = o["geometry"]
            if not g:
                continue
            for l in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:
                pts = [((x[0] - OUEST) / (EST - OUEST) * 2 * n, (NORD - x[1]) / (NORD - SUD) * 2 * n) for x in l]
                if any(0 <= x <= 2 * n and 0 <= y <= 2 * n for x, y in pts):
                    d.line(pts, 255, 3, "curve")
    cours = cours.resize((n, n), Image.BOX).filter(ImageFilter.GaussianBlur(.6))
    Image.merge("RGB", [code(dx), code(dy), cours]).save(SORTIE / "relief.jpg", quality=90, subsampling="4:4:4")


if __name__ == "__main__":
    for s in ("fin", "moyen"):
        (SORTIE / s).mkdir(parents=True, exist_ok=True)
    p = plage(11)
    colonnes = range(p[0][0] // 2, p[-1][0] // 2 + 1)
    ensemble = Image.new("RGB", ((I1 - I0 + 1) * T, (J1 - J0 + 1) * T))
    with ProcessPoolExecutor(8) as ouvriers:
        r = ouvriers.submit(relief)
        for petites in ouvriers.map(colonne, colonnes):
            for (i, j), image in petites.items():
                ensemble.paste(image, ((i - I0 * 4) * T // 4, ((J1 + 1) * 4 - 1 - j) * T // 4))
        r.result()
    for i in range(I0, I1 + 1):
        for j in range(J0, J1 + 1):
            x, y = (i - I0) * T, (J1 - j) * T
            ensemble.crop((x, y, x + T, y + T)).save(SORTIE / "moyen" / f"{i}_{j}.jpg", quality=82)
    ensemble.resize((2048, 2048), Image.LANCZOS).save(SORTIE / "ensemble.jpg", quality=86)
    fichiers = [f for f in SORTIE.rglob("*.jpg")]
    print(len(fichiers), "fichiers", round(sum(f.stat().st_size for f in fichiers) / 1e6), "Mo")
