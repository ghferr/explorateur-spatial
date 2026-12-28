// Noms posés au sol (villes et fleuves de France, mers et cratères de la Lune) et balise de position.
import * as THREE from '../vendor/three.module.js';

// Nom, latitude, longitude, rang : 1 se lit de haut, 3 de tout près ; 4 et 5 : pays. Genre : 1 cours d'eau, 2 pays, 3 mission posée au sol.
// Le reste du monde vient de textures/monde/lieux.json.
const VILLES = [
  ['Paris', 48.857, 2.352, 1], ['Marseille', 43.297, 5.37, 1], ['Lyon', 45.76, 4.84, 1], ['Toulouse', 43.605, 1.444, 1], ['Bordeaux', 44.84, -.58, 1],
  ['Lille', 50.63, 3.07, 1], ['Strasbourg', 48.58, 7.75, 1], ['Nantes', 47.218, -1.554, 1], ['Brest', 48.39, -4.49, 1], ['Nice', 43.703, 7.266, 1], ['Ajaccio', 41.927, 8.737, 1],
  ['Rennes', 48.114, -1.68, 2], ['Montpellier', 43.611, 3.877, 2], ['Dijon', 47.322, 5.041, 2], ['Clermont-Ferrand', 45.777, 3.087, 2], ['Grenoble', 45.188, 5.724, 2],
  ['Reims', 49.258, 4.032, 2], ['Le Havre', 49.494, .108, 2], ['Rouen', 49.443, 1.1, 2], ['Caen', 49.183, -.371, 2], ['Tours', 47.394, .685, 2], ['Orléans', 47.903, 1.909, 2],
  ['Limoges', 45.833, 1.261, 2], ['Poitiers', 46.58, .34, 2], ['Nancy', 48.692, 6.184, 2], ['Metz', 49.119, 6.176, 2], ['Mulhouse', 47.75, 7.336, 2], ['Besançon', 47.238, 6.024, 2],
  ['Perpignan', 42.689, 2.895, 2], ['Toulon', 43.125, 5.93, 2], ['Bastia', 42.697, 9.451, 2], ['Bayonne', 43.493, -1.475, 2], ['Pau', 43.295, -.37, 2], ['La Rochelle', 46.16, -1.151, 2],
  ['Le Mans', 48.006, .2, 2], ['Amiens', 49.894, 2.296, 2], ['Angers', 47.473, -.554, 2], ['Saint-Étienne', 45.44, 4.387, 2], ['Calais', 50.951, 1.858, 2], ['Cherbourg', 49.639, -1.616, 2],
  ['Avignon', 43.949, 4.806, 3], ['Nîmes', 43.837, 4.36, 3], ['Valence', 44.933, 4.892, 3], ['Annecy', 45.899, 6.129, 3], ['Chambéry', 45.564, 5.918, 3], ['Troyes', 48.297, 4.074, 3],
  ['Bourges', 47.081, 2.399, 3], ['Nevers', 46.99, 3.159, 3], ['Moulins', 46.566, 3.333, 3], ['Quimper', 47.996, -4.102, 3], ['Lorient', 47.748, -3.366, 3], ['Vannes', 47.658, -2.76, 3],
  ['Saint-Malo', 48.649, -2.026, 3], ['Saint-Brieuc', 48.514, -2.765, 3], ['Niort', 46.323, -.465, 3], ['Angoulême', 45.648, .156, 3], ['Périgueux', 45.184, .721, 3], ['Agen', 44.203, .616, 3],
  ['Tarbes', 43.233, .078, 3], ['Carcassonne', 43.213, 2.352, 3], ['Albi', 43.929, 2.148, 3], ['Rodez', 44.35, 2.575, 3], ['Aurillac', 44.926, 2.443, 3], ['Le Puy-en-Velay', 45.043, 3.885, 3],
  ['Gap', 44.56, 6.08, 3], ['Cannes', 43.552, 7.017, 3], ['Colmar', 48.079, 7.358, 3], ['Épinal', 48.173, 6.45, 3], ['Belfort', 47.638, 6.863, 3], ['Chartres', 48.447, 1.489, 3],
  ['Mont Blanc', 45.833, 6.865, 2], ['Mont-Saint-Michel', 48.636, -1.511, 3],
  ['Seine', 49.1, 1.43, 2, 1], ['Loire', 47.38, 0, 2, 1], ['Rhône', 44.45, 4.71, 2, 1], ['Garonne', 44.4, .15, 2, 1], ['Rhin', 48.2, 7.64, 2, 1], ['Dordogne', 44.85, .35, 3, 1],
  ['Saône', 46.55, 4.92, 3, 1], ['Marne', 49.06, 3.65, 3, 1], ['Loire', 46.45, 3.95, 3, 1], ['Seine', 48.45, 3.2, 3, 1], ['Lac Léman', 46.45, 6.55, 2, 1], ['Gironde', 45.35, -.85, 3, 1],
];
const LUNE = [
  ['Océan des Tempêtes', 18, -57, 1, 1], ['Mer des Pluies', 33, -16, 1, 1], ['Mer de la Sérénité', 28, 17.5, 1, 1], ['Mer de la Tranquillité', 8.5, 31, 1, 1], ['Mer des Crises', 17, 59, 1, 1],
  ['Mer de la Fécondité', -8, 51, 2, 1], ['Mer du Nectar', -15, 35.5, 2, 1], ['Mer des Nuées', -21, -17, 1, 1], ['Mer des Humeurs', -24, -39, 2, 1], ['Mer du Froid', 56, 1, 2, 1],
  ['Tycho', -43.3, -11.4, 1], ['Copernic', 9.6, -20, 1], ['Kepler', 8.1, -38, 2], ['Aristarque', 23.7, -47.4, 2], ['Platon', 51.6, -9.4, 2], ['Clavius', -58.4, -14.4, 2], ['Langrenus', -8.9, 61, 2],
  ['Apollo 11 · 1969', .674, 23.473, 1, 3], ['Apollo 12 · 1969', -3.012, -23.422, 1, 3], ['Apollo 14 · 1971', -3.645, -17.471, 1, 3], ['Apollo 15 · 1971', 26.132, 3.634, 1, 3], ['Apollo 16 · 1972', -8.973, 15.5, 1, 3], ['Apollo 17 · 1972', 20.191, 30.772, 1, 3],
  ['Mer de Moscou', 27, 148, 1, 1], ['Tsiolkovski', -20.4, 129, 1], ['Mer Orientale', -19.4, -93, 1, 1],
];
const MARS = [
  ['Sojourner · 1997', 19.1, -33.22, 1, 3], ['Spirit · 2004', -14.57, 175.47, 1, 3], ['Opportunity · 2004', -1.95, -5.53, 1, 3],
  ['Curiosity · 2012', -4.59, 137.44, 1, 3], ['Perseverance · 2021', 18.44, 77.45, 1, 3], ['Zhurong · 2021', 25.07, 109.93, 1, 3],
  ['Olympus Mons', 18.65, -133.8, 1], ['Valles Marineris', -13.9, -59.2, 1], ['Arsia Mons', -8.35, -120.1, 2], ['Pavonis Mons', 1.5, -112.9, 2], ['Ascraeus Mons', 11.9, -104.1, 2],
  ['Elysium Mons', 25, 147.2, 1], ['Hellas', -42.4, 70.5, 1], ['Syrtis Major', 8.4, 69.5, 1], ['Argyre', -49.7, -44, 2],
];
export const LIEUX = { mars: { liste: MARS, seuils: [0, 4, 1.2, .012] }, terre: { liste: VILLES, seuils: [0, .4, .1, .03, 3, .9] }, lune: { liste: LUNE, seuils: [0, 4, 1.2, .012] } };

