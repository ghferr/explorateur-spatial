// Déplacements : orbite et survol autour d'un astre, trajets, vol libre, changement d'échelle.
import * as THREE from '../vendor/three.module.js';
import { RAYON } from './donnees.js';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), m = new THREE.Matrix4();
const AX = V().set(1, 0, 0), AY = V().set(0, 1, 0), AZ = V().set(0, 0, 1), QT = new THREE.Quaternion(), QR = new THREE.Quaternion(), V4 = new THREE.Quaternion(); // V4 : le regard, en vol
const doux = (x) => x * x * x * (x * (6 * x - 15) + 10);

const PALIERS = [20, 100, 300, 700, 2000, 10000]; // altitudes proposées, en km
// De combien se tenir en arrière d'un lieu pour le voir en entier au bas de l'image ; tout en rayons de l'astre.
export const recul = (alt, rayon) => Math.max(alt * 1.6, rayon && alt * 1.35 + rayon);
const PALIERS_SITE = { lune: [10, 2], mars: [15, 4] }; // et au-dessus des sites de mission
const PALIERS_FRANCE = [15, 8];                    // plus bas, au-dessus de la France seulement : rangs -1 et -2
const HAUT_GEANTES = 50000;                       // de plus autour des géantes, où 10 000 km reste au ras des nuages
const TERRE_LUNE = 500000, HAUT_DUO = 7;            // de plus autour de la Terre, pour la voir avec la Lune ; en rayons, car leurs distances sont raccourcies
const PORTEE = 1.5, CAPTURE = 1.2;     // hauteur, en rayons, sous laquelle un astre peut être suivi
/* Vitesse des déplacements autour d'un astre, en rayons par seconde, selon la hauteur en rayons. Moins que proportionnelle : au ras du sol
   on avance franchement (9 km/s à 8 km de la Terre), de loin un tour prend au moins 25 secondes. */
export const rythme = (h) => Math.min(.25, .17 * Math.max(h, 1e-4) ** .69);
export const BOOSTER = 4; // fois plus vite, tant qu'on tient la touche
const CROISIERE = .6;   // poussée prise en le suivant
const nombre = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 3 });
export const enKm = (km) => `${nombre.format(km)} km`;

export class Navigation {
  constructor(mondes) {
    this.mondes = mondes; // { systeme: [...], galaxies: [...] }
    this.milieux = [];    // ceinture et anneaux : on y est « près » de quelque chose même loin d'un astre
    this.but = null;      // place d'arrivée choisie à la main (anneaux, ceinture, piliers), au lieu d'une orbite
    this.allure = 1;      // réglage de vitesse
    this.sensibilite = 1; // réglage du pilotage : virages et montée en vitesse
    this.tenue = [0, 0];  // depuis combien de temps chaque sens du manche est tenu, de 0 à 1 ; signe : le sens
    this.moteur = 0;      // régime, de 0 à 1 : pour l'oreille et la manette des gaz
    this.lunes = [];      // familles de lunes (Lunes) : on s'en approche et on les suit en vol, sans qu'elles soient des destinations
    this.prise = null;    // astre suivi tant qu'un bouton du haut est tenu : { s, h }, h depuis son centre
    this.capture = true;  // réglage : près d'une planète ou d'une lune, elle nous prend en orbite ; libre() rend la liberté
    this.captif = '';     // nom de l'astre qui nous retient
    this.echappe = null;  // astre quitté exprès : il ne nous reprend qu'une fois qu'on s'en est éloigné
    this.lien = null; this.accro = 0; this.fuite = 0; this.elan = 1; this.tenait = false; this.portee = null; this.sensPoussee = 0; this.recule = false;
    this.monde = 'systeme';
    this.p = V(); this.q = new THREE.Quaternion(); // le « vaisseau » : le regard s'y ajoute
    this.u = V(); this.t = V();                    // direction depuis l'astre ; cap
    this.mode = 'orbite'; this.echelle = 1; this.fondu = 0; this.vitesse = 0;
    this.auto = true;
    this.boost = 1;       // booster : jusqu'à BOOSTER fois plus vite
    this.glisse = V();    // déplacement de côté, vers le haut, en avant : adouci, de −1 à 1
    this.cockpit = false; this.poussee = 0; this.barre = [0, 0]; // vaisseau : pousse de −0,3 à 1, manche amorti
    this.arriver(this.trouver('terre'), V().set(1, 0, 1));
    this.poser();
  }

  get astres() { return this.mondes[this.monde]; }
  trouver(id) { return [...this.mondes.systeme, ...this.mondes.galaxies].find((x) => x.id === id); }
  mondeDe(astre) { return this.mondes.systeme.includes(astre) ? 'systeme' : 'galaxies'; }
  get manuel() { return this.mode === 'pilotage'; }
  // Tout ce qu'on peut frôler : astres et lunes des géantes.
  get corps() { return this.monde === 'systeme' ? [...this.astres, ...this.lunes.flatMap((l) => l.corps)] : this.astres; }
  max(s) { return s.max ?? s.repos * 2.5; } // altitude la plus haute autour d'un astre
  get enSurvol() { return this.mode === 'orbite' && this.altVisee <= this.astre.survol * 1.01; }

  // Monter et descendre n'ont de sens que près d'un astre, où il y a une altitude ; pas dans l'espace, ni parmi les anneaux.
  get enAltitude() {
    if (this.mode === 'trajet' || this.monde !== 'systeme') return false;
    if (!this.manuel) return !!this.astre.genre;
    if (this.prise) return true;
    const s = this.corpsProche();
    return !!s.genre && s.altitude(this.p) < s.surface * 2 && !this.milieux.some((x) => x.haut?.(this.p, a));
  }
  // Assez bas pour regarder l'horizon plutôt que l'astre.
  get rase() { return this.mode === 'orbite' && this.partSurvol(this.alt) > .5; }

