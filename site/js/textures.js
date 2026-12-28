// Chargement adaptatif : 2K partout, 4K puis 8K pour l'astre qu'on approche, libérées quand on le quitte.
import * as THREE from '../vendor/three.module.js';

const RANG = ['2k', '4k', '8k'];

export class Textures {
  constructor(renderer) {
    this.renderer = renderer;
    this.max = renderer.capabilities.maxTextureSize;
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.plafond = 'auto';
    this.lent = false; // mis à vrai par le régulateur de fluidité
  }

  // Meilleure définition permise par le réglage, la carte graphique, la mémoire et la fluidité.
  permise() {
    const materiel = this.max >= 8192 ? 2 : 1;
    if (this.plafond !== 'auto') return Math.min(materiel, RANG.indexOf(this.plafond));
    return Math.min(materiel, (navigator.deviceMemory ?? 6) >= 6 && !this.lent ? 2 : 1);
  }

  async lire(chemin) {
    const rep = await fetch(chemin);
    if (!rep.ok) throw new Error(`${chemin} : ${rep.status}`);
    return this.depuis(await rep.blob());
  }
  async depuis(blob) {
    // Décodage hors du fil principal ; l'image est retournée ici, WebGL ne sait pas le faire sur un ImageBitmap.
    const image = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(image);
    t.flipY = false;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = this.aniso;
    t.needsUpdate = true;
    t.onUpdate = () => { image.close(); t.onUpdate = null; }; // la copie en mémoire centrale ne sert plus
    return t;
  }

  // Une carte dont on demande un rang ; `poser` reçoit chaque texture prête.
  carte(nom, defs, poser) {
    const rangs = defs.split(' ').map((d) => RANG.indexOf(d));
    const c = { actuel: -1, voulu: -1, texture: null };
    c.demander = async (rang) => {
      const cible = rangs.filter((r) => r <= Math.max(rang, 0)).pop() ?? rangs[0];
      if (cible === c.voulu) return;
      c.voulu = cible;
      try {
        const t = await this.lire(`textures/${RANG[cible]}/${nom}.jpg`);
        if (c.voulu !== cible) { t.image.close(); return; } // demande dépassée entre-temps
        this.renderer.initTexture(t);
        poser(t);
        c.texture?.dispose();
        c.texture = t;
        c.actuel = cible;
      } catch (e) {
        console.warn(e);
        // On garde la version précédente ; nouvel essai possible dans 20 s (réseau absent).
        setTimeout(() => { if (c.voulu === cible) c.voulu = c.actuel; }, 20000);
        if (c.actuel < 0) throw e;
      }
    };
    return c;
  }
}
