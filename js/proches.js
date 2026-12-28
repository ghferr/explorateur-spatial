// La Lune, Mars et Mercure de près : trois loupes emboîtées de photos de la NASA, de plus en plus fines, fournies à la demande par hd.js.
import * as THREE from '../vendor/three.module.js';
import { Loupe } from './terre.js';
import { hd } from './hd.js';

// Niveaux des mosaïques, et altitude (en rayons) sous laquelle chacun se montre.
const NIVEAUX = { lune: [[4, 2.5], [6, .35], [8, .1]], mars: [[4, 2.5], [6, .35], [7, .12]], mercure: [[4, 2.5], [6, .35], [7, .12]] };
export const RANGS = ['A', 'B', 'C'];
export class LoupesAstre {
  constructor(id, textures) {
    this.uniformes = {};
    this.loupes = NIVEAUX[id].map(([z, alt], k) => {
      const pas = 360 / 2 ** z, l = new Loupe(textures, 6, [pas, pas], alt, [512], (i, j) => [`${id}/${z}/${i}_${j}`], hd);
      Object.assign(this.uniformes, { [`uFine${RANGS[k]}`]: { value: null }, [`uCases${RANGS[k]}`]: { value: l.cases }, [`uCentre${RANGS[k]}`]: { value: l.centre }, [`uPas${RANGS[k]}`]: { value: new THREE.Vector3(pas, pas, 0) } });
      return l;
    });
  }
  maj(lon, lat, altitude, dt) {
    let pose = false;
    this.loupes.forEach((l, k) => {
      pose = l.maj(lon, lat, altitude, dt, !pose) || pose;
      this.uniformes[`uFine${RANGS[k]}`].value = l.cartes?.[0] ?? null;
      this.uniformes[`uPas${RANGS[k]}`].value.z = l.cartes ? 1 - THREE.MathUtils.smoothstep(altitude, l.alt * .7, l.alt) : 0;
    });
  }
}