  // Choisit la place d'arrivée : astre aux deux tiers éclairé, légèrement vu de dessus.
  arriver(astre, depuis) {
    this.astre = astre; this.but = null;
    this.alt = this.altVisee = astre.repos;
    if (astre.versFace) this.u.copy(astre.versFace).addScaledVector(b.set(0, 1, 0), .12).normalize(); // la Lune se présente comme vue de la Terre
    else if (astre.versSoleil && astre.genre !== 'soleil') {
      const s = astre.versSoleil;
      a.copy(s).applyAxisAngle(b.set(0, 1, 0), .95); c.copy(s).applyAxisAngle(b, -.95);
      this.u.copy(a.dot(depuis) > c.dot(depuis) ? a : c).addScaledVector(b, .28).normalize();
    } else {
      this.u.copy(depuis).addScaledVector(astre.haut, -depuis.dot(astre.haut));
      if (this.u.lengthSq() < 1e-4) this.u.set(1, 0, 0);
      this.u.normalize().addScaledVector(astre.haut, astre.incl ?? .62).normalize();
    }
    this.caper(astre.genre ? b.set(0, 1, 0) : astre.haut);
  }

  caper(vers) {
    this.t.copy(vers).addScaledVector(this.u, -vers.dot(this.u));
    if (this.t.lengthSq() < 1e-5) this.t.set(this.u.y, this.u.z, this.u.x).addScaledVector(this.u, -this.t.dot(this.u));
    this.t.normalize();
  }

  // Part de survol : 0 = on regarde le centre de l'astre ; 1 = on regarde l'horizon.
  partSurvol(alt) { const s = this.astre.survol * 1.6; return 1 - smoothstep(alt, s, s + (this.astre.repos - s) * .55); }

  pose(p, q) {
    if (this.but) { this.but(p, q); return; }
    const r = this.astre.surface, d = r * (1 + this.alt), k = this.partSurvol(this.alt);
    const angle = k * (this.astre.genre ? Math.asin(clamp(1 / (1 + this.alt), 0, 1)) * .93 : 1.15);
    p.copy(this.astre.centre).addScaledVector(this.u, d);
    a.copy(this.u).multiplyScalar(Math.cos(angle)).addScaledVector(this.t, -Math.sin(angle)); // arrière
    b.copy(this.t).multiplyScalar(Math.cos(angle)).addScaledVector(this.u, Math.sin(angle)); // haut
    c.crossVectors(b, a);
    q.setFromRotationMatrix(m.makeBasis(c, b, a));
  }
  poser() { this.pose(this.p, this.q); }

  // Altitude minimale d'un astre là où l'on se trouve.
  min(s) { return s.altMinEn?.(this.p) ?? s.altMin; }

  // Un endroit précis d'un astre, vu en oblique : depuis le sud, ou selon cadre = { cap, rayon } (Missions.cadrer). alt en rayons.
  allerLieu(astre, lat, lon, alt, cadre) {
    if (this.mode === 'trajet' || this.saut) return;
    if (this.monde !== 'systeme') { this.saut = { astre, monde: 'systeme', t: 0, fait: false, suite: () => this.allerLieu(astre, lat, lon, alt, cadre) }; return; }
    for (const s of this.astres) s.fige = s === astre; // l'endroit ne doit pas tourner pendant le trajet
    const nord = astre.versLieu(90, 0), avant = V().copy(this.p).sub(astre.centre), loin = avant.length() / astre.surface - 1;
    avant.normalize();
    this.astre = astre; this.but = null; this.alt = this.altVisee = alt;
    this.u.copy(astre.versLieu(lat, lon));
    this.caper(nord);
    if (cadre?.cap) { nord.copy(this.t).multiplyScalar(Math.cos(cadre.cap)).addScaledVector(astre.versLieu(0, lon + 90), Math.sin(cadre.cap)); this.caper(nord); }
    this.u.addScaledVector(this.t, -recul(alt, cadre?.rayon ?? 0) * this.partSurvol(alt)).normalize();
    this.caper(nord);
    this.partir(clamp(3.5 + Math.log2(1 + loin) * .7, 4, 8), this.cockpit ? 'pilotage' : 'orbite');
    const j = this.trajet, angle = avant.angleTo(this.u);
    if (loin < 4) j.mi.copy(avant).add(this.u).addScaledVector(this.t, .01).normalize().multiplyScalar(astre.surface * (1 + Math.max(loin, alt) * .6 + angle * .9)).add(astre.centre);
    this.lieu = true; this.cible = { astre, lat, lon, cadre };
  }

  /* Une excursion : arriver à un beau point de vue, puis voler où l'on veut au manche, déjà en marche lente. Il n'y a ni orbite
     ni hauteur imposée : anneaux, ceinture et piliers se traversent. */
  excursion(id) {
    if (this.mode === 'trajet' || this.saut) return;
    const s = this.trouver(id), monde = this.mondeDe(s);
    if (this.monde !== monde) { this.saut = { astre: s, monde, t: 0, fait: false, suite: () => this.excursion(id) }; return; }
    this.lieu = false;
    for (const x of this.astres) x.fige = false;
    this.arriver(s, V().copy(this.p).sub(s.centre).normalize());
    this.but = this[{ saturne: 'vueAnneaux', ceinture: 'vueCeinture', piliers: 'vuePiliers' }[id]](s);
    this.partir(clamp(3.5 + Math.log2(1 + this.p.distanceTo(s.centre) / s.r) * .55, 4.5, 8), 'pilotage');
    this.trajet.poussee = this.auto ? .3 : 0;
  }
  // Placer l'œil en p, tourné vers une cible.
  regarder(p, q, cible, haut) { a.copy(p).sub(cible).normalize(); c.crossVectors(haut, a).normalize(); b.crossVectors(a, c); q.setFromRotationMatrix(m.makeBasis(c, b, a)); }
  // Face éclairée des anneaux, dans le sens où ils tournent, Saturne sur le côté.
  vueAnneaux(s) {
    const e1 = V().set(0, 0, 1), e2 = V().crossVectors(s.axe, e1), l = s.versSoleil; // l'axe des planètes penche autour de z
    const phi = Math.atan2(l.dot(e2), l.dot(e1)) + .8, n = V().addScaledVector(e1, Math.cos(phi)).addScaledVector(e2, Math.sin(phi));
    const haut = V().copy(s.axe).multiplyScalar(l.dot(s.axe) < 0 ? -1 : 1), le = V().crossVectors(s.axe, n);
    return (p, q) => { p.copy(s.centre).addScaledVector(n, 1.7 * s.r).addScaledVector(haut, .022 * s.r); this.regarder(p, q, V().copy(p).addScaledVector(le, 1).addScaledVector(n, -.25).addScaledVector(haut, -.12), haut); };
  }
  // Derrière Cérès, dans l'axe de la ceinture.
  vueCeinture(s) {
    return (p, q) => { const n = V().copy(s.centre).setY(0).normalize(), le = V().crossVectors(AY, n); p.copy(s.centre).addScaledVector(le, -4 * s.r).addScaledVector(n, 1.7 * s.r).addScaledVector(AY, .7 * s.r); this.regarder(p, q, V().copy(s.centre).addScaledVector(n, 1.1 * s.r), AY); };
  }
  // Au cœur de la nébuleuse, face à l'arche.
  vuePiliers(s) {
    return (p, q) => { p.set(.13, .06, .5).multiplyScalar(s.r).add(s.centre); this.regarder(p, q, V().set(-.04, .04, -.4).multiplyScalar(s.r).add(s.centre), AY); };
  }

