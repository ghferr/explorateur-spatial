"""Fabrique jupiter.jpg et saturne.jpg en 2k, 4k et 8k : contraste local, puis filaments fins ajoutés.

Usage : python outils/preparer_geantes.py
Les originaux ne font que 4096 points de large. Au-delà, le détail est inventé : un bruit étiré le long des volutes déjà
présentes dans l'image (convolution le long des lignes de courant), dosé selon l'agitation de l'endroit.
"""
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
from PIL import Image, ImageFilter
from preparer_textures import SOURCES, ecrire

Image.MAX_IMAGE_PIXELS = None
W, H = 8192, 4096
# fichier, contraste des bandes, contraste local, saturation, filaments, part zonale de l'écoulement
# et clarté moyenne visée : Saturne, très pâle, doit être assombrie pour que ses bandes se voient
REGLAGES = {"jupiter": ("8k_jupiter.jpg", 1.18, 1.5, 1.35, .11, .25, None), "saturne": ("8k_saturn.jpg", 1.75, 2.6, 1.05, .06, 1.2, 158)}


def flou(a, r):
    """Flou gaussien qui se referme en longitude."""
    m = min(int(r * 4) + 1, a.shape[1])
    b = np.concatenate([a[:, -m:], a, a[:, :m]], 1).astype(np.float32)
    return cv2.GaussianBlur(b, (0, 0), r, borderType=cv2.BORDER_REPLICATE)[:, m:-m]


def lire(a, y, x):
    return cv2.remap(a, np.mod(x, a.shape[1]), y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def geante(nom):
    fichier, bandes, local, saturation, filaments, zonal, clarte = REGLAGES[nom]
    source = Image.open(SOURCES / fichier).convert("RGB")
    # Les originaux gardent une couture pointillée : le filtre médian l'enlève là où un point tranche sur ses voisins.
    a, b = np.asarray(source, np.float32), np.asarray(source.filter(ImageFilter.MedianFilter(5)), np.float32)
    a = np.where(np.abs(a - b).max(-1, keepdims=True) > 7, b, a)
    y = a @ np.array([.3, .59, .11], np.float32)
    moyenne = flou(y, 90)
    large, fin = flou(y, 14), y - flou(y, 2.2)
    # Contraste local plafonné : les petites volutes montent plus que les fortes transitions.
    detail = (y - large) * local + fin * local * .7
    detail = 46 * np.tanh(detail / 46)
    centre = moyenne.mean()
    neuf = (clarte or centre) + (moyenne - centre) * bandes + (large - moyenne) * bandes * 1.15 + detail
    couleur = a - y[..., None]
    a = neuf[..., None] + couleur * saturation
    a = np.where(a > 205, 205 + 45 * np.tanh((a - 205) / 45), a)  # hautes lumières arrondies, jamais écrêtées
    # Sens de l'écoulement : le long des lignes d'égale clarté, plus un vent d'est en ouest.
    g = flou(y, 2.5)
    gy, gx = np.gradient(g)
    jxx, jyy, jxy = flou(gx * gx, 5), flou(gy * gy, 5), flou(gx * gy, 5)
    angle = .5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2
    ux, uy = np.cos(angle), np.sin(angle)
    s = np.sign(ux + 1e-6)
    force = np.sqrt(jxx + jyy)
    force /= np.percentile(force, 80)
    ux, uy = ux * s * force + zonal, uy * s * force
    n = np.hypot(ux, uy) + 1e-6
    ux, uy = ux / n, uy / n
    grand = lambda c: np.asarray(Image.fromarray(c.astype(np.float32)).resize((W, H), Image.BICUBIC))
    ux, uy, agite = grand(ux), grand(uy), grand(np.clip(force, .15, 1.5))
    hasard = np.random.default_rng(7)
    bruit = flou(hasard.standard_normal((H, W)).astype(np.float32), .9)
    bruit += 1.6 * grand(hasard.standard_normal((H // 4, W // 4)).astype(np.float32))
    yy, xx = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing="ij")
    trace = bruit.copy()
    for sens in (1, -1):
        py, px = yy.copy(), xx.copy()
        for _ in range(11):
            vx, vy = lire(ux, py, px), lire(uy, py, px)
            px += sens * vx * 2.2
            py += sens * vy * 2.2
            trace += lire(bruit, py, px)
    trace -= flou(trace, 9)
    trace /= trace.std()
    pole = np.clip(np.cos((np.arange(H) + .5) / H * np.pi - np.pi / 2) * 3, 0, 1)[:, None]  # aux pôles, la carte est étirée
    a = np.stack([grand(a[..., k]) for k in range(3)], -1)
    a *= (1 + filaments * np.tanh(trace * .7) * agite * pole)[..., None]
    image = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    for d in ("2k", "4k", "8k"):
        ecrire(image, nom, d, 88)


if __name__ == "__main__":
    with ProcessPoolExecutor(2) as o:
        list(o.map(geante, REGLAGES))
