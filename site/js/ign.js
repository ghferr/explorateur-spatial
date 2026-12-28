// Photos de la France (IGN). Fines, environ 14 m par point : par département, gardées sur l'appareil. À 55 m par point : fabrique.js.
// PLACE ne change jamais d'une version à l'autre (NonReg.md).
const PLACE = 'photos-ign', CASE = 512;
export const DECOUPE = 4; // une tuile de 0,3515625 x 0,25 degré compte 4 x 4 cases ; comme dans outils/preparer_communes.py
export const POIDS = 65e3; // octets par case, en moyenne
const PAS_LON = 360 / 1024 / DECOUPE, PAS_LAT = .25 / DECOUPE;
const SOURCE = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg';
const adresse = (cle) => `/${PLACE}/${cle}.webp`;
const rang = (lat, N) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N; // N tuiles par tour de globe ; ligne (fractionnaire) de la grille IGN

async function tuile(x, y, signal, niveau) {
  for (let essai = 0; ; essai++) {
    try {
      const r = await fetch(`${SOURCE}&TILEMATRIX=${niveau}&TILEROW=${y}&TILECOL=${x}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (r.status === 404) return null; // en mer ou à l'étranger
      if (!r.ok) throw new Error(`réponse ${r.status}`);
      return await createImageBitmap(await r.blob());
    } catch (e) {
      if (signal?.aborted || essai === 2) throw e;
      await new Promise((f) => setTimeout(f, 800 * (essai + 1)));
    }
  }
}

// Une case, en longitude et latitude régulières, large de deux tuiles : 13, un quart de tuile de l'application ; 11, une entière. Elle est si petite que redresser la projection revient à étirer l'image.
export async function assembler(i, j, signal, niveau = 13) {
  const N = 2 ** niveau, pas = 512 / N, haut = rang((j + 1) * pas - 90, N), bas = rang(j * pas - 90, N), y0 = Math.floor(haut), n = Math.ceil(bas) - y0;
  const images = await Promise.all(Array.from({ length: n * 2 }, (_, k) => tuile(i * 2 + k % 2, y0 + (k >> 1), signal, niveau)));
  if (images.every((x) => !x)) return new Blob([]);
  const brut = new OffscreenCanvas(CASE, n * 256), x = brut.getContext('2d');
  images.forEach((image, k) => { if (image) { x.drawImage(image, k % 2 * 256, (k >> 1) * 256); image.close(); } });
  const droit = new OffscreenCanvas(CASE, CASE), z = droit.getContext('2d');
  z.imageSmoothingQuality = 'high';
  z.drawImage(brut, 0, (haut - y0) * 256, CASE, (bas - haut) * 256, 0, 0, CASE, CASE);
  return droit.convertToBlob({ type: 'image/webp', quality: .82 }); // garde la transparence des tuiles absentes
}

export class Photos {
  constructor() { this.presentes = new Set(); this.departements = []; this.encours = null; this.quandChange = null; }

  async ouvrir() {
    try {
      this.departements = (await fetch('textures/france/departements.json').then((r) => r.json())).map(([code, nom, suites]) => ({ code, nom, cases: suites.flatMap(([j, a, b]) => Array.from({ length: b - a + 1 }, (_, k) => `${a + k}_${j}`)) }));
      for (const r of await (await caches.open(PLACE)).keys()) this.presentes.add(r.url.match(/(\d+_\d+)\.webp$/)[1]);
    } catch (e) { console.warn('Photos fines indisponibles', e); }
  }

  async lire(cle) {
    const r = await (await caches.open(PLACE)).match(adresse(cle));
    if (!r) throw new Error('absente');
    return r.blob(); // vide en mer : l'image ne se lit pas, et la photo ordinaire reste
  }

  trouver(code) { return this.departements.find((d) => d.code === code); }
  // Le département survolé.
  sous(lat, lon) { const cle = `${Math.floor((lon + 180) / PAS_LON)}_${Math.floor((lat + 90) / PAS_LAT)}`; return this.departements.find((d) => d.cases.includes(cle)); }
  // Part déjà sur l'appareil, de 0 à 1.
  part(d) { return d.cases.filter((c) => this.presentes.has(c)).length / d.cases.length; }

  // Rend vrai si tout est là, faux si l'on a interrompu. Reprend où l'on s'était arrêté.
  async telecharger(d, avance) {
    if (this.encours) return false;
    const arret = this.encours = new AbortController(), { signal } = arret, manque = d.cases.filter((c) => !this.presentes.has(c));
    try {
      await navigator.storage?.persist?.().catch(() => {});
      const place = await caches.open(PLACE);
      const ouvrier = async () => {
        while (manque.length && !signal.aborted) {
          const cle = manque.shift(), [i, j] = cle.split('_').map(Number);
          await place.put(adresse(cle), new Response(await assembler(i, j, signal)));
          this.presentes.add(cle);
          avance(this.part(d));
        }
      };
      await Promise.all([ouvrier(), ouvrier(), ouvrier()]);
      return !signal.aborted;
    } catch (e) {
      if (signal.aborted && e.name === 'AbortError') return false;
      arret.abort(); // les autres s'arrêtent aussi
      throw e;
    } finally { this.encours = null; this.quandChange?.(); }
  }
  arreter() { this.encours?.abort(); }

  // Les cases partagées avec un autre département complet restent.
  async retirer(d) {
    const gardees = new Set(this.departements.filter((x) => x !== d && this.part(x) === 1).flatMap((x) => x.cases)), place = await caches.open(PLACE);
    for (const c of d.cases) if (this.presentes.has(c) && !gardees.has(c)) { await place.delete(adresse(c)); this.presentes.delete(c); }
    this.quandChange?.();
  }
}