  // Tout le système vu de haut.
  ensemble() {
    if (this.mode === 'trajet' || this.saut) return;
    const s = this.trouver('soleil');
    if (this.monde !== 'systeme') { this.saut = { astre: s, monde: 'systeme', t: 0, fait: false, suite: () => this.ensemble() }; return; }
    this.lieu = false; this.but = null;
    for (const x of this.astres) x.fige = false;
    this.astre = s; this.alt = this.altVisee = 29.5;
    this.u.copy(this.p).setY(0);
    if (this.u.lengthSq() < 1) this.u.set(1, 0, 0);
    this.u.normalize().setY(.6).normalize();
    this.caper(V().set(0, 1, 0));
    this.partir(7, this.cockpit ? 'pilotage' : 'orbite');
  }

  /* Les astres avancent sur leur orbite (bouger) : le vaisseau suit celui qu'il accompagne, sinon une planète lui filerait
     sous les pieds. En manuel, l'entraînement s'efface en s'éloignant ; dans la ceinture, on tourne avec elle. */
  entrainer(bouger) {
    if (this.monde !== 'systeme') { bouger(); return; }
    const j = this.mode === 'trajet' ? this.trajet : null, s = this.manuel ? this.plusProche() : this.astre;
    const c0 = s.centre.clone(), a0 = s.angle ?? 0, o0 = j?.origine.centre.clone(), g = this.milieux.find((x) => x.ceres), g0 = g?.angle;
    const k = this.manuel ? 1 - smoothstep(s.altitude(this.p) / s.surface, 4, 12) : 1, kg = this.manuel && g ? (1 - k) * (1 - smoothstep(g.distance(this.p), 3, 15)) : 0;
    bouger();
    const d = s.centre.clone().sub(c0), angle = ((s.angle ?? 0) - a0) * k;
    const suivre = (p, q) => { p.addScaledVector(d, k); if (angle) { p.sub(s.centre).applyAxisAngle(AY, angle).add(s.centre); q.premultiply(QT.setFromAxisAngle(AY, angle)); } };
    if (angle) { this.u.applyAxisAngle(AY, angle); this.t.applyAxisAngle(AY, angle); }
    if (j) {
      const o = j.origine.centre.clone().sub(o0).multiplyScalar(j.poids);
      suivre(j.p1, j.q1); j.p0.add(o); j.mi.addScaledVector(d, .5).addScaledVector(o, .5);
    } else suivre(this.p, this.q);
    if (kg) { const x = (g.angle - g0) * kg; this.p.applyAxisAngle(AY, x); this.q.premultiply(QT.setFromAxisAngle(AY, x)); }
  }

  allerVers(astre) {
    if (!astre || this.mode === 'trajet' || this.saut) return;
    if (astre.excursion) { this.excursion(astre.id); return; }
    this.lieu = false;
    for (const s of this.astres) s.fige = false;
    const monde = this.mondeDe(astre);
    if (monde !== this.monde) { this.saut = { astre, monde, t: 0, fait: false }; return; }
    const depuis = V().copy(this.p).sub(astre.centre);
    this.arriver(astre, depuis.clone().normalize());
    this.partir(clamp(3.5 + Math.log2(1 + depuis.length() / astre.r) * .55, 4, 8), this.cockpit ? 'pilotage' : 'orbite');
  }

  // droit : simple changement de hauteur, le vaisseau garde son cap au lieu de pivoter vers sa route.
  partir(duree, fin = 'orbite', droit = false) {
    const p1 = V(), q1 = new THREE.Quaternion();
    this.pose(p1, q1);
    // La trajectoire s'élève au-dessus du plan des planètes pour ne rien traverser.
    const mi = V().addVectors(this.p, p1).multiplyScalar(.5), d = this.p.distanceTo(p1);
    mi.y += this.monde === 'systeme' && d > 30 ? d * .4 : 0;
    const origine = this.plusProche();
    if (this.monde === 'systeme' && d > 30 && origine.genre && origine.altitude(this.p) < origine.surface * 3) {
      // Destination cachée derrière l'astre quitté : on s'en écarte d'abord, au lieu d'en faire le tour à toute vitesse.
      const haut = V().copy(this.p).sub(origine.centre).normalize(), cache = -haut.dot(V().copy(p1).sub(this.p).normalize());
      if (cache > -.2) mi.addScaledVector(haut, d * (.5 * Math.max(0, cache) + .12));
    }
    const poids = 1 - smoothstep(origine.altitude(this.p) / origine.surface, 4, 12);
    this.trajet = { origine, poids, droit, tourne: droit ? 1 : 0, virage: 0, p0: this.p.clone(), q0: this.q.clone(), p1, q1, mi, duree, fin, t: 0,
      marge: Math.min(.2, ...[this.p, p1].map((x) => Math.min(...this.astres.map((s) => s.altitude(x) / s.surface)))) };
    this.mode = 'trajet';
  }

  voisin(sens) {
    const l = this.astres, i = l.indexOf(this.astre);
    this.allerVers(l[(i + sens + l.length) % l.length]);
  }
  changerDeMonde() { this.allerVers(this.trouver(this.monde === 'systeme' ? 'voielactee' : 'terre')); }

