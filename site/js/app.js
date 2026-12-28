// Point d'entrée : boucle d'affichage, commandes (regard, bouton du support, manette, doigt, clavier), réglages.
import * as THREE from '../vendor/three.module.js';
import { ASTRES, GALAXIES } from './donnees.js';
import { Textures } from './textures.js';
import { ALT_SITE, Planete, VUE } from './planetes.js';
import { Balise, Reperes } from './reperes.js';
import { RELIEF } from './relief.js';
import { Lunes } from './lunes.js';
import { NOMS_RYTHMES, Orbites, RYTHMES } from './orbites.js';
import { Ceinture, Glaces } from './roches.js';
import { Clavier, codeDe, reglerClavier } from './clavier.js';
import { Moteur } from './son.js';
import { Nebuleuse } from './nebuleuse.js';
import { Gravite } from './gravite.js';
import { Galaxie, fondProfond } from './galaxies.js';
import { Rendu } from './rendu.js';
import { BOOSTER, enKm, Navigation } from './navigation.js';
import { Tete } from './tete.js';
import { Cockpit } from './cockpit.js';
import { Menu3d, Viseur, etiquette } from './interface3d.js';
import { POIDS } from './ign.js';
import { hd } from './hd.js';
import { Missions } from './missions.js';
import { Galerie } from './galerie.js';
import { PARTAGES, Suivi, decrire } from './liaison.js';
import { Telecommande, reglerTelecommande } from './telecommande.js';
import { CIEL_F, SURFACE_V } from './glsl.js';

const $ = (id) => document.getElementById(id);
const pc = !!window.Bureau; // présent dans l'application Windows seulement (pc/Programme.cs) : souris, clavier, manette, sans casque
if (pc) document.body.classList.add('pc');
const DEFAUTS = { plafond: 'auto', hd: 'wifi', lentilles: true, largeurEcran: 150, ecartLentilles: 64, auto: true, noms: true, gravite: true, inverse: false, jour: false, nuages: 45, relief: 100, lieux: true, missions: true, position: true, orbites: 0, rotation: 100, allure: 100, sensibilite: 100, capture: true, son: 60, touches: true, role: '', code: '' };
if (pc) DEFAUTS.position = false; // Windows situe un ordinateur en interrogeant Microsoft : seulement si on le demande
const reglages = { ...DEFAUTS, ...JSON.parse(localStorage.getItem('reglages') ?? '{}') };
const garder = () => localStorage.setItem('reglages', JSON.stringify({ ...reglages, ...miens })); // jamais ceux de la tablette

function erreur(texte) { $('attente').hidden = false; $('attente').textContent = texte; }
addEventListener('error', (e) => { noter(`erreur ${e.message} ${e.filename}:${e.lineno}`); erreur(`Erreur : ${e.message}`); });
addEventListener('unhandledrejection', (e) => { noter(`promesse ${e.reason}`); console.warn(e.reason); });
// Boîte noire : dernières lignes utiles à un diagnostic, dans le journal du téléphone. Ni position réelle, ni réseau.
let derniereNote = '';
function noter(texte) { if (texte !== derniereNote) (window.Natif ?? window.Bureau)?.noter?.(derniereNote = texte); }

const rendu = new Rendu($('toile'), reglages);
const textures = new Textures(rendu.renderer);
textures.plafond = reglages.plafond;
/* Carte graphique perdue (mémoire ou chaleur) : l'image resterait figée. On recharge la page au même endroit, en définition
   réduite ; deux pertes en une minute, et l'on s'arrête là plutôt que de boucler. */
const reprise = new URLSearchParams(location.search).has('reprise') ? JSON.parse(localStorage.getItem('reprise') ?? 'null') : null;
if (reprise) textures.lent = true;
$('toile').addEventListener('webglcontextlost', () => {
  noter('carte graphique perdue');
  if (reprise && performance.now() < 60000) { erreur('La carte graphique ne répond plus. Fermez l’application, puis rouvrez-la.'); return; }
  setTimeout(() => location.replace('index.html?reprise'), 300);
});

// --- Les deux mondes ---
const soleil = new THREE.Vector3();
const systeme = ASTRES.map((d) => new Planete(d, textures, soleil));
const astre = (id) => systeme.find((s) => s.id === id), terre = astre('terre');
for (const s of systeme) if (s.face) s.versFace = astre(s.face).centre.clone().sub(s.centre).normalize();
const reperes = ['terre', 'lune', 'mars'].map((id) => new Reperes(astre(id))), balise = new Balise(terre);
terre.loupes.quandLieux = (noms) => reperes[0].ajouter(noms); // pays et villes du monde
const missions = new Missions({ lune: astre('lune'), mars: astre('mars') }, { lune: reperes[1], mars: reperes[2] }, textures);
missions.lire().then(() => { delete $('destination').dataset.monde; dernier = ''; }).catch((e) => console.warn('Missions absentes', e));
const galerie = new Galerie($, textures, (s) => allerSite(s));
const lunes = ['jupiter', 'saturne'].map((id) => new Lunes(astre(id)));
const orbites = new Orbites(systeme), ceinture = new Ceinture(astre('ceinture')), glaces = new Glaces(astre('saturne'));
const gravite = new Gravite(systeme);
const galaxies = GALAXIES.map((d) => (d.nebuleuse ? new Nebuleuse(d) : new Galaxie(d)));
const nav = new Navigation({ systeme, galaxies });
nav.milieux = [ceinture, glaces];
nav.lunes = lunes;
nav.auto = reglages.auto;
const tete = new Tete();
const moteur = new Moteur();
for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => moteur.eveiller(), { capture: true });
const viseur = new Viseur();
const menu = new Menu3d([
  // Rangées plus écartées vers le bas : les degrés de lacet s'y resserrent.
  ...Array.from({ length: 9 }, (_, k) => ({ id: `alt:${k}`, lacet: (k - 4) * 12.5, tangage: -33.5, petit: true })),
  ...['jour', 'precedent', 'survol', 'suivant', 'france'].map((id, k) => ({ id, lacet: (k - 2) * 22, tangage: -41.5 })),
  ...['monde', 'libre', 'cockpit', 'position', 'quitter'].map((id, k) => ({ id, lacet: (k - 2) * 26, tangage: -50.5 })),
  ...['ensemble', 'orbites', 'allure', 'anneaux', 'piliers'].map((id, k) => ({ id, lacet: (k - 2) * 33, tangage: -59.5 })),
]);

// --- Tablette et casque reliés ---
const suivi = new Suivi();                   // rôle « casque » : le vol reçu de la tablette
let roue = 0;                                // secondes d'accélération (ou de freinage) dues à la molette
let casques = 0, rentrer = false;            // rôle « tablette » : nombre de casques reliés ; regard en train de revenir au centre
let suit = false, envoi = 0, pressee = [0, '']; // suit une tablette ; dernier envoi ; dernière touche du tableau de bord
let miens = null;                            // réglages du casque, rendus à la fin de la liaison
const refuser = () => { if (suit && !vr) avis('La tablette pilote : ici, on regarde seulement.'); return suit; };

let cockpit = null; // construit au premier embarquement

const scenes = {};
for (const [nom, liste] of Object.entries({ systeme, galaxies })) {
  const s = scenes[nom] = new THREE.Scene();
  s.noms = liste.map(etiquette);
  liste.forEach((x) => s.add(x.groupe));
  s.noms.forEach((x) => s.add(x));
}
const ciel = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24).scale(-1, 1, 1), new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: SURFACE_V, fragmentShader: CIEL_F, uniforms: { uCarte: { value: null } },
  side: THREE.DoubleSide, depthTest: false, depthWrite: false,
}));
ciel.frustumCulled = false; ciel.renderOrder = -10; ciel.rotation.set(1.05, 0, .3);
scenes.systeme.add(ciel, orbites.objet, gravite.objet, ceinture.objet);
scenes.galaxies.avant = (...a) => { for (const g of galaxies) g.avant?.(...a); };
const carteCiel = textures.carte('ciel', '2k 4k 8k', (t) => { ciel.material.uniforms.uCarte.value = t; });
const fond = fondProfond();
fond.scale.setScalar(100);
scenes.galaxies.add(fond);

// --- Commandes ---
let vr = false, veille = null;
const clavier = new Clavier(), doigts = new Map();
const geste = { dx: 0, dy: 0, zoom: 0 };
const appui = { depuis: 0, actif: false, long: false };
let barre = null; // manche au doigt : départ, puis écart
let tenu = 0, ecart = 0, chemin = 0;
const regard = new THREE.Vector3(), vue = new THREE.Quaternion(), dir = new THREE.Vector3(), tmp = new THREE.Vector3();

