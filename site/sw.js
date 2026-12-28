// Hors ligne. On n'efface que ses propres anciennes versions : l'adresse publique est partagée avec d'autres sites.
// Textures et moteur : le cache d'abord (ils ne changent qu'avec VERSION). Le reste : le réseau d'abord.
const VERSION = 'v18';
const BASE = ['./', 'style.css', 'manifest.webmanifest', 'icone-192.png', 'textures/anneaux.png', 'textures/france/ensemble.jpg', 'textures/france/relief.jpg', 'textures/france/communes.json', 'textures/france/departements.json', 'textures/france/hauteur.png', 'textures/monde/lieux.json', 'textures/monde/hauteur.png', 'textures/monde/courbe.json', 'textures/mars_hauteur.png', 'textures/missions.json',
  'vendor/three.module.js', 'vendor/three.core.js',
  ...['app', 'bras', 'clavier', 'cockpit', 'donnees', 'fabrique', 'galaxies', 'galerie', 'glsl', 'gravite', 'hd', 'ign', 'interface3d', 'liaison', 'lunes', 'missions', 'navigation', 'nebuleuse', 'orbites', 'planetes', 'proches', 'relief', 'rendu', 'reperes', 'roches', 'soleil', 'son', 'telecommande', 'terre', 'tete', 'textures'].map((n) => `js/${n}.js`),
  ...['terre', 'terre_annexe', 'terre_relief', 'lune', 'mars', 'mars_relief', 'mercure', 'venus', 'jupiter', 'saturne', 'uranus', 'neptune', 'soleil', 'ciel'].map((n) => `textures/2k/${n}.jpg`)];

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((l) => Promise.all(l.filter((n) => /^v\d+$/.test(n) && n !== VERSION && n !== 'photos-ign' && n !== 'haute-definition').map((n) => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const fixe = /\/(textures|vendor)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    if (fixe) { const r = await c.match(e.request); if (r) return r; }
    try {
      const r = await fetch(e.request);
      if (r.status === 200) { const copie = r.clone(); e.waitUntil(c.put(e.request, copie).catch(() => {})); }
      return r;
    } catch (err) {
      const r = await c.match(e.request, { ignoreSearch: true });
      if (r) return r;
      throw err;
    }
  })());
});