  survoler() {
    if (this.manuel) this.reprendre();
    // Sur Terre, assez bas pour que le relief se dresse, assez haut pour voir par-dessus.
    this.altVisee = this.enSurvol ? this.astre.repos : this.astre.genre === 'terre' ? Math.max(.015, this.min(this.astre) * 2) : this.astre.survol;
  }

  // Altitudes possibles autour de l'astre proche, en km : sa limite basse remplace celles qui passeraient dessous.
  paliers() {
    const s = this.manuel ? this.plusProche() : this.astre;
    if (!s.genre) return [];
    const bas = s.genre === 'terre' ? 0 : s.altMin * RAYON[s.id], l = PALIERS.filter((k) => k >= bas * .999);
    if (s.genre === 'gaz' && s.r > 3) l.push(HAUT_GEANTES);
    if (s.genre === 'terre') l.push(TERRE_LUNE);
    return bas > PALIERS[0] ? [...(l[0] <= bas * 1.001 ? [] : [bas]), ...l] : l;
  }
  // Tous les rangs, du plus bas au plus haut, et l'altitude de chacun.
  get enFrance() {
    const s = this.manuel ? this.plusProche() : this.astre, c = this.devant();
    return !!s.enFrance?.(this.p) || !!c?.astre.enFrance?.(c.astre.versLieu(c.lat, c.lon).add(c.astre.centre));
  }
  /* L'endroit choisi (France, Ma position), tant qu'on l'a encore devant soi. On le regarde en oblique, de loin : descendre à la
     verticale mènerait ailleurs, en Algérie depuis la vue de la France. */
  devant() {
    const l = this.cible;
    if (!l || !this.lieu || this.lieuDuo || (this.manuel && !this.cockpit) || this.mode === 'trajet' || (this.manuel ? this.plusProche() : this.astre) !== l.astre) return null;
    const vers = l.astre.versLieu(l.lat, l.lon), u = V().copy(this.p).sub(l.astre.centre), alt = u.length() / l.astre.surface - 1;
    if (vers.angleTo(u.normalize()) > Math.max(alt * 2.2, recul(alt, l.cadre?.rayon ?? 0) * 1.2) + .001 || vers.clone().sub(u).dot(V().set(0, 0, -1).applyQuaternion(this.q)) < 0) return null;
    return l;
  }
  // Le site de mission survolé, ou celui qu'on vient de rejoindre et qu'on a devant soi.
  get site() {
    const s = this.manuel ? this.plusProche() : this.astre, c = this.devant();
    return s.enSite?.(this.p) ?? c?.astre.enSite?.(c.astre.versLieu(c.lat, c.lon).add(c.astre.centre)) ?? null;
  }
  get paliersBas() { const s = this.manuel ? this.plusProche() : this.astre; return this.enFrance ? PALIERS_FRANCE : this.site ? PALIERS_SITE[s.id] : []; }
  rangs() { return [...(this.paliersBas.length ? [-2, -1] : []), ...this.paliers().keys()]; }
  palier(rang) { return rang < 0 ? this.paliersBas[-rang - 1] : this.paliers()[rang]; }
  // Rejoindre un palier à la verticale de l'endroit où l'on est.
  altitude(rang) {
    const km = this.palier(rang);
    if (!km || this.mode === 'trajet' || this.saut) return;
    if (km === TERRE_LUNE) { this.duo(); return; }
    const but = this.devant();
    // En descendant, ou au-dessus d'un site de mission, l'endroit visé reste devant soi ; sinon on monte tout droit.
    if (but && (km / RAYON[but.astre.id] < this.astre.altitude(this.p) / this.astre.surface || (rang < 0 && this.site))) {
      const u = but.astre.versLieu(but.lat, but.lon);
      this.allerLieu(but.astre, but.lat, but.lon, Math.max(km / RAYON[but.astre.id], but.astre.altMinEn(u.add(but.astre.centre))), but.cadre);
      return;
    }
    if (this.lieuDuo) this.lieu = this.lieuDuo = false; // on quitte cette vue : la Terre peut de nouveau défiler
    const s = this.manuel ? this.plusProche() : this.astre, alt = clamp(km / RAYON[s.id], this.min(s), this.max(s));
    if (this.mode === 'orbite') { this.altVisee = Math.min(alt, km / RAYON[s.id]); return; }
    // En manuel, le vaisseau s'y rend en gardant son cap, puis rend la main.
    const fin = this.mode, ecart = Math.abs(Math.log(alt / Math.max(s.altitude(this.p) / s.surface, 1e-4)));
    this.astre = s; this.alt = this.altVisee = alt;
    this.u.copy(this.p).sub(s.centre).normalize();
    this.caper(V().set(0, 1, -1).applyQuaternion(this.q)); // le nez et le haut du vaisseau, ramenés à l'horizontale
    this.partir(clamp(2 + ecart * .6, 2.5, 6), fin, true);
  }

  // La Terre au centre, la Lune derrière elle sur le côté, toutes deux éclairées.
  duo() {
    const s = this.trouver('terre'), l = this.trouver('lune'), vers = V().copy(l.centre).sub(s.centre).normalize(), jour = s.versSoleil;
    const cote = V().copy(jour).addScaledVector(vers, -jour.dot(vers)), avant = V().copy(this.p).sub(s.centre);
    if (cote.lengthSq() < 1e-4) cote.crossVectors(vers, AY);
    cote.normalize();
    // Quand la Lune passe du côté du Soleil, on se décale davantage pour ne pas regarder leur face de nuit.
    for (const degres of [27, 35, 43, 50]) {
      const x = degres * Math.PI / 180;
      this.u.copy(vers).multiplyScalar(-Math.cos(x)).addScaledVector(cote, Math.sin(x)).normalize();
      if (this.u.dot(jour) > .2) break;
    }
    const loin = avant.length() / s.surface - 1, angle = avant.normalize().angleTo(this.u);
    this.astre = s; this.but = null; this.alt = this.altVisee = HAUT_DUO;
    this.caper(AY);
    this.partir(6, this.cockpit || this.manuel ? 'pilotage' : 'orbite');
    this.trajet.mi.copy(avant).add(this.u).addScaledVector(this.t, .01).normalize().multiplyScalar(s.surface * (1 + Math.max(loin, HAUT_DUO) * .6 + angle * .9)).add(s.centre); // sans traverser la Terre
    this.lieu = this.lieuDuo = true; // la vue ne tourne pas d'elle-même, sinon la Lune sortirait du champ
  }