function aller(astre) {
  if (!astre || refuser() || nav.mode === 'trajet' || nav.saut) return;
  if (astre.excursion) conseiller();
  // À bord, le vaisseau garde son nez : la tête reste tournée comme elle l'est dans la cabine.
  if (nav.mondeDe(astre) === nav.monde) recaler();
  nav.allerVers(astre);
}
/* Le regard au doigt revient au centre. Seul, on tourne le vaisseau d'autant et l'image ne bouge pas ; relié à un casque, le
   vaisseau n'est pas touché, sinon la vue du casque sauterait : c'est le regard de la tablette qui revient. */
function centrer() { if (casques > 0 && !vr) rentrer = true; else tete.recentrer(nav.q); }
const noms = (...l) => l.map((id) => clavier.nom(id)).filter(Boolean).join(' ');
function conseiller() { if (!vr && !nav.cockpit) avis(pc ? `Vol libre : on avance vers le centre de l’écran. Flèches ou souris : tourner. ${noms('haut', 'bas')} : avancer, reculer. ${noms('accelerer', 'ralentir')} : vitesse. Molette : avancer sans rien tenir. ${noms('booster')} : booster. Une planète ou une lune toute proche vous prend en orbite ; L pour repartir.` : 'Vol libre : on avance vers le centre de l’écran. Joystick, ou doigt sur l’écran : tourner. Boutons, + et − : accélérer, ralentir. Une planète ou une lune toute proche vous prend en orbite ; « Vol libre » (touche L) pour repartir. Volume + et − de la télécommande : accélérer et ralentir partout.'); }
function recaler() { if (!nav.cockpit) centrer(); }
nav.quandMonde = () => { if (!nav.cockpit) tete.recentrer(); };

const ACTIONS = {
  precedent: () => voisin(-1),
  suivant: () => voisin(1),
  survol: () => { if (nav.mode === 'trajet' || nav.saut) return; if (nav.manuel) recaler(); nav.survoler(); },
  monde: () => nav.changerDeMonde(),
  libre: () => { if (nav.mode === 'trajet' || nav.saut) return; const retenu = nav.captif; recaler(); nav.libre(); if (retenu && nav.manuel) avis(`Vol libre : vous quittez l’orbite de ${retenu}.`); else if (nav.manuel) conseiller(); },
  cockpit: () => {
    if (nav.saut) return;
    cockpit ??= new Cockpit();
    centrer(); // le nez du vaisseau se place là où l'on regarde
    nav.embarquer();
    if (nav.cockpit && !vr) avis(pc ? 'Flèches, ou clic droit maintenu : orienter le vaisseau. Molette : accélérer, ralentir. Clic gauche maintenu : regarder autour de vous. Écrans de gauche : cliquer sur une destination.' : natif ? 'Joystick : orienter le vaisseau. Bouton du haut ou du bas : accélérer, ralentir. Écrans de gauche : toucher une destination.' : 'Glissez à gauche de l’écran pour piloter, à droite pour regarder autour de vous. + et − : accélérer, ralentir. Écrans de gauche : toucher une destination.');
  },
  quitter: () => quitterVr(),
  jour: () => basculerJour(),
  anneaux: () => { if (nav.mode === 'trajet' || nav.saut) return; if (nav.monde === 'systeme') recaler(); conseiller(); nav.excursion('saturne'); },
  allure: () => { const l = [25, 50, 100, 200]; $('r-allure').value = l.find((x) => x > reglages.allure) ?? l[0]; $('r-allure').oninput(); if (!vr) avis(`Vitesse de vol : ${reglages.allure} %`); },
  ensemble: () => { if (nav.mode === 'trajet' || nav.saut) return; if (nav.monde === 'systeme') recaler(); nav.ensemble(); },
  piliers: () => aller(nav.trouver('piliers')),
  orbites: () => { $('r-orbites').value = (reglages.orbites + 1) % RYTHMES.length; $('r-orbites').oninput(); if (!vr) avis(`Orbites : ${NOMS_RYTHMES[reglages.orbites]}`); },
  france: () => allerSol(46.4, 2.5, .13),
  position: () => {
    if (!balise.lieu) { avis(`Position encore inconnue : autorisez-la, et activez la localisation ${pc ? 'dans les réglages de Windows' : 'du téléphone'}.`); demanderPosition(true); return; }
    allerSol(...balise.lieu, .0075);
  },
};
for (const [k, f] of Object.entries(ACTIONS)) if (k !== 'quitter') ACTIONS[k] = () => {
  if (galerie.enCasque) { if (k === 'suivant' || k === 'precedent') galerie.tourner(k === 'suivant' ? 1 : -1); return; }
  if (!refuser()) f();
};
// Une commande par son nom ; « alt:2 » est le troisième palier d'altitude, « alt:-1 » le premier de ceux propres à la France.
function agir(id) {
  if (id.startsWith('galerie:')) { galerie.agir(id.slice(8)); return; }
  if (id.startsWith('site:')) { allerSite(missions.trouver(id.slice(5))); return; }
  if (id.startsWith('photo:')) { const [, s, k] = id.split(':'), site = missions.trouver(s); galerie.ouvrir(site, Number(k), vr, missions.sous(nav.p) === site); return; }
  if (!id.startsWith('alt:')) { ACTIONS[id](); return; }
  if (refuser() || nav.mode === 'trajet' || nav.saut) return;
  if (nav.manuel) recaler();
  nav.altitude(Number(id.slice(4)));
}
function basculerJour() {
  reglages.jour = !reglages.jour; $('r-jour').checked = reglages.jour;
  garder(); appliquer();
}
// Au-dessus d'un site de mission ; ses hauteurs d'abord, pour savoir jusqu'où descendre.
async function allerSite(s) {
  if (!s || refuser() || nav.mode === 'trajet' || nav.saut) return;
  const { relief } = s.corps;
  if (relief.demande && !relief.points) { s.corps.relever(0, 0); if (!vr) avis('Relief de la Lune en préparation…'); } // déjà gardé : un instant ; sinon on part sans l'attendre davantage
  await Promise.race([Promise.all([relief.relever(s), relief.demande && relief.pret]), new Promise((r) => setTimeout(r, 4000))]);
  if (refuser() || nav.mode === 'trajet' || nav.saut) return;
  const v = missions.cadrer(s, ALT_SITE * 1.5, ALT_SITE);
  allerSol(v.lat, v.lon, v.alt, s.corps, v);
}
function allerSol(lat, lon, alt, a = terre, cadre) {
  if (nav.mode === 'trajet' || nav.saut) return;
  // Rien à voir de nuit : on passe en plein jour.
  if (!reglages.jour && a.versLieu(lat, lon).dot(a.versSoleil) < .2) { basculerJour(); if (!vr) avis('Il fait nuit là-bas : plein jour activé.'); }
  if (nav.monde === 'systeme') recaler();
  nav.allerLieu(a, lat, lon, Math.max(alt, a.altMinEn(a.versLieu(lat, lon).multiplyScalar(2 * a.surface).add(a.centre))), cadre);
}
// Position réelle, approximative, demandée au téléphone et gardée en mémoire vive seulement : ni enregistrée, ni envoyée.
function demanderPosition(insister) {
  if (!reglages.position) { if (insister) { reglages.position = $('r-position').checked = true; garder(); } else return; }
  if (natif) natif.position();
  else navigator.geolocation?.getCurrentPosition((p) => balise.placer(p.coords.latitude, p.coords.longitude), (e) => console.warn(e.message), { maximumAge: 600000 });
}
function appliquer() {
  hd.mode = reglages.hd; textures.plafond = reglages.plafond; nav.auto = reglages.auto;
  VUE.uPlein.value = reglages.jour ? 1 : 0; VUE.uVoiles.value = reglages.nuages / 100; RELIEF.force = reglages.relief / 100; VUE.vitesse = reglages.rotation / 100;
  nav.allure = reglages.allure / 100; nav.sensibilite = reglages.sensibilite / 100; nav.capture = reglages.capture; moteur.volume = reglages.son / 100; $('vitesse').value = reglages.allure;
  if (reglages.son) moteur.eveiller(); else moteur.taire();
}
function voisin(sens) {
  const l = nav.astres;
  aller(l[(l.indexOf(nav.astre) + sens + l.length) % l.length]);
}

