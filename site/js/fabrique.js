/* L'atelier : fabrique dans l'appareil les images de haute définition, à partir de sources publiques, dans un fil d'exécution à part pour
   que le vol ne saccade pas. Une clé = une image ; ce qui est fabriqué est rangé sur l'appareil et resservi sans réseau. Clés :
     fin/i_j       France, IGN, 55 m par point                        case de 0,3516 x 0,25 degré
     monde/i_j     Terre, Blue Marble                                 case de 2,8125 x 2 degrés
     pentes/i_j    Terre, altitudes (codage : outils/preparer_monde.py)     idem
     landsat/i_j   Terre hors de France, Landsat, 122 m par point     case de 0,3516 x 0,25 degré
     lune|mars|mercure/z/i_j   mosaïques de la NASA                   case de 360 / 2^z degrés
     lune_relief, lune_hauteur  altimètre LOLA
     site/id_version       quatre vues d'orbite d'un site de mission, 2 x 2 images (textures/missions.json)
     photo/id              photo prise sur place, telle que la NASA la donne
   i compte depuis 180° ouest, j depuis le pôle Sud. */
import { assembler } from './ign.js';

// Ce nom et la forme des clés ne changent JAMAIS d'une version à l'autre : ils désignent des téléchargements déjà faits (NonReg.md).
export const PLACE = 'haute-definition';
export const adresse = (cle) => `/${PLACE}/${cle}`;
const site = (chemin) => new URL(`../${chemin}`, import.meta.url);
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/', TREK = 'https://trek.nasa.gov/tiles/', FIN_TREK = '/1.0.0/default/default028mm/';
const RELIEF = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/6/';
export const LOLA = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/ldem_16_uint.tif';
const MOSAIQUES = {
  lune: 'Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02', mars: 'Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m',
  mercure: 'Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m',
};
const FORCES = { lune: .8, mars: .45, mercure: .7 }; // part du contraste d'origine ; celles de Mars et de Mercure sont très forcées
const MER = [30, 59, 117]; // la mer de la carte générale, pour que les cases s'y fondent
const PL = 2.8125, PH = 2, FL = 360 / 1024, FH = .25;
export const BAS = -9200, HAUT = 10900; // altitudes codées de la Lune, en mètres ; à recopier dans relief.js

// --- Réseau ---
let libres = 8; const file = [];
async function tour(f) { // pas plus de huit demandes à la fois
  if (libres > 0) libres--; else await new Promise((r) => file.push(r));
  try { return await f(); } finally { if (file.length) file.shift()(); else libres++; }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function prendre(url, delai = 30000) { // null : ce service n'a pas d'image ici
  for (let essai = 0; ; essai++) {
    try {
      const r = await tour(() => fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(delai) }).then(async (x) => ({ code: x.status, b: x.ok ? await x.blob() : null })));
      if (r.b) return r.b;
      if (r.code === 404 || r.code === 400 || r.code === 403) return null;
      throw new Error(`réponse ${r.code}`);
    } catch (e) { if (essai === 2) throw e; await pause(700 * (essai + 1)); }
  }
}
// Images récentes, partagées par les cases voisines.
const recentes = new Map();
function garder(nom, faire, nombre = 40) {
  let p = recentes.get(nom);
  if (p) recentes.delete(nom); else { p = faire(); p.catch(() => recentes.delete(nom)); }
  recentes.set(nom, p);
  for (const k of recentes.keys()) { if (recentes.size <= nombre) break; recentes.delete(k); }
  return p;
}
const BRUT = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const tuile = (url) => garder(url, async () => { const b = await prendre(url); return b && createImageBitmap(b, BRUT); });
let cartes = new Map(); // cartes générales embarquées ; deux au plus, elles sont grandes
function carte(nom) {
  let p = cartes.get(nom);
  if (!p) {
    p = fetch(site(`textures/4k/${nom}.jpg`)).then((r) => { if (!r.ok) throw new Error(`${nom} absente`); return r.blob(); }).then((b) => createImageBitmap(b, BRUT));
    p.catch(() => cartes.delete(nom));
    if (cartes.size >= 2) cartes = new Map([...cartes].slice(-1));
    cartes.set(nom, p);
  }
  return p;
}

