// Télécommandes et manettes. Une VR-PARK se présente comme une souris : joystick = déplacements du curseur, A = clic,
// B = « retour », C et D = volume.
// Codes : souris0…4, padN, retour, ou le nom d'une touche de clavier.

export const GESTES = {
  agir: 'Valider ; maintenu : avancer vers ce qu’on regarde',
  retour: 'Reculer d’un cran ; deux appuis rapprochés : quitter le casque',
  reculer: 'Valider ce qu’on fixe ; sinon s’éloigner (maintenu)',
  approcher: 'S’approcher ; en vol, avancer ou suivre l’astre proche (maintenu)', eloigner: 'S’éloigner ; en vol, ralentir (maintenu)',
  accelerer: 'En vol : accélérer ; sinon s’approcher (maintenu)', ralentir: 'En vol : ralentir ; sinon s’éloigner (maintenu)',
  survol: 'Survoler ou s’éloigner', precedent: 'Astre précédent', suivant: 'Astre suivant',
  cockpit: 'Monter à bord ou sortir du vaisseau',
  jour: 'Plein jour, ou jour et nuit', france: 'Aller au-dessus de la France', position: 'Aller à ma position',
  monde: 'Galaxies ou Système solaire', libre: 'Vol libre ou orbite ; quitter un astre qui retient', recentrer: 'Regarder droit devant', quitter: 'Quitter le casque',
};
const DEFAUT = {
  souris0: 'agir', Enter: 'agir', MediaPlayPause: 'agir', pad0: 'agir',
  souris3: 'retour', retour: 'retour', BrowserBack: 'retour', GoBack: 'retour',
  AudioVolumeUp: 'accelerer', AudioVolumeDown: 'ralentir', pad7: 'approcher', pad6: 'eloigner',
  MediaTrackNext: 'suivant', MediaTrackPrevious: 'precedent', pad5: 'suivant', pad4: 'precedent',
  pad1: 'libre', pad2: 'survol', pad3: 'monde', pad9: 'recentrer', pad11: 'recentrer', pad8: 'quitter',
};
// Dans l'application, les gâchettes de la VR-PARK, qui doublent B (haut, « retour ») et A (bas, clic), règlent la distance.
// Dans un navigateur, « retour » agit sur la page elle-même : on n'y touche pas.
if (globalThis.Natif) Object.assign(DEFAUT, { retour: 'approcher', souris0: 'reculer' });
const NOMS = { souris0: 'clic', souris1: 'clic du milieu', souris2: 'clic droit', souris3: 'retour', souris4: 'suivant', AudioVolumeUp: 'volume +', AudioVolumeDown: 'volume −', Enter: 'entrée', MediaPlayPause: 'lecture', ' ': 'espace' };
export const nomCode = (c) => NOMS[c] ?? c.replace(/^pad(\d+)$/, 'bouton $1');

// Dans l'application Android, les touches arrivent par leur code Android.
const ANDROID = { 4: 'retour', 23: 'Enter', 24: 'AudioVolumeUp', 25: 'AudioVolumeDown', 62: ' ', 66: 'Enter', 85: 'MediaPlayPause', 87: 'MediaTrackNext', 88: 'MediaTrackPrevious',
  96: 'pad0', 97: 'pad1', 99: 'pad2', 100: 'pad3', 102: 'pad4', 103: 'pad5', 104: 'pad6', 105: 'pad7', 106: 'pad10', 107: 'pad11', 108: 'pad9', 109: 'pad8', 111: 'pad8' };
const ANDROID_FLECHES = { 19: 'ArrowUp', 20: 'ArrowDown', 21: 'ArrowLeft', 22: 'ArrowRight' };
const FLECHES = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const BITS = [[1, 0], [4, 1], [2, 2], [8, 3], [16, 4]];