// À bord, on ne voit qu'à travers la verrière : consoles sur les côtés, bulle devant.
function parVitre(d) {
  if (!nav.cockpit) return true;
  tmp.copy(d).applyQuaternion(vue.clone().copy(nav.q).invert());
  return !(tmp.z > .12 || (tmp.y < -.28 && Math.abs(tmp.x) > -tmp.z * 1.1));
}
const photoVisee = (d, tolerance) => (nav.monde === 'systeme' && reglages.missions && parVitre(d) ? missions.viser(nav.p, d, vue, tolerance) : null);
// L'astre visé dans une direction : le plus proche en angle, avec une tolérance pour les petits.
function viser(d, tolerance = 3.5) {
  let choix = null, mieux = Infinity, cache = Infinity;
  // À bord, on ne vise qu'à travers la verrière.
  if (!parVitre(d)) return null;
  const vus = nav.astres.map((s) => {
    tmp.copy(s.centre).sub(nav.p);
    const dist = tmp.length(), angle = tmp.angleTo(d), rayon = Math.asin(Math.min(1, s.surface / dist));
    if (s.genre && angle < rayon) cache = Math.min(cache, dist);
    return { s, dist, angle, rayon };
  });
  for (const { s, dist, angle, rayon } of vus) {
    if (dist > cache + s.surface) continue;                       // derrière un autre astre
    if (nav.manuel ? rayon > .45 : s === nav.astre) continue;     // déjà sur place
    const marge = angle - Math.max(rayon, tolerance * Math.PI / 180);
    if (marge < 0 && angle - rayon < mieux) { mieux = angle - rayon; choix = s; }
  }
  return choix;
}

// Fixer une cible du regard : deux secondes pour un astre, un peu moins pour un bouton.
const fixe = { cible: null, t: 0, fait: false };
function fixer(cible, dt) {
  if (cible !== fixe.cible) { fixe.cible = cible; fixe.t = 0; fixe.fait = false; }
  if (!cible || fixe.fait || nav.mode === 'trajet' || nav.saut) return 0;
  // En pilotant, on a forcément un astre devant soi : le voyage ne part que sur un appui. Une photo non plus ne s'ouvre pas d'elle-même à bord.
  if (nav.mode === 'pilotage' && (typeof cible !== 'string' || /^(dest|photo):/.test(cible))) return .001;
  // De même dans la vue d'ensemble, faite pour regarder : les petites planètes y sont serrées autour du centre.
  if (nav.astre.id === 'soleil' && nav.alt > 12 && typeof cible !== 'string') return .001;
  if (nav.cockpit && typeof cible === 'string' && cible.startsWith('dest:')) return .001;
  fixe.t += dt;
  const p = Math.max(0, (fixe.t - .35) / (typeof cible === 'string' ? 1.2 : 1.8));
  if (p >= 1) valider();
  return Math.min(p, 1);
}
// Une touche du tableau de bord passe par la main du pilote ; le reste agit aussitôt.
function declencher(c) {
  if (typeof c !== 'string') aller(c);
  else if (!c.startsWith('dest:')) agir(c);
  else {
    const id = c.slice(5);
    if (refuser()) return;
    pressee = [pressee[0] + 1, c];
    cockpit.toucher(c, nav, () => { if (ACTIONS[id] || id.startsWith('alt:')) agir(id); else aller(nav.trouver(id)); });
  }
}
// Direction du regard ou du doigt, vue du vaisseau : quelle touche du tableau de bord ?
const inverse = new THREE.Quaternion();
const touche = (d) => (nav.cockpit && cockpit ? cockpit.viser(dir2.copy(d).applyQuaternion(inverse.copy(nav.q).invert()), nav) : null);
const dir2 = new THREE.Vector3();
let garde = { astre: null, t: 0 };
// En mouvement, l'astre visé reste retenu une seconde et demie après avoir quitté le viseur.
function retenir(astre, dt) {
  if (!nav.cockpit) return astre;
  if (astre) garde = { astre, t: 1.5 }; else if ((garde.t -= dt) <= 0 || !nav.astres.includes(garde.astre)) garde.astre = null;
  return garde.astre;
}
function valider() {
  const c = fixe.cible;
  if (!c || fixe.fait) return false;
  fixe.fait = !surTouche(); // une touche du tableau, un bouton de la galerie peuvent resservir aussitôt
  if (!fixe.fait) fixe.t = -1.5; // au regard seul, le temps de voir la photo
  declencher(c);
  return true;
}

const toile = $('toile');
toile.addEventListener('pointerdown', (e) => {
  if (vr) {
    pleinEcran(); // repris ici s'il a été perdu : un appui l'autorise
    if (e.pointerType !== 'mouse') presser(); // la souris passe par la télécommande
    return;
  }
  if (pc && e.button === 1) { rentrer = true; e.preventDefault(); return; } // clic du milieu : regarder droit devant
  try { toile.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  doigts.set(e.pointerId, [e.clientX, e.clientY]);
  if (doigts.size === 1) { chemin = 0; barre = nav.mode === 'pilotage' && (pc ? e.button === 2 : e.clientX < innerWidth / 2) ? [e.clientX, e.clientY, 0, 0] : null; if (e.button === 2) chemin = 99; } // le clic droit dirige, il ne choisit pas
  ecart = 0;
});
toile.addEventListener('pointermove', (e) => {
  const d = doigts.get(e.pointerId);
  if (vr || !d) return;
  if (barre && doigts.size === 1) { barre[2] = e.clientX - barre[0]; barre[3] = e.clientY - barre[1]; }
  else if (doigts.size === 1) { geste.dx += e.clientX - d[0]; geste.dy += e.clientY - d[1]; }
  chemin += Math.hypot(e.clientX - d[0], e.clientY - d[1]);
  doigts.set(e.pointerId, [e.clientX, e.clientY]);
  if (doigts.size === 2) {
    const [p, q] = [...doigts.values()], l = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (ecart) geste.zoom += Math.log(l / ecart) * 1.8;
    ecart = l;
  }
});
const lever = (e) => {
  barre = null;
  if (vr) { if (e.pointerType !== 'mouse') relacher(e.type === 'pointerup'); return; }
  if (doigts.delete(e.pointerId) && !doigts.size && chemin < 9 && e.type === 'pointerup') {
    // Toucher bref : partir vers l'astre désigné.
    const [tx, ty] = rendu.tan;
    dir.set((e.clientX / innerWidth * 2 - 1) * tx, (1 - e.clientY / innerHeight * 2) * ty, -1).normalize().applyQuaternion(vue);
    const t = touche(dir);
    const i = t ?? photoVisee(dir, 3);
    if (i) declencher(i); else aller(viser(dir, 4.5));
  }
  ecart = 0;
};
toile.addEventListener('pointerup', lever);
toile.addEventListener('pointercancel', lever);
toile.addEventListener('wheel', (e) => {
  e.preventDefault();
  // En vol sur PC, un cran de molette vaut un bref appui sur « accélérer » ou « ralentir ».
  if (pc && nav.mode === 'pilotage') roue = THREE.MathUtils.clamp(roue - e.deltaY * .0015, -.6, .6); else geste.zoom -= e.deltaY * .0012;
}, { passive: false });
toile.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  // Un curseur ou une liste qu'on vient de toucher garderait les touches pour lui.
  if (e.target.closest?.('input,select')) document.activeElement?.blur();
  const code = codeDe(e), id = clavier.commande(code);
  clavier.graver(e, code);
  clavier.enfoncees.add(code);
  if (id || code.startsWith('Arrow')) e.preventDefault();
  if (pc && code === 'F11') { e.preventDefault(); if (!e.repeat) basculerPlein(); }
  if (!e.repeat && id) ACTIONS[id]?.();
});
addEventListener('keyup', (e) => clavier.enfoncees.delete(codeDe(e)));
addEventListener('blur', () => { clavier.enfoncees.clear(); tenu = 0; });

