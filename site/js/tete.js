// Orientation de la tête (gyroscope) ou du regard au doigt, ajoutée à celle du vaisseau.
import * as THREE from '../vendor/three.module.js';

const X90 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3();
const rad = Math.PI / 180;

export class Tete {
  constructor() {
    this.actif = false; this.recu = false;
    this.capteur = new THREE.Quaternion();
    this.lacet0 = 0; this.lacet = 0; this.tangage = 0;
    this.q = new THREE.Quaternion();
    this.ecouter = (ev) => {
      if (ev.alpha === null || ev.beta === null) return;
      // Par quaternions de bout en bout : aucun blocage de cardan quand le téléphone est en paysage.
      e.set(ev.beta * rad, ev.alpha * rad, -ev.gamma * rad, 'YXZ');
      this.capteur.setFromEuler(e).multiply(X90)
        .multiply(q.setFromAxisAngle(Z, -(screen.orientation?.angle ?? window.orientation ?? 0) * rad));
      if (!this.recu) { this.recu = true; this.maj(); this.recentrer(); }
    };
  }

  // À appeler depuis un geste de l'utilisateur (exigence d'iOS). Renvoie faux si le capteur est refusé.
  async activer() {
    const D = window.DeviceOrientationEvent;
    if (!D) return false;
    if (D.requestPermission && await D.requestPermission().catch(() => 'denied') !== 'granted') return false;
    this.recu = false; this.actif = true; this.lacet = this.tangage = 0;
    addEventListener('deviceorientation', this.ecouter);
    return true;
  }
  couper() { this.actif = false; this.lacet = this.tangage = 0; removeEventListener('deviceorientation', this.ecouter); }

  tourner(dx, dy) {
    this.lacet += dx;
    this.tangage = THREE.MathUtils.clamp(this.tangage + dy, -1.5, 1.5);
  }

  maj() {
    if (this.actif && this.recu) this.q.setFromAxisAngle(Y, -this.lacet0).multiply(this.capteur);
    else this.q.setFromEuler(e.set(this.tangage, this.lacet, 0, 'YXZ'));
    return this.q;
  }

  angle() { v.set(0, 0, -1).applyQuaternion(this.q); return Math.atan2(-v.x, -v.z); }

  /* Le vaisseau se tourne vers ce que l'on regarde au doigt, de cet angle au plus ; l'image ne bouge pas. hauteur : aussi de haut en
     bas ; sinon, seulement de gauche à droite. */
  ceder(vaisseau, angle, hauteur) {
    const n = Math.hypot(this.lacet, hauteur ? this.tangage : 0);
    if (this.actif || !n) return;
    const k = Math.min(1, angle / n), l = this.lacet * k, t = hauteur ? this.tangage * k : 0;
    vaisseau.multiply(q.setFromAxisAngle(Y, l)).multiply(q.setFromAxisAngle(X, t)).normalize();
    this.lacet -= l; this.tangage -= t;
    this.maj();
  }

  // « Devant » devient la direction regardée. Avec un vaisseau, on le tourne d'autant : l'image ne bouge pas.
  recentrer(vaisseau) {
    const d = this.angle();
    if (this.actif) this.lacet0 += d; else this.lacet = 0;
    vaisseau?.multiply(q.setFromAxisAngle(Y, d));
    this.maj();
  }
}
