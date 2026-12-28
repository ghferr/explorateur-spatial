// Les Piliers de la création : un nuage de gaz et de poussière en volume, que l'on traverse. Inspiré, non mesuré.
import * as THREE from '../vendor/three.module.js';
import * as G from './glsl.js';
import { PREMULTIPLIE } from './planetes.js';

const N = 160, PAR_IMAGE = 8; // finesse du volume ; tranches calculées à chaque image, pour ne pas figer l'affichage
const tampon = new THREE.Vector3();
const suite = (g) => () => { g = (g * 16807) % 2147483647; return g / 2147483647; };

export class Nebuleuse {
  constructor(donnees) {
    Object.assign(this, donnees);
    this.centre = new THREE.Vector3(...this.pos);
    this.surface = this.r * .15; this.repos = 13; this.survol = 2.1; this.altMin = .5;
    this.haut = new THREE.Vector3(0, 1, 0);
    this.fait = 0; this.voile = 0;
    this.groupe = new THREE.Group();
    this.groupe.position.copy(this.centre); this.groupe.scale.setScalar(this.r);
    this.u = { uVolume: { value: null }, uCamL: { value: new THREE.Vector3() }, uTemps: { value: 0 } };
    // Le nuage est calculé à part, en définition un peu réduite, puis posé sur l'image.
    this.nuage = new THREE.Mesh(new THREE.SphereGeometry(1.03, 48, 24), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.GALAXIE_V, fragmentShader: G.NEBULEUSE_F, uniforms: this.u, side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.nuage.position.copy(this.centre); this.nuage.scale.setScalar(this.r);
    this.nuage.onBeforeRender = (r, s, camera) => { this.nuage.worldToLocal(this.u.uCamL.value.setFromMatrixPosition(camera.matrixWorld)); this.nuage.material.uniformsNeedUpdate = true; };
    this.scene = new THREE.Scene(); this.scene.add(this.nuage);
    this.cible = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false });
    this.ecran = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.PLEIN_V, fragmentShader: G.POSER_F, uniforms: { uImage: { value: this.cible.texture }, uTaille: { value: new THREE.Vector2(1, 1) }, uForce: { value: 0 } }, depthTest: false, ...PREMULTIPLIE }));
    this.ecran.frustumCulled = false; this.ecran.renderOrder = 3; this.ecran.visible = false;
    this.groupe.add(this.ecran, this.semer(), this.grains());
  }

  semis(P, T, S, vertexShader, uniforms) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('teinte', new THREE.Float32BufferAttribute(T, 3)); g.setAttribute('taille', new THREE.Float32BufferAttribute(S, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader: G.ETOILES_F, uniforms: { ...this.u, uPixels: { value: 1 }, uEclat: { value: 0 }, ...uniforms }, depthTest: false, ...PREMULTIPLIE }));
    m.frustumCulled = false; m.renderOrder = 4; m.visible = false;
    m.onBeforeRender = (r, s, camera) => { m.worldToLocal(this.u.uCamL.value.setFromMatrixPosition(camera.matrixWorld)); m.material.uniformsNeedUpdate = true; };
    return m;
  }
  // Étoiles naissantes, voilées par la poussière qui les cache ; les plus brillantes, en haut, éclairent les piliers.
  semer() {
    const h = suite(91), P = [], T = [], S = [];
    while (S.length < 900) {
      const p = [h() * 2 - 1, h() * 2 - 1, h() * 2 - 1];
      if (Math.hypot(...p) > .97) continue;
      const l = .3 + .7 * h() ** 4;
      P.push(...p); T.push(...(h() < .35 ? [1, .72, .45] : [.72, .86, 1]).map((x) => x * l)); S.push(1.3 + 3 * h() ** 6);
    }
    for (let i = 0; i < 60; i++) { const d = (k) => (h() + h() - 1) * k; P.push(.15 + d(.3), 1.02 + d(.22), .35 + d(.3)); T.push(.75, .9, 1); S.push(3 + 4 * h()); }
    return (this.etoiles = this.semis(P, T, S, G.NEB_ETOILES_V));
  }
  // Grains lumineux autour du vaisseau : ils font sentir l'avance dans un milieu sans repère.
  grains() {
    const h = suite(17), P = [], T = [], S = [];
    for (let i = 0; i < 700; i++) { P.push(h(), h(), h()); T.push(...(h() < .5 ? [1, .7, .35] : [.45, .85, 1]).map((x) => x * (.3 + .7 * h()))); S.push(1 + 2.5 * h() ** 3); }
    return (this.poussieres = this.semis(P, T, S, G.NEB_GRAINS_V));
  }

  // Volume calculé une fois, par tranches : formes d'abord, puis lumière reçue de l'amas d'étoiles.
  dessinerPlan(renderer) {
    if (this.fait >= 2 * N) return;
    if (!this.fait) {
      const creer = () => {
        const c = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false }), t = c.texture;
        t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
        return c;
      };
      this.formes = creer(); this.volume = creer();
      this.u2 = { uVolume: { value: null }, uZ: { value: 0 } };
      const m = (f, u) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.PLEIN_V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending })), s = new THREE.Scene(); q.frustumCulled = false; s.add(q); return s; };
      this.cuisson = [m(G.NEB_FORMES_F, this.u2), m(G.NEB_LUMIERE_F, this.u2)]; this.fixe = new THREE.Camera();
    }
    for (let i = 0; i < PAR_IMAGE; i++, this.fait++) {
      const second = this.fait >= N, k = this.fait % N;
      this.u2.uVolume.value = second ? this.formes.texture : null; this.u2.uZ.value = (k + .5) / N * 2 - 1;
      renderer.setRenderTarget(second ? this.volume : this.formes, k);
      renderer.render(this.cuisson[second ? 1 : 0], this.fixe);
    }
    renderer.setRenderTarget(null);
    if (this.fait >= 2 * N) {
      this.u.uVolume.value = this.volume.texture;
      this.formes.dispose();
      for (const s of this.cuisson) { s.children[0].material.dispose(); s.children[0].geometry.dispose(); }
      this.ecran.visible = this.etoiles.visible = this.poussieres.visible = true;
    }
  }

  // Appelé par Rendu avant chaque œil.
  avant(renderer, camera, l, h) {
    if (!this.ecran.visible) return;
    const a = Math.max(1, Math.round(l * .7)), b = Math.max(1, Math.round(h * .7));
    if (this.cible.width !== a || this.cible.height !== b) this.cible.setSize(a, b);
    this.ecran.material.uniforms.uTaille.value.set(l, h);
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.cible);
    renderer.render(this.scene, camera);
    renderer.setClearColor(0, 1);
  }

  // Un minimum, même au centre : l'allure et l'échelle en dépendent.
  altitude(p) { return Math.max(this.r * .045, tampon.copy(p).sub(this.centre).length() - this.surface); }

  animer(oeil, pixels, temps = 0, dt = 0) {
    const d = tampon.copy(oeil).sub(this.centre).length() / this.r;
    if (this.ecran.visible) this.voile = Math.min(1, this.voile + dt);
    this.u.uTemps.value = temps;
    this.ecran.material.uniforms.uForce.value = this.voile;
    for (const [m, e] of [[this.etoiles, THREE.MathUtils.clamp(1.6 / d, .1, 1)], [this.poussieres, .75 * (1 - THREE.MathUtils.smoothstep(d, .8, 1.3))]]) { m.material.uniforms.uPixels.value = pixels; m.material.uniforms.uEclat.value = e * this.voile; }
  }
}