  // S'approcher (facteur < 1) ou s'éloigner d'un cran.
  cran(facteur) {
    if (this.mode === 'pilotage') { this.poussee = clamp(this.poussee + (facteur < 1 ? .25 : -.25), 0, 1); return; }
    if (this.mode !== 'orbite') return;
    this.altVisee = clamp(this.altVisee * facteur, this.min(this.astre), this.max(this.astre));
  }

  // En distance vraie : comparée à la taille, le Soleil l'emporterait près de Mercure.
  plusProche() {
    return this.astres.reduce((x, y) => (y.altitude(this.p) < x.altitude(this.p) ? y : x));
  }

  corpsProche() { return this.corps.reduce((x, y) => (y.altitude(this.p) < x.altitude(this.p) ? y : x)); }

  // Du vol libre à l'orbite, et retour : même pilotage à bord ou non.
  libre() {
    if (this.captif && this.prise) { // retenu par un astre : on lui échappe, dans l'élan
      this.echappe = this.prise.s; this.prise = null; this.captif = ''; this.fuite = 3; this.poussee = Math.max(this.poussee, .75);
    } else if (this.manuel) this.reprendre();
    else if (this.mode === 'orbite') { this.mode = 'pilotage'; this.poussee = 0; this.echappe = this.corpsProche(); }
  }

  // Monter à bord ou quitter le vaisseau, sans bouger.
  embarquer() {
    // En sortant, on retrouve ce qu'on faisait avant de monter : vol libre ou orbite.
    if (!this.cockpit) this.volait = this.manuel;
    this.cockpit = !this.cockpit;
    if (this.manuel) { if (!this.cockpit && !this.volait) this.reprendre(); return; }
    this.poussee = 0; this.barre = [0, 0];
    if (this.cockpit && this.mode === 'orbite') { this.mode = 'pilotage'; this.echappe = this.corpsProche(); }
    else if (this.mode === 'trajet') this.trajet.fin = this.cockpit || this.but ? 'pilotage' : 'orbite';
  }

  // Du vol libre à l'orbite de l'astre le plus proche, là où l'on se trouve.
  reprendre() {
    this.but = null;
    this.astre = this.plusProche();
    this.u.copy(this.p).sub(this.astre.centre).normalize();
    this.alt = this.altVisee = clamp(this.astre.altitude(this.p) / this.astre.surface, this.min(this.astre), this.astre.repos * 1.5);
    this.caper(a.set(0, 1, 0).applyQuaternion(this.q));
    this.partir(2.5, 'orbite', true);
  }

  /* e : { lateral, avant, virer, zoom } entre −1 et 1 (zoom > 0 : approcher) ; tenir : un bouton du haut est tenu ;
     gaz : accélérer ou ralentir, sans accrocher d'astre ; glisse : [droite, haut, avant], déplacement sans tourner ; boost ;
     tete : regard, dans le repère du vaisseau, vers lequel avancer. */
  maj(dt, e) {
    if (this.mode !== 'pilotage') { this.prise = this.portee = null; this.captif = ''; this.accro = this.fuite = 0; this.elan = 1; this.tenait = !!e.tenir; }
    if (this.saut) this.sauter(dt);
    if (this.mode === 'trajet') this.voyager(dt);
    else if (this.mode === 'pilotage') this.piloter(dt, e);
    else this.orbiter(dt, e);
    this.echeller(dt);
  }

  echeller(dt) {
    // Échelle ressentie : l'astre le plus proche paraît toujours à quelques mètres, d'où un vrai relief en stéréo.
    const alt = this.altitudeMin();
    // À bord, c'est la cabine qui donne le relief proche : l'astre doit sembler loin derrière la vitre.
    const cible = clamp(alt / (this.cockpit ? 30 : 4.5), .0001, 12);
    // Au-dessus des montagnes, le sol monte et descend sans cesse : l'échelle ne le suit que lentement, sinon le relief respire en stéréo.
    const rythme = Math.abs(Math.log(this.echelle / cible)) < .7 ? 1 : 5;
    this.echelle = this.echelle ? Math.exp(lerp(Math.log(this.echelle), Math.log(cible), 1 - Math.exp(-dt * rythme))) : cible;
    this.echelle = Math.min(this.echelle, alt / (this.cockpit ? 12 : 2.8)); // jamais au point que le menu entre dans le sol
  }

  // Hauteur au-dessus du relief dessiné, pour que les montagnes proches gardent leur distance ressentie.
  auDessus(s) { const h = s.altitude(this.p); return h > s.surface * .5 ? h : Math.max(h * .25, h - (s.reliefEn?.(this.p) ?? 0) * s.surface); }
  altitudeMin() { return Math.max(.0005, Math.min(...(this.monde === 'systeme' ? this.milieux.map((x) => x.distance(this.p)) : []), ...this.corps.map((x) => x.genre ? this.auDessus(x) : Math.max(x.altitude(this.p) * .6, .5)))); }

  // Ce qui règle l'allure en manuel : la distance de l'astre, ou celle des roches et des anneaux qu'on traverse.
  libreDe(proche) { return Math.max(Math.min(proche.altitude(this.p), ...(this.monde === 'systeme' ? this.milieux.map((x) => Math.max(x.distance(this.p), x.allure)) : [])), .001); }

