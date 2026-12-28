// Lunes de Jupiter et de Saturne, simplifiées : couleurs et motifs dessinés par calcul, grossies et rapprochées pour rester visibles.
import * as THREE from '../vendor/three.module.js';
import { LUNE_F, LUNE_V } from './glsl.js';
import { ecriteau } from './reperes.js';

/* nom ; rayon (rayons terrestres, grossi) ; orbite (rayons de la planète, resserrée) ; période réelle en jours ; deux couleurs ;
   couleur des traits ou des taches ; [taille des motifs, traits, taches, face sombre] */
const LUNES = {
  jupiter: [
    ['Io', .62, 2.35, 1.77, [.92, .8, .34], [.8, .5, .2], [.16, .08, .05], [3, 0, .55, 0]],
    ['Europe', .54, 3, 3.55, [.9, .86, .78], [.78, .7, .58], [.5, .27, .15], [2.5, 1, 0, 0]],
    ['Ganymède', .85, 3.9, 7.15, [.62, .57, .5], [.3, .26, .22], [.85, .83, .8], [2.2, .3, .35, 0]],
    ['Callisto', .78, 5, 16.7, [.3, .26, .22], [.18, .15, .13], [.8, .77, .72], [4, 0, .6, 0]],
  ],
  saturne: [
    ['Mimas', .16, 2.55, .94, [.68, .68, .68], [.5, .5, .5], [.3, .3, .3], [6, 0, .6, 0]],
    ['Encelade', .19, 2.8, 1.37, [.97, .98, 1], [.85, .9, .95], [.45, .68, .82], [3, .8, 0, 0]],
    ['Téthys', .28, 3.1, 1.89, [.86, .85, .82], [.7, .69, .66], [.5, .49, .46], [5, .2, .45, 0]],
    ['Dioné', .29, 3.45, 2.74, [.78, .78, .77], [.5, .5, .5], [.95, .95, .95], [3, .7, .2, 0]],
    ['Rhéa', .36, 3.9, 4.52, [.76, .74, .7], [.55, .53, .5], [.92, .9, .87], [4, .2, .45, 0]],
    ['Titan', .83, 4.6, 15.95, [.86, .58, .2], [.78, .5, .16], [0, 0, 0], [1.2, 0, 0, 0]],
    ['Japet', .34, 5.6, 79.3, [.82, .78, .7], [.62, .57, .5], [.09, .06, .04], [3, 0, .2, 1]],
  ],
};
const BOULE = new THREE.SphereGeometry(1, 48, 32);
const p = new THREE.Vector3(), v = new THREE.Vector3(), c = (a) => new THREE.Vector3(...a);

