// Relief en volume de la Terre, de Mars et de la Lune : un maillage soulevé par TERRE_V, quadrillages de près, toile de loin, et les mêmes hauteurs lues ici
// pour que le vaisseau n'entre pas dans les montagnes.
import * as THREE from '../vendor/three.module.js';
import { partFrance } from './terre.js';
import { DEMI, NIVEAUX, SECTEURS } from './glsl.js';
import { hd } from './hd.js';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
export const RELIEF = { force: 1, champ: 1.15 }; // réglage ; demi-champ de vision, du centre au coin de l'image, en radians

// Grille plus serrée, pour voler bas : outils/preparer_hauteur_france.py. Au bord, elle se fond dans celle du monde.
const FRANCE = { grille: 'textures/france/hauteur.png', ouest: -6.5, nord: 52.2, pas: .05, part: partFrance };
/* hauteur en rayons = (code de 0 à 1) ^ puissance x amplitude + base. sommet : le plus haut point.
   maille : la plus fine des quadrillages, en rayons. Exagération : pres au ras du sol, loin depuis l'espace. À sa vraie taille, l'Everest ne dépasserait que d'un millième de rayon. */
const MODELES = {
  terre: { grille: 'textures/monde/hauteur.png', fine: FRANCE, puissance: 1.6, amplitude: .0013888, base: 0, sommet: .0013888, pres: 5.1, loin: 8, pentes: 1.9, maille: 9.4e-5 },
  mars: { grille: 'textures/mars_hauteur.png', puissance: 1, amplitude: 29400 / 3390e3, base: -8200 / 3390e3, sommet: 21200 / 3390e3, pres: 4, loin: 5, pentes: 2.4, maille: 2e-4 },
  // Altitudes téléchargées à la demande (fabrique.js, BAS et HAUT) ; plat en attendant.
  lune: { demande: true, puissance: 1, amplitude: 20100 / 1737.4e3, base: -9200 / 1737.4e3, sommet: 10900 / 1737.4e3, pres: 2.6, loin: 3.5, pentes: 2.2, maille: 2e-4 },
};

/* Autour d'un site de mission, on descend bien plus bas : les hauteurs y sont relues dans l'image même que dessine TERRE_V, et le globe
   entier est décalé pour que le sol du site soit à l'altitude zéro. PLEIN et FIN : distances au site, en degrés. */
const CARTE = 4096, FENETRE = 28, PLEIN = 1, FIN = 1.9;
export const ecartDegres = (lat, lon, s) => Math.hypot(((lon - s.lon + 540) % 360 - 180) * Math.cos(s.lat * Math.PI / 180), lat - s.lat);

const ANNEAUX = 240, PAR_SECTEUR = ANNEAUX * 6;
let commune = null;
/* position = (cosinus, sinus, rang de l'anneau de 0 à 1) ; l'écartement des anneaux est calculé dans le shader. Les triangles se
   suivent par secteur, sur deux tours : on n'en dessine que la part tournée vers le regard. Une géométrie par astre, points partagés. */
export function toile() {
  if (!commune) {
    const p = [], f = [];
    for (let k = 0; k <= ANNEAUX; k++) for (let s = 0; s <= SECTEURS; s++) p.push(Math.cos(s / SECTEURS * Math.PI * 2), Math.sin(s / SECTEURS * Math.PI * 2), k / ANNEAUX);
    for (let n = 0; n < SECTEURS * 2; n++) for (let k = 0; k < ANNEAUX; k++) { const a = k * (SECTEURS + 1) + n % SECTEURS, b = a + SECTEURS + 1; f.push(a, b, b + 1, a, b + 1, a + 1); }
    commune = { p: new THREE.Float32BufferAttribute(p, 3), f: new THREE.Uint32BufferAttribute(f, 1) };
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', commune.p); g.setIndex(commune.f);
  g.setDrawRange(0, SECTEURS * PAR_SECTEUR);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.05); // les points ne sont à leur place que dans le shader
  return g;
}