  orbiter(dt, e) {
    const s = this.astre;
    // Une montagne ne relève l'altitude choisie que le temps de la franchir.
    if (this.altVisee !== this.altTenue) this.altVoulue = this.altVisee;
    this.altVisee = this.altTenue = clamp(this.altVoulue * Math.exp(-e.zoom * dt * 1.1), this.min(s), this.max(s));
    if (e.zoom) this.altVoulue = this.altVisee;
    this.alt = Math.exp(lerp(Math.log(this.alt), Math.log(this.altVisee), 1 - Math.exp(-dt * .9)));
    this.alt = Math.max(this.alt, this.min(s) * .8, (s.reliefEn?.(this.p) ?? 0) + .0002); // une montagne qui approche soulève le vaisseau sans attendre
    const k = this.partSurvol(this.alt), 
      // Sans bouger de soi-même au-dessus d'un endroit choisi, ni très bas ; lentement autour de la Lune, pour en garder la face.
      auto = !this.auto || this.lieu ? 0 : smoothstep(this.alt, .008, .02) * (s.versFace ? .15 : 1);
    const pas = rythme(this.alt) * this.allure, [tx, ty] = e.tirer ?? [0, 0], main = clamp(this.alt * 1.1, .0014, .9) * lerp(.4, 1, smoothstep(this.alt, .15, 1.2)), // l'astre suit le doigt
      derive = Math.min(1, this.allure) * lerp(.5, 1, smoothstep(this.alt, .15, 1.2));
    // De loin on tourne autour ; en survol on avance selon le cap.
    const cote = ((1 - k) * auto * .025 * derive + e.lateral * pas) * dt + tx * main;
    // Autour du Soleil, on reste du même côté du plan des planètes : on tourne comme autour d'une table.
    if (s.plat && k < .01) { this.u.applyAxisAngle(AY, cote); this.t.applyAxisAngle(AY, cote); } else this.u.applyAxisAngle(this.t, cote);
    this.u.normalize();
    const avance = (k * auto * derive * (s.genre ? .018 * clamp(this.alt / s.survol, .1, 1) : .05) + e.avant * pas) * dt + ty * main;
    a.crossVectors(this.u, this.t).normalize();
    this.u.applyAxisAngle(a, avance).normalize();
    this.t.applyAxisAngle(a, avance);
    if (e.virer) this.t.applyAxisAngle(this.u, -e.virer * dt * .7);
    this.caper(c.copy(this.t));
    this.poser();
    this.vitesse = 0;
    this.regime(.7 * Math.max(Math.abs(clamp(e.avant, -1, 1)), Math.abs(clamp(e.lateral, -1, 1)), Math.abs(clamp(e.zoom, -1, 1))), dt);
  }

  /* Vol libre, à bord ou non. Le manche oriente le vaisseau, la poussée le fait avancer : à bord, vers son nez, et la tête
     reste libre ; sinon, vers ce que l'on regarde (e.tete). e.avant > 0 : cabrer ; e.lateral ou e.virer > 0 : à droite ; e.zoom : poussée.
     Près d'un astre, un bouton du haut tenu suit sa courbure ; relâché, on file droit et on lui échappe. */
  piloter(dt, e) {
    if (this.prise?.capture && !this.corps.includes(this.prise.s)) this.prise = null; // on a changé de monde
    const proche = this.prise?.capture ? this.prise.s : this.corpsProche(), haut = V(), nez = V();
    if (this.prise?.capture) this.p.copy(proche.centre).add(this.prise.ou ??= this.p.clone().sub(proche.centre)); // il nous emporte, si vite qu'il aille
    else if (proche.glisse) this.p.addScaledVector(proche.glisse, 1 - smoothstep(proche.altitude(this.p) / proche.surface, 4, 18)); // une lune qui tourne nous emmène
    const alt = Math.max(proche.altitude(this.p), .001);
    const plan = this.monde === 'systeme' && !this.prise && this.milieux.find((x) => x.haut?.(this.p, haut));
    this.portee = proche.genre && !plan && alt < proche.surface * PORTEE ? proche : null;
    const vue = V4.copy(this.q); if (e.tete) vue.multiply(e.tete);
    this.accrocher(e, alt, vue);
    const tient = this.prise;
    this.captif = tient?.capture ? tient.s.nom : '';
    this.accro += ((tient ? 1 : 0) - this.accro) * (1 - Math.exp(-dt * 2.5));
    this.pousser(dt, clamp(e.zoom, -20, 20), tient, clamp(e.gaz ?? 0, -1, 1));
    this.manche(0, clamp(e.lateral + e.virer, -1, 1), dt);
    this.manche(1, clamp(e.avant, -1, 1), dt);
    const [x, y] = this.barre, tourner = (axe, angle) => this.q.multiply(QT.setFromAxisAngle(axe, angle));
    tourner(AY, -x * .5 * this.sensibilite * dt);
    tourner(AX, y * .38 * this.sensibilite * dt * (1 - this.accro));
    // Retour doux à l'horizontale (sol dessous, ou plan des planètes), avec un peu d'inclinaison dans les virages.
    const bas = proche.genre && alt < proche.surface * 2;
    if (!plan) { if (bas) haut.copy(this.p).sub(proche.centre).normalize(); else haut.set(0, 1, 0); }
    const lever = (angle) => tourner(AX, clamp(angle * Math.min(1, dt * 1.4), -.6 * dt, .6 * dt)); // sans brusquer : 35° par seconde au plus
    const pente = () => Math.asin(clamp(nez.set(0, 0, -1).applyQuaternion(this.q).dot(haut), -1, 1));
    this.fuite = tient || !bas || Math.abs(y) > .1 ? 0 : Math.max(0, this.fuite - dt);
    // Au ras des anneaux, manche lâché, le nez revient dans leur plan : on les longe sans effort.
    if (plan && Math.abs(y) < .05) tourner(AX, -pente() * Math.min(1, dt * .6));
    // Accroché, le nez vise un peu au-dessus du bord de l'astre ; à peine relâché, il se relève pour s'en aller.
    else if (tient) lever(-.6 * Math.acos(clamp(1 / (1 + alt / proche.surface), 0, 1)) - pente());
    else if (this.fuite) lever(Math.max(0, .15 - pente()));
    a.copy(haut).applyQuaternion(QT.copy(this.q).invert());
    if (a.x * a.x + a.y * a.y > .15) tourner(AZ, -(Math.atan2(a.x, a.y) + .14 * x) * Math.min(1, dt * .7));
    this.q.normalize();

    // En s'éloignant d'un astre, on prend de l'élan : lui échapper ne doit pas durer.
    pente(); // le nez
    vue.copy(this.q); if (e.tete) vue.multiply(e.tete);
    const cap = V().set(0, 0, -1).applyQuaternion(vue), monte = Math.asin(clamp(cap.dot(haut), -1, 1));
    this.glisse.lerp(a.fromArray(e.glisse ?? [0, 0, 0]), 1 - Math.exp(-dt * 5));
    const part = bas && !plan && !tient ? smoothstep(monte, -.05, .2) : 0;
    this.elan += (1 + 2 * part - this.elan) * (1 - Math.exp(-dt * 1.2));
    const h = alt / proche.surface, pres = proche.genre && !plan && h < .5 ? rythme(h) * proche.surface : 0, libre = Math.min(Math.max(this.libreDe(proche) * .32, pres) * this.elan, 22), suivre = 1.4 * rythme(h) * proche.surface;
    this.boost += (e.boost ? BOOSTER - this.boost : 1 - this.boost) * (1 - Math.exp(-dt * 4));
    const pas = V().copy(this.glisse).multiply(b.set(.5, .5, .8)).multiplyScalar((tient ? suivre : libre / this.elan) * this.allure * this.boost * dt);
    const v = lerp(this.gaz * libre, this.poussee * suivre, tient ? this.accro : 0) * this.allure * this.boost * dt;
    if (tient) {
      // Avancer le long de la courbure : l'assiette tourne avec la verticale, le manche règle la hauteur.
      const avance = V().copy(nez).addScaledVector(haut, -nez.dot(haut));
      if (avance.lengthSq() < 1e-4) avance.set(0, 1, 0).applyQuaternion(this.q).addScaledVector(haut, -b.set(0, 1, 0).applyQuaternion(this.q).dot(haut));
      this.p.addScaledVector(avance.normalize(), v + pas.z).addScaledVector(c.crossVectors(avance, haut), pas.x);
      const u = V().copy(this.p).sub(proche.centre), d = u.length(), r = proche.surface;
      this.q.premultiply(QT.setFromUnitVectors(haut, u.divideScalar(d))).normalize();
      tient.h = r * (1 + clamp((tient.h / r - 1) * Math.exp((y * .5 * this.sensibilite - (tient.capture && !tient.attend ? clamp(e.zoom, -1, 1) * .5 : 0) + this.glisse.y * .5 * this.boost) * dt), this.min(proche), PORTEE));
      this.p.copy(proche.centre).addScaledVector(u, lerp(d, tient.h, 1 - Math.exp(-dt * 1.5)));
    } else {
      // Monter, c'est prendre de l'altitude, où que l'on regarde.
      if (bas && !plan) this.p.addScaledVector(haut, pas.y);
      pas.y = 0;
      this.p.addScaledVector(cap, v).add(pas.setZ(-pas.z).applyQuaternion(vue));
    }
    this.contenir();
    if (tient?.capture) (tient.ou ??= V()).copy(this.p).sub(proche.centre);
    this.vitesse = this.cockpit ? 0 : .5 * Math.abs(this.poussee); // la cabine, fixe, protège déjà du mal des transports
    this.regime(Math.max(Math.abs(this.poussee), .5 * Math.min(1, this.glisse.length())) * (1 + .15 * (this.boost - 1)), dt);
  }

