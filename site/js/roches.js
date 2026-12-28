// Roches et glaces dessinées par calcul : ceinture d'astéroïdes et grains des anneaux de Saturne.
import * as THREE from '../vendor/three.module.js';
import { NUEE_F, NUEE_V } from './glsl.js';
import { points } from './galaxies.js';
import { VUE } from './planetes.js';

const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), { clamp, smoothstep } = THREE.MathUtils;
const suite = (g) => () => { g = (g * 16807) % 2147483647; return g / 2147483647; };

function caillou(l, h) {
  const g = new THREE.SphereGeometry(1, l, h), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(.85 + .16 * Math.sin(v.x * 3.1 + 1) * Math.cos(v.y * 2.7) + .13 * Math.sin(v.z * 4.3 + v.x * 2) + .07 * Math.sin(v.y * 7.1 + v.z * 5));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* Un champ de roches sans fin : une boîte centrée sur l'œil, dont les roches qui sortent d'un côté rentrent de l'autre. Chaque
   roche reste à sa place dans le repère du champ ; seules celles de la boîte existent. */
class Nuee {
  constructor({ nombre, boite, tailles, finesse, teinte, soleil, defs = {}, uniformes = {}, graine }) {
    const h = suite(graine), base = caillou(...finesse), g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
    g.setAttribute('graine', new THREE.InstancedBufferAttribute(Float32Array.from({ length: nombre * 4 }, h), 4));
    g.setAttribute('axe', new THREE.InstancedBufferAttribute(Float32Array.from({ length: nombre * 4 }, () => h() * 2 - 1), 4));
    g.instanceCount = nombre;
    const V = (a) => ({ value: new THREE.Vector3(...a) });
    this.boite = boite;
    this.u = { uBoite: V(boite), uModulo: V([0, 0, 0]), uOeil: V([0, 0, 0]), uTailles: { value: new THREE.Vector2(...tailles) }, uTeinte: V(teinte), uSoleil: { value: soleil }, uPlein: VUE.uPlein, uTemps: { value: 0 }, uForce: { value: 1 }, uOmbre: { value: 1 }, ...uniformes };
    this.objet = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: NUEE_V, fragmentShader: NUEE_F, uniforms: this.u, defines: defs }));
    this.objet.frustumCulled = false;
  }
  // oeil : dans le repère du champ. L'objet suit l'œil : la carte graphique ne calcule que de petites distances.
  maj(oeil, temps, force) {
    this.objet.visible = force > .001;
    if (!this.objet.visible) return;
    const m = (x, l) => ((x % l) + l) % l;
    this.objet.position.copy(oeil); this.u.uOeil.value.copy(oeil);
    this.u.uModulo.value.set(m(oeil.x, this.boite[0]), m(oeil.y, this.boite[1]), m(oeil.z, this.boite[2]));
    this.u.uTemps.value = temps; this.u.uForce.value = force;
  }
}

const RAYON = 170, LARGEUR = 14, EPAISSEUR = 5; // la ceinture, entre Mars et Jupiter

export class Ceinture {
  constructor(ceres) {
    this.ceres = ceres; this.allure = 1.6;
    this.objet = new THREE.Group();
    this.soleil = new THREE.Vector3();
    // De loin, une poussière de points ; de près, de vraies roches de deux tailles.
    const h = suite(4242), P = [], T = [], S = [];
    for (let i = 0; i < 14000; i++) {
      const a = h() * 6.28318, r = RAYON + (h() + h() + h() - 1.5) / 1.5 * LARGEUR, l = .16 + .6 * h() ** 6;
      P.push(Math.cos(a) * r, (h() + h() - 1) * EPAISSEUR * .8, Math.sin(a) * r); T.push(l, l * .88, l * .74); S.push(1.2 + 1.6 * h() ** 5);
    }
    this.points = points(P, T, S, .8); this.points.frustumCulled = false;
    const commun = { teinte: [.4, .35, .3], soleil: this.soleil };
    this.nuees = [
      new Nuee({ ...commun, nombre: 420, boite: [26, 10, 26], tailles: [.05, .62], finesse: [26, 16], graine: 11 }),
      new Nuee({ ...commun, nombre: 700, boite: [7, 5, 7], tailles: [.01, .11], finesse: [16, 10], graine: 23 }),
      new Nuee({ ...commun, nombre: 900, boite: [1.6, 1.25, 1.6], tailles: [.0015, .016], finesse: [9, 6], graine: 31 }),
    ];
    this.objet.add(this.points, ...this.nuees.map((n) => n.objet));
  }
  get angle() { return this.ceres.angle ?? 0; }
  // Distance à la ceinture ; dedans, celle des roches voisines.
  distance(p) { return Math.max(.3, Math.hypot(Math.max(Math.abs(Math.hypot(p.x, p.z) - RAYON) - LARGEUR, 0), Math.max(Math.abs(p.y) - EPAISSEUR, 0))); }
  maj(oeil, temps, pixels) {
    const force = 1 - smoothstep(this.distance(oeil), 5, 14);
    this.objet.rotation.y = this.angle;
    this.points.material.uniforms.uPixels.value = pixels;
    this.soleil.copy(oeil).negate().normalize();
    v.copy(oeil).applyAxisAngle(Y, -this.angle);
    for (const n of this.nuees) n.maj(v, temps, force);
  }
}

