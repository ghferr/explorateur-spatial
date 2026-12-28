// Marche des planètes autour du Soleil : durées d'année réelles entre elles, accélérées ensemble selon le réglage.
import * as THREE from '../vendor/three.module.js';

// Années terrestres. La Lune ferait 13 tours par an : ramenés à 3, sinon elle tournoie dès qu'on accélère.
const ANNEE = { mercure: .2408, venus: .6152, terre: 1, mars: 1.881, ceinture: 4.6, jupiter: 11.86, saturne: 29.46, uranus: 84, neptune: 164.8 };
const TOURS_LUNE = 3, TOUR = Math.PI * 2, Y = new THREE.Vector3(0, 1, 0);
// Durée d'une année terrestre, en secondes ; 0 : à l'arrêt.
export const RYTHMES = [0, 300, 60, 20, 6];
export const NOMS_RYTHMES = ['à l’arrêt', '1 an en 5 min', '1 an en 1 min', '1 an en 20 s', '1 an en 6 s'];

export class Orbites {
  constructor(systeme) {
    this.annees = 0; this.allure = 0;
    this.objet = new THREE.Group();
    this.matiere = new THREE.LineBasicMaterial({ color: 0x6f9fd8, transparent: true, opacity: 0, depthWrite: false });
    this.lune = systeme.find((s) => s.id === 'lune'); this.terre = systeme.find((s) => s.id === 'terre');
    this.ecart = this.lune.centre.clone().sub(this.terre.centre);
    this.liste = systeme.filter((s) => ANNEE[s.id]).map((s) => {
      const { x, y, z } = s.centre, rayon = Math.hypot(x, z);
      const trait = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 512 }, (_, k) => new THREE.Vector3(Math.cos(k / 512 * TOUR) * rayon, y, Math.sin(k / 512 * TOUR) * rayon))), this.matiere);
      trait.renderOrder = -5; this.objet.add(trait);
      return { s, rayon, y, depart: Math.atan2(z, x), an: ANNEE[s.id] };
    });
    this.placer();
  }

  // Tous les astres à leur place pour la date `annees`. Ils tournent dans le sens réel, vus du nord.
  placer() {
    for (const { s, rayon, y, depart, an } of this.liste) {
      const tour = this.annees / an * TOUR, a = depart - tour;
      s.centre.set(Math.cos(a) * rayon, y, Math.sin(a) * rayon);
      if (s.id === 'ceinture') s.angle = tour;
      this.poser(s);
    }
    const l = this.lune;
    l.angle = this.annees * TOURS_LUNE * TOUR;
    l.centre.copy(this.ecart).applyAxisAngle(Y, l.angle).add(this.terre.centre);
    l.versFace.copy(this.terre.centre).sub(l.centre).normalize();
    this.poser(l);
  }
  poser(s) { s.groupe.position.copy(s.centre); s.versSoleil.copy(s.centre).negate().normalize(); }

  // Avance, en emmenant le vaisseau avec l'astre qu'il accompagne. secondes : durée d'une année, 0 pour s'arrêter.
  avancer(dt, secondes, nav) {
    this.allure += ((secondes ? 1 / secondes : 0) - this.allure) * (1 - Math.exp(-dt * 1.5));
    if (!secondes && this.allure < 1e-5) { this.allure = 0; return; }
    nav.entrainer(() => { this.annees += dt * this.allure; this.placer(); });
  }

  // Les traits s'effacent quand on est près d'un astre.
  montrer(oui, proche) { this.matiere.opacity = oui ? .4 * THREE.MathUtils.smoothstep(proche, 2, 9) : 0; this.objet.visible = this.matiere.opacity > .01; }
}
