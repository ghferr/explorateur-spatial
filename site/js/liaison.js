// Tablette et casque reliés : la tablette pilote et décrit le vol, le casque le reproduit ; chacun garde son propre regard.
import * as THREE from '../vendor/three.module.js';

const RETARD = 90;    // ms : le casque montre le vol avec ce léger recul, pour glisser entre deux messages au lieu de sauter
const SILENCE = 4000; // ms sans nouvelles : la liaison est tenue pour perdue
export const PARTAGES = ['jour', 'nuages', 'relief', 'lieux', 'noms', 'orbites', 'rotation']; // réglages imposés par la tablette
const court = (x) => Number(x.toPrecision(9)); // le mètre près, à l'échelle du Système solaire
const lerp = THREE.MathUtils.lerp, q1 = new THREE.Quaternion();
const melanger = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));

// L'état du vol. touche : [rang, identifiant] de la dernière touche du tableau de bord pressée.
export function decrire(nav, lunes, orbites, temps, commande, reglages, touche, photo = '') {
  // Position donnée par rapport à l'astre proche : sur une orbite rapide, elle resterait sinon imprécise entre deux messages.
  const pres = nav.manuel || nav.mode === 'trajet' ? nav.plusProche() : nav.astre;
  return JSON.stringify({
    h: Math.round(performance.now()), monde: nav.monde, astre: nav.astre.id, mode: nav.mode, saut: !!nav.saut, cockpit: nav.cockpit, captif: nav.captif, lieu: !!nav.lieu,
    pres: pres.id, annees: orbites.annees, p: nav.p.clone().sub(pres.centre).toArray().map(court), q: nav.q.toArray().map(court),
    n: [nav.alt, nav.altVisee, nav.fondu, nav.vitesse, nav.poussee, temps, nav.moteur].map(court),
    c: [commande.lateral, commande.avant, commande.virer, commande.zoom].map((x) => court(THREE.MathUtils.clamp(x, -1, 1))),
    tours: nav.mondes.systeme.map((s) => court(s.tour)), lunes: lunes.flatMap((l) => l.liste.map((x) => court(x.phase))),
    r: PARTAGES.map((k) => reglages[k]), touche, photo,
  });
}

export class Suivi {
  constructor() { this.etats = []; this.recuA = -Infinity; this.avance = -Infinity; this.commande = { lateral: 0, avant: 0, virer: 0, zoom: 0 }; }

  recevoir(texte) {
    const e = JSON.parse(texte), t = performance.now(), dernier = this.etats.at(-1);
    if (dernier && (e.h < dernier.h || t - this.recuA > SILENCE)) { this.etats.length = 0; this.avance = -Infinity; } // la tablette a redémarré
    this.recuA = t;
    // Écart entre les deux horloges : le message le moins retardé fait foi ; il s'oublie peu à peu, les horloges dérivant.
    this.avance = Math.max(this.avance - .02, e.h - t);
    this.etats.push(e);
    if (this.etats.length > 40) this.etats.shift();
  }

  get actif() { return this.etats.length > 0 && performance.now() - this.recuA < SILENCE; }
  oublier() { this.etats.length = 0; }

  // Place le vaisseau et les astres comme sur la tablette. Rend l'état montré.
  appliquer(nav, lunes, orbites) {
    const l = this.etats, h = performance.now() + this.avance - RETARD;
    while (l.length > 1 && l[1].h <= h) l.shift();
    const a = l[0], b = l[1] && l[1].monde === a.monde && l[1].pres === a.pres ? l[1] : a, k = b === a ? 0 : THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);
    if (nav.monde !== a.monde) { nav.monde = a.monde; nav.echelle = 0; }
    nav.astre = nav.trouver(a.astre); nav.mode = a.mode; nav.saut = a.saut ? {} : null; nav.cockpit = a.cockpit; nav.captif = a.captif ?? ''; nav.lieu = a.lieu;
    orbites.annees = lerp(a.annees, b.annees, k); orbites.placer();
    nav.p.fromArray(melanger(a.p, b.p, k)).add(nav.trouver(a.pres).centre);
    nav.q.fromArray(a.q).slerp(q1.fromArray(b.q), k).normalize();
    [nav.alt, nav.altVisee, nav.fondu, nav.vitesse, nav.poussee, this.temps, nav.moteur] = melanger(a.n, b.n, k);
    const c = melanger(a.c, b.c, k);
    Object.assign(this.commande, { lateral: c[0], avant: c[1], virer: c[2], zoom: c[3] });
    const tours = melanger(a.tours, b.tours, k), phases = melanger(a.lunes, b.lunes, k);
    nav.mondes.systeme.forEach((s, i) => { s.tour = tours[i]; s.fige = true; });
    let i = 0;
    for (const g of lunes) for (const x of g.liste) x.phase = phases[i++];
    for (const g of lunes) g.placer();
    return a;
  }

  // Liaison perdue ou quittée : le casque reprend la main là où il est.
  rendre(nav) {
    this.oublier();
    nav.saut = null; nav.but = null; nav.captif = ''; nav.moteur = 0; nav.fondu = 0; nav.poussee = 0; nav.vitesse = 0; nav.barre = [0, 0];
    for (const s of nav.mondes.systeme) s.fige = false;
    if (nav.cockpit) nav.mode = 'pilotage'; else { nav.mode = 'orbite'; nav.reprendre(); }
  }
}
