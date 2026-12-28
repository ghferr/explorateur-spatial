// Colère du Soleil : boucles de gaz, jets et éruptions coronales, tirés au sort d'après l'heure. Deux appareils voient donc les mêmes.
import * as THREE from '../vendor/three.module.js';
import { ERUPTION_F, ERUPTION_V } from './glsl.js';

const BRINS = 28, POINTS = 44; // rubans par éruption, points le long d'un ruban
const DUREES = [47, 61, 73, 89, 106]; // secondes ; une par emplacement, sans diviseur commun pour ne jamais se répéter ensemble
const CALME = .5; // part du temps où un emplacement reste vide
const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
const hasard = (a, b, c) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };

function rubans() {
  const p = [], i = [];
  for (let b = 0; b < BRINS; b++) for (let k = 0; k <= POINTS; k++) {
    p.push(k / POINTS, -1, b, k / POINTS, 1, b);
    if (k < POINTS) { const n = (b * (POINTS + 1) + k) * 2; i.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); // position = (place le long du ruban, bord, rang du ruban)
  g.setIndex(i);
  return g;
}

// Ce que fait l'emplacement k à l'instant t (secondes) : null s'il est calme. genre : 0 boucles, 1 jet, 2 éruption coronale.
export function eruption(k, t) {
  const n = Math.floor(t / DUREES[k]), h = (c) => hasard(n % 9973, k, c);
  if (h(1) < CALME) return null;
  const tirage = h(2), genre = tirage < .45 ? 0 : tirage < .75 ? 1 : 2, lat = (h(3) - .5) * 1.3, lon = h(4) * Math.PI * 2;
  return { genre, phase: t / DUREES[k] - n, taille: [.16, .34, .22][genre] * (.7 + .6 * h(5)), tour: h(6) * Math.PI, graine: h(7) * 50,
    vers: [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)] };
}

export class Eruptions {
  constructor(soleil) {
    this.objet = new THREE.Group(); // tourne avec la surface
    this.foyers = DUREES.map(() => new THREE.Vector4());
    const g = rubans();
    this.liste = DUREES.map(() => {
      const u = { uForme: { value: new THREE.Vector4() } };
      const m = soleil.maille(g, ERUPTION_V, ERUPTION_F, u, { ...soleil.additif, side: THREE.DoubleSide });
      m.frustumCulled = false; m.renderOrder = 2;
      this.objet.add(m);
      return m;
    });
    soleil.groupe.add(this.objet);
  }

  maj(rotation, visible) {
    this.objet.visible = visible;
    this.objet.rotation.y = rotation;
    const t = Date.now() / 1000;
    this.liste.forEach((m, k) => {
      const e = eruption(k, t);
      m.visible = !!e;
      if (!e) { this.foyers[k].w = 0; return; }
      this.foyers[k].set(...e.vers, Math.exp(-((e.phase - .16) ** 2) / .012) * (e.genre === 0 ? .8 : 1.8)); // éclair au pied
      m.quaternion.setFromUnitVectors(Y, this.foyers[k]).multiply(q.setFromAxisAngle(Y, e.tour));
      m.material.uniforms.uForme.value.set(e.genre, e.phase, e.taille, e.graine);
    });
  }
}