const { clamp } = THREE.MathUtils;
const rad = Math.PI / 180, oeil = new THREE.Vector3(), vers = new THREE.Vector3(), M = new THREE.Matrix4();
// Point du sol dans le repère de l'astre, dont l'unité est le rayon.
export const auSol = (lat, lon, v = new THREE.Vector3()) => v.set(Math.cos(lat * rad) * Math.cos(lon * rad), Math.sin(lat * rad), -Math.cos(lat * rad) * Math.sin(lon * rad));
export const enDegres = (v) => [Math.atan2(v.y, Math.hypot(v.x, v.z)) / rad, Math.atan2(-v.z, v.x) / rad];

export function ecriteau(l, h, dessiner, ordre) {
  const c = document.createElement('canvas'); c.width = l; c.height = h;
  dessiner(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
  s.renderOrder = ordre;
  return s;
}

const SERRE = .09, PAYS = 2, MISSION = 3; // écart minimal entre deux noms, en radians
/* Communes de France (textures/france/communes.json), par classe de population : altitude sous laquelle leur nom apparaît, et distance
   où il s'efface, en hauteurs du vaisseau. À 15 km, tous les villages sont admis ; les plus peuplés prennent d'abord la place. */
const COMMUNE = 4, SEUILS = [.03, .012, .0075, .0045, .0034], PORTEES = [4, 2.5, 2, 1.4, 1.1], SERRE_COMMUNE = .072, NOMBRE = 40;
const MAILLE = .5, HAUT = Math.max(...SEUILS); // côté, en degrés, des cases où elles sont rangées

export class Reperes {
  constructor(astre) {
    Object.assign(this, { astre, lieux: [], prochain: 0, faits: 0 });
    this.ajouter(LIEUX[astre.id].liste);
    this.communes = null; this.actives = new Set(); // rangées par case ; celles qui ont un écriteau ou en attendent un
  }

  async lireCommunes() {
    this.communes = new Map();
    try {
      const liste = await fetch('textures/france/communes.json').then((r) => r.json()), deja = new Map(VILLES.map((v) => [v[0], v]));
      liste.forEach(([nom, lat, lon, classe], ordre) => {
        const v = deja.get(nom);
        if (v && Math.hypot(v[1] - lat, v[2] - lon) < .15) return; // déjà parmi les grandes villes
        const cle = `${Math.floor(lat / MAILLE)}_${Math.floor(lon / MAILLE)}`;
        if (!this.communes.has(cle)) this.communes.set(cle, []);
        this.communes.get(cle).push({ nom, lat, lon, ordre, classe, genre: COMMUNE, p: auSol(lat, lon), d: new THREE.Vector3(), s: null, o: 0, voulu: 0 });
      });
    } catch (e) { console.warn('Communes absentes', e); }
  }

  ajouter(liste) {
    const { seuils } = LIEUX[this.astre.id];
    this.lieux.push(...liste.map(([nom, lat, lon, rang, genre]) => ({ nom, lat, lon, p: auSol(lat, lon), d: new THREE.Vector3(), rang: genre === PAYS ? rang - 4 : genre === MISSION ? 0 : rang, seuil: seuils[rang], genre, s: null, o: 0, voulu: 0 })));
    this.lieux.sort((a, b) => a.rang - b.rang); // les plus importants d'abord : ils prennent la place
  }

  // regard : direction, dans le monde ; les communes ne sont nommées que de ce côté.
  maj(position, montrer, dt = 1 / 60, regard = null) {
    const { sol, r } = this.astre, alt = this.astre.altitude(position) / r;
    oeil.copy(position).applyMatrix4(M.copy(sol.matrixWorld).invert());
    if ((this.prochain -= dt) <= 0) { this.prochain = .15;
      const pris = this.choisir(alt, montrer);
      if (this.astre.altFrance) this.choisirCommunes(alt, montrer, pris, regard && vers.copy(regard).transformDirection(M));
    }
    let neufs = 2; // deux écriteaux dessinés par image au plus
    for (const x of [...this.lieux, ...this.actives]) {
      if (!x.voulu && !x.s) { this.actives.delete(x); continue; }
      if (!x.s) { if (!neufs) continue; neufs--; x.s = this.creer(x); this.faits++; }
      x.o += clamp(x.voulu - x.o, -dt * 4, dt * 4);
      if (x.o <= .01 && !x.voulu) {
        x.s.visible = false; x.o = 0;
        if (this.faits > 120) { x.s.removeFromParent(); x.s.material.map.dispose(); x.s.material.dispose(); x.s = null; this.faits--; }
        continue;
      }
      x.s.position.copy(x.p).multiplyScalar(1 + this.astre.reliefDe(x.lat, x.lon, alt, true));
      const d = oeil.distanceTo(x.s.position);
      x.s.visible = true;
      x.s.material.opacity = x.o * .95;
      const taille = x.genre === COMMUNE ? .8 : 1;
      x.s.scale.set(d * .2 * taille, d * .05 * taille, 1);
    }
  }

  // Quels noms montrer : au-dessus de l'horizon, pas trop loin, assez bas pour leur rang, et sans se chevaucher.
  choisir(alt, montrer) {
    const pris = [];
    for (const x of this.lieux) {
      x.voulu = 0;
      if (!montrer || alt > x.seuil || oeil.dot(x.p) < 1.0005) continue;
      const d = oeil.distanceTo(x.p);
      let o = Math.min(1, (x.seuil - alt) / x.seuil * 4, 3 - d / Math.max(alt * 4, .01));
      if (x.genre === PAYS) o = Math.min(o, (alt - .1) / .05); // de près, le nom des villes suffit
      if (o <= 0) continue;
      x.d.copy(x.p).sub(oeil).divideScalar(d);
      if (pris.length >= 45 || pris.some((y) => y.d.distanceToSquared(x.d) < SERRE * SERRE)) continue;
      pris.push(x); x.voulu = o;
    }
    return pris;
  }

  // Ensuite, dans la place qui reste, les communes des environs, devant soi, de la plus peuplée à la plus petite.
  choisirCommunes(alt, montrer, pris, regard) {
    for (const x of this.actives) x.voulu = 0;
    if (!montrer || alt > HAUT) return;
    if (!this.communes) { this.lireCommunes(); return; }
    const [lat, lon] = enDegres(oeil), l = [], n = Math.ceil(1.6 / MAILLE), m = Math.ceil(2.4 / MAILLE), i = Math.floor(lat / MAILLE), j = Math.floor(lon / MAILLE);
    for (let a = i - n; a <= i + n; a++) for (let b = j - m; b <= j + m; b++) for (const x of this.communes.get(`${a}_${b}`) ?? []) {
      const seuil = SEUILS[x.classe];
      if (alt > seuil) continue;
      const d = oeil.distanceTo(x.p), o = Math.min(1, (seuil - alt) / seuil * 4, 3 - d / Math.min(alt * PORTEES[x.classe], .009));
      if (o <= 0) continue;
      x.d.copy(x.p).sub(oeil).divideScalar(d);
      if (regard && x.d.dot(regard) < .25) continue;
      x.futur = o; l.push(x);
    }
    l.sort((a, b) => a.ordre - b.ordre);
    let reste = NOMBRE;
    for (const x of l) {
      if (pris.some((y) => y.d.distanceToSquared(x.d) < SERRE_COMMUNE * SERRE_COMMUNE)) continue;
      pris.push(x); x.voulu = x.futur; this.actives.add(x);
      if (!--reste) break;
    }
  }

  creer({ nom, genre }) {
    const eau = genre === 1, pays = genre === PAYS, mission = genre === MISSION, point = !genre || genre === COMMUNE;
    const s = ecriteau(384, 96, (x) => {
      x.font = `${eau ? 'italic 500' : pays ? '700' : '600'} ${pays ? 44 : 40}px system-ui, sans-serif`; x.textAlign = 'center';
      x.lineWidth = 7; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,8,20,.85)'; x.fillStyle = eau ? '#9fdcff' : pays ? '#ffe3a3' : mission ? '#ffb35c' : '#fff';
      x.strokeText(nom, 192, 52, 370); x.fillText(nom, 192, 52, 370);
      if (point || mission) { x.beginPath(); if (mission) { x.moveTo(178, 70); x.lineTo(206, 70); x.lineTo(192, 92); x.closePath(); } else x.arc(192, 82, 8, 0, 7); x.stroke(); x.fill(); }
    }, 6);
    s.center.set(.5, mission ? .05 : point ? .146 : .5);
    this.astre.sol.add(s);
    return s;
  }
}