// Télécommande et manette, en casque : mêmes gestes que le bouton du support.
const maintenus = new Set();
let retourAvant = -1e9, hesite = 0;
const surTouche = () => typeof fixe.cible === 'string' && /^(dest|galerie):/.test(fixe.cible);
let consomme = null; // bouton qui vient de toucher une destination : son relâchement ne fait rien d'autre
const tele = new Telecommande((geste, enfonce) => {
  // Une destination éclairée : n'importe quel bouton principal la touche, dès l'appui et quelle qu'en soit la durée.
  if (['agir', 'reculer', 'approcher'].includes(geste)) {
    if (enfonce && surTouche()) { consomme = geste; valider(); return; }
    if (!enfonce && consomme === geste) { consomme = null; return; }
  }
  if (geste === 'agir') { if (enfonce) presser(); else relacher(true); return; }
  if (geste === 'reculer') {
    // Une cible fixée : appui bref pour valider. Sinon, ou si l'on insiste, on s'éloigne.
    if (enfonce) { if (fixe.cible && !fixe.fait) hesite = performance.now(); else maintenus.add('eloigner'); }
    else { if (hesite) valider(); hesite = 0; maintenus.delete('eloigner'); }
    return;
  }
  if (['approcher', 'eloigner', 'accelerer', 'ralentir'].includes(geste)) { if (enfonce) maintenus.add(geste); else maintenus.delete(geste); return; }
  if (!enfonce) return;
  if (geste === 'retour') {
    if (galerie.enCasque) { galerie.fermer(); return; }
    const t = performance.now();
    if (vr && t - retourAvant < 1500) quitterVr(); else if (!suit) nav.cran(1.7);
    retourAvant = t;
  } else if (geste === 'recentrer') tete.recentrer();
  else ACTIONS[geste]();
});
function presser() {
  if (suit) { tete.recentrer(); return; } // casque relié : le bouton remet la vue droit devant
  if (surTouche()) { valider(); return; }
  Object.assign(appui, { actif: true, depuis: performance.now(), long: false });
}
function relacher(net) {
  // Appui bref : valider la cible fixée ; sans cible, s'approcher d'un cran.
  if (appui.actif && !appui.long && net && !valider() && !galerie.enCasque) nav.cran(1 / 1.7);
  appui.actif = false;
}

// W et X règlent la vitesse des touches de déplacement : c'est le curseur « Vitesse ». Un appui, un cran ; tenue, ça défile.
let cadencer = 0;
function reglerVitesse(sens, dt) {
  if (!sens || suit) { cadencer = 0; return; }
  const cran = !cadencer || cadencer > .35;
  cadencer = cadencer > .35 ? .27 : cadencer + dt;
  if (!cran) return;
  const c = $('r-allure');
  c.value = THREE.MathUtils.clamp(reglages.allure + sens * 10, 10, 300); c.oninput();
  if (!vr) avis(`Vitesse : ${reglages.allure} %`);
}

function commandes(dt) {
  const e = { lateral: 0, avant: 0, virer: 0, zoom: 0 }, fl = (n) => (clavier.enfoncees.has(`Arrow${n}`) ? 1 : 0);
  let gaz = 0;
  reglerVitesse(clavier.tient('accelerer') - clavier.tient('ralentir'), dt);
  // Les flèches tournent, les lettres déplacent : à droite, vers le haut, en avant.
  const tour = fl('Right') - fl('Left'), leve = fl('Up') - fl('Down');
  const vol = nav.mode === 'pilotage', boost = clavier.tient('booster'), force = boost && !vol ? BOOSTER : 1;
  const [dx, dy, dz] = [['droite', 'gauche'], ['monter', 'descendre'], ['haut', 'bas']].map(([p, m]) => (clavier.tient(p) - clavier.tient(m)) * force * (p !== 'monter' || nav.enAltitude ? 1 : 0));
  if (vol) { e.lateral = tour; e.avant = leve; e.glisse = [dx, dy, dz]; e.boost = boost; }
  else if (nav.rase) {
    e.virer = tour; e.lateral = dx; e.zoom = -dy; e.avant = dz;
    if (leve && vr) e.avant += leve; else if (leve) { tete.tourner(0, leve * dt * .8); rentrer = false; }
  } else { e.lateral = tour + dx; e.avant = leve; e.zoom = dz * nav.allure - dy; } // de loin, tourner autour de l'astre
  e.zoom += clavier.tient('approcher') - clavier.tient('eloigner');
  if (tenu) e.zoom += tenu;
  if (roue) { gaz += Math.sign(roue); roue = Math.abs(roue) > dt ? roue - Math.sign(roue) * dt : 0; }
  let tenir = e.zoom > 0; // un bouton d'approche est tenu : en vol libre, il accroche à l'astre proche
  // Dans l'application, la télécommande sert aussi à l'écran, sauf pendant un réglage.
  if (natif || pc) {
    const libre = vr || !document.querySelector('dialog[open]');
    if (tele.active !== libre) { tele.lacher(); tele.active = libre; }
  }
  tele.flechesAPart = !vr;
  if (tele.active) {
    const j = tele.lire(), bas = nav.enSurvol;
    e.lateral += bas ? 0 : j.x;
    e.virer += j.tx + (bas ? j.x : 0);
    if (hesite && performance.now() - hesite > 350) { hesite = 0; maintenus.add('eloigner'); }
    // Joystick : tourner dans les quatre sens (en survol, avancer et virer). Boutons : la distance.
    e.avant -= j.y;
    const distance = (maintenus.has('approcher') ? 1 : 0) - (maintenus.has('eloigner') ? 1 : 0);
    e.zoom += distance; tenir ||= distance > 0;
    gaz += (maintenus.has('accelerer') ? 1 : 0) - (maintenus.has('ralentir') ? 1 : 0) - j.ty;
    if (appui.actif && performance.now() - appui.depuis > 350 && !fixe.cible) appui.long = true;
    if (appui.actif && appui.long) {
      // Bouton du support maintenu : avancer où l'on regarde.
      if (nav.mode === 'pilotage') { // sans télécommande : le vaisseau se tourne vers le regard et avance
        tmp.set(0, 0, -1).applyQuaternion(tete.q);
        e.virer = THREE.MathUtils.clamp(-tete.angle() * 1.5, -1, 1); e.avant = THREE.MathUtils.clamp(tmp.y * 2, -1, 1);
        e.zoom = nav.poussee < .5 ? 1 : 0;
      }
      else if (nav.enSurvol) { e.avant = 1; e.virer = THREE.MathUtils.clamp(-tete.angle() * 1.5, -1, 1); }
      else e.zoom = 1;
    }
  }
  if (!vr) {
    const h = innerHeight;
    if (barre) { const c = (v) => THREE.MathUtils.clamp(v / 110, -1, 1); e.lateral += c(barre[2]); e.avant -= c(barre[3]); }
    const voir = suit || nav.cockpit || nav.manuel || nav.enSurvol;
    if (geste.dx || geste.dy) rentrer = false;
    if (rentrer) { const r = Math.exp(-dt * 3); tete.lacet *= r; tete.tangage *= r; rentrer = Math.hypot(tete.lacet, tete.tangage) > .002; }
    if (voir) tete.tourner(geste.dx / h * 1.1, geste.dy / h * 1.1);
    else {
      e.tirer = [-geste.dx / h * 3, geste.dy / h * 3];
      // Hors survol, le regard revient de lui-même vers l'astre.
      if (!nav.rase) { const r = Math.exp(-dt * 3); tete.lacet *= r; tete.tangage *= r; }
    }
    // En vol libre, on va toujours vers le centre de l'écran : le vaisseau suit le regard, doucement si un casque est relié.
    if (nav.mode === 'pilotage' && !nav.cockpit && !suit) tete.ceder(nav.q, casques > 0 ? dt * .5 : Infinity, !nav.prise);
    e.zoom += geste.zoom / dt;
  }
  // Accélérer et ralentir seulement, sans jamais accrocher un astre ; hors du vol, ces commandes règlent la distance.
  if (nav.mode === 'pilotage') e.gaz = gaz; else e.zoom += gaz;
  if (nav.mode === 'pilotage' && reglages.inverse) e.avant = -e.avant;
  geste.dx = geste.dy = geste.zoom = 0;
  e.tenir = tenir;
  if (!nav.cockpit) e.tete = tete.q; // au casque aussi, on avance vers ce que l'on regarde
  return e;
}

// Présent dans l'application Android seulement : elle gère plein écran, orientation, veille et touches.
const natif = window.Natif;
window.entreeNative = (genre, ...v) => {
  if (genre === 'position') { if (v.length) balise.placer(...v); return; }
  if (genre === 'liaison') { casques = reglages.role === 'tablette' ? v[0] : 0; direLiaison(v[0]); return; }
  if (genre !== 'telephone') { tele.natif(genre, ...v); return; }
  const boite = document.querySelector('dialog[open]');
  if (boite) boite.close(); else if (galerie.enCasque) galerie.fermer(); else if (vr) quitterVr(); else natif.fermer();
};

