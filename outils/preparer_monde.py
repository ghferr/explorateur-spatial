"""Fabrique site/textures/monde/ et terre_relief à partir des sources de telecharger_monde.py.

Usage : python outils/preparer_monde.py
- photos/i_j.jpg : 512 px pour 2,8125 x 2 degrés ; i = (lon+180)/2,8125, j = (lat+90)/2 ;
- relief/i_j.jpg : même case, 128 px ; R pente vers l'est, G pente vers le nord, B racine de l'altitude (255 = 8 848 m) ;
- villes/i_j.jpg : 288 px, cases de la loupe fine de la France (0,3515625 x 0,25 degré), fondues dans la photo mondiale ;
- hauteur.png    : altitude maximale alentour, 1024 px, pour que le vaisseau reste au-dessus du relief ;
- lieux.json     : cases présentes, noms des pays et des villes ;
- ../2k, 4k/terre_relief.jpg : relief du globe entier, même codage.
"""
import json
import math
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache

import numpy as np
from PIL import Image, ImageFilter
from preparer_textures import SITE
from telecharger_monde import DOSSIER, RAYON, ZONE_FRANCE, grandes, lieux, terres, touche

Image.MAX_IMAGE_PIXELS = None
SORTIE = SITE / "textures" / "monde"
PL, PH = 2.8125, 2.0          # case mondiale
FL, FH = 360 / 1024, .25      # case fine
MER = np.array([30, 59, 117], np.float32)  # la mer de la carte générale, pour que les cases s'y fondent
GAIN_VILLES = np.array([1.02, .995, 1.0], np.float32)  # Landsat vers la photo mondiale déjà ajustée (mesuré sur 30 villes)
COURBE = DOSSIER / "courbe.npy"
ALTITUDES = DOSSIER / "altitudes.npy"
lin = lambda c: (np.asarray(c, np.float32) / 255) ** 2.2
srgb = lambda l: np.clip(l, 0, 1) ** (1 / 2.2) * 255


@lru_cache(12)
def tuile(dossier, x, y):
    f = DOSSIER / dossier / f"{x}_{y}.jpg"
    return Image.open(f).convert("RGB") if f.exists() else Image.new("RGB", (512, 512))


def morceau(dossier, pas, ouest, nord, dl, dh, l, h):
    """Rectangle de longitude / latitude, tiré d'une grille de tuiles de `pas` degrés commençant à -180, 90."""
    x0, y0 = (ouest + 180) / pas, (90 - nord) / pas
    x1, y1 = x0 + dl / pas, y0 + dh / pas
    a, b, c, d = int(x0), int(y0), math.ceil(x1 - 1e-6), math.ceil(y1 - 1e-6)
    m = Image.new("RGB", ((c - a) * 512, (d - b) * 512))
    for y in range(b, d):
        for x in range(a, c):
            m.paste(tuile(dossier, x % round(360 / pas), y), ((x - a) * 512, (y - b) * 512))
    return m.resize((l, h), Image.BICUBIC, ((x0 - a) * 512, (y0 - b) * 512, min((x1 - a) * 512, m.width), min((y1 - b) * 512, m.height)))


@lru_cache(1)
def globe():
    """Carte générale et masque des océans, pour l'ajustement des couleurs."""
    ouvrir = lambda n: Image.open(SITE / "textures" / "4k" / f"{n}.jpg").convert("RGB")
    return ouvrir("terre"), ouvrir("terre_annexe").getchannel("G")


def decoupe(image, ouest, nord, dl, dh, l, h):
    k = image.width / 360
    x, y = (ouest + 180) * k, (90 - nord) * k
    return image.resize((l, h), Image.BICUBIC, (max(x, 0), max(y, 0), min(x + dl * k, image.width), min(y + dh * k, image.height)))


def monde(ouest, nord, dl, dh, l, h, courbe=True):
    """Photo mondiale aux couleurs de la carte générale ; la mer, presque noire à l'origine, reprend son bleu."""
    c = np.asarray(morceau("photos", 2.25, ouest, nord, dl, dh, l, h))
    mer = np.asarray(decoupe(globe()[1], ouest, nord, dl, dh, l, h), np.float32) / 255
    clair = np.maximum(c[..., 0], c[..., 1]).astype(np.float32)
    sombre = np.clip((62 - clair) / 26, 0, 1)
    eau = np.maximum(np.clip((mer - .12) / .3, 0, 1) * sombre, c.sum(-1) < 6)[..., None]
    if courbe:
        t = np.load(COURBE)
        c = np.stack([t[k][c[..., k]] for k in range(3)], -1)
    return c * (1 - eau) + MER * eau


