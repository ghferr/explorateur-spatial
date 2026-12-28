// Galerie des photos prises sur place : une fenêtre à l'écran, un panneau devant soi en casque. Les photos se téléchargent quand on les ouvre.
import * as THREE from '../vendor/three.module.js';
import { Menu3d } from './interface3d.js';
import { hd } from './hd.js';
import { adressePhoto } from './fabrique.js';

const rad = Math.PI / 180, v = new THREE.Vector3(), q = new THREE.Quaternion(), angles = new THREE.Euler(0, 0, 0, 'YXZ');
const LARGE = 54, HAUTE = 31, DISTANCE = 2.3; // place de la photo, en degrés ; éloignement
// Une phrase coupée en lignes d'au plus n caractères.
export function couper(t, n) { const l = ['']; for (const m of t.split(' ')) { if (l.at(-1) && l.at(-1).length + m.length >= n) l.push(m); else l[l.length - 1] += (l.at(-1) ? ' ' : '') + m; } return l; }

class Panneau extends Menu3d {
  constructor() {
    super([...['precedente', 'aller', 'fermer', 'suivante'].map((n, i) => ({ id: `galerie:${n}`, lacet: (i - 1.5) * 20, tangage: -29 }))]);
    this.legende = this.plaque(58, 9.5, 0, -18.5, 1024, 168);
    this.image = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }));
    this.image.rotation.set(3 * rad, 0, 0); this.image.position.set(0, 0, -DISTANCE).applyEuler(this.image.rotation);
    this.image.renderOrder = 91; this.image.visible = false; this.titre.m.visible = false;
    this.objet.add(this.image); this.objet.traverse((o) => { if (o !== this.image) o.renderOrder = 92; });
    this.pose = false;
  }
  poser(t) { // t : texture, ou rien pendant le chargement
    this.image.material.map?.dispose(); this.image.material.map = t; this.image.material.needsUpdate = true; this.image.visible = !!t;
    if (!t) return;
    const l = 2 * DISTANCE * Math.tan(LARGE / 2 * rad), h = 2 * DISTANCE * Math.tan(HAUTE / 2 * rad), f = t.image.width / t.image.height;
    this.image.scale.set(Math.min(l, h * f), Math.min(h, l / f), 1);
  }
  ecrireLegende(lignes) {
    const cle = lignes.join('|'), { c, t, m } = this.legende;
    if (this.legende.cle === cle) return;
    this.legende.cle = cle; m.visible = true;
    const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = 'rgba(10,18,36,.86)'; x.beginPath(); x.roundRect(2, 2, c.width - 4, c.height - 4, 20); x.fill();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    lignes.forEach((s, i) => { x.fillStyle = i ? '#c8d8f0' : '#fff'; x.font = i ? '30px system-ui' : '600 34px system-ui'; x.fillText(s, c.width / 2, c.height / 2 + (i - (lignes.length - 1) / 2) * 38, c.width - 30); });
    t.needsUpdate = true;
  }
  // Placé là où l'on regardait en l'ouvrant, de haut en bas aussi, il ne bouge plus. Rend le bouton visé.
  suivre(position, vaisseau, echelle, regard) {
    const mesurer = (repere) => { v.copy(regard).applyQuaternion(q.copy(repere).invert()); return [Math.atan2(v.x, -v.z) / rad, Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) / rad]; };
    if (!this.pose) { const [l, t] = mesurer(vaisseau); this.lacet = l; this.tangage = THREE.MathUtils.clamp(t + 6, -40, 25); this.pose = true; }
    this.objet.visible = true; this.objet.position.copy(position); this.objet.scale.setScalar(echelle);
    this.objet.quaternion.copy(vaisseau).multiply(q.setFromEuler(angles.set(this.tangage * rad, -this.lacet * rad, 0)));
    const [l, t] = mesurer(this.objet.quaternion.clone());
    return this.boutons.find((b) => b.m.visible && Math.abs(l - b.lacet) * Math.cos(t * rad) < b.largeur / 2 + 1 && Math.abs(t - b.tangage) < b.hauteur / 2 + 1)?.id ?? null;
  }
}

