// La Terre de près : photos et altitudes du monde entier, villes, France détaillée.
// Une « loupe » suit le vaisseau : c'est une grande texture dont les cases sont remplies au fur et à mesure, la case d'une tuile étant
// son rang modulo N ; en avançant, on ne remplace que les tuiles sorties du champ. Images : outils/preparer_france.py pour la vue moyenne ; le reste vient à la demande (hd.js).
import * as THREE from '../vendor/three.module.js';
import { DECOUPE, Photos } from './ign.js';
import { hd } from './hd.js';

const PAS_LON = 360 / 1024, PAS_LAT = .25;
const [I0, I1, J0, J1] = [124, 134, 131, 141]; // tuiles moyennes, comme dans preparer_france.py
export const BORNES = [I0 * 4 * PAS_LON - 180, J0 - 90, (I1 + 1) * 4 * PAS_LON - 180, J1 + 1 - 90]; // ouest, sud, est, nord
export const ZONE = [-5.2, 41.3, 9.65, 51.15]; // là où il y a vraiment des photos
const { smoothstep } = THREE.MathUtils;
// Au-dessus de la France photographiée : 1 ; puis de moins en moins, jusqu'à un degré au-dehors.
export const partFrance = (lat, lon) => 1 - smoothstep(Math.max(ZONE[0] - lon, lon - ZONE[2], ZONE[1] - lat, lat - ZONE[3]), 0, 1);
// Rangs des tuiles fines de France : hors de ce rectangle, la loupe fine montre les photos Landsat.
const TUILES = [Math.floor((ZONE[0] + 180) / PAS_LON), Math.floor((ZONE[1] + 90) / PAS_LAT), Math.floor((ZONE[2] + 180) / PAS_LON), Math.floor((ZONE[3] + 90) / PAS_LAT)];
const enFrance = (i, j, k = 1) => i >= Math.floor(TUILES[0] / k) && i <= Math.floor(TUILES[2] / k) && j >= Math.floor(TUILES[1] / k) && j <= Math.floor(TUILES[3] / k);

export class Loupe {
  // facteur : taille d'une tuile, en tuiles fines, ou [largeur, hauteur] en degrés ; tailles : points par tuile de chaque image ; chemins(i, j) : ces images, ou null ;
  // source : hd, quand elles viennent à la demande.
  constructor(textures, n, facteur, alt, tailles, chemins, source) {
    const [pasLon, pasLat] = facteur.length ? facteur : [PAS_LON * facteur, PAS_LAT * facteur];
    Object.assign(this, { textures, n, alt, tailles, chemins, source, pasLon, pasLat });
    this.tours = Math.round(360 / this.pasLon);
    this.cases = Array.from({ length: n * n }, () => new THREE.Vector3(-1, -1, 0)); // rangs i, j et opacité
    this.centre = new THREE.Vector2(); this.encours = new Map(); this.absentes = new Set();
    this.cartes = null;
  }

  creer() {
    this.cartes = this.tailles.map((T) => {
      const t = new THREE.DataTexture(null, this.n * T, this.n * T);
      t.source.dataReady = false; // réservée, jamais envoyée
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true; t.anisotropy = this.textures.aniso; t.needsUpdate = true;
      this.textures.renderer.initTexture(t);
      return t;
    });
  }

  // Rend vrai si une tuile vient d'être posée : une seule par image, pour ne pas saccader.
  maj(lon, lat, altitude, dt, peutPoser) {
    for (const c of this.cases) if (c.x >= 0) c.z = Math.min(1, c.z + dt * 2.5);
    if (altitude > this.alt) { if (altitude > Math.max(4, this.alt * 1.5)) this.liberer(); return false; }
    const x = (lon + 180) / this.pasLon, y = (lat + 90) / this.pasLat, n = this.n;
    this.centre.set(x, y);
    const i0 = Math.round(x - n / 2), j0 = Math.round(y - n / 2);
    const vouluE = (i, j) => i >= i0 && i < i0 + n && j >= j0 && j < j0 + n;
    let pose = false;
    for (const [cle, d] of this.encours) {
      if (!d.images || (pose && vouluE(d.i, d.j))) continue;
      if (vouluE(d.i, d.j)) {
        if (!peutPoser) continue;
        if (!this.cartes) this.creer();
        const si = d.i % n, sj = d.j % n;
        d.images.forEach((image, k) => this.textures.renderer.copyTextureToTexture(new THREE.Texture(image), this.cartes[k], null, new THREE.Vector2(si * this.tailles[k], sj * this.tailles[k])));
        this.cases[sj * n + si].set(d.i, d.j, 0);
        pose = true;
      }
      for (const image of d.images) image.close();
      this.encours.delete(cle);
    }
    if (this.encours.size >= 4) return pose;
    const manque = [];
    // Au 180e méridien, on ne passe pas de l'autre côté : les cases s'y chevaucheraient. La carte du globe y suffit.
    for (let j = Math.max(j0, 0); j < j0 + n; j++) for (let i = Math.max(i0, 0); i < Math.min(i0 + n, this.tours); i++) {
      const c = this.cases[(j % n) * n + (i % n)], cle = `${i}_${j}`;
      if ((c.x === i && c.y === j) || this.encours.has(cle) || this.absentes.has(cle)) continue;
      const l = this.chemins(i, j);
      if (!l || (this.source && !l.every((x) => this.source.peut(x)))) continue;
      manque.push([Math.hypot(i + .5 - x, j + .5 - y), i, j, cle]);
    }
    manque.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, cle] of manque.slice(0, 4 - this.encours.size)) this.charger(i, j, cle);
    return pose;
  }

  async charger(i, j, cle) {
    const d = { i, j, images: null };
    this.encours.set(cle, d);
    try {
      d.images = await Promise.all(this.chemins(i, j).map(async (chemin, k) => {
        const T = this.tailles[k];
        return createImageBitmap(await this.lire(chemin), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: T, resizeHeight: T, resizeQuality: 'high' });
      }));
    } catch (e) { // hors de la zone photographiée ; ou réseau en panne : on réessaiera
      this.encours.delete(cle); this.absentes.add(cle);
      if (e.reseau) setTimeout(() => this.absentes.delete(cle), 20000);
    }
  }
  async lire(chemin) {
    if (this.source) {
      const b = await this.source.lire(chemin).catch((e) => { e.reseau = true; throw e; });
      if (!b.size) throw new Error('vide');
      return b;
    }
    const r = await fetch(chemin);
    if (!r.ok) throw new Error(r.status);
    return r.blob();
  }
  // Rend la mémoire de la carte graphique quand on s'est éloigné de l'astre.
  liberer() {
    if (!this.cartes) return;
    for (const t of this.cartes) t.dispose();
    this.cartes = null;
    for (const c of this.cases) c.set(-1, -1, 0);
  }
  // Tout est à relire : des images ont été ajoutées ou retirées.
  vider() { this.absentes.clear(); for (const c of this.cases) c.set(-1, -1, 0); }
}