export class Glaces {
  constructor(saturne) {
    this.astre = saturne; this.allure = .3;
    const [a, b] = this.bords = saturne.anneaux;
    // Trois tailles : de gros blocs vus de haut, puis de plus en plus fin en descendant. visible : hauteur où ils s'effacent.
    this.nuees = [
      { nombre: 1100, boite: [.55, .012, .55], tailles: [.0006, .017], finesse: [16, 10], graine: 37, visible: .3 },
      { nombre: 1400, boite: [.15, .005, .15], tailles: [.0002, .0035], finesse: [10, 7], graine: 53, visible: .08 },
      { nombre: 1000, boite: [.04, .0016, .04], tailles: [.00005, .0008], finesse: [8, 5], graine: 71, visible: .02 },
    ].map(({ visible, ...n }) => Object.assign(new Nuee({ ...n, teinte: [.88, .82, .72], soleil: saturne.versSoleil,
      defs: { DISQUE: 1 }, uniformes: { uAnneaux: saturne.disque.material.uniforms.uAnneaux, uBords: { value: new THREE.Vector2(a, b) } } }), { visible }));
    for (const n of this.nuees) saturne.groupe.add(n.objet);
    this.inverse = new THREE.Quaternion();
  }
  local(p) { return v.copy(p).sub(this.astre.centre).applyQuaternion(this.inverse.copy(this.astre.groupe.quaternion).invert()).divideScalar(this.astre.r); }
  // Hauteur au-dessus des anneaux, ou distance à leur bord.
  distance(p) {
    const q = this.local(p), r = Math.hypot(q.x, q.z);
    return Math.max(.012, Math.hypot(q.y, Math.max(this.bords[0] - r, r - this.bords[1], 0)) * this.astre.r);
  }
  // Près du plan, le haut est l'axe de la planète, du côté où l'on se trouve. Rend faux ailleurs.
  haut(p, sortie) {
    const q = this.local(p), r = Math.hypot(q.x, q.z);
    if (Math.abs(q.y) > .12 || r < this.bords[0] - .06 || r > this.bords[1] + .15) return false;
    // En traversant, on garde l'ancien côté : le vaisseau ne se retourne pas d'un coup.
    if (Math.abs(q.y) > .02 || !this.cote) this.cote = Math.sign(q.y) || 1;
    sortie.copy(this.astre.axe).multiplyScalar(this.cote);
    return true;
  }
  maj(oeil, temps) {
    const q = this.local(oeil), { versSoleil, centre, r } = this.astre, dessus = Math.hypot(q.x, q.z) < this.bords[1] + .3;
    for (const n of this.nuees) n.maj(q, temps, dessus ? 1 - smoothstep(Math.abs(q.y), n.visible * .5, n.visible) : 0);
    // Dans l'ombre de Saturne, les glaces s'éteignent.
    v.copy(oeil).sub(centre);
    const long = v.dot(versSoleil), ecart = Math.sqrt(Math.max(0, v.lengthSq() - long * long)) / r;
    const ombre = long < 0 && !VUE.uPlein.value ? clamp(smoothstep(ecart, .97, 1.03), .03, 1) : 1;
    for (const n of this.nuees) n.u.uOmbre.value = ombre;
  }
}
