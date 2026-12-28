// Rendu mono ou stéréo : chaque œil dans sa propre image, puis correction optique vers l'écran.
import * as THREE from '../vendor/three.module.js';
import { PLEIN_V, SORTIE_F } from './glsl.js';

// Optique d'un support Cardboard v2 : coefficients de distorsion et distance lentille-écran.
const K = [.34, .55], FOCALE = 39;

export class Rendu {
  constructor(toile, reglages) {
    this.reglages = reglages;
    this.renderer = new THREE.WebGLRenderer({ canvas: toile, antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0, 1);
    this.qualite = .9; // part de la définition de l'écran, réglée en continu sur la fluidité
    this.cumul = 0; this.images = 0; this.depuis = 0;
    this.essai = 0; this.pause = 0; // durée d'image avant la dernière baisse ; relevés à attendre avant d'en retenter une
    this.renderer.debug.onShaderError = (gl, p, v, f) => (window.Natif ?? window.Bureau)?.noter?.(`shader ${gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p)}`);
    this.yeux = [this.creerOeil(), this.creerOeil()];
    this.vignette = 0; this.fondu = 0;
    this.u = { uImage: { value: null }, uTan: { value: new THREE.Vector4() }, uPlage: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector2() }, uVignette: { value: 0 }, uFondu: { value: 1 } };
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PLEIN_V, fragmentShader: SORTIE_F, uniforms: this.u, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    quad.frustumCulled = false;
    this.sceneSortie = new THREE.Scene();
    this.sceneSortie.add(quad);
    this.quad = quad;
    this.cameraSortie = new THREE.Camera();
    addEventListener('resize', () => this.ajuster());
    this.ajuster();
  }

  creerOeil() {
    // MSAA 4x : indispensable au bord des planètes. Une image par œil, car la résolution MSAA écrase toute la surface.
    const cible = new THREE.WebGLRenderTarget(16, 16, { samples: 4, depthBuffer: true });
    const camera = new THREE.PerspectiveCamera();
    return { cible, camera };
  }

  ajuster() {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    this.l = Math.round(innerWidth * dpr); this.h = Math.round(innerHeight * dpr);
    this.renderer.setSize(this.l, this.h, false);
  }

  /* Fluidité : trop lent, on réduit la définition ; à l'aise, on la remonte. Si la réduire n'a rien accéléré, c'est que le temps passe
     ailleurs : on rend la définition perdue, et l'on attend une demi-minute avant de réessayer. Dans le casque, les lentilles
     grossissent tout : jamais sous 70 %. Renvoie vrai si le téléphone peine durablement. */
  reguler(dt, vr) {
    if (dt > .25) return false;
    this.cumul += dt; this.images++; this.depuis += dt;
    if (this.depuis < 1.5) return false;
    const ms = this.cumul / this.images * 1000, min = vr ? .7 : .5, max = vr ? 1.1 : 1, essai = this.essai;
    this.ips = Math.round(1000 / ms);
    this.cumul = this.images = this.depuis = this.essai = 0;
    if (this.pause > 0) this.pause--;
    if (essai && ms > 21 && ms > essai * .94) { this.qualite += .1; this.pause = 20; }
    else if (ms > 21 && !this.pause && this.qualite > min) { this.essai = ms; this.qualite -= .1; }
    else if (ms < 17.6) this.qualite += .05;
    this.qualite = Math.min(max, Math.max(min, this.qualite));
    return ms > 30 && (this.qualite <= min + .01 || this.pause > 0);
  }

  // position, orientation : le regard. echelle : unités du monde pour 1 mètre ressenti.
  rendre(scene, position, orientation, echelle, proche, loin, vr) {
    const n = vr ? 2 : 1, largeur = Math.floor(this.l / n), { renderer, u } = this;
    const lent = this.reglages.lentilles && vr;
    u.uK.value.set(lent ? K[0] : 0, lent ? K[1] : 0);
    u.uVignette.value = this.vignette;
    u.uFondu.value = 1 - this.fondu;
    const droite = new THREE.Vector3(1, 0, 0).applyQuaternion(orientation);
    for (let i = 0; i < n; i++) {
      const { cible, camera } = this.yeux[i];
      const [g, d, b, h] = vr ? this.champCasque(i, largeur) : this.champEcran();
      u.uPlage.value.set(g, d, b, h);
      const D = (t) => lent ? Math.sign(t) * Math.min(1.35, Math.abs(t) * (1 + K[0] * t * t + K[1] * t ** 4)) : t;
      const T = [D(g), D(d), D(b), D(h)];
      u.uTan.value.set(...T);
      const lc = Math.round(largeur * this.qualite), hc = Math.round(this.h * this.qualite);
      if (cible.width !== lc || cible.height !== hc) cible.setSize(lc, hc);
      this.pixels = hc / 900;
      camera.position.copy(position).addScaledVector(droite, vr ? (i ? .5 : -.5) * .063 * echelle : 0);
      camera.quaternion.copy(orientation);
      camera.near = proche; camera.far = loin;
      camera.projectionMatrix.makePerspective(T[0] * proche, T[1] * proche, T[3] * proche, T[2] * proche, proche, loin);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.updateMatrixWorld(true);
      scene.avant?.(renderer, camera, lc, hc); // images annexes, vues du même œil
      renderer.setRenderTarget(cible);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.setViewport(i * largeur, 0, largeur, this.h);
      renderer.setScissor(i * largeur, 0, largeur, this.h);
      renderer.setScissorTest(true);
      u.uImage.value = cible.texture;
      this.quad.material.uniformsNeedUpdate = true;
      renderer.render(this.sceneSortie, this.cameraSortie);
      renderer.setScissorTest(false);
    }
  }

  champEcran() {
    const a = this.l / this.h, t = a > 1 ? .58 : Math.min(1, .46 / a);
    this.tan = [t * a, t];
    return [-t * a, t * a, -t, t];
  }

  // Tangentes vues à travers la lentille, d'après la taille réelle de l'écran (en millimètres).
  champCasque(i, largeur) {
    const mm = this.reglages.largeurEcran, moitie = mm / 2, e = this.reglages.ecartLentilles / 2;
    const haut = this.h / (largeur * 2) * mm / 2 / FOCALE;
    const interne = e / FOCALE, externe = (moitie - e) / FOCALE;
    return i ? [-interne, externe, -haut, haut] : [-externe, interne, -haut, haut];
  }
}
