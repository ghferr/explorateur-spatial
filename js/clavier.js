// Touches du clavier : commandes, touches d'origine, et page pour en changer. Les flèches tournent toujours, les autres touches déplacent.
// Une touche est désignée par sa place (KeyA, PageDown…), et montrée par ce qui y est gravé.

// Disposition des jeux sur clavier français : Z Q S D, A et E, W et X, Maj. Les places, elles, portent les noms du clavier américain.
// identifiant : [nom, places d'origine, inscription d'origine si elle diffère de la place]
export const COMMANDES = {
  haut: ['Avancer', ['KeyW']], bas: ['Reculer', ['KeyS']],
  gauche: ['Glisser à gauche', ['KeyA']], droite: ['Glisser à droite', ['KeyD']],
  monter: ['Près d’un astre : monter', ['KeyQ']], descendre: ['Près d’un astre : descendre', ['KeyE']],
  approcher: ['S’approcher ; en vol, avancer ou suivre l’astre proche', ['PageDown', 'KeyT']],
  eloigner: ['S’éloigner ; en vol, ralentir puis reculer', ['PageUp', 'KeyB']],
  accelerer: ['Augmenter la vitesse', ['KeyZ']], ralentir: ['Réduire la vitesse', ['KeyX']],
  booster: ['Booster : quatre fois plus vite, tant qu’on tient', ['ShiftLeft', 'ShiftRight']],
  survol: ['Survoler ou s’éloigner', ['Space']], libre: ['Vol libre ou orbite ; quitter un astre qui retient', ['KeyL']], cockpit: ['Monter à bord ou sortir', ['KeyC']],
  suivant: ['Astre suivant', ['KeyN']], precedent: ['Astre précédent', ['KeyP']], monde: ['Galaxies ou Système solaire', ['KeyG']],
  france: ['Aller au-dessus de la France', ['KeyF']], position: ['Aller à ma position', ['KeyH']], jour: ['Plein jour, ou jour et nuit', ['KeyJ']],
  orbites: ['Vitesse des orbites', ['KeyO']], allure: ['Vitesse de vol', []], ensemble: ['Vue d’ensemble', []], anneaux: ['Anneaux de Saturne', []], piliers: ['Piliers de la création', []],
};
const NOMS = { Space: 'Espace', PageDown: 'Page bas', PageUp: 'Page haut', Home: 'Début', End: 'Fin', Insert: 'Inser', Delete: 'Suppr', Backspace: 'Retour arrière', Tab: 'Tab',
  ShiftLeft: 'Maj', ShiftRight: 'Maj', ControlLeft: 'Ctrl gauche', ControlRight: 'Ctrl droite', AltLeft: 'Alt', AltRight: 'Alt Gr' };
// Clavier français supposé si l'appareil est en français ; ce qu'écrit vraiment la touche l'emporte dès qu'elle sert.
const AZERTY = /^fr/i.test(navigator.language ?? '') ? { KeyQ: 'A', KeyA: 'Q', KeyW: 'Z', KeyZ: 'W', Semicolon: 'M' } : {};
const INTERDITES = /^(Arrow|Escape|Enter|NumpadEnter|Meta|Browser|GoBack|Audio|Media|Unidentified|$)/;

// Certains claviers Android n'indiquent pas la place de la touche : on se rabat sur ce qu'elle écrit.
export const codeDe = (e) => e.code || (e.key === ' ' ? 'Space' : /^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.key ?? '');
const inscription = (code, key) => NOMS[code] ?? (key?.trim().length === 1 ? key.toUpperCase() : AZERTY[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Pavé '));

const DISPOSITION = 2; // à augmenter quand les touches d'origine changent de rôle : les anciens choix, devenus contradictoires, sont oubliés
export class Clavier {
  constructor() {
    this.enfoncees = new Set(); this.attend = null; this.refus = '';
    const g = JSON.parse(localStorage.getItem('clavier') ?? '{}');
    this.choix = g.disposition === DISPOSITION ? g.choix ?? {} : {}; // commande → [place] ou [] ; absente : touches d'origine
    this.gravees = g.gravees ?? {}; // ce qui est écrit sur chaque touche, appris à l'usage : KeyQ porte A sur un clavier français
  }
  garder() { localStorage.setItem('clavier', JSON.stringify({ disposition: DISPOSITION, choix: this.choix, gravees: this.gravees })); }
  oublier() { this.choix = {}; this.attend = null; this.garder(); }

  codes(id) { return this.choix[id] ?? COMMANDES[id][1]; }
  commande(code) { return Object.keys(COMMANDES).find((id) => this.codes(id).includes(code)); }
  gravee(code) { return this.gravees[code] ?? inscription(code); }
  nom(id) { return [...new Set(this.codes(id).map((c) => this.gravee(c)))].join(' / '); }
  tient(id) { return this.codes(id).some((c) => this.enfoncees.has(c)) ? 1 : 0; }

  graver(e, code) {
    const n = inscription(code, e.key);
    if (!code || n === this.gravee(code) || e.shiftKey || e.ctrlKey || e.altKey) return;
    this.gravees[code] = n; this.garder();
  }

  // Apprentissage : la touche passe à la commande choisie et quitte celle qui l'avait.
  apprendre(e) {
    const code = codeDe(e), id = this.attend;
    if (code === 'Escape') { this.attend = null; return; }
    if (INTERDITES.test(code)) { this.refus = 'Cette touche est réservée : choisissez-en une autre.'; return; }
    this.graver(e, code);
    const avant = this.commande(code);
    if (avant && avant !== id) this.choix[avant] = this.codes(avant).filter((c) => c !== code);
    this.choix[id] = [code];
    this.attend = null; this.refus = avant && avant !== id ? `Retirée de « ${COMMANDES[avant][0]} ».` : '';
    this.garder();
  }
}

// Page de réglage : toucher une commande, puis appuyer sur la touche voulue. change() : à chaque modification.
export function reglerClavier(clavier, boite, liste, etat, change) {
  const lignes = {};
  let apprise = false;
  const montrer = () => {
    for (const [id, { b, v }] of Object.entries(lignes)) {
      b.classList.toggle('attend', clavier.attend === id);
      v.textContent = clavier.attend === id ? '…' : clavier.nom(id) || 'aucune';
    }
    etat.textContent = clavier.refus || (clavier.attend ? 'Appuyez sur la touche voulue.' : 'Les flèches font toujours tourner.');
  };
  for (const [id, [nom]] of Object.entries(COMMANDES)) {
    const b = document.createElement('button'), t = document.createElement('span'), v = document.createElement('small');
    b.type = 'button'; t.textContent = nom; b.append(t, v);
    b.onclick = () => { clavier.attend = clavier.attend === id ? null : id; clavier.refus = ''; montrer(); };
    lignes[id] = { b, v }; liste.append(b);
  }
  boite.addEventListener('keydown', (e) => {
    if (!clavier.attend) return;
    e.preventDefault(); e.stopPropagation(); // Espace n'appuie pas sur le bouton, Échap ne ferme pas la page
    apprise = true;
    if (!e.repeat) { clavier.apprendre(e); montrer(); change(); }
  }, { capture: true });
  // Relâcher la touche apprise n'appuie pas sur le bouton ; les autres gardent leur effet.
  boite.addEventListener('keyup', (e) => { if (apprise) { apprise = false; e.preventDefault(); } }, { capture: true });
  return { entrer: montrer, sortir() { clavier.attend = null; clavier.refus = ''; }, montrer };
}
