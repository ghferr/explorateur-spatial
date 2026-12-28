// Construction des planètes : surface, nuages, anneaux, atmosphère, halo.
import * as THREE from '../vendor/three.module.js';
import * as G from './glsl.js';
import { Relief } from './relief.js';
import { Loupes, partFrance } from './terre.js';
import { auSol, enDegres } from './reperes.js';
import { Eruptions } from './soleil.js';
import { LoupesAstre } from './proches.js';
import { hd } from './hd.js';

const SPHERE = new THREE.SphereGeometry(1, 192, 96);
const COQUE = new THREE.SphereGeometry(1, 128, 64);
const GLSL3 = THREE.GLSL3;
const v3 = (a) => new THREE.Vector3(...a);
export const PREMULTIPLIE = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
};
const tampon = new THREE.Vector3(), inverse = new THREE.Matrix4();
export const VUE = { uPlein: { value: 0 }, uVoiles: { value: .45 }, vitesse: 1 }; // plein jour permanent, densité des nuages, rotation : réglages

// Densité d'air cumulée d'un point vers le Soleil, précalculée : u = cosinus (−1 à 1), v = altitude.
function epaisseur({ h, haut }) {
  const L = 256, H = 64, d = new Uint16Array(L * H), R = 1 + haut;
  for (let j = 0; j < H; j++) for (let i = 0; i < L; i++) {
    const r = 1 + haut * j / (H - 1), mu = (i / (L - 1)) * 2 - 1;
    const b = r * mu, long = -b + Math.sqrt(Math.max(0, b * b + R * R - r * r));
    let s = 0;
    const N = 160;
    for (let k = 0; k < N; k++) {
      const x = long * (k + .5) / N;
      s += Math.exp(-Math.max(0, Math.sqrt(r * r + x * x + 2 * r * x * mu) - 1) / h);
    }
    d[j * L + i] = THREE.DataUtils.toHalfFloat(s * long / N);
  }
  const t = new THREE.DataTexture(d, L, H, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const vise = new THREE.Vector3();

export const ALT_SITE = .00118; // hauteur minimale au-dessus d'un site de mission, en rayons
export class Planete {
  constructor(donnees, textures, soleilPos) {
    Object.assign(this, { survol: .06, altMin: .013, repos: 2.3 }, donnees);
    // Jamais à moins de 80 km du sol, sauf sur Terre, qui a ses photos fines et son propre plancher (terre.js).
    if (this.genre !== 'terre') { this.altMin = Math.max(this.altMin, 80 / (6371 * this.r)); this.survol = Math.max(this.survol, this.altMin * 1.3); }
    this.centre = v3(donnees.pos);
    this.surface = this.r; // rayon qui sert aux altitudes
    this.versSoleil = soleilPos.clone().sub(this.centre).normalize();
    if (this.genre === 'soleil') this.versSoleil.set(0, 1, 0);
    this.axe = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), -(this.incl ?? 0) * Math.PI / 180);
    this.haut = this.axe;

    this.groupe = new THREE.Group();
    this.groupe.position.copy(this.centre);
    this.groupe.scale.setScalar(this.r);
    this.groupe.rotation.z = -(this.incl ?? 0) * Math.PI / 180;
    this.communs = { uSoleil: { value: this.versSoleil }, uCam: { value: new THREE.Vector3(0, 0, 5) }, uTemps: { value: 0 }, uDetail: { value: 0 }, uPlein: VUE.uPlein };
    this.cartes = [];

    const F = { terre: G.TERRE_F, roche: G.ROCHE_F, gaz: G.GAZ_F, soleil: G.SOLEIL_F }[this.genre];
    const propres = {
      terre: { uAnnexe: { value: null }, uNuages: { value: 0 }, uVoiles: { value: 0 } },
      roche: { uBosses: { value: this.bosses ?? 0 }, uContraste: { value: this.contraste ?? 1 }, uVoile: { value: v3(this.voile ?? [0, 0, 0]) } },
      gaz: { uFlux: { value: this.flux }, uNerf: { value: this.nerf ?? 0 }, uFond: { value: this.fond ?? 0 }, uBrume: { value: new THREE.Vector4(...(this.brume ?? [0, 0, 0, 0])) }, uTache: { value: new THREE.Vector4(...(this.tache ?? [0, 0, 0, 0])) } },
      soleil: {},
    }[this.genre];
    if (this.volume) this.relief = new Relief(this.id);
    this.sol = this.maille(this.relief ? this.relief.toile : SPHERE, this.relief ? G.TERRE_V : G.SURFACE_V, F, { uCarte: { value: null }, uTourne: { value: null }, ...propres, ...this.relief?.uniformes });
    this.sol.material.uniforms.uTourne.value = this.sol.matrixWorld;
    const defines = this.sol.material.defines = {};
    if (this.crateres) defines.CRATERES = 1;
    if (this.relief) {
      defines[this.genre === 'terre' ? 'LOUPES' : 'RELIEF'] = 1;
      const u = this.sol.material.uniforms;
      if (this.relief.demande) { // plat en attendant les altitudes
        const plat = new THREE.DataTexture(new Uint8Array([128, 128, Math.round(-this.relief.base / this.relief.amplitude * 255), 255]), 1, 1);
        plat.needsUpdate = true; u.uRelief.value = plat; u.uVrai = { value: 0 }; this.textures = textures;
      } else { this.carte(textures, `${this.id}_relief`, '2k 4k', [[this.sol, 'uRelief']]); u.uVrai = { value: 1 }; }
    }
    if (this.volume && this.genre === 'roche') { // vues d'orbite des sites : missions.js
      defines.SITES = 1;
      const v = () => ({ value: new THREE.Vector3() });
      Object.assign(this.sol.material.uniforms, { uSite: { value: null }, uSitePart: { value: 0 }, uSiteN: v(), uSiteE: v(), uSiteH: v(), uVues: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) } });
    }
    if (this.fines) { this.loupes = new LoupesAstre(this.id, textures); defines.FINES = 1; Object.assign(this.sol.material.uniforms, this.loupes.uniformes); }
    this.carte(textures, this.image ?? this.id, this.defs, [[this.sol, 'uCarte']]);

    this.tour = 0;
    if (this.genre === 'terre') {
      this.loupes = new Loupes(textures);
      Object.assign(this.sol.material.uniforms, this.loupes.uniformes);
      this.nuages = this.maille(COQUE, G.SURFACE_V, G.NUAGES_F, { uCarte: { value: null }, uTourne: { value: null }, uVoiles: this.sol.material.uniforms.uVoiles, uDedans: this.sol.material.uniforms.uDedans }, PREMULTIPLIE);
      this.nuages.material.uniforms.uTourne.value = this.nuages.matrixWorld;
      this.nuages.scale.setScalar(1.012);
      this.nuages.renderOrder = 2;
      this.carte(textures, 'terre_annexe', '2k 4k', [[this.sol, 'uAnnexe'], [this.nuages, 'uCarte']]);
    }
    if (this.anneaux) this.poserAnneaux();
    if (this.atmo) this.poserAtmosphere();
    if (this.genre === 'soleil') {
      this.halo = this.maille(new THREE.PlaneGeometry(2, 2), G.HALO_V, G.HALO_F,
        { uTaille: { value: this.r * 5 }, uCoeur: { value: .19 }, uTeinte: { value: v3([1, .72, .42]) } }, { ...PREMULTIPLIE });
      this.halo.frustumCulled = false;
      this.halo.renderOrder = 1;
      this.additif = PREMULTIPLIE;
      this.eruptions = new Eruptions(this);
      this.sol.material.uniforms.uFoyers = { value: this.eruptions.foyers };
    }
  }

  maille(geometrie, vertexShader, fragmentShader, uniforms, options = {}) {
    const m = new THREE.Mesh(geometrie, new THREE.ShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: { ...this.communs, ...uniforms }, ...options }));
    // Position de l'œil dans le repère de l'astre : calculée pour chaque œil, juste avant le dessin.
    m.onBeforeRender = (r, s, camera) => {
      this.communs.uCam.value.setFromMatrixPosition(camera.matrixWorld).sub(this.centre).divideScalar(this.r);
      m.material.uniformsNeedUpdate = true;
    };
    this.groupe.add(m);
    return m;
  }

  get rangActuel() { return Math.max(0, ...this.cartes.map((c) => c.actuel)); } // en fonçant, on garde ce qui est déjà chargé

  carte(textures, nom, defs, cibles) {
    this.cartes.push(textures.carte(nom, defs, (t) => cibles.forEach(([m, u]) => { m.material.uniforms[u].value = t; })));
  }

  poserAnneaux() {
    const [a, b] = this.anneaux, t = new THREE.TextureLoader().load('textures/anneaux.png');
    const u = { uAnneaux: { value: t }, uAxe: { value: this.axe }, uBords: { value: new THREE.Vector2(a, b) } };
    Object.assign(this.sol.material.uniforms, u);
    this.sol.material.defines = { ANNEAUX: 1 };
    this.disque = this.maille(new THREE.RingGeometry(a, b, 256, 1), G.ANNEAUX_V, G.ANNEAUX_F, { ...u, uRayon: { value: this.r } }, { ...PREMULTIPLIE, side: THREE.DoubleSide });
    this.disque.rotation.x = -Math.PI / 2;
    // Couche d'atmosphère d'abord (3), anneaux ensuite (4) : le test de profondeur cache la part arrière.
    this.disque.renderOrder = 4;
  }

  poserAtmosphere() {
    const { h, haut, rayleigh, mie, g } = this.atmo, parH = (c) => v3(c).divideScalar(h);
    this.airSoleil = this.versSoleil.clone();
    const u = {
      uSoleilAir: { value: this.airSoleil }, uH: { value: h }, uHaut: { value: 1 + haut }, uG: { value: g }, uForce: { value: this.id === 'terre' ? 8 : 13 },
      uRayleigh: { value: parH(rayleigh) }, uMie: { value: parH(mie) }, uEpaisseur: { value: epaisseur(this.atmo) },
    };
    // Là où il y a du relief, le sol et les nuages portent eux-mêmes leur brume quand on est dans l'air (uDedans).
    if (this.relief) for (const m of [this.sol, this.nuages]) if (m) Object.assign(m.material.uniforms, u);
    this.air = this.maille(COQUE, G.ATMO_V, G.ATMO_F, { uRayon: { value: this.r }, ...u }, PREMULTIPLIE);
    this.air.scale.setScalar((1 + haut) * 1.002);
    this.air.renderOrder = 3;
  }

  // Distance d'un point à la surface.
  altitude(p) { return tampon.copy(p).sub(this.centre).length() - this.r; }

  // Du sol au monde et retour. Latitude et longitude en degrés.
  versLieu(lat, lon) { this.sol.updateWorldMatrix(true, false); return auSol(lat, lon).transformDirection(this.sol.matrixWorld); }
  lieuDe(p) { this.sol.updateWorldMatrix(true, false); return enDegres(tampon.copy(p).applyMatrix4(inverse.copy(this.sol.matrixWorld).invert())); }
  // Altitude minimale au-dessus d'un point, et hauteur du relief dessiné sous lui, en rayons.
  altMinEn(p) {
    if (!this.relief) return this.altMin;
    const lieu = this.lieuDe(p), h = this.relief.hauteur(...lieu) * this.relief.exageration(0);
    // Près d'un site de mission, 2 km au-dessus de la Lune, 4 au-dessus de Mars.
    if (this.relief.sites.length) return THREE.MathUtils.lerp(this.altMin + h, h + ALT_SITE, this.relief.siteVers(...lieu).part);
    // En France, le relief est connu plus finement : 8 km, ou 2 km au-dessus des sommets dessinés.
    return this.altFrance ? THREE.MathUtils.lerp(this.altMin + h, Math.max(this.altFrance, h + .000314), partFrance(...lieu)) : this.altMin + h;
  }
  enFrance(p) { return !!this.altFrance && partFrance(...this.lieuDe(p)) === 1; }
  enSite(p) { if (!this.relief?.sites.length) return null; const { site, part } = this.relief.siteVers(...this.lieuDe(p)); return part === 1 ? site : null; }
  reliefEn(p) { return this.relief ? this.reliefDe(...this.lieuDe(p), this.altitude(p) / this.r) : 0; }
  // Même chose pour un lieu donné, vu d'une certaine altitude.
  reliefDe(lat, lon, alt, lieu) { return this.relief ? this.relief.hauteur(lat, lon, lieu) * this.relief.exageration(alt) : 0; }

  // Le relief téléchargé à la demande, dès que l'on s'approche ; il se lève doucement.
  relever(alt, dt) {
    const u = this.sol.material.uniforms, cle = `${this.id}_relief`;
    if (this.leve) { u.uVrai.value = Math.min(1, u.uVrai.value + dt * .7); return; }
    if (alt > 6 || this.cherche || !hd.peut(cle)) return;
    this.cherche = true;
    this.relief.demander(this.textures).then((t) => { u.uRelief.value = t; this.leve = true; })
      .catch((e) => { console.warn(e); setTimeout(() => { this.cherche = false; }, 30000); });
  }

  animer(dt, temps, oeil, regard, principal, permise) {
    const alt = this.altitude(oeil) / this.r;
    // De près, l'astre cesse de tourner : sinon le sol défilerait à près de 100 km par seconde.
    if (!this.fige) this.tour += dt / this.spin * VUE.vitesse * THREE.MathUtils.smoothstep(alt, .3, 2);
    this.sol.rotation.y = this.tour * Math.PI * 2;
    if (this.versFace) this.sol.rotation.y = Math.atan2(-this.versFace.z, this.versFace.x); // toujours la même face vers la Terre
    this.eruptions?.maj(this.sol.rotation.y, alt < 40);
    if (this.airSoleil) { if (VUE.uPlein.value) this.airSoleil.copy(oeil).sub(this.centre).normalize(); else this.airSoleil.copy(this.versSoleil); }
    if (this.nuages) {
      const derive = temps * .00006;
      this.nuages.rotation.y = this.sol.rotation.y + derive * Math.PI * 2;
      this.sol.material.uniforms.uNuages.value = -derive;
      // On descend sous les nuages : ils s'effacent avant que l'on traverse leur couche.
      this.sol.material.uniforms.uVoiles.value = VUE.uVoiles.value * THREE.MathUtils.smoothstep(alt, .0145, .037);
      this.nuages.visible = this.sol.material.uniforms.uVoiles.value > .005;
    }
    if (this.loupes) {
      // Le détail se charge un peu en avant, là où l'on regarde.
      const [lat, lon] = this.lieuDe(vise.copy(oeil).addScaledVector(regard, Math.min(alt * 1.5, this.nuages ? .02 : .08) * this.r));
      this.loupes.maj(lon, lat, alt, dt);
    }
    if (this.relief?.demande) this.relever(alt, dt);
    if (this.relief) { this.sol.updateWorldMatrix(true, false); if (this.relief.sites.length) this.relief.approcher(...this.lieuDe(oeil), alt); this.relief.maj(oeil, inverse.copy(this.sol.matrixWorld).invert(), alt, this.reliefEn(oeil)); this.sol.geometry = this.relief.geometrie(vise.copy(regard).transformDirection(inverse)); }
    this.communs.uTemps.value = temps;
    this.communs.uDetail.value = THREE.MathUtils.smoothstep(1.2 - alt, 0, 1);
    if (this.air) {
      this.air.visible = alt < 60;
      // De près, l'œil entre dans la coque : on en dessine alors la face intérieure.
      const dedans = alt < .16;
      this.air.material.side = dedans ? THREE.BackSide : THREE.FrontSide;
      // Avec du relief, le sol a sa propre brume : l'air ne remplit alors que le ciel, derrière les montagnes.
      this.air.material.depthTest = !dedans || !!this.relief;
      if (this.relief) this.sol.material.uniforms.uDedans.value = dedans ? 1 : 0;
    }
    const rang = !principal || alt > 14 ? 0 : alt > 2.6 ? 1 : 2;
    for (const c of this.cartes) c.demander(Math.min(rang, permise)).catch(() => {});
  }
}