window.liaisonRecue = (texte) => { if (reglages.role === 'casque') suivi.recevoir(texte); };
function relier() {
  if (!natif) return;
  const { role } = reglages;
  if (role === 'tablette' && !/^\d{6}$/.test(reglages.code)) reglages.code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  $('r-code').value = reglages.code; $('l-code').hidden = !role;
  $('code-aide').textContent = role === 'tablette' ? 'À recopier une fois sur le casque.' : 'Celui qu’affiche la tablette.';
  garder();
  casques = 0; suivi.oublier();
  const pret = role && /^\d{6}$/.test(reglages.code);
  natif.liaison(pret ? role : '', pret ? reglages.code : '');
  direLiaison(0);
}
function direLiaison(n) {
  const { role, code } = reglages, e = $('liaison');
  e.hidden = !role; e.classList.toggle('relie', n > 0);
  e.textContent = n < 0 ? 'Liaison impossible : relancez l’application' : role === 'tablette' ? (n ? (n > 1 ? `${n} casques reliés` : 'Casque relié') : `Casque attendu · code ${code}`)
    : code.length !== 6 ? 'Saisir le code de la tablette dans ⚙' : n ? 'Suit la tablette' : 'Tablette attendue, même Wi-Fi ou partage de connexion';
}
// Rôle « casque » : reproduire le vol reçu. Rend vrai tant que la tablette pilote.
function suivre(dt) {
  if (reglages.role !== 'casque' || !suivi.actif) {
    if (suit) { suit = false; galerie.fermer(); suivi.rendre(nav); if (miens) { Object.assign(reglages, miens); miens = null; appliquer(); } avis('Liaison avec la tablette interrompue.'); }
    return false;
  }
  const e = suivi.appliquer(nav, lunes, orbites);
  temps = suivi.temps;
  if (!suit) { suit = true; pressee = e.touche; miens = Object.fromEntries(PARTAGES.map((k) => [k, reglages[k]])); maintenus.clear(); appui.actif = false; }
  if (PARTAGES.some((k, i) => reglages[k] !== e.r[i])) { PARTAGES.forEach((k, i) => { reglages[k] = e.r[i]; }); appliquer(); }
  if (nav.cockpit) cockpit ??= new Cockpit();
  // La main du pilote touche aussi le tableau de bord dans le casque.
  if (e.touche[0] !== pressee[0]) { pressee = e.touche; if (nav.cockpit) cockpit.toucher(e.touche[1], nav, () => {}); }
  // La photo ouverte sur la tablette s'ouvre aussi ici ; une tablette plus ancienne n'en dit rien.
  if ((e.photo ?? '') !== galerie.etat) { const [s, k] = (e.photo ?? '').split(':'), site = missions.trouver(s); if (site) galerie.ouvrir(site, Number(k), vr, true); else if (galerie.ouverte) galerie.fermer(); }
  nav.echeller(dt);
  return true;
}

// --- Mode casque ---
async function entrerVr() {
  // Demandé d'abord : iOS exige que l'autorisation suive immédiatement le geste.
  const capteur = await tete.activer();
  if (natif) natif.casque(true); else { await pleinEcran(); veiller(); }
  vr = true;
  tele.active = true; tele.lacher(); maintenus.clear();
  // Le bouton « retour » de la télécommande revient dans l'historique : cette étape le reçoit à la place de la page.
  if (!natif) history.pushState({ casque: 1 }, '');
  document.body.classList.add('casque');
  fixe.cible = null; appui.actif = false;
  rendu.ajuster();
  setTimeout(() => {
    if (vr && (!capteur || !tete.recu)) { quitterVr(); avis('Gyroscope indisponible : il faut une adresse HTTPS et un téléphone muni de ce capteur.'); }
  }, 2500);
}
// Plein écran, paysage et capture du curseur (sans elle, le joystick bute au bord de l'écran).
async function pleinEcran() {
  if (natif) return;
  try {
    if (!document.fullscreenElement && !matchMedia('(display-mode: fullscreen)').matches) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch { /* iOS, ou appui trop ancien */ }
  try { await screen.orientation.lock('landscape'); } catch { /* sans objet */ }
  try { if (!document.pointerLockElement) await toile.requestPointerLock?.(); } catch { /* non gérée : repli au bord */ }
}
function quitterVr() {
  if (!vr) return;
  if (galerie.enCasque) galerie.fermer();
  vr = false;
  tele.active = false; tele.lacher(); maintenus.clear();
  natif?.casque(false);
  document.exitPointerLock?.();
  if (history.state?.casque) history.back();
  tete.couper();
  tete.maj();
  document.body.classList.remove('casque');
  veille?.release().catch(() => {}); veille = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  try { screen.orientation.unlock(); } catch { /* sans objet */ }
}
async function veiller() { try { veille = await navigator.wakeLock.request('screen'); } catch { veille = null; } }
document.addEventListener('visibilitychange', () => { if (vr && !document.hidden) veiller(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) moteur.taire(); else moteur.eveiller(); });
addEventListener('popstate', () => {
  if (!vr) return;
  tele.retour();
  if (vr) history.pushState({ casque: 1 }, '');
});
// En plein écran, Android réserve le premier « retour » à la sortie du plein écran : on y voit le geste, pas un départ.
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement || !vr) return;
  tele.retour();
  pleinEcran();
  setTimeout(() => { if (vr && !document.fullscreenElement && innerHeight > innerWidth) quitterVr(); }, 900);
});

// --- Interface à l'écran ---
let finAvis;
function avis(texte) { $('avis').textContent = texte; $('avis').hidden = false; clearTimeout(finAvis); finAvis = setTimeout(() => { $('avis').hidden = true; }, 6000); }
for (const id of ['precedent', 'suivant', 'survol', 'monde', 'libre', 'cockpit', 'jour', 'france', 'position', 'orbites']) $(id).onclick = ACTIONS[id];
$('altitude').onchange = (e) => { if (e.target.value) agir(e.target.value); e.target.value = ''; };
$('destination').onchange = (e) => { const id = e.target.value; e.target.value = ''; if (id.startsWith('site:')) agir(id); else if (['anneaux', 'ensemble'].includes(id)) ACTIONS[id](); else if (id) aller(nav.trouver(id)); };
$('vitesse').oninput = (e) => { $('r-allure').value = e.target.value; $('r-allure').oninput(); };
function basculerPlein() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
$('casque').onclick = pc ? basculerPlein : entrerVr;
if (pc) { tele.manetteSeule = true; $('casque').textContent = 'Plein écran'; }
for (const [id, sens] of [['plus', 1], ['moins', -1]]) {
  $(id).onpointerdown = () => { tenu = sens; };
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(n, () => { tenu = 0; });
}
const pageTele = reglerTelecommande(tele, $('reglages'), $('t-liste'), $('t-etat'));
$('t-oublier').onclick = () => tele.oublier();
const pageClavier = reglerClavier(clavier, $('reglages'), $('k-liste'), $('k-etat'), () => { dernier = ''; });
$('k-oublier').onclick = () => { clavier.oublier(); pageClavier.montrer(); dernier = ''; };

