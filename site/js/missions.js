// Missions sur la Lune et sur Mars : trajets des astronautes et des rovers, drapeaux, vues d'orbite des sites, icônes des photos prises sur place.
// Données : textures/missions.json (outils/preparer_missions.py).
import * as THREE from '../vendor/three.module.js';
import { TRACE_F, TRACE_V } from './glsl.js';
import { auSol, ecriteau } from './reperes.js';
import { ecartDegres } from './relief.js';
import { hd } from './hd.js';
import { recul } from './navigation.js';

const { smoothstep } = THREE.MathUtils, rad = Math.PI / 180;
const oeil = new THREE.Vector3(), centre = new THREE.Vector3(), M = new THREE.Matrix4(), v4 = new THREE.Vector4();
// Sortie à pied ou en Jeep 1, 2, 3 ; rover ; hélicoptère.
const TEINTES = { sortie1: [1, .82, .3], sortie2: [.35, .85, 1], sortie3: [1, .55, .85], rover: [1, .62, .22], vol: [.65, 1, .75] };
const ALT_TRACES = .1, ALT_VUE = .05, ALT_DRAPEAU = .03, ALT_ETAPES = .012; // en rayons
const ICONE = .046, DRAPEAU = .13; // tailles apparentes, en radians

function dessinIcone(x) { // appareil photo
  x.fillStyle = 'rgba(8,22,48,.86)'; x.strokeStyle = '#8fc4ff'; x.lineWidth = 5; x.beginPath(); x.arc(64, 64, 59, 0, 7); x.fill(); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(28, 44, 72, 48, 9); x.fill(); x.beginPath(); x.roundRect(47, 34, 34, 16, 5); x.fill();
  x.fillStyle = '#0d2146'; x.beginPath(); x.arc(64, 68, 17, 0, 7); x.fill(); x.fillStyle = '#8fc4ff'; x.beginPath(); x.arc(64, 68, 10, 0, 7); x.fill();
}
function dessinDrapeau(x) { // mât à gauche, toile en haut
  x.fillStyle = '#e9edf5'; x.fillRect(4, 4, 6, 252);
  for (let k = 0; k < 13; k++) { x.fillStyle = k % 2 ? '#fff' : '#c22a3c'; x.fillRect(10, 8 + k * 6, 146, 6); }
  x.fillStyle = '#2a3b7c'; x.fillRect(10, 8, 62, 42);
  x.fillStyle = '#fff';
  for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(17 + i * 9.6, 13 + j * 8, 1.9, 0, 7); x.fill(); }
}

export class Missions {
  // astres : { lune, mars } ; reperes : leurs écriteaux.
  constructor(astres, reperes, textures) { Object.assign(this, { astres, reperes, textures, sites: [], visee: null, vue: null, prochain: 0 }); }

