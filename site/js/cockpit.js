// Cockpit à 360° : verrière, tableau de bord, écrans vivants, siège, cabine arrière et sas. Tout est construit par calcul.
// Unité : le mètre. L'œil est à l'origine, l'avant vers −z, le plancher à −1,15 m.
import * as THREE from '../vendor/three.module.js';
import { Bras } from './bras.js';
import { RAYON } from './donnees.js';
import { enKm } from './navigation.js';
import { COCKPIT_F, COCKPIT_V } from './glsl.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SOL = -1.15, FOND = 2.3, L = 1.22; // plancher, cloison du fond, demi-largeur
const GRIS = [.2, .215, .235], SOMBRE = [.085, .092, .105], CLAIR = [.36, .38, .4], CUIR = [.06, .055, .055];
const CYAN = [.25, .85, 1], AMBRE = [1, .55, .15], ROUGE = [1, .16, .1], VERT = [.25, 1, .5], BLANC = [.85, .93, 1];
const rad = Math.PI / 180;

// Section de la cabine et arche avant, pour t de 0 (gauche) à π (droite).
const puis = (x, n) => Math.sign(x) * Math.abs(x) ** n;
const section = (t, z, k = 1) => V(-L * puis(Math.cos(t), .8) * k, -.43 + 1.22 * puis(Math.sin(t), .75) * k, z);
const arche = (t) => V(-.95 * Math.cos(t), -.43 + 1.02 * Math.sin(t) ** .85, -.705 - .22 * Math.sin(t));
const appui = (a) => V(L * Math.sin(a), -.43, .15 - 1.36 * Math.cos(a)); // rebord sous les vitres
const menton = (t) => V(-.95 * Math.cos(t), -.43 - .69 * Math.sin(t) ** .6, -.705 + .2 * Math.sin(t)); // bas de la bulle, jusqu'aux pieds
const OUVERT = 50; // de part et d'autre de l'avant, degrés sans rien d'autre que la vitre
const rond = (az, r, y) => V(r * Math.sin(az), y, -r * Math.cos(az));

// Les écrans : deux sur chaque console latérale, un au plafond. Centre, axes, demi-dimensions.
// Dans l'ordre : destinations (deux à gauche), vol (à droite), assiette (au plafond), radar (à droite).
const ECRANS = [-94, -66, 66, null, 94].map((d) => {
  const plafond = d === null, a = (d ?? 0) * rad, dr = V(Math.cos(a), 0, Math.sin(a));
  const haut = plafond ? V(0, .66, -.36) : rond(a, .885, -.365), bas = plafond ? V(0, .55, -.52) : rond(a, .74, -.65);
  const pente = bas.clone().sub(haut).normalize(), n = pente.clone().cross(dr).normalize(), c = haut.add(bas).multiplyScalar(.5);
  if (n.dot(c) > 0) n.negate();
  return { c: c.addScaledVector(n, .012), n, dr, pente, l: plafond ? .11 : .163, h: plafond ? .078 : .1155 };
});

