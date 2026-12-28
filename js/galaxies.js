// Galaxies en volume : un plan calculé une fois par la carte graphique, puis parcouru en profondeur, et des étoiles.
import * as THREE from '../vendor/three.module.js';
import * as G from './glsl.js';
import { PREMULTIPLIE } from './planetes.js';

const COQUE = new THREE.SphereGeometry(1.02, 48, 24);
const v3 = (a) => new THREE.Vector3(...a);
const tampon = new THREE.Vector3();

function hasard(graine) { // suite reproductible : une galaxie garde ses étoiles d'une visite à l'autre
  let a = (graine * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (h) => Math.sqrt(-2 * Math.log(1 - h())) * Math.cos(6.28318 * h());

export function points(positions, teintes, tailles, eclat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('teinte', new THREE.Float32BufferAttribute(teintes, 3));
  g.setAttribute('taille', new THREE.Float32BufferAttribute(tailles, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: G.ETOILES_V, fragmentShader: G.ETOILES_F,
    uniforms: { uPixels: { value: 1 }, uEclat: { value: eclat } }, ...PREMULTIPLIE,
  }));
  m.renderOrder = 2;
  return m;
}

export class Galaxie {
  constructor(donnees) {
    Object.assign(this, donnees);
    this.centre = v3(this.pos);
    // Pas de sol : l'« altitude » se compte depuis une petite sphère centrale, ce qui permet de traverser le disque.
    this.surface = this.r * .15;
    this.repos = 11.5; this.survol = 2; this.altMin = .8;
    this.haut = v3(this.normale).normalize();
    this.groupe = new THREE.Group();
    this.groupe.position.copy(this.centre);
    this.groupe.scale.setScalar(this.r);
    this.groupe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.haut);
    this.groupe.add(this.volume(this));
    for (const c of this.compagnons ?? []) {
      const m = this.volume({ disque: 0, poussiere: 0, ...c });
      m.position.set(...c.pos);
      m.scale.setScalar(c.r / this.r);
      this.groupe.add(m);
    }
    this.etoiles = this.semer();
    this.groupe.add(this.etoiles);
  }

  volume({ disque, poussiere, bulbe, jet = 0 }) {
    const u = {
      uCamL: { value: new THREE.Vector3() }, uPlan: { value: null }, uDisque: { value: disque }, uPoussiere: { value: poussiere },
      uEp: { value: disque ? Math.min(1, Math.max(.13, bulbe[1] * 5)) : 1 }, uBulbe: { value: v3(bulbe) }, uJet: { value: jet }, uEclat: { value: 1 },
    };
    const m = new THREE.Mesh(COQUE, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: G.GALAXIE_V, fragmentShader: G.GALAXIE_F, uniforms: u, side: THREE.BackSide, depthTest: false, ...PREMULTIPLIE,
    }));
    m.onBeforeRender = (r, s, camera) => {
      m.worldToLocal(u.uCamL.value.setFromMatrixPosition(camera.matrixWorld));
      m.material.uniformsNeedUpdate = true;
    };
    if (disque) this.principal = m;
    return m;
  }

  dessinerPlan(renderer) {
    if (!this.principal || this.plan) return;
    this.plan = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: G.PLEIN_V, fragmentShader: G.PLAN_F, depthTest: false, blending: THREE.NoBlending,
      uniforms: { uBras: { value: this.bras }, uPas: { value: this.pas }, uBarre: { value: this.barre }, uFloc: { value: this.floc }, uGraine: { value: this.graine }, uCercle: { value: this.cercle ?? 0 } },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene();
    quad.frustumCulled = false;
    scene.add(quad);
    renderer.setRenderTarget(this.plan);
    renderer.render(scene, new THREE.Camera());
    renderer.setRenderTarget(null);
    mat.dispose(); quad.geometry.dispose();
    this.principal.material.uniforms.uPlan.value = this.plan.texture;
  }

  // Étoiles ponctuelles : elles donnent le relief quand on traverse la galaxie.
  semer() {
    const h = hasard(this.graine ?? 87), P = [], T = [], S = [], n = this.disque ? 16000 : 9000;
    while (S.length < n) {
      let x, y, z, bleu = 0;
      if (this.disque && h() > .15) {
        const r = Math.min(.98, -Math.log(1 - h() * .95) / 2.9), th = h() * 6.28318;
        const ph = this.bras * (th - Math.log(Math.max(r, Math.max(this.barre, .03))) / this.pas);
        const bras = Math.pow(.5 + .5 * Math.cos(ph), 2.6);
        if (!this.cercle && h() > .25 + .75 * bras) continue;
        x = r * Math.cos(th); z = r * Math.sin(th); y = gauss(h) * .013;
        bleu = this.cercle ? .1 : bras * Math.min(1, r * 3);
      } else {
        const e = -Math.log(1 - h()) * this.bulbe[1] * 1.8, c = h() * 2 - 1, a = h() * 6.28318, s = Math.sqrt(1 - c * c);
        if (e > .95) continue;
        x = e * s * Math.cos(a); y = e * c / this.bulbe[2]; z = e * s * Math.sin(a);
      }
      P.push(x, y, z);
      const l = .25 + .75 * Math.pow(h(), 5);
      const rose = bleu > .5 && h() < .05;
      T.push(...(rose ? [1, .35, .5] : h() < bleu ? [.62, .76, 1] : [1, .82, .6]).map((k) => k * l));
      S.push(1.1 + l * 1.5);
    }
    return points(P, T, S, .55);
  }

  altitude(p) { return tampon.copy(p).sub(this.centre).length() - this.surface; }

  animer(oeil, pixels) {
    const u = this.etoiles.material.uniforms, d = tampon.copy(oeil).sub(this.centre).length() / this.r;
    u.uPixels.value = pixels;
    u.uEclat.value = THREE.MathUtils.clamp(1.1 / d, .05, .7);
  }
}

// Galaxies lointaines : un fond de lueurs dans toutes les directions.
export function fondProfond() {
  const h = hasard(5), P = [], T = [], S = [];
  for (let i = 0; i < 3500; i++) {
    const c = h() * 2 - 1, a = h() * 6.28318, s = Math.sqrt(1 - c * c), l = .1 + .7 * Math.pow(h(), 6);
    P.push(s * Math.cos(a), c, s * Math.sin(a));
    T.push(...(h() < .4 ? [.7, .8, 1] : [1, .84, .68]).map((k) => k * l));
    S.push(1 + 3.2 * Math.pow(h(), 4));
  }
  const m = points(P, T, S, .9);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.material.depthTest = false;
  return m;
}