  async lire() {
    const { version, sites } = await fetch('textures/missions.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    this.version = version;
    for (const s of sites) {
      s.p = auSol(s.lat, s.lon); s.corps = this.astres[s.astre];
      // Une icône par endroit photographié : la première, celle du site, se voit de loin et ouvre toute la galerie.
      s.icones = [{ k: 0, lat: s.lat, lon: s.lon }];
      s.photos.forEach((p, k) => { if (p.ou && !s.icones.some((i) => ecartDegres(...p.ou, i) < s.ecart)) s.icones.push({ k, lat: p.ou[0], lon: p.ou[1] }); });
      for (const i of s.icones) Object.assign(i, { site: s, p: auSol(i.lat, i.lon), objet: null, o: 0 });
      this.reperes[s.astre].ajouter(s.etapes.map(([nom, lat, lon]) => [nom, lat, lon, 3]));
    }
    this.sites = sites;
    for (const [id, a] of Object.entries(this.astres)) a.relief.sites = sites.filter((s) => s.astre === id);
  }

  // Le site survolé d'assez bas pour que son sol soit montré.
  sous(position) {
    for (const [id, a] of Object.entries(this.astres)) {
      if (a.altitude(position) / a.r > ALT_DRAPEAU) continue;
      const l = a.lieuDe(position), s = this.sites.find((x) => x.astre === id && ecartDegres(...l, x) < 1);
      if (s) return s;
    }
    return null;
  }
  trouver(id) { return this.sites.find((s) => s.id === id); }
  // relais : l'application sait aller chercher les photos d'Apollo ; un simple navigateur ne peut que les montrer.
  cles(relais) { return this.sites.flatMap((s) => [...(s.image ? [this.cleVue(s)] : []), ...s.photos.filter((p) => relais || (p.id.startsWith('PIA') && !p.v)).map((p) => `photo/${p.id}`)]); }
  cleVue(s) { return `site/${s.id}_${this.version}`; }

  /* Comment arriver sur un site : le milieu du trajet, son rayon, et le cap d'où aucune montagne ne le cache (0 : vers le nord,
     gardé s'il convient). alt et rayon en rayons de l'astre. */
  cadrer(s, alt, mini) {
    const g = s.corps.relief, points = [[s.lat, s.lon]];
    for (const { lignes } of s.traces) for (const l of lignes) {
      let x = 0, y = 0;
      for (let k = 0; k < l.length; k += 2) { x += l[k]; y += l[k + 1]; points.push([y / 1e5, x / 1e5]); }
    }
    const milieu = (n) => (Math.min(...points.map((p) => p[n])) + Math.max(...points.map((p) => p[n]))) / 2;
    const lat = milieu(0), lon = milieu(1), c = Math.cos(lat * rad), rayon = Math.max(...points.map((p) => ecartDegres(...p, { lat, lon }))) * rad;
    const v = { lat, lon, alt: Math.max(alt, rayon * .55), cap: 0, rayon };
    if (!s.hauteurs) return v;
    const h = (a, b, lieu) => (g.hauteur(a, b, lieu) + g.decal - s.sol) * g.exageration(0), loin = recul(v.alt, rayon) / rad;
    const cibles = points.filter((_, k) => k % Math.ceil(points.length / 14) === 0).map(([a, b]) => [a, b, h(a, b, true)]);
    let mieux = Infinity;
    for (let k = 0; k < 24; k++) {
      const cap = k * 15 * rad, a = lat - Math.cos(cap) * loin, b = lon - Math.sin(cap) * loin / c, haut = Math.max(v.alt, h(a, b) + mini);
      let cout = (haut / v.alt - 1) * 2 + (1 - Math.cos(cap)) * .1, cache = 0;
      for (const [x, y, z] of cibles) for (let t = .1; t < .95; t += .1) cache += Math.max(0, h(a + (x - a) * t, b + (y - b) * t, true) - haut - (z - haut) * t);
      cout += cache / v.alt / cibles.length * 4;
      if (cout < mieux - 1e-6) { mieux = cout; v.cap = cap; }
    }
    return v;
  }

  // Trajets d'un site : un rectangle par segment, placé par TRACE_V.
  tracer(s) {
    const de = [], vers = [], teintes = [], p = new THREE.Vector3();
    for (const { genre, lignes } of s.traces) for (const l of lignes) {
      let x = 0, y = 0, avant = null;
      for (let k = 0; k < l.length; k += 2) {
        x += l[k]; y += l[k + 1];
        const ici = auSol(y / 1e5, x / 1e5, p).toArray();
        if (avant) { de.push(...avant); vers.push(...ici); teintes.push(...TEINTES[genre]); }
        avant = ici;
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [nom, l] of [['aDe', de], ['aVers', vers], ['aTeinte', teintes]]) g.setAttribute(nom, new THREE.InstancedBufferAttribute(new Float32Array(l), 3));
    g.instanceCount = de.length / 3;
    const u = s.corps.relief.uniformes, m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: TRACE_V, fragmentShader: TRACE_F, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uRelief: s.corps.sol.material.uniforms.uRelief, uCode: u.uCode, uToile: u.uToile, uEcran: { value: new THREE.Vector2(1, 1) }, uLarge: { value: 4 }, uForce: { value: 0 } },
    }));
    m.frustumCulled = false; m.renderOrder = 5;
    m.onBeforeRender = (r) => {
      r.getCurrentViewport(v4);
      const x = m.material.uniforms; x.uEcran.value.set(v4.z, v4.w); x.uLarge.value = Math.max(3, v4.w * .0045);
      m.material.uniformsNeedUpdate = true;
    };
    s.corps.sol.add(m);
    return m;
  }

  // La vue d'orbite du site le plus proche, posée sur le sol par ROCHE_F ; une seule à la fois en mémoire.
  montrerVue(s, d, alt, dt) {
    const voulue = s?.image && d < 1.5 && alt < ALT_VUE ? s : null;
    if (this.vue && this.vue.site !== voulue && (voulue || alt > ALT_VUE * 2 || d > 3)) {
      const u = this.vue.site.corps.sol.material.uniforms;
      u.uSitePart.value = 0; u.uSite.value = null; this.vue.texture?.dispose(); this.vue = null;
    }
    if (voulue && !this.vue && !s.vide && !(performance.now() < s.attendre) && hd.peut(this.cleVue(s))) {
      const vue = this.vue = { site: s, texture: null };
      hd.lire(this.cleVue(s)).then(async (b) => {
        if (!b.size) { s.vide = true; if (this.vue === vue) this.vue = null; return; }
        const t = await this.textures.depuis(b);
        if (this.vue !== vue) { t.dispose(); return; }
        t.wrapS = THREE.ClampToEdgeWrapping; vue.texture = t;
        const u = s.corps.sol.material.uniforms, c = Math.cos(s.lat * rad);
        u.uSite.value = t; u.uSiteN.value.copy(s.p); u.uSiteE.value.set(-Math.sin(s.lon * rad), 0, -Math.cos(s.lon * rad)); u.uSiteH.value.crossVectors(s.p, u.uSiteE.value);
        s.vues.forEach(([lat, lon, demi], k) => u.uVues.value[k].set((lon - s.lon) * rad, (lat - s.lat) * rad, demi * rad / Math.cos(lat * rad), demi * rad));
      }).catch((e) => { console.warn('Vue du site absente', e); s.attendre = performance.now() + 30000; if (this.vue === vue) this.vue = null; });
    }
    if (this.vue?.texture) { const u = this.vue.site.corps.sol.material.uniforms.uSitePart; u.value = Math.min(1 - smoothstep(alt, ALT_VUE * .6, ALT_VUE), u.value + dt * 1.5); }
  }

  sprite(x, l, h, dessiner, ordre) { x.objet = ecriteau(l, h, dessiner, ordre); x.objet.visible = false; x.site.corps.sol.add(x.objet); return x.objet; }

  maj(position, montrer, dt) {
    let proche = null, dProche = Infinity, altProche = 1;
    const pris = [];
    for (const [id, a] of Object.entries(this.astres)) {
      const alt = a.altitude(position) / a.r, vus = this.sites.filter((s) => s.astre === id);
      oeil.copy(position).applyMatrix4(M.copy(a.sol.matrixWorld).invert());
      const [lat, lon] = alt < .5 ? a.lieuDe(position) : [0, 0];
      for (const s of vus) {
        const d = alt < .5 ? ecartDegres(lat, lon, s) : 180;
        if (d < dProche) { proche = s; dProche = d; altProche = alt; }
        // Trajets
        const force = montrer && d < 8 ? 1 - smoothstep(alt, ALT_TRACES * .6, ALT_TRACES) : 0;
        if (force > 0 && s.traces.length) s.lignes ??= this.tracer(s);
        if (s.lignes) { s.lignes.visible = force > 0; s.lignes.material.uniforms.uForce.value = force * .95; }
        // Drapeau : agrandi, sa taille à l'écran ne change pas.
        if (s.drapeau) {
          const o = montrer && d < 8 ? 1 - smoothstep(alt, ALT_DRAPEAU * .6, ALT_DRAPEAU) : 0;
          const x = s.fanion ??= { site: s, lat: s.drapeau[0], lon: s.drapeau[1], p: auSol(s.drapeau[0], s.drapeau[1]), objet: null };
          if (o > 0 && !x.objet) { this.sprite(x, 160, 256, dessinDrapeau, 7).center.set(.04, 0); x.objet.material.rotation = s.drapeau[2] ? 0 : -1.2; }
          if (x.objet) { x.objet.visible = o > 0; if (o > 0) { const e = this.asseoir(x, alt); x.objet.scale.set(e * DRAPEAU * .625, e * DRAPEAU, 1); x.objet.material.opacity = o; } }
        }
        // Icônes
        for (const i of s.icones) {
          const premiere = i === s.icones[0], haut = premiere ? 3 : ALT_ETAPES;
          let o = montrer && s.photos.length && oeil.dot(i.p) > 1.0002 ? Math.min(1, (haut - alt) / haut * 5) : 0;
          if (o > 0) {
            const e = this.asseoir(i, alt, true), dir = centre.sub(oeil).divideScalar(e).clone();
            if (pris.some((x) => x.distanceToSquared(dir) < .0036)) o = 0; else pris.push(dir);
            i.e = e;
          }
          i.o = o;
          if (o > 0 && !i.objet) this.sprite(i, 128, 128, dessinIcone, 8);
          if (!i.objet) continue;
          i.objet.visible = o > 0;
          if (!i.objet.visible) continue;
          const t = ICONE * i.e * (this.visee === i ? 1.25 : 1);
          i.objet.position.copy(i.sol); i.objet.scale.set(t, t, 1); i.objet.material.opacity = o;
          i.objet.center.set(premiere && s.fanion?.objet?.visible ? 1.15 : .5, premiere ? -1.15 : -1.3); // au-dessus du nom, à gauche du drapeau
        }
      }
    }
    this.montrerVue(proche, dProche, altProche, dt);
  }

  // Pose un objet sur le sol dessiné ; rend sa distance à l'œil.
  asseoir(x, alt) {
    centre.copy(x.p).multiplyScalar(1 + x.site.corps.reliefDe(x.lat, x.lon, alt, true));
    (x.sol ??= new THREE.Vector3()).copy(centre);
    if (x.objet) x.objet.position.copy(centre);
    return oeil.distanceTo(centre);
  }

  // L'icône visée dans une direction du monde ; vue : orientation du regard, car les images lui font toujours face.
  viser(position, d, vue, tolerance = 2.2) {
    let mieux = tolerance * rad; this.visee = null;
    for (const s of this.sites) for (const i of s.icones) {
      if (!i.objet?.visible || i.o < .3) continue;
      const taille = i.objet.scale.x * s.corps.r, c = i.objet.center;
      centre.copy(i.sol).applyMatrix4(s.corps.sol.matrixWorld).add(oeil.set((.5 - c.x) * taille, (.5 - c.y) * taille, 0).applyQuaternion(vue)).sub(position);
      const angle = centre.angleTo(d);
      if (angle < mieux) { mieux = angle; this.visee = i; }
    }
    return this.visee && `photo:${this.visee.site.id}:${this.visee.k}`;
  }
}
