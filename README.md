# Explorateur spatial

Le Système solaire en 3D, à visiter comme bon vous semble. Gratuit, open source, et sans combinaison à enfiler.

![Le Système solaire vu de loin, au-dessus d’une toile creusée sous chaque astre](captures/ensemble.jpg)

## Ce qu’on y fait

Vous choisissez un astre. Vous tournez autour, vous le survolez, ou vous partez en vol libre. Vous pouvez aussi monter à bord d’un vaisseau et regarder défiler le paysage derrière les vitres du cockpit.

Au menu : le Soleil, les planètes, la Lune, les lunes de Jupiter et de Saturne. Faufilez-vous entre les blocs de glace des anneaux de Saturne, traversez la ceinture d’astéroïdes, puis allez voir plus loin : six galaxies et les Piliers de la création.

Sur Terre, il fait jour d’un côté, et les villes s’allument de l’autre. Les montagnes sortent du sol. Au-dessus de la France, vous descendez jusqu’à 8 km et les noms des communes apparaissent. Oui, vous allez chercher la vôtre.

Sur la Lune et sur Mars, allez voir où les astronautes d’Apollo et les rovers ont traîné leurs semelles et leurs roues. Leurs grands trajets sont dessinés sur de vraies photos prises d’orbite, les drapeaux sont là, et 81 photos des missions vous attendent.

Et prenez du recul : sous chaque astre, une toile se creuse. Ce sont les lignes de gravité.

| | |
|---|---|
| ![La Terre, moitié au soleil, moitié dans la nuit, Jupiter derrière elle](captures/terre.jpg)<br>Le jour, la nuit, et Jupiter qui passe derrière | ![Saturne et ses anneaux](captures/saturne.jpg)<br>Saturne. Les anneaux se traversent |
| ![L’Europe vue depuis le cockpit vitré du vaisseau](captures/cockpit.jpg)<br>La place du pilote est libre | ![Le site d’Apollo 17 sur la Lune](captures/apollo.jpg)<br>Apollo 17 : des gens sont passés par là |
| ![Le centre de la France survolé, avec le nom des communes](captures/france.jpg)<br>On descend, et les communes apparaissent | ![La Voie lactée](captures/galaxie.jpg)<br>La Voie lactée. Vous habitez dedans |

## Où l’essayer

Sur un PC Windows, à la souris, au clavier ou à la manette. Sur Android aussi. Glissez le téléphone dans un casque en carton (type Cardboard) et vous voilà en réalité virtuelle ; une télécommande Bluetooth ou une manette rend service. Avec une tablette, l’un pilote pendant que l’autre regarde dans le casque.

Pour Windows, tout est prêt : [téléchargez le zip](../../releases/latest), extrayez tout, ouvrez `ExplorateurSpatial.exe`. Windows peut vous prévenir que l’application n’est pas signée. Gardez Internet la première fois : les images fines se téléchargent à mesure que vous approchez, puis restent sur l’ordinateur.

Pour Android, il faut pour l’instant construire l’application vous-même.

## Le vrai et l’arrangé

Sont vrais : les tailles relatives des planètes, les cartes de leur surface, les durées de leurs années les unes par rapport aux autres.

Sont arrangés : les distances, très raccourcies, sinon vous y seriez encore. Le Soleil, réduit cinq fois. Les reliefs, exagérés. Les drapeaux, très agrandis. Les galaxies, reconstituées par calcul. Les creux de la gravité, dessinés pour l’œil.

## Sous le capot

Code sous licence MIT ; images et données sous leurs propres licences, dans `CREDITS.md`.

Tout l'explorateur est dans `site/`, sans serveur ni compilation. Il s'ouvre de trois façons :

- **application Android** (`android/`), la bonne avec une télécommande : elle garde pour elle « retour », volume et lecture ;
- **application Windows** (`pc/`), seule, à la souris, au clavier ou à la manette ;
- **page web** installable (PWA), partout ailleurs, iPhone compris ; Chrome et Android y gardent leurs touches.

### Application Android

    powershell -File outils\construire.ps1 -Installer

