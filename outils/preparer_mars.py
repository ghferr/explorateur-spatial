"""Fabrique le relief de Mars : textures/{2k,4k}/mars_relief.jpg et textures/mars_hauteur.png.

Usage : python outils/preparer_mars.py
Source : altimètre laser MOLA (NASA, domaine public), 16 points par degré, dans ~/.builds/ExplorateurSpatial/sources/mars :
https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img
Codage : R pente vers l'est, G pente vers le nord, B altitude, de 0 = -8 200 m à 255 = 21 200 m (à recopier dans site/js/relief.js).
"""
import numpy as np
from PIL import Image
from preparer_textures import SITE, SOURCES

BAS, HAUT = -8200, 21200
METRES = 59170  # par degré, sur Mars


def reduire(z, l):
    return np.asarray(Image.fromarray(z).resize((l, l // 2), Image.BOX))


if __name__ == "__main__":
    z = np.fromfile(SOURCES / "mars" / "megt90n000eb.img", ">i2").reshape(2880, 5760).astype(np.float32)
    z = np.roll(z, 2880, 1)  # la source commence au méridien 0, nos cartes à 180° ouest
    print("altitudes", z.min(), z.max())
    code = lambda a: np.clip((a - BAS) / (HAUT - BAS) * 255, 0, 255)
    for d, l in (("2k", 2048), ("4k", 4096)):
        a = reduire(z, l)
        lat = 90 - (np.arange(l // 2) + .5) / (l // 2) * 180
        pas = 360 / l * METRES
        dy = -np.gradient(a, axis=0) / pas
        dx = (np.roll(a, -1, 1) - np.roll(a, 1, 1)) / 2 / (pas * np.maximum(np.cos(np.radians(lat)), .05))[:, None]
        p = [127.5 + 127.5 * np.tanh(-np.sign(s) * np.abs(s) ** .75 * 5) for s in (dx, dy)] + [code(a)]
        Image.fromarray(np.stack(p, -1).round().astype(np.uint8)).save(SITE / "textures" / d / "mars_relief.jpg", quality=94, subsampling="4:4:4")
    # Le plus haut des environs, pour que le vaisseau passe au-dessus.
    h = z.reshape(288, 10, 576, 10).max((1, 3))
    h = np.max([np.roll(h, k, 1) for k in (-1, 0, 1)], 0)
    h = np.max([h, np.vstack([h[1:], h[-1:]]), np.vstack([h[:1], h[:-1]])], 0)
    Image.fromarray(np.ceil(code(h)).astype(np.uint8)).save(SITE / "textures" / "mars_hauteur.png")
