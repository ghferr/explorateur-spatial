// Les lignes de gravité : une toile tendue dans le plan des planètes, creusée sous chaque masse. Les astres ne bougent pas : la profondeur
// n'est pas une direction de l'espace, elle dit combien la gravité est forte à cet endroit. Creux et largeurs sont choisis pour l'œil.
import * as THREE from '../vendor/three.module.js';
import * as G from './glsl.js';
import { PREMULTIPLIE } from './planetes.js';

const BORD = 430, SOLEIL = { creux: 190, large: 34 };
/* creux, large : profondeur et largeur de l'entonnoir ; portee : où il se referme ; loin : de combien il se creuse en plus vu de très loin,
   où les petits seraient invisibles. */
const MASSES = [
  { id: 'mercure', creux: 4, large: .9, portee: 8, loin: 2.5, teinte: [.75, .68, .6] },
  { id: 'venus', creux: 7, large: 1.8, portee: 9, loin: 2, teinte: [1, .8, .45] },
  { id: 'terre', creux: 8, large: 2, portee: 16, loin: 2, teinte: [.3, .65, 1] },
  { id: 'lune', creux: 1.8, large: .5, portee: 3, loin: 1, teinte: [.8, .82, .88] },
  { id: 'mars', creux: 5, large: 1.3, portee: 10, loin: 2.5, teinte: [1, .42, .22] },
  { id: 'jupiter', creux: 60, large: 14, portee: 60, loin: .3, teinte: [1, .7, .42] },
  { id: 'saturne', creux: 48, large: 13, portee: 56, loin: .3, teinte: [1, .86, .55] },
  { id: 'uranus', creux: 22, large: 6, portee: 24, loin: .6, teinte: [.5, .95, 1] },
  { id: 'neptune', creux: 22, large: 6, portee: 24, loin: .6, teinte: [.35, .5, 1] },
];
const lisse = THREE.MathUtils.smoothstep;
const fond = (r) => -SOLEIL.creux * ((1 + r / SOLEIL.large) ** -2 - (1 + BORD / SOLEIL.large) ** -2);

// Disque en anneaux resserrés vers le centre ; la hauteur est donnée par le programme de la carte graphique.
function disque(anneaux, secteurs, rayon, serre) {
  const P = [0, 0, 0], I = [];
  for (let k = 1; k <= anneaux; k++) for (let i = 0; i < secteurs; i++) {
    const r = (k / anneaux) ** serre * rayon, a = i / secteurs * Math.PI * 2, j = (i + 1) % secteurs, b = 1 + (k - 1) * secteurs;
    P.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (k === 1) I.push(0, b + j, b + i); else I.push(b + i, b - secteurs + i, b - secteurs + j, b + i, b - secteurs + j, b + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  return g;
}

export class Gravite {
  constructor(systeme) {
    this.masses = MASSES.map((m) => ({ ...m, astre: systeme.find((s) => s.id === m.id) }));
    this.objet = new THREE.Group(); this.objet.visible = false;
    const tableau = (f) => ({ value: MASSES.map(f) });
    this.u = {
      uFond: { value: new THREE.Vector3(SOLEIL.creux, SOLEIL.large, BORD) }, uForce: { value: 0 },
      uPlaces: tableau(() => new THREE.Vector3()), uPuits: tableau((m) => new THREE.Vector3(m.creux, m.large, m.portee)), uTeintes: tableau((m) => new THREE.Vector3(...m.teinte)),
    };
    const toile = (geometrie, qui) => {
      const m = new THREE.Mesh(geometrie, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.TOILE_V, fragmentShader: G.TOILE_F, side: THREE.DoubleSide, uniforms: { ...this.u, uQui: { value: qui } }, ...PREMULTIPLIE }));
      m.frustumCulled = false; m.renderOrder = -4; this.objet.add(m); // après le ciel et les orbites, avant airs et anneaux
    };
    toile(disque(150, 192, BORD, 1.6), -1); // la grande toile, percée autour des astres…
    const fin = disque(44, 96, 1, 1.7);
    MASSES.forEach((_, k) => toile(fin, k)); // … où une pièce plus fine prend le relais
  }

  /* proche : l'astre le plus proche. Très fines près de lui, les lignes s'affirment en s'éloignant ; au ras d'un sol, elles s'effacent.
     Près d'un astre, toute la toile glisse pour passer par lui : seules comptent ses pentes, pas sa hauteur. */
  maj(oeil, proche, oui, dt) {
    const alt = proche.altitude(oeil), loin = lisse(alt, 15, 330), force = oui ? (.3 + .7 * loin) * lisse(alt / proche.surface, .06, .4) : 0;
    this.objet.visible = force > .01;
    const m = this.masses.find((x) => x.astre === proche), c = proche.centre;
    const cible = m ? -fond(Math.hypot(c.x, c.z)) * (1 - lisse(alt, m.portee * 2.5, m.portee * 9)) : 0;
    this.decal = (this.decal ?? cible) + (cible - (this.decal ?? cible)) * (1 - Math.exp(-dt * 1.5));
    this.objet.position.y = this.decal;
    this.u.uForce.value = force;
    this.masses.forEach((x, k) => {
      const { centre } = x.astre;
      this.u.uPlaces.value[k].set(centre.x, centre.z, centre.y);
      this.u.uPuits.value[k].x = x.creux * (1 + x.loin * loin);
    });
  }
}