class Tolier {
  constructor() { this.p = []; this.n = []; this.t = []; let g = 77; this.h = () => { g = (g * 16807) % 2147483647; return g / 2147483647; }; }
  tri(a, b, c, teinte, lum) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.t.push(...teinte, lum); }
  }
  quad(a, b, c, d, teinte, lum = 0) { this.tri(a, b, c, teinte, lum); this.tri(a, c, d, teinte, lum); }
  // Boîte orientée par une matrice ou par trois angles.
  boite(centre, [x, y, z], teinte, { lum = 0, tourne = [0, 0, 0], q = null } = {}) {
    q ??= new THREE.Quaternion().setFromEuler(new THREE.Euler(...tourne, 'YXZ'));
    const s = (i, j, k) => V(i * x / 2, j * y / 2, k * z / 2).applyQuaternion(q).add(centre);
    const F = [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
      [[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]];
    for (const f of F) this.quad(...f.map((v) => s(...v)), teinte, lum);
  }
  // Montant : profilé à pans coupés le long d'un chemin, tourné vers le pilote.
  montant(chemin, largeur, epaisseur, teinte, { bandeau = 0, details = 0 } = {}) {
    const profil = [[-.5, -.5], [-.5, .15], [-.28, .5], [.28, .5], [.5, .15], [.5, -.5]];
    let avant = null;
    chemin.forEach((c, i) => {
      const t = (chemin[i + 1] ?? c).clone().sub(chemin[i - 1] ?? c).normalize();
      const n = c.clone().setZ(Math.min(c.z, 0)).negate(); n.addScaledVector(t, -n.dot(t)).normalize();
      const b = t.clone().cross(n);
      const pt = (x, y) => c.clone().addScaledVector(b, x * largeur).addScaledVector(n, y * epaisseur);
      const s = { pts: profil.map(([x, y]) => pt(x, y)), l: [pt(-bandeau / 2, .53), pt(bandeau / 2, .53)] };
      if (avant) {
        for (let k = 0; k < 6; k++) this.quad(avant.pts[k], avant.pts[(k + 1) % 6], s.pts[(k + 1) % 6], s.pts[k], teinte);
        if (bandeau && i % 5 > 1) this.quad(avant.l[0], avant.l[1], s.l[1], s.l[0], CYAN, 1.1);
        if (this.h() < details) {
          const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(b, n, t.clone().negate()));
          const m = avant.pts[0].clone().add(s.pts[5]).multiplyScalar(.5).addScaledVector(n, epaisseur * .95).addScaledVector(b, (this.h() - .5) * largeur * .6);
          this.boite(m, [largeur * (.15 + this.h() * .25), epaisseur * .35, .04 + this.h() * .07], this.h() < .5 ? SOMBRE : CLAIR, { q });
        }
      }
      avant = s;
    });
  }
  ruban(n, f, teinte) { // f(i / n) rend les deux bords
    for (let i = 0; i < n; i++) { const [a, b] = f(i / n), [d, c] = f((i + 1) / n); this.quad(a, b, c, d, teinte(i)); }
  }
  touches(centre, q, larg, prof, nx, nz) {
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const r = this.h();
      if (r < .16) continue;
      const c = V((i + .5 - nx / 2) * larg / nx, .009, (k + .5 - nz / 2) * prof / nz).applyQuaternion(q).add(centre);
      const coul = r < .62 ? SOMBRE : r < .8 ? CYAN : r < .9 ? AMBRE : r < .94 ? ROUGE : BLANC;
      this.boite(c, [larg / nx * .62, .016, prof / nz * .55], r < .62 ? CLAIR : coul, { q, lum: r < .62 ? 0 : .28 + this.h() * .6 });
    }
  }
  maille() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('teinte', new THREE.Float32BufferAttribute(this.t, 4));
    return g;
  }
}