L'APK va dans `~/.builds/ExplorateurSpatial/`. Sans `-Installer`, il est seulement construit. Le téléphone doit être branché
en USB ou connecté en débogage sans fil ; avec plusieurs appareils, ajouter `-Serie <numéro>`. L'application embarque
des cartes moyennes et va chercher la haute définition à la demande (NASA, USGS, IGN, Terrain Tiles), voir plus bas. La position approximative, facultative, sert à la balise « Vous
êtes ici » ; elle n'est pas enregistrée, mais y aller fait demander en ligne les photos de la région. « Ma position » amène aussi le casque relié au-dessus de ce lieu, par la liaison chiffrée.

### Application Windows

    powershell -File outils\construire-pc.ps1
    powershell -File outils\zip-pc.ps1      # zip à transmettre, posé sur le bureau

Raccourci « Explorateur spatial » sur le bureau ; l'application va dans `~/.builds/ExplorateurSpatial/pc/`. Elle marche seule, sans
casque ni tablette, et sans Internet pour ce qui est déjà sur l'ordinateur.

| | Souris |
|---|---|
| Aller vers un astre, toucher les écrans du cockpit | clic |
| Autour d'un astre | glisser : tourner ; molette : distance |
| En vol libre | glisser : tourner (on avance vers le centre de l'écran) ; molette : accélérer, ralentir |
| À bord | clic droit maintenu : diriger ; clic gauche maintenu : regarder ; molette : accélérer, ralentir |
| Au clavier | flèches : tourner, incliner ; Z / S : avancer, reculer ; A / E : monter, descendre près d'un astre ; Q / D : glisser de côté ; W / X : augmenter, réduire la vitesse ; Maj tenue : booster |
| Regarder droit devant | clic du milieu |
| Plein écran | F11, ou le bouton ; Échap pour en sortir |

Le clavier et la manette suivent le tableau « Commandes ». En cas de souci : `%LOCALAPPDATA%\ExplorateurSpatial\journal.txt`.

### Haute définition à la demande

**Missions sur la Lune et Mars** : « Aller à… » propose quinze sites (Apollo 11 à 17, rovers et sondes de Mars). On y voit les trajets, les
drapeaux et la photo d'orbite. Une icône d'appareil photo ouvre la galerie : la toucher, ou la fixer en casque. Descente jusqu'à 2 km sur
la Lune et 4 km sur Mars, autour des sites seulement. Drapeaux et traits sont agrandis ; le trajet d'Apollo 17 est approché.

En s'approchant, l'application télécharge les photos et altitudes fines de ce que l'on survole, les met en forme et les garde sur
l'appareil : Lune (jusqu'à 83 m par point, et son vrai relief), Mars, Mercure, toute la Terre (500 m, puis 122 m par point) et la France
(55 m). Dans ⚙ → onglet « Téléchargements » : télécharger ou non en volant (par défaut, jamais par le réseau mobile), préparer un ensemble
pour le hors-ligne, voir la place occupée, tout effacer. Sans réseau, on voit les cartes moyennes.

### Page web : essayer

Sur ce PC : `python outils/servir.py`, puis http://127.0.0.1:8123.

Sur un téléphone Android branché en USB (débogage USB activé), le même serveur se relaie sans rien publier. Le gyroscope
exige une adresse sûre : `localhost` en est une, une adresse IP du réseau local non.

    & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:8123 tcp:8123

Ouvrir ensuite http://localhost:8123 dans Chrome sur le téléphone. Pour un usage courant, publier `site/` en HTTPS.

### Commandes

| | Écran | Casque | VR-PARK, dans l'application | Manette | Clavier |
|---|---|---|---|---|---|
| Aller vers un astre | le toucher | le fixer 2 s | le fixer puis A ou gâchette basse | fixer puis A | N / P |
| Tourner autour, dans les quatre sens | glisser | — | joystick | stick gauche | flèches |
| S'approcher | pincer, + | bouton du support (bref ou maintenu) | gâchette haute, B ou C | stick droit, gâchette droite | Z |
| S'éloigner | pincer, − | menu | gâchette basse, A ou D | stick droit, gâchette gauche | S |
| En survol : avancer, virer | glisser pour regarder | bouton maintenu | joystick | stick gauche | Z Q S D ; flèches |
| Survoler | bouton | menu | menu | X | espace |
| Choisir l'altitude (20 à 10 000 km, 50 000 pour les géantes) | liste « Altitude… » | menu | menu ou écrans du cockpit | menu | — |
| Vol libre | bouton | menu | menu | B | L |
| Galaxies / Système solaire | bouton | menu | menu | Y | G |
| France / Ma position / Plein jour | boutons à gauche | menu | menu ou écrans du cockpit | menu | F / H / J |
| Astre précédent, suivant | ◀ ▶ | menu | menu | LB / RB | P / N |
| Vue d'ensemble, anneaux de Saturne, piliers | liste « Aller à… » | menu | menu ou écrans du cockpit | menu | — |
| Vitesse de vol | curseur, ou ⚙ | menu | menu ou écrans du cockpit | menu | — |
| Vitesse des orbites | bouton « Orbites », ou ⚙ | menu | menu ou écrans du cockpit | menu | — |
| Quitter le casque | — | menu | menu, ou « retour » du téléphone | Select | — |

