// Les astres : tailles, places, textures, atmosphères, textes. 1 unité = 1 rayon terrestre.
// Rayons fidèles entre planètes ; Soleil réduit et distances comprimées pour que tout reste visible.
// fond : profondeur entre hauts et bas nuages, en rayons, grossie ; brume : couleur, force au bord du disque.
// atmo : epais = épaisseurs optiques verticales (rouge, vert, bleu), h = hauteur caractéristique, haut = sommet.

const A = (angle, d, y = 0) => [Math.cos(angle * Math.PI / 180) * d, y, Math.sin(angle * Math.PI / 180) * d];
const TERRE = A(0, 95);

export const ASTRES = [
  { id: 'soleil', nom: 'Soleil', genre: 'soleil', r: 22, pos: [0, 0, 0], spin: 500, defs: '2k 4k', survol: .5, altMin: .12, max: 48 /* assez loin pour voir tout le système */, plat: true,
    texte: ['Étoile, 1 392 000 km de diamètre', '5 500 °C en surface', 'Taille réduite 5 fois ici'] },
  { id: 'mercure', nom: 'Mercure', genre: 'roche', r: .383, pos: A(150, 50, 1), spin: 400, defs: '2k 4k', fines: true, bosses: 5, crateres: true,
    texte: ['4 879 km de diamètre', 'De −180 à 430 °C', 'Une année dure 88 jours'] },
  { id: 'venus', nom: 'Vénus', genre: 'gaz', r: .95, pos: A(60, 70, -2), spin: -600, defs: '2k 4k', flux: .5,
    atmo: { h: .004, haut: .032, rayleigh: [.05, .05, .04], mie: [.2, .16, .1], g: .7 },
    texte: ['12 104 km de diamètre', '465 °C sous les nuages', 'Tourne à l’envers'] },
  { id: 'terre', nom: 'Terre', genre: 'terre', r: 1, pos: TERRE, spin: 420, incl: 23.4, defs: '2k 4k 8k', volume: true, altMin: .00314 /* 20 km */, altFrance: .00125 /* 8 km */, max: 9,
    atmo: { h: .0036, haut: .03, rayleigh: [.046, .108, .265], mie: [.02, .02, .02], g: .76 },
    texte: ['12 742 km de diamètre', '71 % d’océans', 'Air dense sur 12 km seulement'] },
  { id: 'lune', nom: 'Lune', genre: 'roche', r: .273, pos: [TERRE[0] + 6, 1.5, TERRE[2] - 11], spin: 900, defs: '2k 4k', volume: true, fines: true, bosses: 3.2, contraste: 1.4, face: 'terre', crateres: true,
    texte: ['3 474 km de diamètre', 'À 384 400 km de la Terre', 'Pas d’atmosphère'] },
  { id: 'mars', nom: 'Mars', genre: 'roche', r: .532, pos: A(-35, 130, 3), spin: 430, incl: 25.2, defs: '2k 4k', volume: true, fines: true, voile: [.03, .05, .09],
    atmo: { h: .006, haut: .045, rayleigh: [.02, .022, .03], mie: [.075, .052, .034], g: .62 },
    texte: ['6 779 km de diamètre', 'Olympus Mons : 21 900 m', 'Air 100 fois plus ténu que le nôtre'] },
  { id: 'ceinture', nom: 'Ceinture d’astéroïdes', genre: 'roche', excursion: true, r: .6, pos: A(-100, 170, 0), spin: 90, image: 'mercure' /* carte empruntée */, defs: '2k 4k', bosses: 5, contraste: 1.25, crateres: true, survol: .3, altMin: .17, repos: 5,
    texte: ['Cérès, 946 km, et ses voisins', 'Entre Mars et Jupiter', 'Roches grossies et resserrées'] },
  { id: 'jupiter', nom: 'Jupiter', genre: 'gaz', r: 10.97, pos: A(35, 210, -5), spin: 260, incl: 3.1, defs: '2k 4k 8k', flux: 1.5, nerf: .18, fond: .006, brume: [.62, .5, .4, .35], tache: [.3674, .386, .041, .042], survol: .08, altMin: .018,
    atmo: { h: .0026, haut: .021, rayleigh: [.03, .045, .08], mie: [.028, .025, .02], g: .6 },
    texte: ['139 820 km de diamètre', '11 fois la Terre', 'Un jour dure moins de 10 h'] },
  { id: 'saturne', nom: 'Saturne', genre: 'gaz', r: 9.14, pos: A(-145, 270, 8), spin: 280, incl: 26.7, /* placée pour que sa face nord, vue à l'arrivée, soit éclairée */ defs: '2k 4k 8k', flux: .6, nerf: .22, fond: .005, brume: [.78, .66, .42, .6], survol: .1, altMin: .018, repos: 3.3,
    anneaux: [1.24, 2.33],
    atmo: { h: .003, haut: .024, rayleigh: [.03, .04, .05], mie: [.03, .026, .018], g: .6 },
    texte: ['116 460 km de diamètre', 'Anneaux de glace, 280 000 km', 'Épais de 10 à 100 m'] },
  { id: 'uranus', nom: 'Uranus', genre: 'gaz', r: 3.98, pos: A(110, 320, 4), spin: -350, incl: 97.8, defs: '2k', flux: .2,
    atmo: { h: .0032, haut: .026, rayleigh: [.03, .09, .13], mie: [.02, .03, .03], g: .6 },
    texte: ['50 724 km de diamètre', 'Roule couchée sur son orbite', '−224 °C'] },
  { id: 'neptune', nom: 'Neptune', genre: 'gaz', r: 3.86, pos: A(-80, 370, -8), spin: 330, incl: 28.3, defs: '2k', flux: .5,
    atmo: { h: .0032, haut: .026, rayleigh: [.02, .07, .2], mie: [.02, .02, .03], g: .6 },
    texte: ['49 244 km de diamètre', 'Vents de 2 000 km/h', 'La plus lointaine'] },
];

