package app.ruthichord.essai;
final class Moteur {
    static { System.loadLibrary("ruthi"); }
    static native String demarrer(int sortie, boolean partage);
    static native void arreter();
    static native void cmd(int type, int a, float v);
    static native void razCoupures();
    static native String boucle(int action, int entree);
    static native String etat();
}