// --- Réglages : une seule fenêtre, un onglet par thème ---
const PAGES = { affichage: null, vol: null, telechargements: { entrer() { choisirDepartement(); montrerHd(); }, sortir() {} }, casque: null, telecommande: pageTele, clavier: pageClavier, apropos: null };
let page = 'affichage';
function ouvrirPage(id) {
  if (id !== page) PAGES[page]?.sortir();
  page = id;
  for (const n of Object.keys(PAGES)) {
    const o = $(`o-${n}`), ici = n === id;
    o.setAttribute('aria-selected', ici); o.tabIndex = ici ? 0 : -1; $(`page-${n}`).hidden = !ici;
  }
  $('pages').scrollTop = 0;
  PAGES[id]?.entrer();
}
for (const n of Object.keys(PAGES)) $(`o-${n}`).onclick = () => ouvrirPage(n);
$('onglets').onkeydown = (e) => { // flèches : onglet voisin
  const sens = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], l = Object.keys(PAGES).filter((n) => !(pc && n === 'casque'));
  if (!sens) return;
  e.preventDefault();
  ouvrirPage(l[(l.indexOf(page) + sens + l.length) % l.length]); $(`o-${page}`).focus();
};
$('ouvrir').onclick = () => { $('reglages').showModal(); ouvrirPage(page); }; // au dernier onglet consulté
$('fermer').onclick = () => $('reglages').close();
$('reglages').addEventListener('close', () => PAGES[page]?.sortir());
// Un choix parmi quelques-uns se lit et s'écrit comme une liste, sans ouvrir de fenêtre.
for (const f of document.querySelectorAll('.choix')) {
  Object.defineProperty(f, 'value', { get: () => f.querySelector('input:checked')?.value ?? '', set: (v) => { for (const r of f.querySelectorAll('input')) r.checked = r.value === v; } });
}
for (const cle of Object.keys(DEFAUTS)) {
  const c = $(`r-${cle}`), coche = c.type === 'checkbox', montrer = () => { const o = $(`v-${cle}`); if (o) o.textContent = cle === 'orbites' ? NOMS_RYTHMES[c.value] : `${c.value} ${['nuages', 'relief', 'rotation', 'allure', 'sensibilite', 'son'].includes(cle) ? '%' : 'mm'}`; };
  if (coche) c.checked = reglages[cle]; else c.value = reglages[cle];
  montrer();
  c.oninput = () => {
    reglages[cle] = coche ? c.checked : c.type === 'range' ? Number(c.value) : c.value;
    montrer(); garder(); appliquer();
    if (cle === 'position' && c.checked) demanderPosition();
    if (cle === 'role' || (cle === 'code' && (c.value.length === 6 || !c.value))) relier();
  };
}
appliquer();
// --- Haute définition : préparer un ensemble, effacer ---
const enMo = (o) => `${Math.round(o / 1e6)} Mo`;
const LOTS = [['lune', 'Lune, avec son relief', 45], ['mars', 'Mars', 30], ['mercure', 'Mercure', 30], ['missions', 'Missions : sites vus d’orbite et photos', 32], ['fin', 'France, 55 m par point', 170], ['monde', 'Terre entière', 500]].map(([id, nom, mo]) => {
  const b = document.createElement('button'), t = document.createElement('span'), v = document.createElement('small');
  b.type = 'button'; t.textContent = nom; b.append(t, v); $('h-liste').append(b);
  const cles = () => (id === 'missions' ? missions.cles(!!natif || pc) : id === 'fin' || id === 'monde' ? terre.loupes.cles(id) : [...(id === 'lune' ? ['lune_relief', 'lune_hauteur'] : []), ...Array.from({ length: 128 }, (_, k) => `${id}/4/${k % 16}_${k >> 4}`)]);
  const lot = { nom, mo, b, v, cles };
  b.onclick = () => preparer(lot);
  return lot;
});
let ditHd = '', placeHd = 0, lotEnCours = null;
function montrerHd() {
  const c = hd.encours && lotEnCours;
  for (const l of LOTS) {
    if (c && l !== c && l.b.disabled) continue; // rien ne change pour lui
    const part = hd.part(l.cles()), cent = Math.floor(part * 100);
    l.v.textContent = l === c ? `${cent} % · interrompre` : part === 1 ? '✓ Sur l’appareil' : cent ? `Reprendre à ${cent} %` : `Télécharger ${l.mo} Mo`;
    l.b.disabled = c ? l !== c : part === 1;
  }
  $('h-vider').disabled = !!c;
  $('h-etat').textContent = [!c && ditHd, placeHd && `Place occupée : ${enMo(placeHd)}.`].filter(Boolean).join(' ');
  if (!c) hd.place().then((p) => { if (Math.abs(p - placeHd) > 5e5) { placeHd = p; montrerHd(); } });
}
async function preparer(lot) {
  if (hd.encours) { hd.arreter(); return; }
  let prochain = 0;
  const fini = hd.preparer(lot.cles(), () => { if (performance.now() > prochain) { prochain = performance.now() + 500; montrerHd(); } });
  lotEnCours = lot; montrerHd();
  try { ditHd = await fini ? `${lot.nom} : tout est là, même sans réseau.` : 'Interrompu ; ce qui est arrivé est gardé.'; }
  catch (e) { noter(`hd ${e.message}`); ditHd = 'Téléchargement impossible : vérifiez la connexion à Internet, puis reprenez.'; }
  lotEnCours = null; montrerHd();
  if (!$('reglages').open && !vr) avis(ditHd);
}
let sur = 0; // effacer demande deux appuis
$('h-vider').onclick = async () => {
  if (performance.now() - sur > 5000) { sur = performance.now(); $('h-vider').textContent = 'Appuyer encore pour effacer'; setTimeout(() => { $('h-vider').textContent = 'Effacer les images fines'; }, 5000); return; }
  sur = 0; await hd.vider(); ditHd = 'Effacées. Les photos par département sont gardées.'; montrerHd();
};

// --- Photos fines de la France, par département ---
const photos = terre.loupes.photos, Mo = (d, part = 1) => `${Math.max(1, Math.round(d.cases.length * part * POIDS / 1e6))} Mo`;
let annonce = '', choisi = null, lignesPhotos = [];
function montrerPhotos() {
  const d = choisi, c = photos.encours;
  if (!d) return;
  for (const { x, b, v } of lignesPhotos) { const k = photos.part(x); v.textContent = k === 1 ? '✓' : k ? `${Math.floor(k * 100)} %` : ''; b.setAttribute('aria-pressed', x === d); b.disabled = !!c && x !== d; }
  const part = photos.part(d);
  $('p-action').textContent = c ? 'Interrompre' : part === 1 ? `${d.nom} : déjà sur cet appareil` : `${part ? 'Reprendre' : 'Télécharger'} ${d.nom} (environ ${Mo(d, 1 - part)})`;
  $('p-action').disabled = !c && part === 1;
  $('p-retirer').hidden = !!c || !part;
  $('p-etat').textContent = c ? `${d.nom} : ${Math.floor(part * 100)} %` : annonce;
}
const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
$('p-filtre').oninput = () => { const f = simple($('p-filtre').value).trim(); for (const { x, b } of lignesPhotos) b.hidden = !simple(`${x.code} ${x.nom}`).includes(f); };
function choisirDepartement() {
  $('b-photos').hidden = !photos.departements.length;
  if (!photos.departements.length) return;
  if (!lignesPhotos.length) {
    lignesPhotos = photos.departements.map((x) => {
      const b = document.createElement('button'), t = document.createElement('span'), v = document.createElement('small');
      b.type = 'button'; t.textContent = `${x.code} · ${x.nom}`; b.append(t, v);
      b.onclick = () => { choisi = x; if (!photos.encours) annonce = ''; montrerPhotos(); };
      return { x, b, v };
    });
    $('p-liste').replaceChildren(...lignesPhotos.map((l) => l.b));
  }
  if (!photos.encours) {
    choisi = (nav.enFrance && photos.sous(...terre.lieuDe(nav.p))) || choisi || photos.departements[0]; annonce = '';
    const l = lignesPhotos.find(({ x }) => x === choisi).b; $('p-liste').scrollTop = l.offsetTop - $('p-liste').offsetTop;
  }
  montrerPhotos();
}
$('p-action').onclick = async () => {
  if (photos.encours) { photos.arreter(); return; }
  const d = choisi;
  const fini = photos.telecharger(d, () => montrerPhotos());
  montrerPhotos();
  try { annonce = await fini ? `${d.nom} : photos prêtes. Descendez sous 40 km.` : 'Interrompu ; ce qui est arrivé est gardé.'; }
  catch (e) { noter(`photos ${e.name} ${e.message}`); annonce = e.name === 'QuotaExceededError' ? 'Plus assez de place sur l’appareil.' : 'Téléchargement impossible : vérifiez la connexion à Internet, puis reprenez.'; }
  montrerPhotos();
  if (!$('reglages').open && !vr) avis(annonce);
};
$('p-retirer').onclick = async () => { const d = choisi; await photos.retirer(d); annonce = `${d.nom} : photos fines retirées.`; montrerPhotos(); };
$('horsligne').onclick = async () => {
  const b = $('horsligne'), l = systeme.flatMap((s) => s.defs.split(' ').map((d) => `textures/${d}/${s.image ?? s.id}.jpg`))
    .concat(['4k/terre_annexe', '4k/terre_relief', '4k/mars_relief', '4k/ciel', '8k/ciel'].map((n) => `textures/${n}.jpg`));
  b.disabled = true;
  let n = 0, rates = 0;
  for (const u of l) {
    try { const r = await fetch(u); if (!r.ok) throw new Error(r.status); await r.blob(); } catch { rates++; }
    b.textContent = `${++n} / ${l.length}`;
  }
  b.disabled = false;
  b.textContent = rates ? `${rates} fichier(s) manquant(s) : réessayer` : 'Tout est disponible hors ligne';
};

