# Mini-appli de test du moteur natif
Essai à part : ne change pas l'appli en ligne. Moteur C++ (`engine.h`) + Oboe, écran en HTML.
Test du moteur sur ordinateur : `g++ -std=c++17 -O2 -ffast-math -fno-finite-math-only -o /tmp/t tests/test.cpp && /tmp/t`
Fabrication : `CLE=/chemin/cle.jks CLE_MDP=… gradle :app:assembleRelease`
