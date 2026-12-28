"""Fabrique site/textures/missions.json : sites d'atterrissage, trajets, étapes, drapeaux, vues d'orbite et photos des missions.

Sources, domaine public (NASA/JPL, USGS, ASU), copiées dans ~/.builds/ExplorateurSpatial/sources/missions :
  msl_tr, msl_wp, m20_tr, m20_wp, m20_he   https://mars.nasa.gov/mmgis-maps/{MSL,M20}/Layers/json/ (traverse, waypoints, heli_flight_path)
  Apollo*_path, opportunity_path, spirit_path   https://trek.nasa.gov/{moon,mars}/trekarcgis/rest/services/<nom>/MapServer/0/query
Le reste (étapes nommées, drapeaux, Apollo 17, photos) est dans outils/missions_lieux.json, avec ses sources.
Mettre à jour les rovers : recopier msl_* et m20_*, puis relancer.  python outils/preparer_missions.py
"""
import json, math, os, pathlib

SOURCES = pathlib.Path(os.path.expanduser("~/.builds/ExplorateurSpatial/sources/missions"))
ICI = pathlib.Path(__file__).parent
RAYON = {"lune": 1737.4e3, "mars": 3389.5e3}
PAS = 1e5  # coordonnées entières, en cent-millièmes de degré, chacune par rapport à la précédente


def lignes(nom):
    """Les lignes d'un fichier, qu'il soit en GeoJSON ou au format ArcGIS, avec leurs propriétés."""
    for f in json.loads((SOURCES / nom).read_text(encoding="utf-8"))["features"]:
        g, p = f["geometry"], f.get("attributes") or f.get("properties") or {}
        for l in g.get("paths") or ([g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]):
            yield [(x[0], x[1]) for x in l], p


def simplifier(l, tol, m):
    """Douglas-Peucker ; tol en mètres, m : mètres par degré."""
    k = math.cos(math.radians(l[0][1]))
    q, garde, pile = [(x * k * m, y * m) for x, y in l], {0, len(l) - 1}, [(0, len(l) - 1)]
    while pile:
        a, b = pile.pop()
        (ax, ay), (bx, by) = q[a], q[b]
        dx, dy = bx - ax, by - ay
        n, pire, ou = dx * dx + dy * dy, tol, None
        for i in range(a + 1, b):
            t = max(0, min(1, ((q[i][0] - ax) * dx + (q[i][1] - ay) * dy) / n)) if n else 0
            d = math.hypot(q[i][0] - ax - t * dx, q[i][1] - ay - t * dy)
            if d > pire:
                pire, ou = d, i
        if ou:
            garde.add(ou)
            pile += [(a, ou), (ou, b)]
    return [l[i] for i in sorted(garde)]


def coller(morceaux):
    """Met bout à bout les morceaux qui se suivent."""
    r = []
    for l in morceaux:
        if r and math.dist(r[-1][-1], l[0]) < 2e-5:
            r[-1] += l[1:]
        else:
            r.append(list(l))
    return r


def coder(l):
    r, a, b = [], 0, 0
    for x, y in l:
        i, j = round(x * PAS), round(y * PAS)
        r += [i - a, j - b]
        a, b = i, j
    return r


def principal():
    lieux = json.loads((ICI / "missions_lieux.json").read_text(encoding="utf-8"))
    sols = {}
    for n in ("msl", "m20"):
        sols[n] = [(f["properties"]["sol"], f["properties"]["lon"], f["properties"]["lat"], f["properties"].get("dist_km") or 0)
                   for f in json.loads((SOURCES / f"{n}_wp").read_text(encoding="utf-8"))["features"]]
        sols[n].sort(key=lambda x: x[0])
    sites = []
    for s in lieux["sites"]:
        m, id = RAYON[s["astre"]] * math.pi / 180, s["id"]
        traces = []
        for t in s.pop("trajets", []):
            if "points" in t:  # tracé donné par ses étapes : lignes droites de l'une à l'autre
                l = [[(p[1], p[0]) for p in t["points"]]]
            else:
                l = [x for x, p in lignes(t["fichier"]) if t.get("cle") is None or p.get(t["cle"]) == t["vaut"]]
            traces.append({"nom": t["nom"], "genre": t["genre"], "lignes": [coder(simplifier(x, t.get("tol", 4), m)) for x in coller(l) if len(x) > 1]})
        suivi = sols.get(id)
        if suivi:
            fin = suivi[-1]
            s["etapes"].append([f"{s['nom']} aujourd’hui", round(fin[2], 5), round(fin[1], 5)])
            s["releve"] = f"Trajet relevé jusqu’au {fin[0]}e jour martien : {fin[3]:.1f} km.".replace(".", ",", 1)
            if s["vues"][-1][0] == 0:  # vue à centrer sur la dernière position
                s["vues"][-1][:2] = [round(fin[2], 5), round(fin[1], 5)]
            lo, la = [w[1] for w in suivi], [w[2] for w in suivi]  # première vue : tout le trajet, avec un peu de marge
            demi = max(max(la) - min(la), (max(lo) - min(lo)) * math.cos(math.radians(s["lat"]))) / 2 * 1.08
            s["vues"][0] = [round((min(la) + max(la)) / 2, 5), round((min(lo) + max(lo)) / 2, 5), round(demi, 4)]
        for p in s["photos"]:
            if "sol" in p and "ou" not in p:  # là où se trouvait le rover ce jour-là
                x = [w for w in suivi if w[0] <= p["sol"]][-1]
                p["ou"] = [round(x[2], 5), round(x[1], 5)]
            p.pop("sol", None)
        s["traces"] = traces
        sites.append(s)
        print(f"{id:5} {sum(len(l) for t in traces for l in t['lignes']) // 2:6} points, {len(s['etapes'])} étapes, {len(s['photos'])} photos")
    sortie = ICI.parent / "site/textures/missions.json"
    sortie.write_text(json.dumps({"version": lieux["version"], "sites": sites}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(sortie.stat().st_size // 1024, "Ko")


principal()