### Vol libre (à bord ou non)

- Joystick, ou doigt sur la moitié gauche de l'écran : diriger. Boutons du haut et du bas, ou + et − : accélérer, ralentir
  jusqu'à l'arrêt. Pour reculer, à l'arrêt : appuyer de nouveau en bas, et tenir.
- Volume + et − de la télécommande (C et D), ou stick droit d'une manette : accélérer, ralentir, même près d'un astre.
- En vol libre, une planète ou une lune toute proche prend le vaisseau en orbite ; L, ou « Vol libre », pour repartir.
- Altitude « 500 000 km » autour de la Terre : la Terre et la Lune ensemble.
- Clavier (touches rappelées en bas de la tablette) : flèches pour tourner et incliner, Z / S avancer et reculer, A / E monter et descendre,
  Q / D glisser de côté, W / X régler la vitesse de ces déplacements (le curseur « Vitesse »), Maj tenue pour le booster (quatre fois plus vite), page bas ou T pour suivre un
  astre proche, L pour entrer et sortir. Tout se change dans ⚙ → onglet « Clavier », sauf les flèches.
- Près d'une planète ou d'une lune, tenir le bouton du haut (ou +) la fait suivre à hauteur constante ; le joystick vers le haut ou le
  bas change la hauteur, sur les côtés il vire. Lâcher : on file droit et on lui échappe.
- « Orbite » ramène autour de l'astre le plus proche. Anneaux, ceinture et piliers se visitent aussi en vol libre.

### À bord du vaisseau (bouton « Cockpit », touche C)

| | VR-PARK | Manette | Écran | Clavier |
|---|---|---|---|---|
| Orienter le vaisseau | joystick | stick gauche | glisser depuis la moitié gauche | flèches |
| Accélérer, ralentir ; à l'arrêt, tenir pour reculer | gâchette haute, basse | gâchettes | + et − | Z / S ; W / X : vitesse |
| Regarder autour de soi | la tête, en casque | la tête, en casque | glisser depuis la moitié droite | — |
| Choisir une destination | la fixer sur les écrans de gauche, puis A, B ou une gâchette | la fixer, puis A | la toucher sur les écrans de gauche | N / P |
| Rejoindre un astre visible | le fixer, puis appui bref en bas | fixer puis A | le toucher | — |

Un astre visé reste retenu une seconde et demie après avoir quitté le viseur. La poussée reste où on la laisse ; la vitesse baisse d'elle-même près des astres. Avec le seul bouton du support, maintenu, le
vaisseau se tourne vers le regard et avance. L'avant est une bulle vitrée jusqu'aux pieds ; les consoles sont sur les côtés. À bord, le casque
n'a pas de menu : les écrans de gauche portent toutes les commandes, « Sortir » et « Quitter VR » compris. « Pilote auto » rend la
main à l'orbite, « Piloter » la reprend. Un réglage inverse le joystick, comme en avion.

Dans Chrome, A valide ou approche et B recule d'un cran, car « retour » y agit aussi sur la page.

Dans l'application, la télécommande agit aussi hors du casque, avec les mêmes boutons ; le choix de l'astre et le menu s'y font
au doigt. Le curseur n'apparaît jamais.

En casque, le menu apparaît quand on baisse les yeux ; A valide le bouton visé.

La télécommande s'appaire dans les réglages Bluetooth du téléphone. Réglages ⚙ → onglet « Télécommande » : il montre ce que la
page reçoit, permet d'attribuer chaque bouton et de redresser le joystick. Dans l'application, C et D (volume) approchent
et éloignent ; dans Chrome, elles changent aussi le volume.

### Piloter le casque depuis une tablette Android

