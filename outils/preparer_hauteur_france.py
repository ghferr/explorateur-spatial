"""Fabrique site/textures/france/hauteur.png à partir de site/textures/monde/relief/ : les hauteurs dessinées, relues par le programme.

Points tous les 0,05 degré, de HAUT en bas ; même codage que monde/hauteur.png. R : le plus haut à moins de 8 km environ (plancher du
vaisseau) ; V : la hauteur du lieu (noms posés au sol). Usage : python outils/preparer_hauteur_france.py
"""
import re

import numpy as np
from PIL import Image, ImageFilter
from preparer_textures import SITE

OUEST, NORD, PAS, L, H = -6.5, 52.2, .05, 350, 240  # à recopier dans site/js/relief.js
FIN = 5  # points de calcul par point de l'image
DL, DH, T = 2.8125, 2, 128  # tuiles de relief du monde

if __name__ == "__main__":
    n, m = int(np.ceil(L * PAS / DL)) + 1, int(np.ceil(H * PAS / DH)) + 1
    i0, j1 = int((OUEST + 180) // DL), int((NORD + 90) // DH)
    sol = np.zeros((m * T, n * T), np.uint8)
    for f in (SITE / "textures" / "monde" / "relief").glob("*.jpg"):
        i, j = map(int, re.match(r"(\d+)_(\d+)", f.stem).groups())
        x, y = i - i0, j1 - j
        if 0 <= x < n and 0 <= y < m:
            sol[y * T:(y + 1) * T, x * T:(x + 1) * T] = np.asarray(Image.open(f).convert("RGB").resize((T, T), Image.BILINEAR))[..., 2]
    lon = OUEST + (np.arange(L * FIN) + .5) * PAS / FIN
    lat = NORD - (np.arange(H * FIN) + .5) * PAS / FIN
    x = ((lon + 180) / DL - i0) * T
    y = ((j1 + 1) - (lat + 90) / DH) * T
    a = sol[np.clip(y.astype(int), 0, sol.shape[0] - 1)][:, np.clip(x.astype(int), 0, sol.shape[1] - 1)]
    a = a.reshape(H, FIN, L, FIN)
    haut = Image.fromarray(a.max((1, 3))).filter(ImageFilter.MaxFilter(3))
    lieu = Image.fromarray(a.mean((1, 3)).round().astype(np.uint8))
    s = SITE / "textures" / "france" / "hauteur.png"
    Image.merge("RGB", [haut, lieu, lieu]).save(s, optimize=True)
    print(s.stat().st_size // 1000, "ko ; plus haut", np.asarray(haut).max())