export class Telecommande {
  // quand(geste, enfonce) : appelé pour chaque bouton, en casque seulement.
  constructor(quand) {
    this.quand = quand;
    this.active = false; this.attend = null; this.attendAvant = false; this.dernier = null; this.source = '';
    const g = JSON.parse(localStorage.getItem('telecommande') ?? '{}');
    this.touches = g.touches ?? {}; this.pivot = g.pivot ?? 0;
    this.fleches = new Set(); this.enfonces = new Map(); this.pads = {};
    this.boutonsSouris = 0; this.souris = [0, 0]; this.finSouris = 0; this.dernierRetour = -1e9;
    this.sticks = [0, 0, 0, 0];
    for (const n of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel']) addEventListener(n, (e) => this.pointeur(e), { capture: true });
    addEventListener('click', (e) => { if (this.avaler) { this.avaler = false; e.preventDefault(); e.stopPropagation(); } }, { capture: true });
    addEventListener('keydown', (e) => this.clavier(e, true), { capture: true });
    addEventListener('keyup', (e) => this.clavier(e, false), { capture: true });
    addEventListener('blur', () => this.lacher());
  }

  garder() { localStorage.setItem('telecommande', JSON.stringify({ touches: this.touches, pivot: this.pivot })); }
  oublier() { this.touches = {}; this.pivot = 0; this.garder(); }
  geste(code) { return this.touches[code] ?? DEFAUT[code]; }
  codes(geste) { return [...new Set([...Object.keys(this.touches), ...Object.keys(DEFAUT)])].filter((c) => this.geste(c) === geste); }

  lacher() {
    for (const c of [...this.enfonces.keys()]) this.bouton(c, false);
    this.fleches.clear(); this.finSouris = 0; this.boutonsSouris = 0;
  }

  // Renvoie vrai si l'appui a servi à l'apprentissage.
  bouton(code, enfonce) {
    if (enfonce) {
      this.dernier = code;
      if (this.attend) { this.touches[code] = this.attend; this.attend = null; this.garder(); this.enfonces.set(code, null); return true; }
      if (!this.active || this.enfonces.has(code)) return false;
      const g = this.geste(code);
      this.enfonces.set(code, g);
      if (g) this.quand(g, true);
    } else if (this.enfonces.has(code)) {
      const g = this.enfonces.get(code); // le geste du début : un relâchement répond toujours au même appui
      this.enfonces.delete(code);
      if (g) this.quand(g, false);
    }
    return false;
  }

  // « Retour » peut arriver deux fois pour un seul appui (bouton de souris et navigation) : on n'en garde qu'un.
  retour() {
    if (performance.now() - this.dernierRetour < 250) return;
    this.dernierRetour = performance.now();
    this.bouton('retour', true); this.bouton('retour', false);
  }

  // Entrées de la coque Android (MainActivity.kt), qui les a retirées au système.
  natif(genre, a, b, c, d) {
    if (genre === 'touche') {
      if (ANDROID_FLECHES[a]) { if (b) this.fleches.add(ANDROID_FLECHES[a]); else this.fleches.delete(ANDROID_FLECHES[a]); this.source ||= 'clavier'; return; }
      const code = ANDROID[a] ?? `touche ${a}`;
      this.bouton(code, !!b); // « retour » compris : ici on connaît son relâchement, il peut donc être maintenu
    } else if (genre === 'souris') { this.source = 'souris'; this.bouton(`souris${a}`, !!b); }
    else if (genre === 'direction') { this.souris = [a, b]; this.finSouris = a || b ? Infinity : 0; if (a || b) this.source = 'souris'; }
    else if (genre === 'sticks') { this.sticks = [a, b, c, d]; if (a || b || c || d) this.source = 'manette'; }
  }

  pointeur(e) {
    if (e.pointerType !== 'mouse') return;
    if (this.manetteSeule) { if (e.type === 'pointerdown') this.source = 'souris'; return; } // sur PC, la souris agit sur la page elle-même
    if (e.type === 'pointermove' && (e.movementX || e.movementY)) this.deplacer(e);
    const b = e.type === 'pointercancel' ? 0 : e.buttons, avant = this.boutonsSouris;
    this.boutonsSouris = b;
    for (const [bit, n] of BITS) {
      if ((b & bit) === (avant & bit)) continue;
      if (n === 3) { if (b & bit) this.retour(); continue; }
      this.source = 'souris';
      if (this.bouton(`souris${n}`, !!(b & bit))) { this.avaler = n === 0; e.preventDefault(); e.stopPropagation(); }
    }
  }

  // Un joystick en mode souris envoie de petits pas tant qu'il est poussé : seul leur sens compte.
  deplacer(e) {
    const x = e.movementX, y = e.movementY, l = Math.hypot(x, y), t = performance.now();
    let d = [x / l, y / l];
    if (Math.abs(d[0]) < .4) d = [0, Math.sign(d[1])]; else if (Math.abs(d[1]) < .4) d = [Math.sign(d[0]), 0];
    this.souris = d; this.finSouris = t + 140; this.source = 'souris';
    // Sans capture du pointeur, le curseur bute au bord et ne dit plus rien : on prolonge alors le mouvement,
    // quatre secondes au plus, ou jusqu'à un mouvement dans un autre sens.
    if (!document.pointerLockElement) {
      const bord = (d[0] < 0 && e.clientX <= 2) || (d[0] > 0 && e.clientX >= innerWidth - 3) || (d[1] < 0 && e.clientY <= 2) || (d[1] > 0 && e.clientY >= innerHeight - 3);
      if (bord) this.finSouris = t + 4000;
    }
  }

  clavier(e, bas) {
    if (this.manetteSeule || (!this.active && !this.attend && !this.ecoute)) return;
    const apprend = !!this.attend;
    if (this.flechesAPart && FLECHES[e.key] && !apprend) return; // celles d'un clavier font tourner : app.js
    if (FLECHES[e.key] && !apprend) {
      if (bas) this.fleches.add(e.key); else this.fleches.delete(e.key);
      this.source = 'clavier';
    } else if (e.repeat) { /* déjà compté */ } else if (this.geste(e.key) === 'retour' && !apprend) { if (bas) this.retour(); }
    else if (e.key === 'Escape' || (!apprend && !this.geste(e.key)) || (!apprend && !this.active && !bas)) return;
    else this.bouton(e.key, bas);
    if (this.active || apprend) { e.preventDefault(); e.stopPropagation(); }
  }

  // Joysticks : { x, y } (y négatif vers l'avant), { tx, ty } pour un second stick. À appeler à chaque image.
  lire() {
    const seuil = (v = 0) => (Math.abs(v) < .18 ? 0 : (v - Math.sign(v) * .18) / .82);
    let x = 0, y = 0, tx = 0, ty = 0;
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const a = p.axes, b = p.buttons, croix = (i) => (b[i]?.pressed ? 1 : 0);
      let u = seuil(a[0]), v = seuil(a[1]);
      if (p.mapping !== 'standard' && !u && !v && a.length > 9 && Math.abs(a[9]) <= 1.01) { // croix codée sur un seul axe
        const t = Math.round((a[9] + 1) * 3.5) * Math.PI / 4;
        u = Math.sin(t); v = -Math.cos(t);
      }
      if (!u && !v) { u = croix(15) - croix(14); v = croix(13) - croix(12); }
      if (u || v) { x = u; y = v; this.source = 'manette'; }
      if (a.length >= 4 && (p.mapping === 'standard' || a.length === 4)) { tx = seuil(a[2]) || tx; ty = seuil(a[3]) || ty; }
      const avant = this.pads[p.index] ?? [];
      b.forEach((q, i) => {
        if (i >= 12 && i <= 15) return;
        if (q.pressed !== !!avant[i]) { this.source = 'manette'; this.bouton(`pad${i}`, q.pressed); }
      });
      this.pads[p.index] = b.map((q) => q.pressed);
    }
    if (!x && !y) { x = seuil(this.sticks[0]); y = seuil(this.sticks[1]); }
    tx ||= seuil(this.sticks[2]); ty ||= seuil(this.sticks[3]);
    if (!x && !y && performance.now() < this.finSouris) [x, y] = this.souris;
    for (const f of this.fleches) { x += FLECHES[f][0]; y += FLECHES[f][1]; }
    if (this.attendAvant && Math.hypot(x, y) > .5) {
      // Le joystick poussé vers l'avant doit donner (0, −1) : on retient le nombre de quarts de tour nécessaires.
      this.attendAvant = false;
      this.pivot = [0, 1, 2, 3].find((p) => Telecommande.tourner(x, y, p)[1] < -.7 * Math.hypot(x, y)) ?? 0;
      this.garder();
    }
    [x, y] = Telecommande.tourner(x, y, this.pivot);
    const l = Math.max(1, Math.hypot(x, y));
    return { x: x / l, y: y / l, tx, ty };
  }
  static tourner(x, y, p) { return [[x, y], [-y, x], [-x, -y], [y, -x]][p]; }
}

