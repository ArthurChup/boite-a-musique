package app.ruthichord;
final class Moteur {
    static { System.loadLibrary("ruthi"); }
    static native boolean charger(android.content.res.AssetManager a);
    static native String demarrer(int sortie);
    static native void arreter();
    static native void lot(String ordres);
    static native double temps();
    static native String micro(boolean on, int entree);
    static native float clipPrend(int clip, double debut, double duree);
    static native void clipFin(int clip);
    static native boolean wavDebut(String chemin);
    static native boolean wavFin();
    static native String etat();
}