// Quadrillages emboîtés : le premier plein, les suivants percés là où le précédent les couvre, avec deux mailles de recouvrement.
const TROU = DEMI / 2 - 2, fins = []; // fins[n] : nombre d'indices des n + 1 premiers niveaux
let grille = null;
function quadrillages() {
  if (grille) return grille;
  const p = [], f = [], n = DEMI * 2 + 1;
  for (let l = 0; l < NIVEAUX; l++) {
    const rang = new Int32Array(n * n).fill(-1), dans = (i, j) => l > 0 && Math.max(Math.abs(i), Math.abs(j)) < TROU;
    for (let j = -DEMI; j <= DEMI; j++) for (let i = -DEMI; i <= DEMI; i++) if (!dans(i, j)) { rang[(j + DEMI) * n + i + DEMI] = p.length / 3; p.push(i, j, l); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = rang[j * n + i], b = rang[j * n + i + 1], c = rang[(j + 1) * n + i + 1], d = rang[(j + 1) * n + i];
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) f.push(a, b, c, a, c, d);
    }
    fins.push(f.length);
  }
  grille = { p: new THREE.Int8BufferAttribute(p, 3), f: new THREE.Uint32BufferAttribute(f, 1) };
  return grille;
}
function geometrieGrille() {
  const { p, f } = quadrillages(), g = new THREE.BufferGeometry();
  g.setAttribute('position', p); g.setIndex(f);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.05);
  return g;
}
/* Un quadrillage est posé sur le plan qui touche l'astre au bout d'un axe. Vingt-six axes possibles, le plus proche de l'aplomb : on
   n'en change qu'après des milliers de kilomètres. */
const AXES = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) AXES.push(new THREE.Vector3(x, y, z).normalize());
const ici = new THREE.Vector3();
const PRES = .12; // hauteur, en rayons, sous laquelle on passe de la toile aux quadrillages

export class Relief {
  constructor(id) {
    Object.assign(this, MODELES[id], { id });
    const v = (x, y, z) => ({ value: new THREE.Vector3(x, y, z) });
    this.uniformes = {
      uRelief: { value: null }, uPentes: { value: 1 }, uDedans: { value: 0 }, uNadir: v(1, 0, 0), uEst: v(0, 0, -1), uNord: v(0, 1, 0),
      uCode: v(this.puissance, this.amplitude, this.base), uToile: { value: new THREE.Vector4(1, 1, 0, .01) },
      uGrille: { value: 0 }, uMorphe: { value: 0 }, uSous: { value: new THREE.Vector2() }, uNiveaux: { value: Array.from({ length: NIVEAUX }, () => new THREE.Vector4()) },
    };
    this.pret = new Promise((r) => { this.annoncer = r; }); this.attendu = null; // altitudes téléchargées ; site rejoint avant elles
    this.sites = []; this.decal = 0; // sites de mission ; décalage du globe, en rayons
    this.axe = null; this.toile = toile(); this.quadrille = null; // géométries de loin et de près
    this.lire();
  }

