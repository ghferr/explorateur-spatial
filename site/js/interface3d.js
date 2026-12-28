// Ce qui se lit dans la scène : étiquettes des astres, viseur, menu commandé au regard.
import * as THREE from '../vendor/three.module.js';
import { HALO_V, VISEUR_F } from './glsl.js';
import { PREMULTIPLIE } from './planetes.js';

const rad = Math.PI / 180, v = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);

function toile(l, h) { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; }
function texture(c) { const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; }

export function etiquette(astre) {
  const c = toile(512, 512), x = c.getContext('2d');
  x.strokeStyle = 'rgba(150,200,255,.75)'; x.lineWidth = 5;
  x.beginPath(); x.arc(256, 256, 62, 0, 7); x.stroke();
  x.font = '500 46px system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(225,238,255,.95)';
  x.shadowColor = '#000'; x.shadowBlur = 10;
  x.fillText(astre.nom, 256, 376, 500);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(c), transparent: true, depthWrite: false }));
  s.position.copy(astre.centre);
  s.renderOrder = 6;
  s.astre = astre;
  return s;
}

export class Viseur {
  constructor() {
    this.u = { uTaille: { value: 1 }, uProgres: { value: 0 } };
    this.objet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: HALO_V, fragmentShader: VISEUR_F, uniforms: this.u, depthTest: false, ...PREMULTIPLIE }));
    this.objet.frustumCulled = false;
    this.objet.renderOrder = 100;
  }
  maj(position, regard, echelle, progres) {
    this.objet.position.copy(position).addScaledVector(regard, 2.1 * echelle);
    this.u.uTaille.value = .055 * echelle;
    this.u.uProgres.value = progres;
  }
}

// Boutons placés en angles (degrés) autour de l'utilisateur, sous la ligne de regard.
export class Menu3d {
  constructor(boutons) {
    this.objet = new THREE.Group();
    this.lacet = 0;
    this.titre = this.plaque(44, 12, 0, -23.5, 768, 210);
    this.boutons = boutons.map(({ id, lacet, tangage, petit }) => Object.assign(petit ? this.plaque(10, 6, lacet, tangage, 320, 192) : this.plaque(16, 8, lacet, tangage, 320, 160), { id, petit }));
  }

  plaque(largeur, hauteur, lacet, tangage, pl, ph) {
    const c = toile(pl, ph), t = texture(c), d = 2.3;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * d * Math.tan(largeur * rad / 2), 2 * d * Math.tan(hauteur * rad / 2)),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
    m.rotation.set(tangage * rad, -lacet * rad, 0, 'YXZ');
    m.position.set(0, 0, -d).applyEuler(m.rotation);
    m.renderOrder = 90;
    this.objet.add(m);
    return { m, c, t, largeur, hauteur, lacet, tangage };
  }

  ecrire(p, lignes, actif) {
    const cle = lignes.join('|') + actif;
    if (p.cle === cle) return;
    p.cle = cle; p.m.visible = lignes.length > 0;
    const x = p.c.getContext('2d'), { width: l, height: h } = p.c;
    x.clearRect(0, 0, l, h);
    x.fillStyle = actif ? 'rgba(50,110,190,.88)' : 'rgba(10,18,36,.74)';
    x.strokeStyle = 'rgba(140,190,255,.5)'; x.lineWidth = 4;
    x.beginPath(); x.roundRect(4, 4, l - 8, h - 8, 26); x.fill(); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const titre = p === this.titre, pas = titre ? 44 : 46;
    lignes.forEach((s, i) => {
      x.fillStyle = titre && i ? '#b9cdea' : '#fff';
      x.font = titre ? (i ? '32px system-ui' : '600 42px system-ui') : `600 ${p.petit ? 58 : 38}px system-ui`;
      x.fillText(s, l / 2, h / 2 + (i - (lignes.length - 1) / 2) * pas, l - 30);
    });
    p.t.needsUpdate = true;
  }

  // seuil : de combien baisser les yeux pour qu'il apparaisse.
  maj(position, vaisseau, echelle, regard, seuil = -14) {
    const mesurer = (repere) => {
      v.copy(regard).applyQuaternion(q.copy(repere).invert());
      return [Math.atan2(v.x, -v.z) / rad, Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) / rad];
    };
    const [lacet, tangage] = mesurer(vaisseau);
    // Le menu suit la tête tant qu'on regarde devant ; il s'immobilise dès qu'on baisse les yeux vers lui.
    if (tangage > seuil) this.lacet = lacet;
    this.objet.visible = tangage < seuil;
    this.objet.position.copy(position);
    this.objet.quaternion.copy(vaisseau).multiply(q.setFromAxisAngle(Y, -this.lacet * rad));
    this.objet.scale.setScalar(echelle);
    if (!this.objet.visible) return null;
    const [l, t] = mesurer(this.objet.quaternion);
    return this.boutons.find((b) => b.m.visible && Math.abs(l - b.lacet) * Math.cos(t * rad) < b.largeur / 2 + .5 && Math.abs(t - b.tangage) < b.hauteur / 2 + .5)?.id ?? null;
  }
}