def ajuster(cases):
    """Courbe par couleur qui donne à la photo mondiale la même répartition de teintes que la carte générale, sur terre."""
    a, b = [], []
    for i, j in cases[::len(cases) // 260]:
        z = (i * PL - 180, (j + 1) * PH - 90, PL, PH, 48, 48)
        p, g = monde(*z, courbe=False), np.asarray(decoupe(globe()[0], *z), np.float32)
        terre = np.asarray(decoupe(globe()[1], *z)) < 40
        a.append(p[terre]); b.append(g[terre])
    a, b = np.concatenate(a), np.concatenate(b)
    q = np.linspace(0, 1, 41)
    t = []
    for k in range(3):
        x, y = np.quantile(a[:, k], q), np.quantile(b[:, k], q)
        x, u = np.unique(x, return_index=True)
        t.append(np.interp(np.arange(256), np.r_[0, x[x > 0], 256], np.r_[0, y[u][x > 0], 250]))
    t = np.stack(t)
    doux = np.pad(t, ((0, 0), (8, 8)), "edge")
    np.save(COURBE, np.stack([np.convolve(d, np.ones(17) / 17, "valid") for d in doux]).astype(np.float32))


def case(ij):
    i, j = ij
    im = monde(i * PL - 180, (j + 1) * PH - 90, PL, PH, 512, 512)
    Image.fromarray(im.round().astype(np.uint8)).save(SORTIE / "photos" / f"{i}_{j}.jpg", quality=76)
    a = np.load(ALTITUDES, mmap_mode="r")
    # Marge d'un point : sans elle, les pentes seraient fausses au bord des cases.
    lat = (j + 1) * PH - 90 - (np.arange(-1, 129) + .5) / 128 * PH
    y = np.clip((90 - lat) / 180 * a.shape[0] - .5, 0, a.shape[0] - 1.001)
    x = (np.arange(-1, 129) + i * 128) % a.shape[1]
    r = y.astype(int)
    f = (y - r)[:, None]
    z = np.maximum(a[r][:, x] * (1 - f) + a[r + 1][:, x] * f, 0)
    code(z, lat, PL / 128, PH / 128, 3.2, True).save(SORTIE / "relief" / f"{i}_{j}.jpg", quality=93, subsampling="4:4:4")


def code(z, lat, dl, dh, k, marge):
    dy = -np.gradient(z, axis=0) / (dh * 111320)
    dx = np.gradient(z, axis=1) / (dl * 111320 * np.maximum(np.cos(np.radians(lat)), .05))[:, None]
    p = [127.5 + 127.5 * np.tanh(-np.sign(s) * np.abs(s) ** .75 * k) for s in (dx, dy)] + [255 * np.sqrt(z / 8848)]
    t = np.stack(p, -1)
    if marge:
        t = t[1:-1, 1:-1]
    return Image.fromarray(np.clip(t.round(), 0, 255).astype(np.uint8))


def ville(tache):
    i, j, centres = tache
    n = 288
    o, nord = i * FL - 180, (j + 1) * FH - 90
    lon, lat = o + (np.arange(n) + .5) / n * FL, nord - (np.arange(n) + .5) / n * FH
    masque = np.zeros((n, n), np.float32)
    for clon, clat in centres:
        d = np.hypot((lon[None] - clon) * math.cos(math.radians(clat)) / RAYON[0], (lat[:, None] - clat) / RAYON[1])
        masque = np.maximum(masque, np.clip((1 - d) / .3, 0, 1))
    p = np.asarray(morceau("villes", .5625, o, nord, FL, FH, n, n), np.float32)
    trous = Image.fromarray(((p.sum(-1) < 12) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
    masque = (masque * (1 - np.asarray(trous, np.float32) / 255))[..., None]
    if masque.max() < .05:
        return None
    fond = monde(o, nord, FL, FH, n, n)
    im = srgb(lin(p) * GAIN_VILLES) * masque + fond * (1 - masque)
    Image.fromarray(im.round().astype(np.uint8)).save(SORTIE / "villes" / f"{i}_{j}.jpg", quality=80)
    return f"{i}_{j}"


def altitudes():
    """Mosaïque Mercator, ramenée en longitude / latitude : 16384 x 8192."""
    m = np.zeros((16384, 16384), np.int16)
    for f in (DOSSIER / "relief").glob("*.png"):
        x, y = map(int, f.stem.split("_"))
        t = np.asarray(Image.open(f).convert("RGB")).astype(np.int32)
        m[y * 256:(y + 1) * 256, x * 256:(x + 1) * 256] = np.maximum(t[..., 0] * 256 + t[..., 1] - 32768, 0)
    lat = 90 - (np.arange(8192) + .5) / 8192 * 180
    y = (1 - np.arcsinh(np.tan(np.radians(np.clip(lat, -85, 85)))) / math.pi) / 2 * 16384 - .5
    r = np.clip(y.astype(int), 0, 16382)
    f = (y - r)[:, None].astype(np.float32)
    a = np.concatenate([(m[r[s:s + 512]] * (1 - f[s:s + 512]) + m[r[s:s + 512] + 1] * f[s:s + 512]).round().astype(np.int16) for s in range(0, 8192, 512)])
    np.save(ALTITUDES, a)
    for d, l in (("2k", 2048), ("4k", 4096)):
        k = 16384 // l
        z = a.reshape(l // 2, k, l, k).mean((1, 3)).astype(np.float32)
        g = 90 - (np.arange(l // 2) + .5) / (l // 2) * 180
        code(z, g, 360 / l, 360 / l, 5, False).save(SITE / "textures" / d / "terre_relief.jpg", quality=92, subsampling="4:4:4")
    z = a.reshape(512, 16, 1024, 16).max((1, 3)).astype(np.float32)
    im = Image.fromarray((255 * np.sqrt(np.maximum(z, 0) / 8848)).astype(np.uint8))
    im.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.2)).save(SORTIE / "hauteur.png")


def noms(villes, pays):
    r = []
    for o in sorted(pays, key=lambda o: -(o["properties"].get("POP_EST") or 0)):  # les premiers prennent la place
        p = {k.lower(): v for k, v in o["properties"].items()}
        if p["labelrank"] <= 6 and p["name_fr"] != "Antarctique":
            r.append([p["name_fr"].removeprefix("République populaire de "), round(p["label_y"], 2), round(p["label_x"], 2), 4 if p["labelrank"] <= 3 else 5, 2])
    for v in sorted(villes, key=lambda v: -v["pop"]):
        rang = 1 if v["pop"] >= 8e6 or v["capitale"] and v["pop"] >= 3e6 else 2 if v["pop"] >= 1.8e6 or v["capitale"] else 3 if v["pop"] >= 4e5 else 0
        if rang and not (v["france"] and v["pays"] == "France"):
            r.append([v["nom"], round(v["lat"], 3), round(v["lon"], 3), rang])
    return r


if __name__ == "__main__":
    for d in ("photos", "relief", "villes"):
        (SORTIE / d).mkdir(parents=True, exist_ok=True)
    carte = terres()
    villes, pays = lieux()
    cases = [(i, j) for j in range(15, 90) for i in range(128) if touche(carte, i * PL - 180, (j + 1) * PH - 90, PL, PH)]
    fines = {}
    f = [int((ZONE_FRANCE[0] + 180) / FL), int((ZONE_FRANCE[1] + 90) / FH), int((ZONE_FRANCE[2] + 180) / FL), int((ZONE_FRANCE[3] + 90) / FH)]
    for v in grandes(villes):
        dl = RAYON[0] / math.cos(math.radians(v["lat"]))
        for j in range(int((v["lat"] - RAYON[1] + 90) / FH), int((v["lat"] + RAYON[1] + 90) / FH) + 1):
            for i in range(int((v["lon"] - dl + 180) / FL), int((v["lon"] + dl + 180) / FL) + 1):
                if not (f[0] <= i <= f[2] and f[1] <= j <= f[3]):
                    fines.setdefault((i, j), []).append((v["lon"], v["lat"]))
    ajuster(cases)
    if not ALTITUDES.exists():
        altitudes()
    with ProcessPoolExecutor(10) as ouvriers:
        a = ouvriers.map(case, cases, chunksize=32)
        b = ouvriers.map(ville, [(*k, c) for k, c in fines.items()], chunksize=32)
        list(a)
        presentes = [x for x in b if x]
    (SORTIE / "lieux.json").write_text(json.dumps({"monde": [f"{i}_{j}" for i, j in cases], "villes": presentes, "noms": noms(villes, pays)}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    l = [x for x in SORTIE.rglob("*") if x.is_file()]
    print(len(cases), "cases ;", len(presentes), "cases de villes ;", round(sum(x.stat().st_size for x in l) / 1e6), "Mo")
