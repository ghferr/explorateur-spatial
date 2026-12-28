// Les bras du pilote : la main droite tient le manche, la gauche la poussée et touche l'écran des destinations.
// Repère du vaisseau, en mètres. Main : poignet à l'origine, doigts vers −z, dos de la main vers +y.
import * as THREE from '../vendor/three.module.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TISSU = [.1, .125, .17], LISERE = [.55, .22, .05], GANT = [.075, .078, .085], RENFORT = [.2, .21, .23], CYAN = [.25, .85, 1];
const HAUT = .31, AVANT = .28; // longueurs du bras et de l'avant-bras
const { smoothstep, clamp } = THREE.MathUtils;

// Tubes à normales lissées, le long d'un chemin de points { p, r, c, lum }, aplatis de `plat` selon y.
class Couturier {
  constructor() { this.p = []; this.n = []; this.t = []; }
  tube(anneaux, cotes = 14, plat = 1) {
    const S = anneaux.map(({ p, r, c, lum = 0 }, i) => {
      const t = (anneaux[i + 1] ?? anneaux[i]).p.clone().sub((anneaux[i - 1] ?? anneaux[i]).p).normalize();
      const x = Math.abs(t.y) > .9 ? V(1, 0, 0) : V(0, 1, 0).cross(t).normalize(), y = t.clone().cross(x).normalize();
      return Array.from({ length: cotes + 1 }, (_, k) => {
        const a = k / cotes * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
        return { p: p.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r * plat), n, c, lum };
      });
    });
    const poser = (v) => { this.p.push(v.p.x, v.p.y, v.p.z); this.n.push(v.n.x, v.n.y, v.n.z); this.t.push(...v.c, v.lum); };
    for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < cotes; k++) [S[i][k], S[i + 1][k], S[i + 1][k + 1], S[i][k], S[i + 1][k + 1], S[i][k + 1]].forEach(poser);
  }
  geometrie() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('teinte', new THREE.Float32BufferAttribute(this.t, 4));
    return g;
  }
}

function manche(longueur, r0, r1, lisere) {
  const A = new Couturier(), n = 14;
  A.tube([{ p: V(0, 0, .012), r: .001, c: TISSU }, ...Array.from({ length: n + 1 }, (_, i) => {
    const x = i / n, plis = 1 + .05 * Math.sin(i * 2.4) + (i < 2 ? .06 : 0);
    return { p: V(0, 0, -x * longueur), r: (r0 + (r1 - r0) * x) * plis * (i === 0 ? .8 : 1), c: lisere && i >= n - 4 && i <= n - 3 ? LISERE : TISSU };
  })], 18);
  return A.geometrie();
}

const PHALANGES = [.044, .03, .024];
// s : 1 pour la droite, −1 pour la gauche. pointe : index tendu. Rend aussi la position du bout de l'index.
function main(s, pointe) {
  const A = new Couturier();
  A.tube([{ p: V(0, 0, .035), r: .043, c: RENFORT }, { p: V(0, 0, .02), r: .045, c: RENFORT }, { p: V(0, 0, .018), r: .046, c: CYAN, lum: .7 }, { p: V(0, 0, .012), r: .046, c: CYAN, lum: .7 }, { p: V(0, 0, .01), r: .045, c: RENFORT }, { p: V(0, 0, -.004), r: .036, c: GANT }], 18);
  A.tube([[0, .031], [-.02, .036], [-.05, .046], [-.08, .048], [-.096, .042], [-.102, .022]].map(([z, r]) => ({ p: V(0, 0, z), r, c: GANT })), 18, .44);
  A.tube([[-.04, .012], [-.05, .03], [-.078, .03], [-.088, .012]].map(([z, r]) => ({ p: V(0, .013, z), r, c: RENFORT })), 12, .4);
  let bout = null;
  for (let d = 0; d < 4; d++) { // de l'index à l'auriculaire
    const angles = pointe && d === 0 ? [6, 10, 14] : [62 + d * 3, 138, 188], k = [1, 1.08, 1, .82][d];
    let p = V(-s * (.033 - d * .0215), .002, -.09);
    const anneaux = [{ p: p.clone(), r: .0125, c: GANT }];
    angles.forEach((a, i) => {
      const r = a * Math.PI / 180, dir = V(0, -Math.sin(r), -Math.cos(r)), l = PHALANGES[i] * k;
      anneaux.push({ p: p.clone().addScaledVector(dir, l * .5), r: .0115, c: GANT });
      p = p.clone().addScaledVector(dir, l);
      anneaux.push({ p: p.clone(), r: i < 2 ? .0122 : .009, c: i < 2 ? RENFORT : GANT });
    });
    const fin = anneaux.at(-1).p.clone().sub(anneaux.at(-2).p).normalize();
    anneaux.push({ p: p.clone().addScaledVector(fin, .005), r: .002, c: GANT });
    if (d === 0) bout = anneaux.at(-1).p.clone();
    A.tube(anneaux, 10);
  }
  const q = pointe ? [V(-s * .05, -.018, -.055), V(-s * .03, -.036, -.09), V(-s * .008, -.042, -.108)] : [V(-s * .054, -.016, -.055), V(-s * .05, -.036, -.092), V(-s * .03, -.05, -.112)];
  A.tube([{ p: V(-s * .028, -.004, -.022), r: .015, c: GANT }, { p: q[0], r: .0145, c: GANT }, { p: q[1], r: .0128, c: RENFORT }, { p: q[2], r: .009, c: GANT }, { p: q[2].clone().addScaledVector(q[2].clone().sub(q[1]).normalize(), .005), r: .002, c: GANT }], 10);
  return { g: A.geometrie(), bout };
}