const texteSurvol = () => (nav.enSurvol ? 'S’éloigner' : 'Survoler');
const texteMonde = () => (nav.monde === 'systeme' ? 'Galaxies' : 'Système solaire');
const texteLibre = () => (nav.captif ? 'Vol libre' : nav.cockpit ? (nav.manuel ? 'Pilote auto' : 'Piloter') : nav.manuel ? 'Orbite' : 'Vol libre');
const texteJour = () => (reglages.jour ? 'Jour et nuit' : 'Plein jour');
const texteCockpit = () => (nav.cockpit ? 'Sortir du vaisseau' : 'Cockpit');
// Rappel des touches du clavier, en bas des grands écrans, selon ce qu'on est en train de faire.
function touchesUtiles() {
  if (nav.mode === 'trajet' || !reglages.touches) return [];
  const commun = [['cockpit', nav.cockpit ? 'Sortir du vaisseau' : 'Cockpit'], ['suivant', 'Astre suivant'], ['precedent', 'Précédent'], ['monde', nav.monde === 'systeme' ? 'Galaxies' : 'Système solaire']];
  const l = nav.captif ? [['libre', 'Vol libre'], ...commun] : nav.manuel ? [...(nav.portee ? [['approcher', `Suivre ${nav.portee.nom}`]] : []), ['libre', nav.cockpit ? 'Pilote auto' : 'Orbite'], ...commun]
    : [['survol', texteSurvol()], ['libre', nav.cockpit ? 'Piloter' : 'Vol libre'], ...commun,
      ...(nav.monde === 'systeme' ? [['france', 'France'], ['position', 'Ma position'], ['jour', texteJour()]] : [])];
  const souris = pc ? [['Clic', 'Choisir'], ...(nav.manuel ? [...(nav.cockpit ? [['Clic droit', 'Diriger'], ['Clic gauche', 'Regarder']] : [['Glisser', 'Tourner']]), ['Molette', 'Avance continue']] : [['Glisser', nav.enSurvol ? 'Regarder' : 'Tourner autour'], ['Molette', 'Distance']]), ['F11', 'Plein écran']] : [];
  return [...souris, ['← → ↑ ↓', nav.manuel || nav.rase ? 'Tourner, incliner' : 'Tourner autour'], [noms('haut', 'bas'), nav.manuel || nav.rase ? 'Avancer, reculer' : 'S’approcher, s’éloigner'], ...(nav.enAltitude ? [[noms('monter', 'descendre'), 'Monter, descendre']] : []),
    [noms('accelerer', 'ralentir'), 'Vitesse + / −'], [noms('gauche', 'droite'), 'Glisser à gauche, à droite'], [noms('booster'), 'Booster'], ...l.map(([id, quoi]) => [clavier.nom(id), quoi]).filter(([t]) => t)].filter((x) => x?.[0]);
}
let dernier = '', retenait = '';
function afficher(visee) {
  const s = nav.astre, libre = nav.manuel && !nav.cockpit;
  // Ce que fera le bouton du haut, selon l'endroit où l'on est.
  const vol = pc ? (nav.captif ? `${noms('monter', 'descendre')} : monter, descendre · ${clavier.nom('libre') || 'Vol libre'} : repartir` : nav.prise ? `Suit ${nav.prise.s.nom} · lâcher pour partir` : nav.portee ? `À portée : ${nav.portee.nom} · tenir ${clavier.nom('approcher')} pour suivre` : 'Molette : accélérer, ralentir') : nav.captif ? `Boutons du haut et du bas : descendre, monter · ${clavier.nom('libre') || 'Bouton'} ou « Vol libre » : repartir` : nav.prise ? `Suit ${nav.prise.s.nom} · lâcher pour partir · volume + et − : vitesse` : nav.portee ? `À portée : ${nav.portee.nom} · tenir + ou le bouton du haut pour suivre` : 'Bouton du haut : accélérer · du bas : ralentir, s’arrêter';
  const titre = nav.captif ? `En orbite : ${nav.captif}` : 'Vol libre';
  if (nav.captif !== retenait) { retenait = nav.captif; if (retenait && !vr) avis(`${retenait} vous retient en orbite. Touche ${clavier.nom('libre') || 'L'} ou « Vol libre » pour repartir.`); }
  const allure = nav.poussee < 0 ? 'Marche arrière' : nav.poussee ? `Avance ${Math.ceil(nav.poussee * 10) * 10} %` : 'À l’arrêt';
  if ($('destination').dataset.monde !== nav.monde) {
    $('destination').dataset.monde = nav.monde;
    $('destination').replaceChildren(new Option('Aller à…', ''), ...nav.astres.map((x) => new Option(x.nom.replace(/ \(.*/, ''), x.id)),
      ...[['anneaux', 'Anneaux de Saturne'], ['ensemble', 'Vue d’ensemble'], ...(nav.monde === 'systeme' ? [['piliers', 'Piliers de la création']] : [])].map(([id, nom]) => new Option(nom, id)),
      ...(nav.monde === 'systeme' && missions.sites.length ? [['Missions sur la Lune', 'lune'], ['Missions sur Mars', 'mars']] : []).map(([label, a]) => {
        const g = Object.assign(document.createElement('optgroup'), { label });
        g.append(...missions.sites.filter((s) => s.astre === a).map((s) => new Option(s.nom, `site:${s.id}`))); return g;
      }));
  }
  menu.ecrire(menu.titre, nav.cockpit && nav.manuel ? [nav.captif ? titre : 'Pilotage', ...vol.split(' · '), 'Écrans de gauche : fixer une destination, puis appuyer'] : libre ? [titre, allure, ...vol.split(' · ')] : [s.nom, ...s.texte], false);
  const T = { precedent: ['◀', 'Précédent'], suivant: ['▶', 'Suivant'], survol: [texteSurvol()], monde: texteMonde().split(' '), libre: texteLibre().split(' '), cockpit: nav.cockpit ? ['Sortir du', 'vaisseau'] : ['Cockpit'], quitter: ['Quitter', 'le casque'], jour: texteJour().split(' '), france: ['France'], position: ['Ma', 'position'], ensemble: ['Vue', 'd’ensemble'], orbites: ['Orbites', NOMS_RYTHMES[reglages.orbites]], anneaux: ['Anneaux', 'de Saturne'], piliers: ['Piliers de', 'la création'], allure: ['Vitesse', `${reglages.allure} %`] };
  const rangs = nav.rangs(), paliers = rangs.map((k) => nav.palier(k));
  // La rangée des altitudes reste centrée, quel que soit leur nombre.
  menu.boutons.filter((b) => b.petit).forEach((b, i) => { b.rang = i - ((9 - rangs.length) >> 1); b.id = `alt:${rangs[b.rang] ?? ''}`; });
  for (const b of menu.boutons) menu.ecrire(b, T[b.id] ?? (paliers[b.rang] ? [enKm(paliers[b.rang])] : []), b.id === visee);
  const cle = [s.id, nav.monde, nav.mode === 'trajet' ? '' : nav.manuel, nav.captif, nav.cockpit, nav.enSurvol, nav.rase, nav.enAltitude, vol, reglages.touches, nav.poussee > 0, nav.mode === 'trajet', libre && allure, reglages.jour, reglages.orbites, paliers].join();
  if (cle === dernier) return;
  dernier = cle;
  $('cockpit').textContent = texteCockpit(); $('jour').textContent = texteJour();
  $('altitude').hidden = !paliers.length;
  $('altitude').replaceChildren(new Option('Altitude…', ''), ...paliers.map((k, i) => new Option(enKm(k), `alt:${rangs[i]}`)));
  $('orbites').textContent = `Orbites ${NOMS_RYTHMES[reglages.orbites]}`;
  $('nom').textContent = libre ? titre : s.nom;
  $('texte').textContent = libre ? `${allure} · ${vol}` : s.texte.join(' · ');
  $('touches').replaceChildren(...touchesUtiles().map(([t, quoi]) => {
    const x = document.createElement('span'), k = document.createElement('kbd');
    k.textContent = t; x.append(k, ` ${quoi}`); return x;
  }));
  $('survol').textContent = texteSurvol(); $('monde').textContent = texteMonde(); $('libre').textContent = texteLibre();
}

// --- Boucle ---
let feuillette = 0; // sens du dernier coup de joystick dans la galerie
let avant = performance.now(), temps = 0, trace = 0, travail = 0;
// Où l'on est, pour la boîte noire et pour reprendre au même endroit.
function tracer() {
  const s = nav.plusProche(), pas = nav.trajet && nav.mode === 'trajet' ? ` ${nav.trajet.t.toFixed(1)}` : '';
  localStorage.setItem('reprise', JSON.stringify({ astre: s.id, libre: nav.manuel, cockpit: nav.cockpit, vr }));
  noter(`${nav.mode}${pas} ${nav.captif ? 'capturé ' : ''}${s.id} h=${(s.altitude(nav.p) / s.surface).toFixed(3)} poussée=${nav.poussee.toFixed(1)} cartes=${s.cartes?.map((c) => c.actuel).join('') ?? ''} qualité=${rendu.qualite?.toFixed(2)} ips=${rendu.ips} calcul=${travail.toFixed(1)}ms${vr ? ' casque' : ''}${suit ? ' suit' : ''}${nav.p.toArray().every(Number.isFinite) ? '' : ' POSITION INVALIDE'}`);
}
function reprendreVol() {
  const s = nav.trouver(reprise.astre) ?? terre;
  nav.monde = nav.mondeDe(s); nav.mode = 'orbite'; nav.arriver(s, new THREE.Vector3(1, .1, .5)); nav.poser(); nav.echelle = 0;
  if (reprise.cockpit) ACTIONS.cockpit(); else if (reprise.libre) nav.libre();
  if (reprise.vr) entrerVr();
  history.replaceState(null, '', 'index.html');
  avis('L’affichage a dû être relancé.');
}
function image(maintenant) {
  requestAnimationFrame(image);
  const reel = (maintenant - avant) / 1000, dt = Math.min(Math.max(reel, .001), .05);
  const debut = performance.now();
  avant = maintenant; temps += dt;
  if (document.hidden) return;
  RELIEF.champ = vr ? 1.15 : .9;
  if (reel > 1.5 && reel < 60 && temps > 5) noter(`image bloquée ${reel.toFixed(1)} s`);
  if (maintenant - trace > 3000) { trace = maintenant; tracer(); }

  vue.copy(nav.q).multiply(tete.maj());
  regard.set(0, 0, -1).applyQuaternion(vue);
  let commande = commandes(dt);
  if (galerie.enCasque && !suit) { // le joystick feuillette ; le vaisseau reste où il est
    const s = Math.abs(commande.lateral + commande.virer) > .6 ? Math.sign(commande.lateral + commande.virer) : 0;
    if (s && s !== feuillette) galerie.tourner(s);
    feuillette = s; nav.poussee = 0;
    commande = { lateral: 0, avant: 0, virer: 0, zoom: 0, tete: commande.tete };
  }
  if (suivre(dt)) commande = suivi.commande;
  else { if (nav.monde === 'systeme') { orbites.avancer(dt, RYTHMES[reglages.orbites], nav); for (const l of lunes) l.avancer(dt * VUE.vitesse); } nav.maj(dt, commande); }
  if (casques > 0 && maintenant - envoi > 30) { envoi = maintenant; natif.envoyer(decrire(nav, lunes, orbites, temps, commande, reglages, pressee, galerie.etat)); }
  vue.copy(nav.q).multiply(tete.q);
  regard.set(0, 0, -1).applyQuaternion(vue);

  const scene = scenes[nav.monde], p = nav.p, S = nav.echelle;
  if (rendu.reguler(reel, vr)) textures.lent = true;
  const permise = textures.permise();
  if (nav.monde === 'systeme') {
    // La plus haute définition, lourde à charger, est réservée à l'astre le plus proche, et attend qu'on cesse de foncer.
    const proche = nav.plusProche(), fonce = nav.mode === 'pilotage' && !nav.prise && Math.abs(nav.poussee) > .3;
    for (const s of systeme) s.animer(dt, temps, p, regard, s === nav.astre || s.altitude(p) < s.r * 3, s === proche && !fonce ? permise : Math.min(permise, Math.max(1, s === proche ? s.rangActuel : 0)));
    for (const r of reperes) r.maj(p, reglages.lieux, dt, regard);
    missions.maj(p, reglages.missions, dt);
    for (const l of lunes) l.maj(p, reglages.noms, proche);
    ceinture.maj(p, temps, rendu.pixels ?? 1); glaces.maj(p, temps);
    gravite.maj(p, proche, reglages.gravite, dt);
    orbites.montrer(reglages.noms, proche.altitude(p) / proche.surface);
    balise.maj(p, temps, reglages.position);
    carteCiel.demander(permise).catch(() => {});
    ciel.position.copy(p);
  } else {
    for (const s of galaxies) { s.dessinerPlan(rendu.renderer); s.animer(p, rendu.pixels ?? 1, temps, dt); }
    fond.position.copy(p);
    fond.material.uniforms.uPixels.value = rendu.pixels ?? 1;
  }

  // Étiquettes : taille apparente constante, effacées quand l'astre est assez grand pour se voir.
  const calme = nav.mode !== 'trajet' && !nav.saut;
  for (const n of scene.noms) {
    const s = n.astre, d = tmp.copy(s.centre).sub(p).length();
    n.position.copy(s.centre);
    n.visible = reglages.noms && calme && !(s === nav.astre && !nav.manuel) && s.surface / d < .09;
    n.scale.setScalar(d * (vr ? .3 : .26));
    n.material.opacity = fixe.cible === s ? 1 : .6;
  }

  if (nav.cockpit) { scene.add(cockpit.objet); cockpit.plein = reglages.jour; cockpit.vr = vr; cockpit.rythme = NOMS_RYTHMES[reglages.orbites].replace('1 an en ', '').replace('à l’', ''); cockpit.maj(dt, temps, nav, commande); cockpit.visee = null; } else cockpit?.objet.removeFromParent();

  if (suit) {
    // Vue pure : ni viseur ni menu, tout se commande depuis la tablette.
    viseur.objet.removeFromParent(); menu.objet.removeFromParent();
    fixe.cible = null;
    if (galerie.enCasque) galerie.maj(scene, p, nav.q, S, regard, false);
    afficher(null);
  } else if (vr && galerie.enCasque) {
    menu.objet.removeFromParent();
    const b = galerie.maj(scene, p, nav.q, S, regard, true);
    scene.add(viseur.objet); viseur.maj(p, regard, S, fixer(b, dt));
    afficher(null);
  } else if (vr) {
    scene.add(viseur.objet, menu.objet);
    // À bord, pas de menu : baisser les yeux sert à voir le sol, et les écrans de gauche ont toutes les commandes.
    const bouton = nav.cockpit ? null : menu.maj(p, nav.q, S, regard, reglages.missions && nav.monde === 'systeme' && missions.sous(p) ? -31 : -14); // au-dessus d'un site, on baisse les yeux pour le voir
    if (!calme || nav.cockpit) menu.objet.visible = false;
    viseur.maj(p, regard, S, fixer(calme ? (bouton ?? touche(regard) ?? photoVisee(regard) ?? (menu.objet.visible ? null : retenir(viser(regard), dt))) : null, dt));
    afficher(bouton);
  } else if ((natif || (pc && tele.source === 'manette')) && nav.cockpit) {
    // À l'écran, avec la télécommande : le viseur reste au centre, on glisse le doigt pour l'amener sur une destination.
    menu.objet.removeFromParent();
    scene.add(viseur.objet);
    viseur.maj(p, regard, S, fixer(calme ? touche(regard) ?? photoVisee(regard) ?? retenir(viser(regard), dt) : null, dt));
    afficher(null);
  } else {
    viseur.objet.removeFromParent(); menu.objet.removeFromParent();
    fixe.cible = null;
    afficher(null);
  }

  // Confort : la vue périphérique s'assombrit pendant les déplacements rapides, en casque seulement.
  rendu.vignette += ((vr ? Math.min(1, nav.vitesse) * .85 : 0) - rendu.vignette) * Math.min(1, dt * 5);
  moteur.maj(nav.moteur);
  rendu.fondu = nav.fondu;
  rendu.rendre(scene, p, vue, S, Math.max(.00001, S * (nav.cockpit ? .12 : .3)), 2500, vr);
  travail += (performance.now() - debut - travail) * .05;

  if (!$('attente').dataset.fini && systeme.find((s) => s.id === 'terre').cartes.every((c) => c.actuel >= 0)) {
    $('attente').dataset.fini = 1; $('attente').hidden = true;
  }
}
if (reprise) reprendreVol();
requestAnimationFrame(image);
demanderPosition();
if (natif) relier(); else $('b-liaison').hidden = true;
$('partage').onclick = () => natif.partage();
setTimeout(() => { if (!$('attente').dataset.fini) erreur('Les images de la Terre tardent à arriver. Vérifiez la connexion, puis rechargez la page.'); }, 25000);

if (natif || pc) $('horsligne').hidden = true; // tout est déjà dans l'application
else if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
