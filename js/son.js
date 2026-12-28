// Bruit de moteur, fabriqué par calcul : un grondement et un souffle qui montent avec le régime. Aucun fichier.
export class Moteur {
  constructor() { this.volume = .6; this.ctx = null; }

  // Un navigateur n'accepte le son qu'après un geste : rappelé à chaque appui tant qu'il est muet.
  eveiller() {
    if (!this.volume) return;
    try { if (!this.ctx) this.monter(); if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); } catch (e) { console.warn('Son indisponible', e); }
  }
  taire() { this.ctx?.suspend(); }

  monter() {
    const c = this.ctx = new AudioContext({ latencyHint: 'playback' });
    const gain = (v, vers) => { const g = c.createGain(); g.gain.value = v; g.connect(vers); return g; };
    this.sortie = gain(0, c.destination);
    // Souffle : bruit brun en boucle, dont on ouvre le filtre.
    const n = c.sampleRate * 4, tampon = c.createBuffer(1, n, c.sampleRate), d = tampon.getChannelData(0);
    let x = 0;
    for (let i = 0; i < n; i++) { x = (x + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = x * 3.5; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; d[n - 4000 + i] = d[n - 4000 + i] * (1 - k) + d[0] * k; } // boucle sans claquement
    const souffle = c.createBufferSource(); souffle.buffer = tampon; souffle.loop = true;
    this.filtre = c.createBiquadFilter(); this.filtre.type = 'lowpass'; this.filtre.Q.value = .8;
    souffle.connect(this.filtre); this.filtre.connect(gain(1.1, this.sortie));
    // Grondement : trois notes graves à peine désaccordées ; les harmoniques le rendent audible sur un haut-parleur de téléphone.
    this.corps = c.createBiquadFilter(); this.corps.type = 'lowpass'; this.corps.connect(gain(.16, this.sortie));
    this.notes = [1, 1.507, 2.01].map((k) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.connect(this.corps); o.start(); return { o, k }; });
    souffle.start();
  }

  // regime de 0 à 1.
  maj(regime) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, vers = (p, v) => p.setTargetAtTime(v, t, .08), r = regime < .01 ? 0 : regime;
    vers(this.sortie.gain, this.volume * (r ? .12 + .7 * r ** 1.3 : 0));
    vers(this.filtre.frequency, 140 + 1500 * r * r); vers(this.corps.frequency, 120 + 520 * r);
    for (const { o, k } of this.notes) vers(o.frequency, (42 + 46 * r) * k);
  }
}
