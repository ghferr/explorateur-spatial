"""Fabrique site/textures/{2k,4k,8k}/ et les icônes à partir des originaux de ~/.builds/ExplorateurSpatial/sources.

Usage : python outils/preparer_textures.py
Jupiter et Saturne ont leur propre outil, preparer_geantes.py. Les originaux viennent de https://www.solarsystemscope.com/textures/ (CC BY 4.0).
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SOURCES = Path.home() / ".builds" / "ExplorateurSpatial" / "sources"
SITE = Path(__file__).resolve().parent.parent / "site"
LARGEURS = {"2k": 2048, "4k": 4096, "8k": 8192}

# nom -> (fichier d'origine, définitions produites)
CARTES = {
    "terre": ("8k_earth_daymap.jpg", "2k 4k 8k"),
    "lune": ("8k_moon.jpg", "2k 4k 8k"),
    "mars": ("8k_mars.jpg", "2k 4k 8k"),
    "mercure": ("8k_mercury.jpg", "2k 4k 8k"),
    "soleil": ("8k_sun.jpg", "2k 4k"),
    "venus": ("4k_venus_atmosphere.jpg", "2k 4k"),
    "uranus": ("2k_uranus.jpg", "2k"),
    "neptune": ("2k_neptune.jpg", "2k"),
    "ciel": ("8k_stars_milky_way.jpg", "2k 4k 8k"),
}


def ecrire(image, nom, definition, qualite=86, chroma="4:2:0"):
    largeur = LARGEURS[definition]
    if image.width != largeur:
        image = image.resize((largeur, largeur // 2), Image.LANCZOS)
    sortie = SITE / "textures" / definition / f"{nom}.jpg"
    sortie.parent.mkdir(parents=True, exist_ok=True)
    image.save(sortie, quality=qualite, subsampling=chroma, optimize=True)
    print(f"{definition}/{nom}.jpg {sortie.stat().st_size / 1e6:.1f} Mo")


def carte(nom):
    fichier, definitions = CARTES[nom]
    image = Image.open(SOURCES / fichier).convert("RGB")
    for d in definitions.split():
        ecrire(image, nom, d)


def terre_annexe():
    """Trois cartes monochromes en une texture : R nuages, G océans, B lumières de la nuit."""
    canaux = [Image.open(SOURCES / f).convert("L") for f in
              ("8k_earth_clouds.jpg", "8k_earth_specular_map.tif", "8k_earth_nightmap.jpg")]
    for d in ("2k", "4k"):
        taille = (LARGEURS[d], LARGEURS[d] // 2)
        petite = Image.merge("RGB", [c.resize(taille, Image.LANCZOS) for c in canaux])
        # 4:4:4 obligatoire : sinon les canaux déteignent les uns sur les autres.
        ecrire(petite, "terre_annexe", d, 90, "4:4:4")


def anneaux():
    image = Image.open(SOURCES / "8k_saturn_ring_alpha.png").convert("RGBA")
    image.resize((4096, 1), Image.BOX).save(SITE / "textures" / "anneaux.png")


def icones():
    for t in (192, 512):
        n = t * 2
        i = Image.new("RGB", (n, n), (4, 6, 16))
        halo = Image.new("RGB", (n, n))
        ImageDraw.Draw(halo).ellipse([n * .2, n * .2, n * .8, n * .8], fill=(50, 110, 220))
        i = Image.blend(i, halo.filter(ImageFilter.GaussianBlur(n * .05)), .6)
        d = ImageDraw.Draw(i)
        d.ellipse([n * .27, n * .27, n * .73, n * .73], fill=(70, 140, 230))
        d.ellipse([n * .36, n * .24, n * .80, n * .68], fill=(120, 185, 250))
        masque = Image.new("L", (n, n))
        ImageDraw.Draw(masque).ellipse([n * .27, n * .27, n * .73, n * .73], fill=255)
        fond = Image.new("RGB", (n, n), (4, 6, 16))
        fond = Image.blend(fond, halo.filter(ImageFilter.GaussianBlur(n * .05)), .6)
        i = Image.composite(i, fond, masque)
        ImageDraw.Draw(i).arc([n * .12, n * .40, n * .88, n * .60], -20, 200, fill=(240, 215, 160), width=n // 45)
        i.resize((t, t), Image.LANCZOS).save(SITE / f"icone-{t}.png")


if __name__ == "__main__":
    Image.MAX_IMAGE_PIXELS = None
    with ThreadPoolExecutor(6) as ouvriers:
        taches = [ouvriers.submit(carte, n) for n in CARTES]
        taches += [ouvriers.submit(f) for f in (terre_annexe, anneaux, icones)]
        for t in taches:
            t.result()