export class Lunes {
  constructor(astre) {
    this.astre = astre;
    this.objet = new THREE.Group(); // dans le plan de l'équateur ; unité : le rayon de la planète
    astre.groupe.add(this.objet);
    const cercle = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 181 }, (_, k) => new THREE.Vector3(Math.cos(k * Math.PI / 90), 0, -Math.sin(k * Math.PI / 90))));
    this.traits = new THREE.LineBasicMaterial({ color: 0x86b4e6, transparent: true, opacity: 0, depthWrite: false });
    this.liste = LUNES[astre.id].map(([nom, rayon, orbite, jours, a, b, t, motif], k) => {
      const plan = new THREE.Group(); plan.rotation.x = nom === 'Japet' ? .27 : 0; // Japet est seul nettement incliné
      const u = { uSoleil: astre.communs.uSoleil, uPlein: astre.communs.uPlein, uOeil: { value: new THREE.Vector3() }, uClair: { value: c(a) }, uFonce: { value: c(b) }, uTrait: { value: c(t) }, uMotif: { value: new THREE.Vector4(...motif) }, uOmbre: { value: 1 }, uGraine: { value: k * 7.3 } };
      const m = new THREE.Mesh(BOULE, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: LUNE_V, fragmentShader: LUNE_F, uniforms: u }));
      m.scale.setScalar(rayon / astre.r);
      m.onBeforeRender = (r, s, camera) => { u.uOeil.value.setFromMatrixPosition(camera.matrixWorld); m.material.uniformsNeedUpdate = true; };
      const trait = new THREE.LineLoop(cercle, this.traits); trait.scale.setScalar(orbite); trait.renderOrder = 3;
      plan.add(m, trait); this.objet.add(plan);
      // Durées raccourcies, dans le bon ordre : Io fait un tour en une minute et demie, Japet en une demi-heure.
      const corps = { nom, genre: 'lune', surface: rayon, altMin: .06, centre: new THREE.Vector3(), relatif: new THREE.Vector3(), glisse: new THREE.Vector3(), altitude(q) { return q.distanceTo(this.centre) - rayon; } };
      return { nom, corps, m, u, orbite, tour: 90 * (jours / 1.77) ** .75, phase: k * 2.4 + .6, s: null, plan };
    });
    this.corps = this.liste.map((l) => l.corps);
    this.placer();
    for (const x of this.corps) x.glisse.set(0, 0, 0);
  }

  // Fait tourner les lunes. À appeler avant le vol : `glisse` dit de combien chacune a bougé, pour emmener le vaisseau.
  avancer(dt) {
    for (const l of this.liste) l.phase += dt / l.tour * Math.PI * 2;
    this.placer();
  }
  placer() {
    this.astre.groupe.updateWorldMatrix(true, false);
    for (const l of this.liste) {
      l.m.position.set(Math.cos(l.phase), 0, -Math.sin(l.phase)).multiplyScalar(l.orbite);
      l.m.rotation.y = l.phase; // toujours la même face vers la planète
      l.m.updateWorldMatrix(true, false);
      const { corps } = l;
      corps.centre.setFromMatrixPosition(l.m.matrixWorld);
      p.copy(corps.centre).sub(this.astre.centre);
      corps.glisse.copy(p).sub(corps.relatif); corps.relatif.copy(p);
    }
  }

  // proche : l'astre survolé, dont le sol cache ce qui est sous l'horizon.
  maj(oeil, noms, proche) {
    const { astre } = this, d = p.copy(oeil).sub(astre.centre).length() / astre.r, vue = THREE.MathUtils.smoothstep(26 - d, 0, 8);
    this.objet.visible = d < 60;
    this.traits.opacity = noms ? .2 * vue : 0;
    if (!this.objet.visible) return;
    for (const l of this.liste) {
      p.copy(l.corps.centre);
      // Dans l'ombre de la planète, la lune s'éteint.
      v.copy(p).sub(astre.centre);
      const long = v.dot(astre.versSoleil), ecart = Math.sqrt(Math.max(0, v.lengthSq() - long * long)) / astre.r;
      l.u.uOmbre.value = long < 0 ? THREE.MathUtils.smoothstep(ecart, .96, 1.04) : 1;
      if (!noms || !vue) { if (l.s) l.s.visible = false; continue; }
      if (!l.s) { l.s = this.nommer(l.nom); l.plan.add(l.s); }
      // Le nom s'efface quand la planète, ou l'astre survolé, passe devant.
      const dist = v.copy(p).sub(oeil).length(); v.divideScalar(dist);
      const cache = (s) => { const k = v.dot(p.copy(s.centre).sub(oeil)); return k > 0 && dist > k && p.addScaledVector(v, -k).length() < s.r; };
      l.s.visible = !cache(astre) && !(proche && proche !== astre && cache(proche));
      l.s.position.copy(l.m.position);
      l.s.material.opacity = vue * .95;
      l.s.scale.set(dist * .2 / astre.r, dist * .05 / astre.r, 1);
    }
  }

  nommer(nom) {
    const s = ecriteau(384, 96, (x) => {
      x.font = '600 40px system-ui, sans-serif'; x.textAlign = 'center'; x.lineWidth = 7; x.lineJoin = 'round';
      x.strokeStyle = 'rgba(0,8,20,.85)'; x.fillStyle = '#d9e8ff'; x.strokeText(nom, 192, 52, 370); x.fillText(nom, 192, 52, 370);
    }, 6);
    s.center.set(.5, -.35); // au-dessus de la lune
    return s;
  }
}