export class Bras {
  // piece(geometrie, options) crée une maille éclairée comme la cabine ; s : 1 à droite, −1 à gauche.
  constructor(s, piece) {
    this.s = s;
    this.epaule = V(s * .2, -.3, .1);
    this.haut = piece(manche(HAUT, .062, .05, false), { tissu: true });
    this.avant = piece(manche(AVANT, .05, .037, true), { tissu: true });
    const poing = main(s, false), index = main(s, true);
    this.poing = piece(poing.g, { tissu: true }); this.index = piece(index.g, { tissu: true });
    this.bout = index.bout;
    this.pieces = [this.haut, this.avant, this.poing, this.index];
    this.appui = null;
  }

  // Tend l'index vers un point ; `contact` est appelé quand le doigt touche.
  toucher(point, normale, contact) {
    if (this.appui) return false;
    this.appui = { point: point.clone(), normale: normale.clone(), contact, t: 0, fait: false };
    return true;
  }

  // poignet, q : position et orientation de repos (sur la commande tenue).
  maj(dt, poignet, q) {
    const w = poignet.clone(), o = q.clone();
    let pointe = false;
    if (this.appui) {
      const a = this.appui;
      a.t += dt / 1.15;
      const aller = a.t < .5 ? smoothstep(a.t, 0, .36) : 1 - smoothstep(a.t, .6, 1), pousse = smoothstep(a.t, .36, .48) * (1 - smoothstep(a.t, .52, .62));
      const dir = a.point.clone().sub(this.epaule).normalize();
      const vise = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(0, 0, 0), dir, V(this.s * -.25, 1, 0)));
      const but = a.point.clone().addScaledVector(a.normale, .05 * (1 - pousse) + .004).sub(this.bout.clone().applyQuaternion(vise));
      w.lerp(but, aller); w.y += .07 * Math.sin(aller * Math.PI); // la main passe au-dessus des commandes
      o.slerp(vise, aller);
      pointe = aller > .25;
      if (!a.fait && a.t >= .48) { a.fait = true; a.contact(); }
      if (a.t >= 1) this.appui = null;
    }
    this.poing.visible = !pointe; this.index.visible = pointe;
    // Deux segments : le coude se place en bas et vers l'extérieur ; l'épaule avance si la cible est loin.
    const e = this.epaule.clone(), max = HAUT + AVANT - .012;
    let v = w.clone().sub(e), d = v.length();
    if (d > max) { e.addScaledVector(v, (d - max) / d); v = w.clone().sub(e); d = max; }
    d = Math.max(d, .12); v.normalize();
    const c = clamp((HAUT * HAUT + d * d - AVANT * AVANT) / (2 * HAUT * d), -1, 1);
    const pli = V(this.s * .55, -1, .1); pli.addScaledVector(v, -pli.dot(v)).normalize();
    const coude = e.clone().addScaledVector(v, HAUT * c).addScaledVector(pli, HAUT * Math.sqrt(1 - c * c));
    this.tendre(this.haut, e, coude); this.tendre(this.avant, coude, w);
    for (const h of [this.poing, this.index]) { h.position.copy(w); h.quaternion.copy(o); }
  }
  tendre(m, a, b) { m.position.copy(a); m.quaternion.setFromUnitVectors(V(0, 0, -1), b.clone().sub(a).normalize()); }
}