  /* Un joystick ou une touche ne disent que « tout ou rien » : un appui bref corrige de quelques degrés, un appui tenu vire de plus en
     plus franchement. Entre les deux, un vrai manche est adouci près du centre. */
  manche(i, v, dt) {
    const sens = Math.abs(v) > .05 ? Math.sign(v) : 0;
    if (sens !== Math.sign(this.tenue[i])) this.tenue[i] = 0;
    this.tenue[i] = sens * Math.min(1, Math.abs(this.tenue[i]) + dt / 1.5);
    const vise = sens * Math.abs(v) ** 1.5 * lerp(.25, 1, Math.abs(this.tenue[i]));
    this.barre[i] += (vise - this.barre[i]) * (1 - Math.exp(-dt * (Math.abs(vise) < Math.abs(this.barre[i]) ? 7 : 4)));
  }

  // La vitesse monte doucement au début de la course : on règle finement les petites allures.
  get gaz() { return Math.sign(this.poussee) * Math.abs(this.poussee) ** 1.5; }

  /* La poussée reste où on la laisse, mais jamais en arrière : freiner s'arrête à zéro. Pour reculer, relâcher puis appuyer de
     nouveau, et tenir. Le moindre appui vers l'avant fait avancer. */
  pousser(dt, z, tient, gaz) {
    if (tient?.capture) { // en orbite : l'allure se pose doucement, puis se règle ; les boutons de distance changent la hauteur
      if (gaz) { tient.regle = true; this.poussee = clamp(this.poussee + gaz * dt * .4, 0, 1); }
      else if (!tient.regle) this.poussee += (.4 - this.poussee) * (1 - Math.exp(-dt * .8));
      if (!z) tient.attend = false; // le bouton qui servait à avancer ne fait pas plonger
      this.sensPoussee = 0;
      return;
    }
    if (gaz && tient) { // en suivant un astre, l'allure choisie remplace l'allure de croisière
      tient.regle = true;
      this.poussee = clamp(this.poussee + gaz * dt * .4, .05, 1);
      return;
    }
    if (gaz) z = gaz;
    const nouveau = Math.sign(z) !== this.sensPoussee;
    this.sensPoussee = Math.sign(z);
    if (z > 0 || tient) {
      this.poussee = Math.max(this.poussee, nouveau && z <= 1 ? .2 : 0);
      if (tient) { if (!tient.regle) this.poussee = Math.max(this.poussee, Math.min(CROISIERE, this.poussee + dt * .6)); }
      else this.poussee = Math.min(1, this.poussee + z * dt * .28 * this.sensibilite);
    } else if (z < 0) {
      if (nouveau) this.recule = this.poussee <= 0;
      this.poussee = Math.max(this.recule ? -.3 : 0, this.poussee + z * dt * .6);
    } else if (this.poussee < 0) this.poussee = Math.min(0, this.poussee + dt * .9);
  }