// r : rayon du disque. normale : orientation du disque. bulbe : [éclat, étendue, aplatissement].
// bras, pas (tangente de l'angle d'enroulement), barre, floc (irrégularité), cercle (anneau de poussières).
export const GALAXIES = [
  { id: 'voielactee', nom: 'Voie lactée', r: 20, pos: [0, 0, 0], normale: [.15, 1, .1],
    bras: 4, pas: .23, barre: .24, floc: 4, graine: 3, disque: 1, poussiere: 34, bulbe: [16, .045, 1.5],
    texte: ['Notre galaxie : 100 000 années-lumière', '100 à 400 milliards d’étoiles', 'Reconstitution : nul ne l’a vue de dehors'] },
  { id: 'm31', nom: 'Andromède (M31)', r: 26, pos: [130, 25, -90], normale: [.55, .8, .35],
    bras: 2, pas: .16, barre: 0, floc: 5, graine: 11, disque: 1, poussiere: 42, bulbe: [26, .055, 1.4],
    compagnons: [{ r: 2, pos: [.5, .12, .3], bulbe: [30, .12, 1.1] }, { r: 3, pos: [-.65, -.2, .45], bulbe: [16, .15, 1.6] }],
    texte: ['À 2,5 millions d’années-lumière', '152 000 années-lumière de diamètre', 'Croisera la nôtre dans des milliards d’années'] },
  { id: 'm33', nom: 'Triangle (M33)', r: 11, pos: [175, -30, 20], normale: [-.5, .8, .3],
    bras: 2, pas: .42, barre: 0, floc: 9, graine: 23, disque: .85, poussiere: 18, bulbe: [6, .03, 1.2],
    texte: ['À 2,7 millions d’années-lumière', '60 000 années-lumière de diamètre', 'Troisième du Groupe local'] },
  { id: 'm51', nom: 'Tourbillon (M51)', r: 14, pos: [-120, 45, -110], normale: [.25, .85, .5],
    bras: 2, pas: .33, barre: 0, floc: 2.2, graine: 31, disque: 1.15, poussiere: 36, bulbe: [20, .04, 1.3],
    compagnons: [{ r: 5, pos: [1.05, .15, -.25], bulbe: [26, .1, 1.1] }],
    texte: ['À 31 millions d’années-lumière', 'Déformée par sa compagne NGC 5195', 'Bras découverts en 1845'] },
  { id: 'm104', nom: 'Sombrero (M104)', r: 15, pos: [-150, -35, 60], normale: [.05, 1, .12], incl: .12,
    bras: 2, pas: .15, barre: 0, floc: 3, graine: 47, cercle: .74, disque: .8, poussiere: 75, bulbe: [22, .12, 1.35],
    texte: ['À 31 millions d’années-lumière', 'Un immense bulbe d’étoiles âgées', 'Un anneau de poussières vu par la tranche'] },
  { id: 'm87', nom: 'Virgo A (M87)', r: 24, pos: [20, -60, 170], normale: [.2, 1, .3],
    disque: 0, poussiere: 0, bulbe: [26, .13, 1.08], jet: 22,
    texte: ['À 53 millions d’années-lumière', 'Son trou noir : 6,5 milliards de Soleils', 'Premier trou noir photographié (2019)'] },
  { id: 'piliers', nom: 'Piliers de la création', nebuleuse: true, excursion: true, r: 60, pos: [-40, 90, 110], incl: .12,
    texte: ['Colonnes de gaz et de poussière où naissent des étoiles', 'D’après la nébuleuse de l’Aigle, à 6 500 années-lumière', 'Formes et couleurs réinventées'] },
];

// Rayons réels en km (en années-lumière pour les galaxies) : pour dire les altitudes en clair.
export const RAYON = {
  soleil: 696000, mercure: 2440, venus: 6052, terre: 6371, lune: 1737,
  mars: 3390, jupiter: 69911, saturne: 58232, uranus: 25362, neptune: 24622,
  voielactee: 50000, m31: 76000, m33: 30000, m51: 38000, m104: 25000,
  m87: 60000, ceinture: 473, piliers: 5,
};
