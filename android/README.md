# Ruthichord, appli Android
Écran en HTML (`ecran/index.html`, fourni par le fil Interfaces) + moteur son natif en C++ (`app/src/main/cpp`, Oboe).
`natif.js` est ajouté à l'écran par `outils/page.sh` : il remplace les fonctions audio du navigateur par des ordres au moteur (format : `protocole.h`).

- Nouvelle interface : copier la page dans `ecran/index.html`, puis `outils/page.sh ecran/index.html app/src/main/assets/index.html`, augmenter `versionCode`/`versionName` et le numéro dans `page.sh`.
- Percussions : `node outils/percussions.cjs $PWD/../avancee.html $PWD/app/src/main/assets/banque.bin`
- Fabrication : `ANDROID_HOME=… CLE=…/ruthichord.jks CLE_MDP=… gradle -Pndk=27.3.13750724 :app:assembleRelease` (la clé n'est jamais dans ce dépôt)
- Tests sur ordinateur : `g++ -std=c++17 -O3 -ffast-math -fno-finite-math-only -o /tmp/rendu tests/rendu.cpp` (idem `micro.cpp`), puis `tests/compare.cjs` (chaque son contre la version web) et `tests/scenario.cjs` (rythme, boucle, micro, effets).