function coque() {
  const A = new Tolier(), pas = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const varier = (c) => { const k = .8 + A.h() * .4; return c.map((x) => x * k); };

  // Verrière : arche avant, grand cerceau, montants obliques, épine centrale, rebord.
  A.montant(pas(40, (x) => arche(x * Math.PI)), .15, .13, GRIS, { bandeau: .1, details: .5 });
  A.montant(pas(40, (x) => section(x * Math.PI, .15)), .24, .16, GRIS, { bandeau: .07, details: .6 });
  for (const t of [.27, .73]) A.montant(pas(12, (x) => arche(t * Math.PI).lerp(section(t * Math.PI, .15), x).multiplyScalar(1 + .1 * Math.sin(x * Math.PI))), .13, .12, GRIS, { bandeau: .12, details: .5 });
  for (const t of [.455, .545]) A.montant(pas(12, (x) => arche(t * Math.PI).lerp(section(t * Math.PI, .15), x)), .09, .12, SOMBRE, { bandeau: .2 });
  A.ruban(8, (x) => [.46, .54].map((t) => arche(t * Math.PI).lerp(section(t * Math.PI, .15), x).add(V(0, .02, 0))), () => varier(GRIS));
  for (let i = 0; i < 4; i++) A.boite(arche(Math.PI / 2).lerp(section(Math.PI / 2, .15), .2 + i * .2).add(V(0, -.03, 0)), [.13, .04, .16], i % 2 ? CLAIR : SOMBRE);
  A.montant(pas(40, (x) => menton(x * Math.PI)), .09, .09, GRIS, { bandeau: .14 });
  for (const s of [-1, 1]) A.montant(pas(12, (x) => appui(s * (OUVERT + (90 - OUVERT) * x) * rad)), .16, .12, GRIS, { details: .5 });

  // Coque sous les vitres latérales, joues de la bulle, plancher. Devant les pieds, il n'y a que la vitre.
  for (const s of [-1, 1]) A.ruban(10, (x) => { const a = appui(s * (OUVERT + (90 - OUVERT) * x) * rad); return [a, a.clone().setY(SOL)]; }, () => varier(SOMBRE));
  A.ruban(40, (x) => { const m = menton(x * Math.PI); return [m, m.clone().setY(SOL)]; }, () => SOMBRE);
  A.ruban(40, (x) => { const m = menton(x * Math.PI).setY(SOL); return [m, m.clone().setZ(-.5)]; }, () => SOMBRE);
  for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) {
    const x = -1.52 + i * .38, z = -.505 + k * .39;
    A.quad(V(x, SOL, z), V(x + .38, SOL, z), V(x + .38, SOL, z + .39), V(x, SOL, z + .39), varier(Math.abs(i - 3.5) < 1 ? GRIS : SOMBRE));
  }

  // Cabine arrière : voûte, parois, nervures, plafonniers, coffres.
  const Z = pas(6, (x) => .15 + x * (FOND - .15)), T = pas(14, (x) => x * Math.PI);
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 14; k++) A.quad(section(T[k], Z[i]), section(T[k + 1], Z[i]), section(T[k + 1], Z[i + 1]), section(T[k], Z[i + 1]), varier(k % 3 ? GRIS : SOMBRE));
    for (const s of [-1, 1]) {
      A.quad(V(s * L, -.43, Z[i]), V(s * L, SOL, Z[i]), V(s * L, SOL, Z[i + 1]), V(s * L, -.43, Z[i + 1]), varier(GRIS));
      const z = (Z[i] + Z[i + 1]) / 2;
      if (i > 1) A.boite(V(s * (L - .14), SOL + .2, z), [.26, .4, .3], varier(CLAIR));
      if (i > 1) A.boite(V(s * (L - .275), SOL + .24, z), [.012, .03, .14], i % 2 ? AMBRE : CYAN, { lum: .5 });
      for (let n = 0; n < 7; n++) A.boite(V(s * (L - .06 - A.h() * .03), -.36 + A.h() * .55, z + (A.h() - .5) * .3), [.05 + A.h() * .06, .04 + A.h() * .13, .04 + A.h() * .13], A.h() < .5 ? SOMBRE : CLAIR);
      A.touches(V(s * (L - .06), -.52, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * Math.PI / 2)), .1, .26, 3, 7);
      // Conduites le long de la voûte.
      for (const t of [.2, .235]) A.boite(section(s < 0 ? t * Math.PI : (1 - t) * Math.PI, z, .965), [.03, .03, .37], t > .22 ? AMBRE.map((x) => x * .3) : CLAIR);
    }
    for (const t of [.4, .6]) {
      const c = section(t * Math.PI, (Z[i] + Z[i + 1]) / 2, .97);
      A.boite(c, [.12, .03, .32], SOMBRE);
      A.boite(c.clone().add(V(0, -.018, 0)), [.07, .012, .27], BLANC, { lum: 1.15 });
    }
  }
  for (const z of [.87, 1.58, FOND - .04]) {
    A.montant(pas(26, (x) => section(x * Math.PI, z, .985)), .1, .09, GRIS, { details: .3 });
    for (const s of [-1, 1]) A.boite(V(s * (L - .04), (SOL - .43) / 2, z), [.09, .72, .1], GRIS);
  }

  // Cloison du fond et sas.
  for (let k = 0; k < 14; k++) A.tri(V(0, -.43, FOND), section(T[k], FOND), section(T[k + 1], FOND), varier(SOMBRE), 0);
  A.quad(V(-L, SOL, FOND), V(L, SOL, FOND), V(L, -.43, FOND), V(-L, -.43, FOND), SOMBRE);
  for (const s of [-1, 1]) {
    A.boite(V(s * .2, -.32, FOND - .04), [.385, 1.62, .05], CLAIR);
    A.boite(V(s * .2, -.05, FOND - .07), [.24, .3, .02], SOMBRE);
    A.boite(V(s * .46, -.32, FOND - .07), [.11, 1.72, .13], GRIS);
    A.boite(V(s * .46, -.32, FOND - .14), [.018, 1.4, .012], CYAN, { lum: .9 });
    A.boite(V(s * .06, -.42, FOND - .075), [.02, .3, .03], AMBRE, { lum: .25 });
    A.boite(V(s * .87, -.1, FOND - .05), [.5, .55, .07], GRIS);
    A.touches(V(s * .87, -.1, FOND - .09), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), .4, .42, 7, 8);
  }
  A.boite(V(0, .53, FOND - .07), [1.03, .1, .13], GRIS);
  A.boite(V(0, .53, FOND - .14), [.3, .035, .012], VERT, { lum: .8 });

  // Consoles de bord, de chaque côté : casquette, façade inclinée, tablette, dessous, et leur joue vers l'avant.
  for (const s of [-1, 1]) {
    const az = (x) => s * (OUVERT + 2 + 56 * x) * rad, n = 12;
    const profil = (a) => [appui(a * .98).setY(SOL), appui(a * .98).setY(-.38), rond(a, .9, -.335), rond(a, .885, -.365), rond(a, .74, -.65), rond(a, .57, -.69), rond(a, .57, -.73), rond(a, .82, SOL)];
    [SOMBRE, CLAIR, SOMBRE, GRIS, CLAIR, SOMBRE].forEach((c, k) => A.ruban(n, (x) => profil(az(x)).slice(k + 1, k + 3), () => (c === CLAIR ? c : varier(c))));
    const joue = profil(az(0));
    for (let k = 1; k < 7; k++) A.tri(joue[0], joue[k], joue[k + 1], GRIS, 0);
    for (const d of [66, 90]) A.touches(rond(s * d * rad, .655, -.668), new THREE.Quaternion().setFromEuler(new THREE.Euler(.18, -s * d * rad, 0, 'YXZ')), .22, .13, 8, 4);
  }
  // Cadres des écrans.
  for (const { c, n, dr, pente, l, h } of ECRANS) {
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(dr, pente.clone().negate(), dr.clone().cross(pente.clone().negate())));
    for (const s of [-1, 1]) {
      A.boite(c.clone().addScaledVector(dr, s * (l + .008)).addScaledVector(n, .002), [.017, 2 * h + .034, .03], GRIS, { q });
      A.boite(c.clone().addScaledVector(pente, s * (h + .008)).addScaledVector(n, .002), [2 * l + .034, .017, .03], GRIS, { q });
    }
  }
  // Écran d'assiette pendu à l'épine ; pédales ; supports du manche (à droite) et de la poussée (à gauche).
  A.boite(V(0, .7, -.45), [.05, .16, .05], SOMBRE);
  for (const s of [-1, 1]) {
    A.boite(V(s * .13, SOL + .1, -.4), [.1, .02, .16], CLAIR, { tourne: [.6, 0, 0] });
    A.boite(V(s * .39, -.72, -.36), [.14, .07, .2], GRIS); A.boite(V(s * .36, -.68, -.34), [.09, .02, .11], SOMBRE);
    A.boite(V(s * .47, -.8, -.2), [.05, .06, .3], SOMBRE); A.boite(V(s * .43, -.95, -.3), [.05, .42, .08], SOMBRE);
  }
  // Consoles latérales.
  for (const s of [-1, 1]) {
    A.boite(V(s * .88, -.76, .6), [.42, .14, .75], GRIS);
    A.boite(V(s * .94, -.98, .6), [.3, .34, .7], SOMBRE);
    for (const z of [.44, .76]) A.touches(V(s * .88, -.688, z), new THREE.Quaternion(), .34, .24, 8, 5);
    A.boite(V(s * .665, -.72, .6), [.012, .02, .7], CYAN, { lum: .6 });
  }
  // Sièges : celui du pilote, dont le dossier s'arrête assez bas pour voir la cabine en se retournant, et deux derrière.
  const siege = (x, z, k) => {
    A.boite(V(x, SOL + .28 * k, z), [.5, .13, .5], CUIR);
    A.boite(V(x, SOL + .11 * k, z), [.2, .24, .3], SOMBRE);
    A.boite(V(x, SOL + .62, z + .3), [.48, .66, .11], CUIR, { tourne: [.14, 0, 0] });
    A.boite(V(x, SOL + 1.0, z + .36), [.27, .15, .09], CUIR, { tourne: [.14, 0, 0] });
    for (const s of [-1, 1]) A.boite(V(x + s * .285, SOL + .5, z + .06), [.07, .05, .36], GRIS);
    A.boite(V(x, SOL + .62, z + .365), [.36, .5, .05], CLAIR, { tourne: [.14, 0, 0] });
  };
  siege(0, .12, 1); siege(-.56, 1.35, 1); siege(.56, 1.35, 1);
  return A.maille();
}