export class Galerie {
  // $ : éléments de la page ; textures : pour le casque ; aller(site) : s'y rendre.
  constructor($, textures, aller) {
    Object.assign(this, { $, textures, aller, site: null, k: 0, panneau: null, numero: 0, adresse: null });
    $('g-avant').onclick = () => this.tourner(-1); $('g-apres').onclick = () => this.tourner(1);
    $('g-fermer').onclick = () => $('galerie').close();
    $('g-aller').onclick = () => { const s = this.site; $('galerie').close(); aller(s); };
    $('galerie').addEventListener('close', () => { if (!this.enCasque) this.fermer(); });
    $('galerie').addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { e.preventDefault(); this.tourner(s); } });
    let depart = null; // glisser du doigt : photo voisine
    $('g-photo').addEventListener('pointerdown', (e) => { depart = e.clientX; });
    $('g-photo').addEventListener('pointerup', (e) => { const d = e.clientX - (depart ?? e.clientX); depart = null; if (Math.abs(d) > 50) this.tourner(d < 0 ? 1 : -1); });
  }
  get ouverte() { return !!this.site; }
  get enCasque() { return !!this.site && this.casque; }
  get etat() { return this.site ? `${this.site.id}:${this.k}` : ''; }

  ouvrir(site, k, casque, pres = false) {
    if (!site?.photos.length) return;
    Object.assign(this, { site, casque, pres, k: Math.min(k, site.photos.length - 1) });
    if (casque) { this.panneau ??= new Panneau(); this.panneau.pose = false; } else { this.$('g-aller').hidden = pres; if (!this.$('galerie').open) this.$('galerie').showModal(); }
    this.montrer();
  }
  tourner(sens) { if (!this.site) return; const n = this.site.photos.length; this.k = (this.k + sens + n) % n; this.montrer(); }
  fermer() {
    this.site = null; this.numero++;
    this.panneau?.poser(null); this.panneau?.objet.removeFromParent();
    this.$('g-photo').removeAttribute('src'); if (this.adresse) URL.revokeObjectURL(this.adresse); this.adresse = null;
    if (this.$('galerie').open) this.$('galerie').close();
  }
  // Un bouton du panneau.
  agir(quoi) {
    if (quoi === 'fermer') this.fermer(); else if (quoi === 'aller') { const s = this.site; this.fermer(); this.aller(s); } else this.tourner(quoi === 'suivante' ? 1 : -1);
  }

  async montrer() {
    const { site, casque, $ } = this, p = site.photos[this.k], n = ++this.numero, rang = `${this.k + 1} / ${site.photos.length}`;
    const etat = (t) => { if (n !== this.numero) return; if (casque) this.panneau.ecrireLegende([`${site.nom} · ${rang}`, ...(t ? [t] : couper(p.texte, 66).slice(0, 2)), p.credit]); else { $('g-etat').textContent = t; $('g-etat').hidden = !t; } };
    if (casque) this.panneau.poser(null);
    else {
      $('g-titre').textContent = site.nom; $('g-rang').textContent = rang; $('g-texte').textContent = p.texte; $('g-credit').textContent = p.credit;
      $('g-photo').alt = p.texte; $('g-photo').style.visibility = 'hidden'; $('g-trajet').textContent = site.releve ?? ''; $('g-trajet').hidden = !site.releve;
    }
    etat('Photo en route…');
    try {
      const b = await hd.lire(`photo/${p.id}`);
      if (n !== this.numero) return;
      if (casque) { const t = await this.textures.depuis(b); if (n !== this.numero) { t.dispose(); return; } t.wrapS = THREE.ClampToEdgeWrapping; this.panneau.poser(t); }
      else {
        if (this.adresse) URL.revokeObjectURL(this.adresse);
        $('g-photo').src = this.adresse = URL.createObjectURL(b); $('g-photo').style.visibility = '';
      }
      etat('');
      const suivante = `photo/${site.photos[(this.k + 1) % site.photos.length].id}`; // d'avance
      if (!hd.a(suivante)) hd.lire(suivante).catch(() => {});
    } catch (e) {
      console.warn('Photo absente', e);
      if (n !== this.numero) return;
      if (!casque && e.message !== 'hors réseau') { // simple navigateur : la photo se montre, sans pouvoir être gardée
        const i = $('g-photo'); i.referrerPolicy = 'no-referrer';
        i.onload = () => { i.onload = i.onerror = null; if (n === this.numero) { i.style.visibility = ''; etat(''); } };
        i.onerror = () => { i.onload = i.onerror = null; etat('Photo impossible à télécharger pour l’instant.'); };
        i.src = adressePhoto(p); return;
      }
      etat(e.message === 'hors réseau' ? 'Photo à télécharger : pas de réseau autorisé (⚙ Téléchargements).' : 'Photo impossible à télécharger pour l’instant.');
    }
  }

  // En casque, à chaque image. commandable : faux quand la tablette pilote. Rend le bouton visé.
  maj(scene, position, vaisseau, echelle, regard, commandable) {
    const p = this.panneau, b = p.suivre(position, vaisseau, echelle, regard);
    scene.add(p.objet);
    for (const x of p.boutons) p.ecrire(x, commandable ? { 'galerie:precedente': ['Précédente'], 'galerie:aller': this.pres ? [] : ['Y aller'], 'galerie:fermer': ['Fermer'], 'galerie:suivante': ['Suivante'] }[x.id] : [], x.id === b);
    return commandable ? b : null;
  }
}