// --- Dessin ---
function toile(l, h) { const c = new OffscreenCanvas(l, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; return [c, x]; }
const points = (x) => x.getImageData(0, 0, x.canvas.width, x.canvas.height);
// Rectangle (en points, éventuellement fractionnaires) d'une image, agrandi en l x h. Une marge évite que le bord de la case se voie.
function extrait(image, x, y, dx, dy, l, h) {
  const [, c] = toile(l, h), m = 3, a = Math.max(0, Math.floor(x) - m), b = Math.max(0, Math.floor(y) - m);
  const a1 = Math.min(image.width, Math.ceil(x + dx) + m), b1 = Math.min(image.height, Math.ceil(y + dy) + m), kx = l / dx, ky = h / dy;
  c.drawImage(image, a, b, a1 - a, b1 - b, (a - x) * kx, (b - y) * ky, (a1 - a) * kx, (b1 - b) * ky);
  return points(c).data;
}
const dansCarte = (image, ouest, nord, dl, dh, l, h) => { const k = image.width / 360; return extrait(image, (ouest + 180) * k, (90 - nord) * k, dl * k, dh * k, l, h); };
// Rectangle tiré d'une grille de tuiles de `pas` degrés et de 512 points, commençant à −180, 90. Noir là où il n'y a rien, transparent sans `fond`.
async function morceau(url, pas, ouest, nord, dl, dh, l, h, T = 512, fond = true) { // T : côté des tuiles
  const x0 = (ouest + 180) / pas, y0 = (90 - nord) / pas, a = Math.floor(x0 + 1e-6), b = Math.floor(y0 + 1e-6);
  const L = Math.ceil(x0 + dl / pas - 1e-6) - a, H = Math.ceil(y0 + dh / pas - 1e-6) - b, n = Math.round(360 / pas);
  const [c, x] = toile(L * T, H * T);
  if (fond) { x.fillStyle = '#000'; x.fillRect(0, 0, L * T, H * T); }
  const images = await Promise.all(Array.from({ length: L * H }, (_, k) => tuile(url((a + k % L) % n, b + Math.floor(k / L)))));
  images.forEach((image, k) => image && x.drawImage(image, k % L * T, Math.floor(k / L) * T));
  return extrait(c, (x0 - a) * T, (y0 - b) * T, dl / pas * T, dh / pas * T, l, h);
}
function enBlob(donnees, l, h, type = 'image/webp', quality = .8) { const [c, x] = toile(l, h); x.putImageData(new ImageData(donnees, l, h), 0, 0); return c.convertToBlob({ type, quality }); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lieu = (cle) => cle.split('/').pop().split('_').map(Number);

// --- Terre ---
const courbe = () => garder('courbe', () => fetch(site('textures/monde/courbe.json')).then((r) => r.json()));
// Photo mondiale aux couleurs de la carte générale ; la mer, presque noire à l'origine, reprend son bleu.
export function teinter(p, mer, t) {
  for (let k = 0; k < p.length; k += 4) {
    const r = p[k], v = p[k + 1], b = p[k + 2];
    const eau = r + v + b < 6 ? 1 : clamp((mer[k + 1] / 255 - .12) / .3, 0, 1) * clamp((62 - Math.max(r, v)) / 26, 0, 1);
    p[k] = t[0][r] * (1 - eau) + MER[0] * eau; p[k + 1] = t[1][v] * (1 - eau) + MER[1] * eau; p[k + 2] = t[2][b] * (1 - eau) + MER[2] * eau; p[k + 3] = 255;
  }
  return p;
}
async function monde(cle) {
  const [i, j] = lieu(cle), z = [i * PL - 180, (j + 1) * PH - 90, PL, PH, 512, 512];
  const [p, mer, t] = await Promise.all([morceau((x, y) => `${GIBS}BlueMarble_NextGeneration/default/500m/7/${y}/${x}.jpeg`, 2.25, ...z), carte('terre_annexe').then((m) => dansCarte(m, ...z)), courbe()]);
  return enBlob(teinter(p, mer, t), 512, 512);
}

// Pentes vers l'est et vers le nord, et altitude, à partir de z, large de l + 2 et haut de h + 2 : un point de marge de chaque côté.
export function coder(z, l, h, lat, dl, dh, k, altitude) {
  const d = new Uint8ClampedArray(l * h * 4), L = l + 2, pente = (s) => 127.5 + 127.5 * Math.tanh(-Math.sign(s) * Math.abs(s) ** .75 * k);
  for (let y = 0; y < h; y++) {
    const large = dl * Math.max(Math.cos(lat(y) * Math.PI / 180), .05);
    for (let x = 0; x < l; x++) {
      const m = (y + 1) * L + x + 1, n = (y * l + x) * 4;
      d[n] = pente((z[m + 1] - z[m - 1]) / 2 / large); d[n + 1] = pente((z[m - L] - z[m + L]) / 2 / dh); d[n + 2] = altitude(z[m]); d[n + 3] = 255;
    }
  }
  return d;
}
const altitudes = (x, y) => garder(`altitudes ${x} ${y}`, async () => {
  const image = await tuile(`${RELIEF}${x}/${y}.png`), z = new Float32Array(65536);
  if (!image) return z;
  const [, c] = toile(256, 256); c.drawImage(image, 0, 0);
  const d = points(c).data;
  for (let k = 0; k < 65536; k++) z[k] = Math.max(0, d[k * 4] * 256 + d[k * 4 + 1] + d[k * 4 + 2] / 256 - 32768);
  return z;
});
async function pentes(cle) {
  const [i, j] = lieu(cle), n = 128, nord = (j + 1) * PH - 90, lat = (y) => nord - (y + .5) / n * PH;
  const ligne = (y) => (1 - Math.asinh(Math.tan(clamp(lat(y), -85, 85) * Math.PI / 180)) / Math.PI) / 2 * 16384 - .5; // projection Mercator
  const x0 = i * n - 1, ty0 = Math.floor(ligne(-1) / 256), ty1 = Math.floor((ligne(n) + 1) / 256), tx = [...new Set([x0, x0 + n + 1].map((x) => Math.floor(x / 256)))];
  const t = new Map();
  await Promise.all(tx.flatMap((x) => Array.from({ length: ty1 - ty0 + 1 }, async (_, k) => t.set(`${x} ${ty0 + k}`, await altitudes((x + 64) % 64, clamp(ty0 + k, 0, 63))))));
  const en = (x, y) => t.get(`${Math.floor(x / 256)} ${Math.floor(y / 256)}`)[(y & 255) * 256 + (x & 255)];
  const z = new Float32Array((n + 2) ** 2);
  for (let y = 0; y < n + 2; y++) { const r = ligne(y - 1), a = Math.floor(r), f = r - a; for (let x = 0; x < n + 2; x++) z[y * (n + 2) + x] = en(x0 + x, a) * (1 - f) + en(x0 + x, a + 1) * f; }
  return enBlob(coder(z, n, n, lat, PL / n * 111320, PH / n * 111320, 3.2, (h) => 255 * Math.sqrt(h / 8848)), n, n, 'image/png'); // sans perte : une compression mêlerait pentes et altitude
}

// Moyenne glissante sur 2r + 1 points, dans les deux sens.
function flou(m, n, r) {
  for (const [pas, saut] of [[1, n], [n, 1]]) {
    const s = m.slice();
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { let t = 0; for (let k = -r; k <= r; k++) t += s[a * saut + clamp(b + k, 0, n - 1) * pas]; m[a * saut + b * pas] = t / (2 * r + 1); }
  }
  return m;
}
async function landsat(cle) {
  const [i, j] = lieu(cle), n = 320, [p, fond] = await Promise.all([
    morceau((x, y) => `${GIBS}Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-12-01/31.25m/9/${y}/${x}.jpeg`, .5625, i * FL - 180, (j + 1) * FH - 90, FL, FH, n, n),
    servir(`monde/${i >> 3}_${j >> 3}`).then((b) => createImageBitmap(b, BRUT)).then((m) => extrait(m, (i & 7) * 64, (7 - (j & 7)) * 64, 64, 64, n, n))]);
  // Landsat a des trous (mer, nuages) : la photo mondiale les comble, avec un bord fondu.
  let trous = Float32Array.from({ length: n * n }, (_, k) => (p[k * 4] + p[k * 4 + 1] + p[k * 4 + 2] < 12 ? 1 : 0));
  if (trous.every((x) => x)) return new Blob([]);
  trous = flou(flou(trous, n, 2).map((x) => Math.min(1, x * 6)), n, 3);
  for (let k = 0; k < n * n; k++) for (let c = 0; c < 3; c++) p[k * 4 + c] = p[k * 4 + c] * [1.009, .998, 1][c] * (1 - trous[k]) + fond[k * 4 + c] * trous[k];
  return enBlob(p, n, n);
}

// --- Lune, Mars, Mercure ---
/* Les teintes restent celles de la carte générale. La mosaïque n'apporte que son détail : son rapport à elle-même, vue aussi floue que la
   carte générale (niveau 3, 4 096 points de tour). Rien ne se voit donc au passage d'une case à l'autre, ni de la carte à la case. */
export function detailler(p, base, fond, force) {
  for (let k = 0; k < p.length; k += 4) {
    const gris = (d) => d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11, r = clamp((gris(p) + 10) / (gris(base) + 10), .2, 4) ** force;
    for (let c = 0; c < 3; c++) p[k + c] = fond[k + c] * r;
    p[k + 3] = 255;
  }
  return p;
}
async function astre(cle) {
  const [id, niveau] = cle.split('/'), z = +niveau, [i, j] = lieu(cle), pas = 360 / 2 ** z, ouest = i * pas - 180, nord = (j + 1) * pas - 90;
  const url = (n, y, x) => `${TREK}${MOSAIQUES[id]}${FIN_TREK}${n}/${y}/${x}.jpg`, haut = 2 ** z - 2 * (j + 1);
  const X = Math.floor((ouest + 180) / 22.5), Y = Math.floor((90 - nord) / 22.5), k = 256 / 22.5;
  const [large, general, ...images] = await Promise.all([tuile(url(3, Y, X)), carte(id), ...[0, 1, 2, 3].map((n) => tuile(url(z, haut + (n >> 1), i * 2 + (n & 1))))]);
  if (!large || images.some((x) => !x)) return new Blob([]);
  const [, c] = toile(512, 512);
  images.forEach((image, n) => c.drawImage(image, (n & 1) * 256, (n >> 1) * 256));
  return enBlob(detailler(points(c).data, extrait(large, (ouest + 180 - X * 22.5) * k, (90 - nord - Y * 22.5) * k, pas * k, pas * k, 512, 512), dansCarte(general, ouest, nord, pas, pas, 512, 512), FORCES[id]), 512, 512);
}

// --- Missions ---
const missions = () => garder('missions', () => fetch(site('textures/missions.json')).then((r) => r.json()));
/* Quatre vues d'un site, 1024 points chacune. Là aussi la teinte est celle de la carte générale : la vue n'apporte que son détail, rapporté
   à sa clarté moyenne ; un contraste trop faible (Soleil haut) est relevé. Là où l'orbiteur n'a rien photographié, la carte reste. */
const moins = (v) => (v > 170 ? 170 + 80 * (1 - Math.exp((170 - v) / 80)) : v); // les grands clairs gardent leur modelé
async function vues(cle) {
  const id = cle.split('/')[1].split('_')[0], s = (await missions()).sites.find((x) => x.id === id), T = 1024, [c, x] = toile(T * 2, T * 2);
  if (!s?.image) return new Blob([]);
  const monde = s.astre === 'lune' ? 'Moon' : 'Mars', general = await carte(s.astre), gris = (d, k) => d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11;
  const l = await Promise.all(s.vues.map(async ([lat, lon, demi, autre = 0]) => { // autre : 1, seconde source du site
    const [couche, zmax] = s.image.slice(autre * 2);
    const z = Math.min(zmax, Math.ceil(Math.log2(T / (2 * demi) * 180 / 256) - .35)), large = demi / Math.cos(lat * Math.PI / 180), cadre = [lon - large, lat + demi, 2 * large, 2 * demi, T, T];
    return { p: await morceau((i, j) => `${TREK}${monde}/EQ/${couche}${FIN_TREK}${z}/${j}/${i}.png`, 180 / 2 ** z, ...cadre, 256, false), fond: dansCarte(general, ...cadre) };
  }));
  let n = 0, somme = 0, carre = 0;
  for (const { p } of l) for (let k = 0; k < p.length; k += 28) { const g = gris(p, k); if (p[k + 3] > 250) { n++; somme += g; carre += g * g; } }
  if (!n) return new Blob([]);
  const moyenne = somme / n, force = clamp(.2 / (Math.sqrt(Math.max(0, carre / n - moyenne ** 2)) / moyenne + .01), .7, 2.2);
  l.forEach(({ p, fond }, i) => {
    for (let k = 0; k < p.length; k += 4) {
      const g = gris(p, k), w = clamp((p[k + 3] - 128) / 120, 0, 1), r = clamp((g + 4) / (moyenne + 4), .15, 4) ** force * w + 1 - w;
      for (let m = 0; m < 3; m++) p[k + m] = moins(fond[k + m] * r);
      p[k + 3] = 255;
    }
    x.putImageData(new ImageData(p, T, T), (i & 1) * T, (1 - (i >> 1)) * T);
  });
  return c.convertToBlob({ type: 'image/webp', quality: .82 });
}
// Photojournal du JPL, ouvert aux autres sites ; les photos d'Apollo sont sur un service qui ne l'est pas : MainActivity.kt et Programme.cs les relaient.
export const adressePhoto = ({ id, v }) => {
  if (!id.startsWith('PIA') || v) return `https://images-assets.nasa.gov/image/${id}/${id}~${v ?? 'large'}.jpg`;
  const n = id.toLowerCase();
  return `https://assets.science.nasa.gov/dynamicimage/assets/science/psd/photojournal/pia/${n.slice(0, 5)}/${n}/${id}.jpg?w=1280`;
};
async function photo(cle) {
  const id = cle.split('/')[1], p = (await missions()).sites.flatMap((s) => s.photos).find((x) => x.id === id), b = p && await prendre(adressePhoto(p));
  if (!b) throw new Error('photo absente');
  return b;
}

// Tout le relief de la Lune : un fichier de 33 Mo, lu une seule fois. 5760 x 2880 altitudes en demi-mètres, décalées de 10 km.
export function lireLola(tampon, L, H) {
  const l = 5760, h = 2880, s = new Uint16Array(tampon.slice(8, 8 + l * h * 2)), z = new Float32Array((L + 2) * (H + 2));
  if (s.length !== l * h) throw new Error('altitudes incomplètes');
  for (let y = -1; y <= H; y++) {
    const v = clamp((y + .5) * h / H - .5, 0, h - 1.001), a = Math.floor(v), f = v - a;
    for (let x = -1; x <= L; x++) {
      const u = (x + .5) * l / L - .5 + l, b = Math.floor(u), g = u - b, m = b % l, n = (b + 1) % l;
      z[(y + 1) * (L + 2) + x + 1] = ((s[a * l + m] * (1 - g) + s[a * l + n] * g) * (1 - f) + (s[(a + 1) * l + m] * (1 - g) + s[(a + 1) * l + n] * g) * f) / 2 - 10000;
    }
  }
  return z;
}
async function reliefLune(cle) {
  const b = await prendre(LOLA, 900000); // les deux images sortent du même fichier
  if (!b) throw new Error('altitudes de la Lune absentes');
  const L = 4096, H = 2048, z = lireLola(await b.arrayBuffer(), L, H), code = (a) => clamp((a - BAS) / (HAUT - BAS) * 255, 0, 255), pas = Math.PI * 2 * 1737400 / L;
  const relief = await enBlob(coder(z, L, H, (y) => 90 - (y + .5) / H * 180, pas, pas, 5, code), L, H, 'image/png');
  // Le plus haut des environs, pour que le vaisseau passe au-dessus.
  const l = 512, h = 256, n = L / l, g = new Uint8ClampedArray(l * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    let m = BAS;
    for (let v = Math.max(0, (y - 1) * n); v < Math.min(H, (y + 2) * n); v++) for (let u = (x - 1) * n; u < (x + 2) * n; u++) m = Math.max(m, z[(v + 1) * (L + 2) + (u + L) % L + 1]);
    g.fill(Math.ceil(code(m)), (y * l + x) * 4, (y * l + x) * 4 + 3); g[(y * l + x) * 4 + 3] = 255;
  }
  const hauteur = await enBlob(g, l, h, 'image/png');
  await ranger('lune_relief', relief); await ranger('lune_hauteur', hauteur);
  return cle === 'lune_relief' ? relief : hauteur;
}

// --- Service ---
const ATELIERS = { fin: (c) => { const [i, j] = lieu(c); return assembler(i, j, undefined, 11); }, monde, pentes, landsat, lune: astre, mars: astre, mercure: astre, site: vues, photo };
export const fabriquer = (cle) => (cle.startsWith('lune_') ? garder('LOLA', () => reliefLune('lune_relief').then(() => null)).then(() => relire(cle)) : ATELIERS[cle.split('/')[0]](cle));
async function relire(cle) { const r = await (await caches.open(PLACE)).match(adresse(cle)); return r?.blob(); }
async function ranger(cle, b) {
  await (await caches.open(PLACE)).put(adresse(cle), new Response(b));
  globalThis.postMessage?.({ rangee: cle, poids: b.size });
}
const enCours = new Map();
export function servir(cle) {
  let p = enCours.get(cle);
  if (!p) {
    p = (async () => {
      const deja = await relire(cle);
      if (deja) return deja;
      const b = await fabriquer(cle);
      if (!cle.startsWith('lune_')) await ranger(cle, b).catch(() => {}); // plus de place : l'image sert quand même
      return b;
    })();
    p.finally(() => enCours.delete(cle)).catch(() => {});
    enCours.set(cle, p);
  }
  return p;
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = ({ data: { n, cle } }) => servir(cle).then((b) => { if (!b) throw new Error('absente'); postMessage({ n, b }); }).catch((e) => postMessage({ n, erreur: `${e.name} ${e.message}` }));