function manche() {
  const A = new Tolier();
  A.boite(V(0, .09, 0), [.028, .18, .028], SOMBRE);
  A.boite(V(0, .2, .004), [.045, .1, .05], CUIR);
  A.boite(V(0, .258, -.004), [.05, .022, .055], GRIS);
  A.boite(V(0, .272, -.01), [.018, .01, .018], ROUGE, { lum: .7 });
  return A.maille();
}

function levier() {
  const A = new Tolier();
  A.boite(V(0, .07, 0), [.02, .15, .03], CLAIR);
  A.boite(V(0, .15, 0), [.1, .034, .042], CUIR);
  A.boite(V(.053, .15, 0), [.008, .026, .03], AMBRE, { lum: .7 });
  return A.maille();
}

// Teinte de la lumière renvoyée dans la cabine, et rayon réel : kilomètres, ou années-lumière pour les galaxies.
const TEINTE = {
  soleil: [2.4, 1.6, .9], mercure: [.5, .47, .43], venus: [.9, .75, .5], terre: [.35, .55, .9], lune: [.5, .5, .5],
  mars: [.8, .4, .22], jupiter: [.75, .6, .45], saturne: [.8, .68, .45], uranus: [.4, .75, .8], neptune: [.25, .4, .95],
  voielactee: [.35, .35, .45], m31: [.35, .35, .45], m33: [.28, .34, .5], m51: [.35, .4, .55], m104: [.5, .42, .3],
  m87: [.55, .45, .3], ceinture: [.4, .37, .34], piliers: [.7, .45, .3],
};
const nombre = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 3 });
const CASE = [384, 272];
// Main droite de chant autour du manche, pouce en haut ; main gauche à plat sur la poignée.
const POSE_MANCHE = new THREE.Quaternion().setFromEuler(new THREE.Euler(.15, .12, -Math.PI / 2 + .12, 'YXZ'));
const POSE_LEVIER = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12, -.12, 0, 'YXZ'));
// Écran des destinations : deux écrans de gauche, cinq rangées de trois touches chacun.
const COLONNES = 3, LIGNES = 5, TOUCHES = COLONNES * LIGNES, MARGE = 7;