  // On s'accroche en appuyant près d'un astre, ou en y arrivant tout près sans avoir lâché ; on se décroche en lâchant.
  accrocher(e, alt, vue) {
    const s = this.portee, tenir = !!e.tenir;
    if (this.prise?.capture) { this.tenait = tenir; return; } // seul libre() en délivre
    if (this.echappe && this.echappe.altitude(this.p) > this.echappe.surface * 1.9) this.echappe = null;
    if (this.prise && (!tenir || !s || this.prise.s !== s)) { this.prise = null; this.fuite = 3; }
    const saisir = () => {
      const u = V().copy(this.p).sub(s.centre), d = u.length(), chute = this.gaz * a.dot(u.divideScalar(d)) * alt * .32 * this.allure;
      return { s, h: Math.max(d + chute * .6, s.surface * (1 + this.min(s))) }; // on finit sa descente au lieu de s'arrêter net
    };
    a.set(0, 0, -1).applyQuaternion(vue);
    if (tenir && s && !this.prise && (!this.tenait || alt < s.surface * .35)) this.prise = saisir();
    // Capture : on arrive près d'une planète ou d'une lune, sans être en train de s'en éloigner. Le Soleil et la ceinture ne retiennent pas.
    if (this.capture && s && s !== this.echappe && s.genre !== 'soleil' && !s.excursion) {
      const vient = alt < s.surface * CAPTURE && this.poussee > .05 && a.dot(b.copy(this.p).sub(s.centre).normalize()) < .35;
      if (this.prise || vient) Object.assign(this.prise ??= saisir(), { capture: true, attend: true });
    }
    this.tenait = tenir;
  }

  // On ne traverse pas les astres, on ne sort pas du monde.
  contenir() {
    for (const s of this.corps) {
      if (!s.genre || s.altitude(this.p) > s.surface * .1) continue;
      const min = s.surface * (1 + this.min(s));
      a.copy(this.p).sub(s.centre);
      if (a.length() < min) this.p.copy(s.centre).addScaledVector(a.normalize(), min);
    }
    const borne = this.monde === 'systeme' ? 700 : 500;
    if (this.p.length() > borne) this.p.setLength(borne);
  }

  // Cap le long de la route. Le haut est reporté d'image en image, jamais recalculé : il ne peut donc pas basculer d'un coup.
  capRoute(j, x, q) {
    a.copy(j.mi).sub(j.p0).multiplyScalar(1 - x).addScaledVector(b.copy(j.p1).sub(j.mi), x).negate().normalize(); // arrière
    if (!j.haut) {
      j.haut = V().set(0, 1, 0).applyQuaternion(j.q0);
      if (Math.abs(j.haut.dot(a)) > .97) j.haut.set(0, 0, a.dot(j.haut) > 0 ? -1 : 1).applyQuaternion(j.q0); // route à la verticale
    }
    j.haut.addScaledVector(a, -j.haut.dot(a)).normalize();
    c.crossVectors(j.haut, a);
    return q.setFromRotationMatrix(m.makeBasis(c, j.haut, a));
  }

  // Le vaisseau pivote d'abord sur place vers sa route, puis avance le nez devant, et se tourne vers l'astre en arrivant.
  voyager(dt) {
    const j = this.trajet, route = QR;
    if (j.tourne < 1) {
      this.capRoute(j, 0, route);
      j.virage ||= clamp(j.q0.angleTo(route) / .75, .5, 3.8);
      j.tourne = Math.min(1, j.tourne + dt / j.virage);
      this.p.copy(j.p0);
      this.q.slerpQuaternions(j.q0, route, doux(j.tourne));
      this.vitesse = .25 * Math.sin(j.tourne * Math.PI); this.regime(.18, dt);
      return;
    }
    j.t = Math.min(1, j.t + dt / j.duree);
    const x = doux(j.t), y = 1 - x;
    this.p.set(0, 0, 0).addScaledVector(j.p0, y * y).addScaledVector(j.mi, 2 * x * y).addScaledVector(j.p1, x * x);
    for (const s of this.astres) { // contourner un astre qui se trouverait sur la route
      if (!s.genre) continue;
      // Un long trajet prend de la hauteur dès le départ : contourner la planète au ras du sol donnerait le tournis.
      const haut = j.p0.distanceTo(j.p1) > s.surface * 3 ? .25 * smoothstep(j.t, 0, .3) * (1 - smoothstep(j.t, .7, 1)) : 0;
      const min = s.surface * (1 + Math.max(j.marge, haut, s.altitude(this.p) < s.surface * .1 ? (s.reliefEn?.(this.p) ?? 0) + .0003 : 0));
      a.copy(this.p).sub(s.centre);
      if (a.length() < min) this.p.copy(s.centre).addScaledVector(a.normalize(), min);
    }
    if (j.droit) this.q.slerpQuaternions(j.q0, j.q1, doux(clamp(j.t * 1.25, 0, 1)));
    else if (j.t < .5) this.q.copy(this.capRoute(j, x, route));
    else { // entre deux assiettes fixes : suivre encore la route ferait basculer le vaisseau quand elle s'oppose au regard final
      j.qa ||= this.q.clone();
      this.q.slerpQuaternions(j.qa, j.q1, smoothstep(j.t, .5, .97));
    }
    this.vitesse = Math.sin(j.t * Math.PI) * clamp(j.p0.distanceTo(j.p1) / 8, 0, 1);
    this.regime(j.droit ? .45 * Math.sin(j.t * Math.PI) : .25 + .75 * Math.sin(j.t * Math.PI), dt);
    if (j.t >= 1) { this.mode = j.fin; this.but = null; this.poussee = j.poussee ?? 0; this.vitesse = 0; }
  }
  regime(x, dt) { this.moteur += (clamp(x, 0, 1) - this.moteur) * (1 - Math.exp(-dt * 3)); }

  // Changement d'échelle : fondu au noir, puis arrivée de loin.
  sauter(dt) {
    const s = this.saut;
    s.t += dt / 1.1;
    this.fondu = s.fait ? Math.max(0, 2 - s.t) : Math.min(1, s.t);
    if (!s.fait && s.t >= 1) {
      s.fait = true; s.t = 1;
      this.monde = s.monde;
      this.mode = 'orbite';
      this.arriver(s.astre, a.set(.5, .1, 1).normalize().clone());
      this.alt = s.astre.repos * 2.4;
      this.poser();
      if (this.cockpit) { this.mode = 'pilotage'; this.poussee = 0; }
      this.echelle = 0;
      this.quandMonde?.(s.monde);
    }
    if (s.fait && s.t >= 2) { this.saut = null; this.fondu = 0; if (s.suite) { this.mode = 'orbite'; s.suite(); } }
  }
}