// « Vous êtes ici » : taille apparente constante ; de l'autre côté du globe, elle se devine à travers lui.
export class Balise {
  constructor(astre) {
    this.astre = astre; this.lieu = null; this.p = new THREE.Vector3();
    this.rond = ecriteau(128, 128, (x) => {
      x.fillStyle = 'rgba(255,60,90,.28)'; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill();
      x.fillStyle = '#ff2f5e'; x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(64, 64, 25, 0, 7); x.fill(); x.stroke();
    }, 8);
    this.nom = ecriteau(384, 96, (x) => {
      x.fillStyle = '#ff2f5e'; x.beginPath(); x.roundRect(32, 8, 320, 66, 20); x.fill();
      x.beginPath(); x.moveTo(178, 72); x.lineTo(206, 72); x.lineTo(192, 92); x.fill();
      x.font = '600 40px system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText('Vous êtes ici', 192, 55);
    }, 9);
    this.nom.center.set(.5, -.28);
    for (const s of [this.rond, this.nom]) { s.visible = false; astre.sol.add(s); }
  }

  placer(lat, lon) { this.lieu = [lat, lon]; auSol(lat, lon, this.p); }

  maj(position, temps, montrer) {
    const { sol } = this.astre;
    oeil.copy(position).applyMatrix4(M.copy(sol.matrixWorld).invert());
    if (this.lieu) for (const s of [this.rond, this.nom]) s.position.copy(this.p).multiplyScalar(1 + this.astre.reliefDe(...this.lieu, this.astre.altitude(position) / this.astre.r, true));
    const d = oeil.distanceTo(this.p), vu = oeil.dot(this.p) > 1, oui = !!this.lieu && montrer && d < 40;
    this.rond.visible = this.nom.visible = oui;
    if (!oui) return;
    this.rond.scale.setScalar(d * .055 * (1 + .18 * Math.sin(temps * 4)));
    this.nom.scale.set(d * .2, d * .05, 1);
    this.rond.material.opacity = vu ? 1 : .4; this.nom.material.opacity = vu ? .95 : .3;
  }
}
