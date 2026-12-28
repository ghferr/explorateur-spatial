// Haute définition à la demande : décide si l'on peut télécharger, confie le travail à l'atelier (fabrique.js), sait ce qui est sur l'appareil.
import { PLACE, adresse } from './fabrique.js';

export class Hd {
  constructor() {
    this.mode = 'wifi'; // toujours ; wifi : jamais par le réseau mobile ; garde : seulement ce qui est déjà là
    this.presentes = new Set(); this.attente = new Map(); this.numero = 0; this.encours = null; this.defaut = '';
    this.prete = this.ouvrir();
  }
  async ouvrir() {
    if (typeof caches === 'undefined') return;
    try { for (const r of await (await caches.open(PLACE)).keys()) this.presentes.add(decodeURIComponent(new URL(r.url).pathname).split(`/${PLACE}/`)[1]); }
    catch (e) { console.warn('Haute définition indisponible', e); }
  }
  // Un téléphone branché au partage de connexion d'un autre se croit en Wi-Fi : on ne peut pas le savoir d'ici.
  get reseau() { return navigator.onLine !== false && (this.mode === 'toujours' || (this.mode === 'wifi' && navigator.connection?.type !== 'cellular')); }
  a(cle) { return this.presentes.has(cle); }
  peut(cle) { return this.a(cle) || this.reseau; }

  async lire(cle, force = false) {
    if (!this.a(cle) && !force && !this.reseau) throw new Error('hors réseau');
    return this.demander(cle);
  }
  demander(cle) {
    if (typeof Worker === 'undefined') return Promise.reject(new Error('atelier indisponible'));
    if (!this.atelier) {
      this.atelier = new Worker(new URL('./fabrique.js', import.meta.url), { type: 'module' });
      this.atelier.onmessage = ({ data }) => {
        if (data.rangee) { this.presentes.add(data.rangee); this.proteger(); return; }
        const a = this.attente.get(data.n); this.attente.delete(data.n);
        if (data.b) { this.defaut = ''; a?.[0](data.b); } else { this.defaut = data.erreur; a?.[1](new Error(data.erreur)); }
      };
      this.atelier.onerror = (e) => { // l'atelier s'est arrêté : on en rouvrira un autre
        for (const [, non] of this.attente.values()) non(new Error(e.message ?? 'atelier arrêté'));
        this.attente.clear(); this.atelier.terminate(); this.atelier = null;
      };
    }
    return new Promise((oui, non) => { this.attente.set(++this.numero, [oui, non]); this.atelier.postMessage({ n: this.numero, cle }); });
  }

  // Demande au système de ne pas effacer ces images de lui-même quand la place manque ; il peut refuser.
  proteger() { if (!this.protege) { this.protege = true; navigator.storage?.persist?.().catch(() => {}); } }

  part(cles) { return cles.length ? cles.filter((c) => this.a(c)).length / cles.length : 1; }
  // Prépare tout un ensemble pour le hors-ligne. Rend vrai si tout est là, faux si l'on a interrompu ; reprend où l'on s'était arrêté.
  async preparer(cles, avance) {
    if (this.encours) return false;
    const travail = this.encours = { arret: false }, manque = cles.filter((c) => !this.a(c));
    let fautes = 0;
    try {
      this.proteger();
      const ouvrier = async () => {
        while (manque.length && !travail.arret) {
          const cle = manque.shift();
          try { await this.demander(cle); fautes = 0; } catch (e) { if (++fautes > 5) { travail.arret = true; throw e; } manque.push(cle); }
          avance(this.part(cles));
        }
      };
      await Promise.all([ouvrier(), ouvrier(), ouvrier(), ouvrier()]);
      return !travail.arret;
    } finally { this.encours = null; }
  }
  arreter() { if (this.encours) this.encours.arret = true; }
  async vider() { this.atelier?.terminate(); this.atelier = null; for (const [, non] of this.attente.values()) non(new Error('interrompu')); this.attente.clear(); await caches.delete(PLACE); this.presentes.clear(); }
  async place() { try { return (await navigator.storage.estimate()).usage ?? 0; } catch { return 0; } }
}
export const hd = new Hd();