// Onglet de réglage : on touche une action, puis on appuie sur le bouton voulu. Rend de quoi l'ouvrir et le quitter.
export function reglerTelecommande(tele, boite, liste, etat) {
  const lignes = {};
  const choisir = (id) => {
    tele.attendAvant = id === 'avant' && !tele.attendAvant;
    tele.attend = id === 'avant' || tele.attend === id ? null : id;
  };
  for (const [id, nom] of [['avant', 'Sens du joystick'], ...Object.entries(GESTES)]) {
    const b = document.createElement('button'), t = document.createElement('span'), v = document.createElement('small');
    b.type = 'button'; t.textContent = nom; b.append(t, v); b.onclick = () => choisir(id);
    lignes[id] = { b, v }; liste.append(b);
  }
  let suivi = 0, ouvert = false;
  const montrer = () => {
    const { x, y } = tele.lire();
    for (const [id, { b, v }] of Object.entries(lignes)) {
      const attend = id === 'avant' ? tele.attendAvant : tele.attend === id;
      b.classList.toggle('attend', attend);
      v.textContent = attend ? '…' : id === 'avant' ? (tele.pivot ? `tourné de ${tele.pivot * 90}°` : 'tel quel') : [...new Set(tele.codes(id).map(nomCode))].slice(0, 3).join(', ');
    }
    const sens = y < -.5 ? 'avant' : y > .5 ? 'arrière' : x < -.5 ? 'gauche' : x > .5 ? 'droite' : 'au repos';
    etat.textContent = tele.attend ? 'Appuyez sur le bouton voulu.' : tele.attendAvant ? 'Poussez le joystick vers l’avant.'
      : tele.source || tele.dernier ? `Reçu comme ${tele.source || 'bouton'}. Joystick : ${sens}.${tele.dernier ? ` Dernier bouton : ${nomCode(tele.dernier)}.` : ''}`
        : 'Appairez la télécommande dans les réglages Bluetooth du téléphone, puis appuyez ici sur un de ses boutons.';
    suivi = ouvert ? requestAnimationFrame(montrer) : 0;
  };
  // Le bouton « retour » ferme les réglages : pendant l'apprentissage, il est appris au lieu de fermer.
  boite.addEventListener('cancel', (e) => { if (tele.attend) { e.preventDefault(); tele.retour(); } });
  return {
    entrer() { if (ouvert) return; ouvert = tele.ecoute = true; tele.source = ''; tele.dernier = null; montrer(); },
    sortir() { ouvert = tele.ecoute = tele.attendAvant = false; tele.attend = null; cancelAnimationFrame(suivi); },
  };
}
