package app.ruthichord;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiInputPort;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.content.ContentValues;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView web;
    private AudioManager audio;
    private MidiManager midi;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> ouverts = new HashMap<>();
    private final Map<Integer, MidiInputPort> versClavier = new HashMap<>(); // pour régler le MPK (fil de l'écran)
    private final Map<Integer, java.util.List<MidiOutputPort>> depuisClavier = new HashMap<>(); // gardés ouverts tant que le clavier est là
    private volatile int midiRecus = 0, midiReprises = 0; private volatile long midiDernier = 0;
    private volatile int entree = 0;
    private volatile boolean micro = false;
    private volatile String fichier = null;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        midi = (MidiManager) getSystemService(Context.MIDI_SERVICE);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true); // réglages et mémoires
        web.setBackgroundColor(0xFFC1121C);
        Moteur.charger(getAssets());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith("file:///android_asset/"); }
        });
        web.addJavascriptInterface(new Pont(), "Natif");
        web.setFitsSystemWindows(true);
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        audio.registerAudioDeviceCallback(new AudioDeviceCallback() {
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] d) { for (AudioDeviceInfo x : d) if (entree != 0 && x.getId() == entree) { entree = 0; js("microPerdu", ""); } }
        }, ui);
        if (midi != null) {
            midi.registerDeviceCallback(new MidiManager.DeviceCallback() {
                @Override public void onDeviceAdded(MidiDeviceInfo i) { ouvrirMidi(i); }
                @Override public void onDeviceRemoved(MidiDeviceInfo i) { fermerMidi(i.getId()); js("midiNom", JSONObject.quote(noms())); }
            }, ui);
            for (MidiDeviceInfo i : midi.getDevices()) ouvrirMidi(i);
        }
    }
    @Override protected void onStart() { super.onStart(); lancer(); }
    @Override protected void onStop() { js("appliEnPause", ""); if (micro) { micro = false; js("microPerdu", ""); } Moteur.arreter(); super.onStop(); }
    @Override public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    @Override protected void onDestroy() {
        for (MidiDevice d : ouverts.values()) try { d.close(); } catch (java.io.IOException ignore) { }
        super.onDestroy();
        System.exit(0); // rien à garder : évite deux copies des écouteurs
    }
    private void lancer() { String e = Moteur.demarrer(0); if (!e.isEmpty()) js("toast", JSONObject.quote("Son indisponible : " + e)); }
    private void js(String f, String args) { ui.post(() -> web.evaluateJavascript("window." + f + "&&" + f + "(" + args + ")", null)); }

    // ---------- MPK ----------
    private void ouvrirMidi(MidiDeviceInfo i) {
        if (i.getOutputPortCount() == 0 || ouverts.containsKey(i.getId())) return;
        midi.openDevice(i, d -> {
            if (d == null) return;
            if (ouverts.containsKey(i.getId())) { try { d.close(); } catch (java.io.IOException e) { } return; } // déjà ouvert entre-temps
            ouverts.put(i.getId(), d); java.util.List<MidiOutputPort> l = new java.util.ArrayList<>(); depuisClavier.put(i.getId(), l);
            for (int p = 0; p < i.getOutputPortCount(); p++) {
                MidiOutputPort port = d.openOutputPort(p);
                if (port != null) { l.add(port); port.connect(new Lecteur(JSONObject.quote(nomMidi(i)))); }
            }
            if (i.getInputPortCount() > 0) { MidiInputPort v = d.openInputPort(0); if (v != null) versClavier.put(i.getId(), v); }
            js("midiNom", JSONObject.quote(noms())); js("midiPret", JSONObject.quote(nomMidi(i)));
        }, ui);
    }
    private void fermerMidi(int id) {
        java.util.List<MidiOutputPort> l = depuisClavier.remove(id); if (l != null) for (MidiOutputPort p : l) try { p.close(); } catch (java.io.IOException e) { }
        MidiInputPort v = versClavier.remove(id); if (v != null) try { v.close(); } catch (java.io.IOException e) { }
        MidiDevice d = ouverts.remove(id); if (d != null) try { d.close(); } catch (java.io.IOException e) { }
    }
    // Le clavier ne répond plus : on referme et on rouvre la liaison, comme si on le rebranchait.
    private void rouvrirMidi() {
        if (midi == null) return; midiReprises++; for (Integer id : new java.util.ArrayList<>(ouverts.keySet())) fermerMidi(id);
        ui.postDelayed(() -> { for (MidiDeviceInfo i : midi.getDevices()) ouvrirMidi(i); }, 300);
    }
    private static String nomMidi(MidiDeviceInfo i) {
        String n = i.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
        return n == null ? "clavier MIDI" : n;
    }
    private String noms() { StringBuilder b = new StringBuilder(); if (midi != null) for (MidiDeviceInfo i : midi.getDevices()) if (i.getOutputPortCount() > 0) b.append(b.length() > 0 ? ", " : "").append(nomMidi(i)); return b.toString(); }
    private final class Lecteur extends MidiReceiver {
        private final String nom; Lecteur(String n) { nom = n; }
        private int st = 0, d1 = -1; private StringBuilder sx = null; // message long (réglages du clavier)
        @Override public void onSend(byte[] m, int off, int n, long ts) {
            midiRecus++; midiDernier = android.os.SystemClock.elapsedRealtime();
            for (int k = off; k < off + n; k++) {
                int x = m[k] & 0xFF;
                if (x >= 0xF8) continue;               // horloge
                if (x == 0xF0) { sx = new StringBuilder("f0"); st = 0; d1 = -1; continue; }
                if (sx != null) { if (x < 0x80 || x == 0xF7) { sx.append(String.format("%02x", x)); if (x == 0xF7) { js("midiLong", JSONObject.quote(sx.toString())); sx = null; } else if (sx.length() > 2000) sx = null; continue; } sx = null; }
                if (x >= 0x80) { st = x < 0xF0 ? x : 0; d1 = -1; continue; }
                if (st == 0) continue;
                int c = st & 0xF0;
                if (c == 0xC0 || c == 0xD0) { recu(st, x, 0); continue; }
                if (d1 < 0) d1 = x; else { recu(st, d1, x); d1 = -1; }
            }
        }
        private void recu(int s, int a, int v) { js("midiRecu", s + "," + a + "," + v + "," + nom); }
    }

    // ---------- Ce que l'écran peut demander ----------
    private final class Pont {
        @JavascriptInterface public void lot(String s) { Moteur.lot(s); }
        @JavascriptInterface public void sons(String l) { Moteur.sons(l); }
        @JavascriptInterface public double temps() { return Moteur.temps(); }
        @JavascriptInterface public String etat() { return Moteur.etat(); }
        @JavascriptInterface public void midiEnvoie(String hexa) {
            byte[] b = new byte[hexa.length() / 2]; for (int k = 0; k < b.length; k++) b[k] = (byte) Integer.parseInt(hexa.substring(2 * k, 2 * k + 2), 16);
            ui.post(() -> { for (MidiInputPort p : versClavier.values()) try { p.send(b, 0, b.length); } catch (java.io.IOException e) { /* clavier débranché */ } });
        }
        @JavascriptInterface public void midiRouvre() { ui.post(MainActivity.this::rouvrirMidi); }
        @JavascriptInterface public String midiEtat() { return midiRecus + "," + (midiDernier == 0 ? -1 : android.os.SystemClock.elapsedRealtime() - midiDernier) + "," + midiReprises + "," + ouverts.size(); }
        @JavascriptInterface public String midiNoms() { return noms(); }
        @JavascriptInterface public float clipPrend(int c, double t, double n, double a, double b) { return Moteur.clipPrend(c, t, n, a, b); }
        @JavascriptInterface public void clipFin(int c) { Moteur.clipFin(c); }
        @JavascriptInterface public String clipOnde(int c, int points) { return Moteur.clipOnde(c, points); }
        // Boucles gardées : un dossier privé de l'appli, « id.json » et une voix par fichier « id-n.voix ».
        private File boucle(String nom) { if (!nom.matches("[a-z0-9]+(-[0-9]+\\.voix|\\.json)")) throw new IllegalArgumentException(nom); File d = new File(getFilesDir(), "boucles"); d.mkdirs(); return new File(d, nom); }
        @JavascriptInterface public boolean voixEcrit(String id, int n, int c) { return Moteur.clipEcrit(c, boucle(id + "-" + n + ".voix").getPath()); }
        @JavascriptInterface public boolean voixLit(String id, int n, int c) { return Moteur.clipLit(c, boucle(id + "-" + n + ".voix").getPath()); }
        // Écrit d'abord à côté puis renomme : une coupure ne laisse jamais une boucle à moitié écrite.
        @JavascriptInterface public boolean boucleEcrit(String id, String json) {
            File f = boucle(id + ".json"), t = new File(f.getPath() + ".tmp");
            try (java.io.FileOutputStream o = new java.io.FileOutputStream(t)) { o.write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8)); o.getFD().sync(); } catch (IOException x) { t.delete(); return false; }
            return t.renameTo(f);
        }
        @JavascriptInterface public String boucleLit(String id) { try { return new String(java.nio.file.Files.readAllBytes(boucle(id + ".json").toPath()), java.nio.charset.StandardCharsets.UTF_8); } catch (IOException x) { return ""; } }
        @JavascriptInterface public String boucleIds() {
            StringBuilder b = new StringBuilder(); String[] l = new File(getFilesDir(), "boucles").list();
            if (l != null) for (String s : l) if (s.endsWith(".json")) b.append(b.length() > 0 ? "," : "").append(s, 0, s.length() - 5);
            return b.toString();
        }
        @JavascriptInterface public void boucleEfface(String id) {
            boucle(id + ".json").delete(); File[] l = new File(getFilesDir(), "boucles").listFiles(); if (l != null) for (File f : l) if (f.getName().startsWith(id + "-")) f.delete();
        }
        // Renvoie le nom du micro branché, « interne », « autorisation », ou « !erreur ».
        @JavascriptInterface public String micro(boolean on) {
            if (!on) { micro = false; entree = 0; Moteur.micro(false, 0); return ""; }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { ui.post(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1)); return "autorisation"; }
            int id = 0; String nom = "interne";
            for (AudioDeviceInfo d : audio.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                int t = d.getType();
                if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET) { id = d.getId(); nom = "casque sur mini-jack"; break; }
                if ((t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_HEADSET) && id == 0) { id = d.getId(); nom = "USB " + d.getProductName(); }
            }
            String e = Moteur.micro(true, id); if (!e.isEmpty()) return "!" + e;
            entree = id; micro = true; return nom;
        }
        @JavascriptInterface public boolean wavDebut() { fichier = getCacheDir() + "/prise.wav"; return Moteur.wavDebut(fichier); }
        @JavascriptInterface public String wavFin(String genre) {
            if (!Moteur.wavFin()) return "";
            String nom = "ruthichord-" + genre.replaceAll("[^a-z]", "") + "-" + new SimpleDateFormat("yyyy-MM-dd_HH'h'mm'm'ss", Locale.FRANCE).format(new Date()) + ".wav";
            ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom); v.put(MediaStore.MediaColumns.MIME_TYPE, "audio/wav"); v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) return "";
            try (InputStream i = new FileInputStream(fichier); OutputStream o = getContentResolver().openOutputStream(u)) { byte[] b = new byte[65536]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); return nom; }
            catch (IOException | NullPointerException x) { getContentResolver().delete(u, null, null); return ""; }
            finally { new File(fichier).delete(); }
        }
    }
}
