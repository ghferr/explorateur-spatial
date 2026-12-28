// Contrôle de syntaxe, sans navigateur : `node --check` sur les scripts, `glslc` (NDK Android) sur les shaders.
// Usage : node outils/verifier.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const js = join(racine, 'site', 'js');
let fautes = 0;

for (const f of [...readdirSync(js).map((n) => join(js, n)), join(racine, 'site', 'sw.js')]) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status) { fautes++; console.log(r.stderr); }
}

// Charge les modules sans les exécuter dans une page : révèle un import ou un export manquant.
for (const n of readdirSync(js).filter((n) => n !== 'app.js')) {
  try { await import(pathToFileURL(join(js, n))); } catch (e) { fautes++; console.log(n, e.message); }
}

// Les téléchargements survivent aux changements de version : mêmes noms, jamais effacés par une mise à jour.
const lu = (...c) => readFileSync(join(racine, ...c), 'utf8');
for (const [ou, texte, attendu] of [
  ['fabrique.js', lu('site', 'js', 'fabrique.js'), "PLACE = 'haute-definition'"], ['ign.js', lu('site', 'js', 'ign.js'), "PLACE = 'photos-ign'"],
  ['sw.js', lu('site', 'sw.js'), "n !== 'photos-ign' && n !== 'haute-definition'"], ['Programme.cs', lu('pc', 'Programme.cs'), 'ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache)'],
]) if (!texte.includes(attendu)) { fautes++; console.log(`${ou} : les téléchargements ne seraient plus conservés (${attendu})`); }
// Un élément cherché par le programme et absent de la page l'arrêterait au démarrage.
const pageHtml = lu('site', 'index.html');
for (const [, id] of (lu('site', 'js', 'app.js') + lu('site', 'js', 'galerie.js')).matchAll(/\$\('([\w-]+)'\)/g)) if (!pageHtml.includes(`id="${id}"`)) { fautes++; console.log(`app.js cherche #${id}, absent de index.html`); }

const ndk = join(homedir(), 'AppData/Local/Android/Sdk/ndk');
const glslc = existsSync(ndk) && readdirSync(ndk).map((v) => join(ndk, v, 'shader-tools/windows-x86_64/glslc.exe')).find(existsSync);
if (!glslc) { console.log('glslc introuvable : shaders NON contrôlés'); fautes++; }
else {
  const shaders = await import(pathToFileURL(join(js, 'glsl.js')));
  const tmp = mkdtempSync(join(tmpdir(), 'glsl-'));
  // Ce que Three.js ajoute en tête d'un ShaderMaterial en GLSL3.
  const tete = '#version 320 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\n';
  const sommet = tete + '#define attribute in\nuniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix; uniform mat3 normalMatrix; uniform vec3 cameraPosition;\nattribute vec3 position; attribute vec3 normal; attribute vec2 uv;\n#line 1\n';
  const fragment = tete + 'uniform mat4 viewMatrix; uniform vec3 cameraPosition;\n';
  for (const [nom, code] of Object.entries(shaders)) {
    if (typeof code !== 'string') continue;
    const v = nom.endsWith('_V');
    for (const def of ({ GAZ_F: ['', '#define ANNEAUX\n'], ROCHE_F: ['', '#define CRATERES\n', '#define RELIEF\n', '#define CRATERES\n#define FINES\n', '#define RELIEF\n#define FINES\n', '#define RELIEF\n#define FINES\n#define CRATERES\n', '#define RELIEF\n#define FINES\n#define SITES\n', '#define RELIEF\n#define FINES\n#define CRATERES\n#define SITES\n'], TERRE_V: ['', '#define LOUPES\n'], NUEE_V: ['', '#define DISQUE\n'] })[nom] ?? ['']) {
      const f = join(tmp, nom + (v ? '.vert' : '.frag'));
      writeFileSync(f, (v ? sommet.replace('#line 1\n', def + '#line 1\n') : fragment + def + '#line 1\n') + code);
      try {
        execFileSync(glslc, ['--target-env=opengl', '-fauto-map-locations', '-fauto-bind-uniforms', '-o', join(tmp, 'x.spv'), f], { stdio: 'pipe' });
      } catch (e) { fautes++; console.log(nom, String(e.stderr)); }
    }
  }
  rmSync(tmp, { recursive: true });
  console.log(`${Object.keys(shaders).length} shaders contrôlés`);
}
console.log(fautes ? `${fautes} faute(s)` : 'Syntaxe correcte');
process.exit(fautes ? 1 : 0);