const LOUPES = ['Monde', 'Moyen', 'Fin', 'Ign'];
export class Loupes {
  constructor(textures) {
    this.textures = textures; this.demande = false;
    this.presentes = { monde: new Set() };
    const France = 'textures/france/';
    this.monde = new Loupe(textures, 6, 8, .3, [512, 128], (i, j) => (this.presentes.monde.has(`${i}_${j}`) ? [`monde/${i}_${j}`, `pentes/${i}_${j}`] : null), hd);
    this.moyen = new Loupe(textures, 5, 4, .3, [512], (i, j) => (enFrance(i, j, 4) ? [`${France}moyen/${i}_${j}.jpg`] : null));
    this.fin = new Loupe(textures, 6, 1, .06, [512], (i, j) => (enFrance(i, j) ? [`fin/${i}_${j}`] : this.presentes.monde.has(`${i >> 3}_${j >> 3}`) ? [`landsat/${i}_${j}`] : null), hd);
    // Les photos fines que l'on a téléchargées, par département (ign.js).
    this.photos = new Photos();
    this.ign = new Loupe(textures, 6, 1 / DECOUPE, .008, [512], (i, j) => (this.photos.presentes.has(`${i}_${j}`) ? [`${i}_${j}`] : null));
    this.ign.lire = (cle) => this.photos.lire(cle);
    this.photos.quandChange = () => this.ign.vider();
    this.photos.ouvrir();
    this.uniformes = {
      uFrance: { value: null }, uFranceRelief: { value: null }, uFranceOk: { value: 0 }, uMondeRelief: { value: null },
      uBornes: { value: new THREE.Vector4(...BORNES) }, uZone: { value: new THREE.Vector4(...ZONE) }, uTuilesFrance: { value: new THREE.Vector4(...TUILES) },
    };
    for (const nom of LOUPES) {
      const l = this[nom.toLowerCase()];
      Object.assign(this.uniformes, { [`u${nom}`]: { value: null }, [`uCases${nom}`]: { value: l.cases }, [`uCentre${nom}`]: { value: l.centre }, [`uPas${nom}`]: { value: new THREE.Vector3(l.pasLon, l.pasLat, 0) } });
    }
    this.lireLieux();
  }

  // Tout ce qu'il faut pour le hors-ligne.
  cles(quoi) {
    if (quoi === 'monde') return [...this.presentes.monde].flatMap((c) => [`monde/${c}`, `pentes/${c}`]);
    const l = [];
    for (let i = TUILES[0]; i <= TUILES[2]; i++) for (let j = TUILES[1]; j <= TUILES[3]; j++) l.push(`fin/${i}_${j}`);
    return l;
  }

  // Cases présentes et noms des lieux.
  async lireLieux() {
    try {
      const l = await fetch('textures/monde/lieux.json').then((r) => r.json());
      this.presentes = { monde: new Set(l.monde) };
      this.quandLieux?.(l.noms);
    } catch (e) { console.warn('Monde détaillé absent', e); }
  }

  async ouvrir() {
    this.demande = true;
    try {
      const [a, b] = await Promise.all(['ensemble', 'relief'].map((n) => this.textures.lire(`textures/france/${n}.jpg`)));
      this.uniformes.uFrance.value = a; this.uniformes.uFranceRelief.value = b; this.pret = true;
    } catch (e) { console.warn('France détaillée absente', e); }
  }

  // lon, lat : l'endroit du sol à détailler en priorité ; altitude en rayons terrestres.
  maj(lon, lat, altitude, dt) {
    if (!this.demande && altitude < 6) this.ouvrir();
    const u = this.uniformes;
    if (this.pret) u.uFranceOk.value = Math.min(1, u.uFranceOk.value + dt);
    let pose = false;
    for (const nom of LOUPES) {
      const l = this[nom.toLowerCase()];
      pose = l.maj(lon, lat, altitude, dt, !pose) || pose;
      u[`u${nom}`].value = l.cartes?.[0] ?? null;
      u[`uPas${nom}`].value.z = l.cartes ? 1 - smoothstep(altitude, l.alt * .7, l.alt) : 0;
    }
    u.uMondeRelief.value = this.monde.cartes?.[1] ?? null;
  }
}
