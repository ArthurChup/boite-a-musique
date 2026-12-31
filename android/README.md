# Ruthichord, appli Android
Écran en HTML (`ecran/index.html`, fourni par le fil Interfaces) + moteur son natif en C++ (`app/src/main/cpp`, Oboe).
`natif.js` est ajouté à l'écran par `outils/page.sh` : il remplace les fonctions audio du navigateur par des ordres au moteur (format : `protocole.h`).

- Nouvelle interface : copier la page dans `ecran/index.html`, puis `outils/page.sh ecran/index.html app/src/main/assets/index.html`, augmenter `versionCode`/`versionName` et le numéro dans `page.sh`.
- Percussions : `node outils/percussions.cjs $PWD/../avancee.html $PWD/app/src/main/assets/banque.bin`
- Fabrication : `ANDROID_HOME=… CLE=…/ruthichord.jks CLE_MDP=… gradle -Pndk=27.3.13750724 :app:assembleRelease` (la clé n'est jamais dans ce dépôt)
- Tests sur ordinateur : `g++ -std=c++17 -O3 -ffast-math -fno-finite-math-only -o /tmp/rendu tests/rendu.cpp` (idem `micro.cpp`), puis `tests/compare.cjs` (chaque son contre la version web) et `tests/scenario.cjs` (rythme, boucle, micro, effets).

## Boucles : fonctions pour l'écran

Définies dans `natif.js` : `loopLayers()`, `loopMute(i)`, `loopSolo(i)`, `loopVol(i,v)`, `loopRemove(i)`, `loopSetBars(n)`, `loopCount(on)`, `await loopSave(nom)`, `loopList()`, `loopLoad(id)`, `loopRename(id,nom)`, `loopDelete(id)`.
La logique est dans `ecran/boucle.js`, commune à la page web et à l'appli (l'appli lui fournit son moteur dans `natif.js`). Une superposition = une seule couche, quel que soit le nombre de tours ; chaque couche tient son propre accord et garde le son choisi au moment où on l'a joué. Couleurs des trois modes : `ecran/couleurs.css`. Essai commun : `node tests/superposer.cjs page.html [appli]`.
Les boucles gardées sont dans le dossier privé de l'appli (`files/boucles/`) : un `.json` et un `.voix` par couche chantée. Désinstaller l'appli les efface.
Essais : `node tests/boucles.cjs <index.html>` et `tests/voix.cpp`.

## Mode Moog

`assets/moog.js` : écran, pads 1 à 4 (section), potards (1 à 6 selon la section, 7 ouverture, 8 volume), sons gardés (localStorage `ruthichord-moog`). Le son est dans `cpp/synth.h`.
Sons du moteur : 0 = en cours de réglage, 1 à 40 = gardés, 41 à 95 = copies figées pour les boucles. Essais : `tests/synth.cpp`, `tests/moog.cjs`.

## Sons enregistrés
`outils/sons.py <banque> app/src/main/assets/sons` fabrique un `.son` par instrument (notes en FLAC, points de boucle) et la liste `sons.js`. Ce dossier n'est PAS dans le dépôt, car certains sons ne peuvent pas être publiés : l'APK du dépôt est donc la version 47, sans ces sons. Sans le dossier, l'appli marche avec ses sons d'origine.
Le moteur (`cpp/sons.h`) décode en mémoire, sur un fil à part, les sons utilisés récemment (320 Mo au plus) ; une note demandée trop tôt attend la fin du chargement. Lecture FLAC : dr_flac (domaine public).
`outils/voix.py <banque> <sortie>` prépare avant cela les voix et chœurs tenus : hauteur, niveau et timbre stabilisés après l'attaque, tenue de 6 s sans motif court ; passer `<sortie>` en troisième argument de `sons.py`.
Les basses (décalées de deux octaves) n'ont pas de réverbération, jouent une note à la fois et s'arrêtent quand on lâche la touche.
Essais : `tests/sons.cjs` (niveau, justesse, tenue de chaque son) et `tests/charge.cpp` (chargements pendant le jeu).

## Liaison avec le clavier (version 50)

`MainActivity` garde une référence sur chaque port de réception (`depuisClavier`) : un port non référencé peut être fermé par le ramasse-miettes d'Android, et le clavier devient muet. En plus, `natif.js` interroge le MPK après 8 s de silence ; s'il ne répond pas, la liaison est fermée puis rouverte (`midiRouvre`). Toucher « MIDI : … » affiche le nombre de messages reçus et de reprises.

## Pads du MPK Mini MK2
Au branchement et à l'ouverture, l'appli relit le programme en mémoire temporaire du clavier et n'y change que les pads (canal 10, notes 36 à 51), pour les distinguer des touches. Les quatre programmes enregistrés dans le clavier ne sont pas modifiés. Voir `natif.js`, essai : `tests/mpk.cjs`.

## Rythmes et filtres de la voix (version 51)

`outils/batterie.py <banque> <ancienne banque.bin> <sortie>` fabrique `banque.bin` : 8 kits de vrais sons (CC0 ou domaine public). Le tableau `RYT` de `natif.js` donne pour chaque rythme le kit, la basse et les sons d'accords, d'arpège et de mélodie : c'est la ligne à changer pour ajuster un rythme. Les sons changent quand on choisit un rythme, pas quand on recharge une boucle ou un préréglage. Les rythmes ne jouent plus d'accords ; la basse suit l'accord tenu.
`cpp/voixfx.h` : filtres de la voix enregistrée (Ouverture, Téléphone, Robot, Écho) et limiteur final à anticipation (2 ms).
Essais : `tests/rythme-sons.cjs <index.html>`, `tests/voixfx.cpp`.