  // Demande une fois le relief qui n'est pas embarqué. Rend sa texture, ou rien si le réseau manque.
  async demander(textures) {
    const t = await textures.depuis(await hd.lire(`${this.id}_relief`));
    const points = await this.lireGrille(await hd.lire(`${this.id}_hauteur`));
    // Les hauteurs du site attendu d'abord : sans elles, l'altitude minimale est celle du reste de l'astre, et le vaisseau serait repoussé.
    if (points && this.attendu) await this.relever(this.attendu, true);
    this.points = points; this.annoncer();
    return t;
  }
  async lire() {
    if (this.demande) return;
    [this.points, this.serres] = await Promise.all([this.lireGrille(this.grille), this.fine && this.lireGrille(this.fine.grille)]);
  }
  async lireGrille(chemin) {
    try {
      const image = await (chemin instanceof Blob ? Promise.resolve(chemin) : fetch(chemin).then((r) => r.blob())).then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0);
      const d = x.getImageData(0, 0, image.width, image.height).data;
      const { width: l, height: h } = image, canal = (n) => Uint8Array.from({ length: d.length / 4 }, (_, k) => d[k * 4 + n]);
      image.close();
      return { l, h, v: canal(0), lieu: canal(1) };
    } catch (e) { console.warn('Altitudes absentes', e); }
  }

  // Le site le plus proche d'un point, et sa part : 1 à moins d'un degré, 0 au-delà ou tant que ses hauteurs ne sont pas lues.
  siteVers(lat, lon) {
    let site = null, d = Infinity;
    for (const s of this.sites) { const e = ecartDegres(lat, lon, s); if (e < d) { d = e; site = s; } }
    return { site, d, part: !site || (this.points && !site.hauteurs) ? 0 : 1 - smoothstep(d, PLEIN, FIN) };
  }
  async relever(site, avance = false) {
    if (site.hauteurs) return;
    if (!this.points && !avance) { this.attendu = site; return; }
    return site.lecture ??= (async () => {
      const b = this.demande ? await hd.lire(`${this.id}_relief`) : await fetch(`textures/4k/${this.id}_relief.jpg`).then((r) => r.blob());
      const h = FENETRE * 2, l = Math.ceil(FENETRE / Math.cos(site.lat * Math.PI / 180)) * 2;
      const x = Math.floor((site.lon + 180) / 360 * CARTE) - l / 2, y = Math.floor((90 - site.lat) / 360 * CARTE) - h / 2;
      const image = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const c = document.createElement('canvas'); c.width = l; c.height = h;
      const t = c.getContext('2d', { willReadFrequently: true });
      t.drawImage(image, -x, -y); t.drawImage(image, CARTE - x, -y); t.drawImage(image, -CARTE - x, -y); image.close(); // la carte fait le tour
      const d = t.getImageData(0, 0, l, h).data, lieu = Uint8Array.from({ length: l * h }, (_, k) => d[k * 4 + 2]), v = new Uint8Array(l * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v[j * l + i] = Math.max(v[j * l + i], lieu[clamp(j + b, 0, h - 1) * l + clamp(i + a, 0, l - 1)]);
      const g = { l, h, x, y, v, lieu };
      site.sol = this.lireSite(g, lieu, site.lat, site.lon) + this.decal;
      site.hauteurs = g;
    })().catch((e) => { console.warn('Hauteurs du site absentes', e); setTimeout(() => { site.lecture = null; }, 20000); });
  }
  lireSite(g, valeurs, lat, lon) {
    let x = (lon + 180) / 360 * CARTE - .5 - g.x; x -= Math.round((x - g.l / 2) / CARTE) * CARTE;
    return this.lireEn(g, valeurs, clamp(x, 0, g.l - 1.001), (90 - lat) / 360 * CARTE - .5 - g.y);
  }
  // À chaque image, avec le point survolé.
  approcher(lat, lon, alt) {
    const { site, d } = this.siteVers(lat, lon);
    if (site && d < 5 && alt < .3) this.relever(site);
    this.decal = site?.hauteurs ? (1 - smoothstep(d, 1.2, 3.5)) * (1 - smoothstep(alt, .05, .15)) * site.sol : 0;
    this.uniformes.uCode.value.z = this.base - this.decal;
  }

  exageration(alt) { return RELIEF.force * lerp(this.pres, this.loin, smoothstep(alt, .02, .4)); }

  // Hauteur en rayons, avant exagération : le plus haut des environs, ou le lieu même là où on le connaît (France).
  hauteur(lat, lon, lieu = false) {
    const proche = this.sites.length && this.points ? this.siteVers(lat, lon) : null;
    if (proche?.part === 1) { const g = proche.site.hauteurs; return this.lireSite(g, lieu ? g.lieu : g.v, lat, lon); }
    const g = this.points, f = this.serres, part = f ? this.fine.part(lat, lon) : 0;
    const large = g && part < 1 ? this.lireEn(g, g.v, (lon + 180) / 360 * g.l - .5, (90 - lat) / 180 * g.h - .5) : 0;
    if (proche?.part) { const s = proche.site.hauteurs; return lerp(large, this.lireSite(s, lieu ? s.lieu : s.v, lat, lon), proche.part); }
    if (!part) return large;
    return lerp(large, this.lireEn(f, lieu ? f.lieu : f.v, (lon - this.fine.ouest) / this.fine.pas - .5, (this.fine.nord - lat) / this.fine.pas - .5), part);
  }
  lireEn(g, valeurs, x, y) {
    y = clamp(y, 0, g.h - 1.001);
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, v = (m, n) => valeurs[n * g.l + (m + g.l) % g.l];
    return (lerp(lerp(v(i, j), v(i + 1, j), a), lerp(v(i, j + 1), v(i + 1, j + 1), a), b) / 255) ** this.puissance * this.amplitude + this.base - this.decal;
  }

  // Secteurs à dessiner : ceux que touche le cône du regard. Tous, dès qu'il contient l'aplomb ou le zénith.
  secteurs(geometrie, vers) {
    const u = this.uniformes, plat = Math.sqrt(Math.max(0, 1 - vers.dot(u.uNadir.value) ** 2)), sin = Math.sin(RELIEF.champ);
    if (sin >= plat * .995 || RELIEF.champ > 1.5) { geometrie.setDrawRange(0, SECTEURS * PAR_SECTEUR); return; }
    const demi = Math.asin(sin / plat) + .06, cap = Math.atan2(vers.dot(u.uNord.value), vers.dot(u.uEst.value)), tour = Math.PI * 2;
    const n = Math.min(SECTEURS, Math.ceil(demi * 2 / tour * SECTEURS) + 1), s = Math.floor(((cap - demi) / tour % 1 + 1) % 1 * SECTEURS) % SECTEURS;
    geometrie.setDrawRange(s * PAR_SECTEUR, n * PAR_SECTEUR);
  }

  // La géométrie à dessiner, après maj(). vers : le regard, dans le repère de l'astre.
  geometrie(vers) {
    if (this.uniformes.uGrille.value) return this.quadrille;
    this.secteurs(this.toile, vers);
    return this.toile;
  }

  // Pose les quadrillages. Leurs centres ne sautent que de deux mailles en deux mailles : les points, eux, ne bougent jamais.
  poser(n, alt, e) {
    const u = this.uniformes, mieux = AXES.reduce((x, y) => (y.dot(n) > x.dot(n) ? y : x));
    if (!this.axe || mieux.dot(n) > this.axe.dot(n) + .02) this.axe = mieux;
    const F = u.uNadir.value.copy(this.axe), U = u.uEst.value.set(F.z, 0, -F.x);
    if (U.lengthSq() < 1e-8) U.set(1, 0, 0);
    const V = u.uNord.value.crossVectors(F, U.normalize()), c = F.dot(n), sous = u.uSous.value.set(U.dot(n) / c, V.dot(n) / c);
    // Plus on est haut, plus la première maille est large ; avant d'en changer, elle a déjà pris la forme de la suivante.
    const f = Math.max(0, Math.log2(alt * .012 / this.maille)), k = Math.floor(f);
    u.uMorphe.value = smoothstep(f - k, .5, 1);
    const angle = Math.acos(clamp(c, -1, 1)) + Math.acos(1 / (1 + Math.max(alt, 0))) + Math.acos(1 / (1 + Math.max(0, this.sommet - this.decal) * e)) + .03;
    const portee = Math.tan(Math.min(angle, 1.5)) + Math.max(Math.abs(sous.x), Math.abs(sous.y));
    let nombre = 0;
    for (let l = 0; l < NIVEAUX; l++) {
      const m = this.maille * 2 ** (k + l);
      u.uNiveaux.value[l].set(Math.round(sous.x / (2 * m)) * 2 * m, Math.round(sous.y / (2 * m)) * 2 * m, m, 0);
      if (!nombre && m * (DEMI - 1) > portee) nombre = l + 1;
    }
    this.quadrille.setDrawRange(0, fins[(nombre || NIVEAUX) - 1]);
  }

  // Recentre la toile sous l'œil. inverse : du monde au repère de l'astre ; sol : hauteur dessinée sous l'œil.
  maj(oeil, inverse, alt, sol) {
    const u = this.uniformes, pres = alt < PRES * (u.uGrille.value ? 1.1 : 1);
    u.uPentes.value = this.pentes * Math.sqrt(RELIEF.force);
    u.uGrille.value = pres ? 1 : 0;
    if (pres) { this.quadrille ??= geometrieGrille(); this.poser(ici.copy(oeil).applyMatrix4(inverse).normalize(), alt, this.exageration(alt)); return; }
    const n = u.uNadir.value.copy(oeil).applyMatrix4(inverse).normalize(), est = u.uEst.value.set(n.z, 0, -n.x);
    if (est.lengthSq() < 1e-8) est.set(1, 0, 0);
    u.uNord.value.crossVectors(n, est.normalize());
    // Échelle (hauteur au-dessus du sol), étendue (jusque derrière l'horizon, sommets compris), exagération, écart relatif de deux anneaux.
    const e = this.exageration(alt), a = clamp(alt - sol, .002, 1), k = Math.asinh((Math.acos(1 / (1 + Math.max(alt, 0))) + Math.acos(1 / (1 + Math.max(0, this.sommet - this.decal) * e)) + .03) / a);
    u.uToile.value.set(a, k, e, k / ANNEAUX);
  }
}