export class Cockpit {
  constructor() {
    this.objet = new THREE.Group();
    this.u = { uSoleil: { value: V(0, 1, 0) }, uAstre: { value: V(0, 0, -1) }, uLueur: { value: V(0, 0, 0) }, uJour: { value: 1 }, uTemps: { value: 0 } };
    // Une pièce : maille éclairée par la cabine, placée par sa propre matrice. Rangée parmi les objets transparents, bien
    // qu'opaque, pour passer après atmosphères et galaxies, qui ignorent la profondeur.
    const piece = (g, { tissu = false, ordre = 51 } = {}) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: COCKPIT_V, fragmentShader: COCKPIT_F, side: THREE.DoubleSide, transparent: true, blending: THREE.NoBlending,
        uniforms: { ...this.u, uPiece: { value: null }, uTissu: { value: tissu ? 1 : 0 } } }));
      m.material.uniforms.uPiece.value = m.matrix;
      m.renderOrder = ordre;
      this.objet.add(m);
      return m;
    };
    const corps = piece(coque(), { ordre: 50 });
    this.manche = piece(manche()); this.manche.position.set(.36, -.67, -.34);
    this.levier = piece(levier()); this.levier.position.set(-.36, -.67, -.34);
    this.droite = new Bras(1, piece); this.gauche = new Bras(-1, piece);
    // Profondeur remise à neuf juste avant : aucun astre ne peut entrer dans la cabine.
    corps.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); };
    this.objet.add(this.creerEcrans());
    for (const o of this.objet.children) o.frustumCulled = false; // la position des pièces suffit à les montrer
    this.incline = [0, 0]; this.dessin = 0; this.tour = 2;
    this.visee = null; this.enfoncee = null; this.reperes = null;
  }

  creerEcrans() {
    this.toile = document.createElement('canvas');
    this.toile.width = CASE[0] * 5; this.toile.height = CASE[1];
    this.x = this.toile.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.toile);
    this.texture.generateMipmaps = false; this.texture.minFilter = THREE.LinearFilter;
    const P = [], U = [], I = [];
    this.plans = ECRANS;
    ECRANS.forEach(({ c, dr, pente, l, h }, i) => {
      for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
        const p = c.clone().addScaledVector(dr, x * l).addScaledVector(pente, -y * h);
        P.push(p.x, p.y, p.z); U.push((i + (x + 1) / 2) / 5, (y + 1) / 2);
      }
      const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide, transparent: true, blending: THREE.NoBlending }));
    m.renderOrder = 52;
    return m;
  }

  maj(dt, temps, nav, commande) {
    const o = this.objet, inv = nav.q.clone().invert();
    o.position.copy(nav.p); o.quaternion.copy(nav.q); o.scale.setScalar(nav.echelle);
    this.u.uTemps.value = temps;
    const s = nav.plusProche(), vers = s.centre.clone().sub(nav.p), d = vers.length();
    vers.divideScalar(d);
    const soleil = nav.p.clone().negate(), ds = soleil.length(); soleil.divideScalar(ds);
    // Le Soleil disparaît derrière l'astre proche : la cabine passe dans la nuit.
    const ecart = s.genre && s.genre !== 'soleil' ? vers.angleTo(soleil) - Math.asin(Math.min(1, s.surface / d)) : 1;
    this.u.uJour.value = this.plein && nav.monde === 'systeme' ? 1 : nav.monde === 'systeme' ? THREE.MathUtils.smoothstep(ecart, -.03, .05) : 0;
    const eclaire = !this.plein && s.versSoleil && s.genre !== 'soleil' ? .5 - .5 * vers.dot(s.versSoleil) : 1;
    this.u.uLueur.value.set(...TEINTE[s.id]).multiplyScalar(eclaire * Math.min(1, (s.genre ? 1.5 : .8) * s.r / d) * .9);
    this.u.uSoleil.value.copy(soleil).applyQuaternion(inv);
    this.u.uAstre.value.copy(vers).applyQuaternion(inv);
    // Le manche suit la main.
    const k = Math.min(1, dt * 9), borne = (x) => THREE.MathUtils.clamp(x, -1, 1);
    this.incline[0] += (borne(commande.lateral + commande.virer) - this.incline[0]) * k;
    this.incline[1] += (borne(commande.avant) - this.incline[1]) * k;
    this.manche.rotation.set(-this.incline[1] * .3, 0, -this.incline[0] * .3);
    this.levier.rotation.x = -(nav.mode === 'pilotage' ? nav.poussee : nav.moteur) * .5 + .12;
    // Chaque main suit la commande qu'elle tient : le poignet se déduit du point serré.
    const tenir = (bras, objet, point, repos) => {
      const prise = V(...point).applyQuaternion(objet.quaternion).add(objet.position), q = objet.quaternion.clone().multiply(repos);
      bras.maj(dt, prise.sub(V(0, -.03, -.085).applyQuaternion(q)), q);
    };
    tenir(this.droite, this.manche, [0, .2, 0], POSE_MANCHE);
    tenir(this.gauche, this.levier, [0, .15, 0], POSE_LEVIER);
    if (this.enfoncee && (this.enfoncee.t -= dt) < 0) this.enfoncee = null;
    // Un écran redessiné toutes les 80 ms ; les touches, elles, réagissent aussitôt au regard.
    this.dessin += dt;
    const reperes = [nav.rangs().map((k) => nav.palier(k)).join('/'), this.visee, this.enfoncee?.id, nav.astre.id, nav.monde, nav.enSurvol, this.plein, this.vr, this.rythme, nav.allure, nav.manuel, nav.captif].join();
    if (reperes !== this.reperes) {
      this.reperes = reperes;
      for (const i of [0, 1]) this.dessiner(i, nav, s, d, inv, temps);
      this.texture.needsUpdate = true;
    }
    if (this.dessin > .08) {
      this.dessin = 0;
      this.dessiner(this.tour, nav, s, d, inv, temps);
      this.tour = this.tour < 4 ? this.tour + 1 : 2;
      this.texture.needsUpdate = true;
    }
  }

  // Les touches : les astres du monde courant et quatre lieux, puis les altitudes et les actions. Elles remplacent le menu du casque, qui cacherait le sol.
  destinations(nav) {
    const l = nav.astres.map((a) => ({ id: `dest:${a.id}`, nom: a.nom.replace(/ \(.*/, '') }));
    while (l.length < TOUCHES - 4) l.push(null);
    const action = (id, nom) => ({ id: `dest:${id}`, nom, action: true }), n = nav.paliers().length;
    // Six touches : autour de la Terre, 700 km cède la place ; bas sur la France, 8 et 15 km remplacent les plus hautes.
    const rangs = nav.paliersBas.length && nav.astre.altitude(nav.p) < .16 * nav.astre.surface ? [-2, -1, 0, 1, 2, 5] : [0, 1, 2, 3, 4, 5, 6].filter((k) => n < 7 || k !== 3);
    return [...l, action('anneaux', 'Anneaux'), action('ensemble', 'Vue d’ensemble'), action('france', 'France'), action('position', 'Ma position'),
      ...rangs.slice(0, 6).map((k) => (nav.palier(k) ? { ...action(`alt:${k}`, enKm(nav.palier(k))), palier: true } : null)),
      action('jour', this.plein ? 'Jour et nuit' : 'Plein jour'), action('survol', nav.enSurvol ? 'S’éloigner' : 'Survoler'), action('monde', nav.monde === 'systeme' ? 'Galaxies' : 'Planètes'),
      action('libre', nav.captif ? 'Vol libre' : nav.manuel ? 'Pilote auto' : 'Piloter'), action('cockpit', 'Sortir'), this.vr ? action('quitter', 'Quitter VR') : null, action('orbites', `Orbites ${this.rythme ?? ''}`), action('piliers', 'Piliers'), action('allure', `Allure ${Math.round(nav.allure * 100)} %`)];
  }

  // Touche regardée, d'après une direction dans le repère du vaisseau. Rend son identifiant, ou null.
  viser(d, nav) {
    this.visee = null;
    for (let i = 0; i < 2; i++) {
      const { c, n, dr, pente, l, h } = this.plans[i], k = d.dot(n);
      if (k > -.05) continue;
      const p = d.clone().multiplyScalar(c.dot(n) / k).sub(c), x = p.dot(dr) / l, y = p.dot(pente) / h;
      if (Math.abs(x) > 1 || Math.abs(y) > 1) continue;
      const t = this.destinations(nav)[i * TOUCHES + Math.min(LIGNES - 1, Math.floor((y + 1) / 2 * LIGNES)) * COLONNES + Math.min(COLONNES - 1, Math.floor((x + 1) / 2 * COLONNES))];
      this.visee = t?.id ?? null;
    }
    return this.visee;
  }

  // La main gauche va toucher la touche ; l'action part au contact du doigt.
  toucher(id, nav, action) {
    const n = this.destinations(nav).findIndex((t) => t?.id === id);
    if (n < 0) return;
    const { c, n: normale, dr, pente, l, h } = this.plans[Math.floor(n / TOUCHES)], k = n % TOUCHES;
    const point = c.clone().addScaledVector(dr, ((k % COLONNES + .5) / COLONNES * 2 - 1) * l).addScaledVector(pente, ((Math.floor(k / COLONNES) + .5) / LIGNES * 2 - 1) * h);
    this.gauche.toucher(point, normale, () => { this.enfoncee = { id, t: .5 }; action(); });
  }

  dessinerTouches(i, nav) {
    const x = this.x, [l, h] = CASE, tl = l / COLONNES, th = h / LIGNES;
    this.destinations(nav).slice(i * TOUCHES, (i + 1) * TOUCHES).forEach((t, k) => {
      if (!t) return;
      const a = (k % COLONNES) * tl + MARGE, b = Math.floor(k / COLONNES) * th + MARGE, ici = t.id === `dest:${nav.astre.id}`;
      const presse = this.enfoncee?.id === t.id, vise = this.visee === t.id;
      x.fillStyle = presse ? '#eaf8ff' : vise ? '#1f78bd' : ici ? '#4a3410' : t.palier ? '#2a2054' : t.action ? '#0d3a33' : '#08243d';
      x.strokeStyle = vise ? '#eaf8ff' : ici ? '#ffc56b' : t.palier ? '#b9a5ff' : t.action ? '#5fe0b8' : 'rgba(110,205,255,.6)';
      x.lineWidth = vise ? 5 : 2;
      x.beginPath(); x.roundRect(a, b, tl - 2 * MARGE, th - 2 * MARGE, 10); x.fill(); x.stroke();
      x.fillStyle = presse ? '#04121f' : '#eaf8ff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '600 23px system-ui'; x.fillText(t.nom, a + tl / 2 - MARGE, b + th / 2 - MARGE, tl - 2 * MARGE - 10);
    });
  }

  dessiner(i, nav, s, d, inv, temps) {
    const x = this.x, [L, H] = CASE, C = '#7fdcff', F = 'rgba(90,190,255,.35)';
    x.save(); x.translate(i * L, 0); x.beginPath(); x.rect(0, 0, L, H); x.clip();
    x.fillStyle = '#020b16'; x.fillRect(0, 0, L, H);
    if (i < 2) { this.dessinerTouches(i, nav); x.restore(); return; }
    x.strokeStyle = F; x.lineWidth = 2; x.strokeRect(8, 8, L - 16, H - 16);
    x.fillStyle = C; x.strokeStyle = C; x.textBaseline = 'middle'; x.textAlign = 'left';
    const texte = (t, a, b, taille = 22, coul = C, al = 'left') => { x.font = `600 ${taille}px system-ui`; x.fillStyle = coul; x.textAlign = al; x.fillText(t, a, b, L - 40); };
    const cercle = (a, b, r, coul = F) => { x.strokeStyle = coul; x.beginPath(); x.arc(a, b, r, 0, 7); x.stroke(); };
    const point = (a, b, r, coul) => { x.fillStyle = coul; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
    const cx = L / 2, cy = H / 2 + 12;
    if (i === 4) { // Radar : ce qui entoure le vaisseau, avant en haut
      texte('ALENTOURS', 22, 28, 18);
      for (const r of [35, 70, 105]) cercle(cx, cy, r);
      const a = temps * 1.6; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + 105 * Math.cos(a), cy + 105 * Math.sin(a)); x.stroke();
      for (const b of nav.astres) {
        const v = b.centre.clone().sub(nav.p).applyQuaternion(inv), l = Math.hypot(v.x, v.z), r = Math.min(105, 24 * Math.log2(1 + v.length() / 12)) / (l || 1);
        point(cx + v.x * r, cy + v.z * r, b === s ? 7 : 4, b === s ? '#ffc56b' : C);
      }
    } else if (i === 3) { // Assiette par rapport à l'astre proche
      texte('ASSIETTE', 22, 28, 18);
      const h = nav.p.clone().sub(s.centre).normalize().applyQuaternion(inv);
      const roulis = Math.atan2(h.x, h.y), tangage = Math.asin(THREE.MathUtils.clamp(-h.z, -1, 1));
      x.save(); x.beginPath(); x.arc(cx, cy, 100, 0, 7); x.clip(); x.translate(cx, cy); x.rotate(roulis);
      const y = tangage * 100; x.fillStyle = 'rgba(60,150,220,.28)'; x.fillRect(-160, y, 320, 400);
      for (let g = -6; g <= 6; g++) { x.strokeStyle = g ? F : C; x.beginPath(); const w = g ? 32 : 130; x.moveTo(-w, y + g * 26); x.lineTo(w, y + g * 26); x.stroke(); }
      x.restore(); cercle(cx, cy, 100, C);
      x.strokeStyle = '#ffc56b'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx - 45, cy); x.lineTo(cx - 15, cy); x.moveTo(cx + 15, cy); x.lineTo(cx + 45, cy); x.stroke();
    } else if (i === 2) { // Écran principal
      const reel = RAYON[s.id] / s.r, dist = (s.genre ? d - s.r : d) * reel, p = nav.mode === 'pilotage' ? nav.poussee : nav.moteur;
      texte(s.nom, cx, 46, 36, '#eaf8ff', 'center');
      texte(s.genre ? 'Altitude' : 'Distance du centre', cx, 86, 18, C, 'center');
      texte(`${nombre.format(dist)} ${s.genre ? 'km' : 'al'}`, cx, 122, 38, '#eaf8ff', 'center');
      texte(`Poussée ${Math.round(p * 100)} %`, cx, 172, 22, C, 'center');
      x.strokeStyle = C; x.strokeRect(50, 194, L - 100, 24);
      const zero = 50 + (L - 100) * .23, w = p > 0 ? (L - 100) * .77 * p : (L - 100) * .23 * p / .3;
      x.fillStyle = p < 0 ? '#ffc56b' : C; x.fillRect(zero, 197, w, 18); x.fillRect(zero - 1, 190, 3, 32);
      texte(nav.mode === 'pilotage' ? 'PILOTAGE MANUEL' : nav.mode === 'trajet' || nav.saut ? 'EN ROUTE' : 'PILOTE AUTOMATIQUE', cx, 244, 18, '#ffc56b', 'center');
    }
    x.restore();
  }
}