1. Installer la même version de l'application sur les deux appareils et les mettre sur le même Wi-Fi. Sans Wi-Fi :
   activer le partage de connexion du téléphone (bouton dans ⚙) et y connecter la tablette ; la liaison n'utilise pas de données mobiles.
2. Tablette : ⚙ → onglet « Casque » → « Tablette qui pilote ». Un code de 6 chiffres s'affiche.
3. Téléphone : ⚙ → onglet « Casque » → « Casque qui suit », saisir ce code (une seule fois), puis « Casque VR ».
4. Appairer la télécommande avec la tablette, dans les réglages Bluetooth.

La tablette garde tous ses boutons, et le doigt y oriente le regard. Le casque suit le même vol et regarde librement ; le bouton du
support y remet la vue droit devant. Si la liaison se coupe, le casque reprend la main après 4 secondes.

### Terre

- Photos : environ 610 m par point dans le monde entier, 136 m autour de 117 grandes villes, 54 m en France.
- Relief en vraie géométrie partout, exagéré près de 5 fois de près et 8 fois de loin ; « Hauteur des montagnes » (⚙) va de 0 à 200 %.
- On descend partout à 20 km au-dessus du relief. Sur les autres astres, jamais à moins de 80 km.
- Pays, villes et fleuves de France sont nommés, de plus en plus finement en descendant.
- Près du sol, la Terre cesse de tourner et les nuages s'effacent. Leur densité se règle dans ⚙, comme le plein jour permanent.
- Sans plein jour, « France » et « Ma position » l'activent d'eux-mêmes s'il fait nuit à l'arrivée.

### Fidélité

- Fidèle : tailles relatives des planètes, inclinaisons, cartes de surface (NASA), anneaux.
- Orbites : durées d'année réelles entre planètes, accélérées ensemble ; cercles au lieu d'ellipses ; Lune ralentie.
- Inventé : astéroïdes (forme, nombre, densité ; Cérès emprunte la carte de Mercure), grains des anneaux, piliers de la création.
- Adapté : distances comprimées, Soleil réduit 5 fois, rotations accélérées, atmosphères épaissies 2 à 3 fois.
- Imagé : les lignes de gravité (creux et largeurs choisis pour l'œil ; la profondeur dit la force de la gravité, pas une direction de l'espace). ⚙ → Affichage pour les masquer.
- Exagéré : relief de la Terre et de Mars, tiré de vraies altitudes ; grandes villes photographiées vers 2000.
- Suggéré : relief de la Lune et de Mercure, tiré de la luminosité des cartes et non d'une altimétrie.
- Imaginé en survol, sous la définition des cartes : grain du sol, dentelure des côtes, petits cratères de la Lune et de Mercure.
- Embelli : Jupiter et Saturne (contraste, filaments fins, vents accélérés).
- Simplifié : onze lunes de Jupiter et de Saturne, dessinées, grossies et rapprochées ; ordre et rythmes relatifs respectés.
- Reconstitué par calcul : les galaxies (forme, bras, bulbe, poussières), qui ne sont pas des photos.

### Entretien

- `node outils/verifier.mjs` : syntaxe des scripts et des shaders, sans navigateur.
- `python outils/telecharger_france.py` (155 Mo, reprise possible) puis `python outils/preparer_france.py` : refont `site/textures/france/`.
- `python outils/telecharger_monde.py` (340 Mo) puis `python outils/preparer_monde.py` : refont `site/textures/monde/` et `terre_relief`.
- `python outils/preparer_mars.py` : relief de Mars (source de 33 Mo, adresse en tête du script).
- `python outils/preparer_geantes.py` : Jupiter et Saturne.
- `python outils/preparer_textures.py` : refabrique les autres cartes de `site/textures/` depuis `~/.builds/ExplorateurSpatial/sources`.
- Changer `VERSION` dans `site/sw.js` quand une texture ou Three.js change.

Crédits : Solar System Scope (CC BY 4.0), NASA (Blue Marble Next Generation, GIBS), NASA / USGS (Landsat WELD), IGN BD ORTHO par la Géoplateforme (Licence Ouverte), Terrain Tiles (Mapzen, USGS, NOAA), Natural Earth (domaine public), altitudes de Mars MOLA (NASA / PDS Geosciences), Three.js 0.187.0 (MIT, `site/vendor/LICENCE-three.txt`).
