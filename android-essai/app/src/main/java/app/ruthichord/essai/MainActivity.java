package app.ruthichord.essai;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView web;
    private AudioManager audio;
    private MidiManager midi;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> ouverts = new HashMap<>();
    private volatile boolean natif = true;      // faux : le MIDI joue le son du navigateur, pour comparer
    private volatile int sortie = 0, entree = 0;
    private volatile boolean partage = false;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        midi = (MidiManager) getSystemService(Context.MIDI_SERVICE);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
        });
        web.addJavascriptInterface(new Pont(), "Natif");
        web.setFitsSystemWindows(true);
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        audio.registerAudioDeviceCallback(new AudioDeviceCallback() {
            @Override public void onAudioDevicesAdded(AudioDeviceInfo[] d) { js("peripheriques()"); }
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] d) {
                for (AudioDeviceInfo x : d) { if (x.getId() == sortie) sortie = 0; if (x.getId() == entree) entree = 0; }
                js("peripheriques()");
            }
        }, ui);
        if (midi != null) {
            midi.registerDeviceCallback(new MidiManager.DeviceCallback() {
                @Override public void onDeviceAdded(MidiDeviceInfo i) { ouvrirMidi(i); }
                @Override public void onDeviceRemoved(MidiDeviceInfo i) { ouverts.remove(i.getId()); Moteur.cmd(5, 0, 0); js("midiNom('')"); }
            }, ui);
            for (MidiDeviceInfo i : midi.getDevices()) ouvrirMidi(i);
        }
    }
    @Override protected void onStart() { super.onStart(); lancer(); }
    @Override protected void onStop() { Moteur.cmd(5, 0, 0); Moteur.arreter(); super.onStop(); }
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
    private void lancer() { String e = Moteur.demarrer(sortie, partage); if (!e.isEmpty()) js("erreur(" + JSONObject.quote(e) + ")"); }
    private void js(String s) { ui.post(() -> web.evaluateJavascript("window.pret&&" + s, null)); }

    // ---------- MPK ----------
    private void ouvrirMidi(MidiDeviceInfo i) {
        if (i.getOutputPortCount() == 0 || ouverts.containsKey(i.getId())) return;
        midi.openDevice(i, d -> {
            if (d == null) return;
            ouverts.put(i.getId(), d);
            for (int p = 0; p < i.getOutputPortCount(); p++) {
                MidiOutputPort port = d.openOutputPort(p);
                if (port != null) port.connect(new Lecteur());
            }
            js("midiNom(" + JSONObject.quote(nomMidi(i)) + ")");
        }, ui);
    }
    private static String nomMidi(MidiDeviceInfo i) {
        String n = i.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
        return n == null ? "clavier MIDI" : n;
    }
    private final class Lecteur extends MidiReceiver {
        private int st = 0, d1 = -1;
        @Override public void onSend(byte[] m, int off, int n, long ts) {
            for (int k = off; k < off + n; k++) {
                int x = m[k] & 0xFF;
                if (x >= 0xF8) continue;               // horloge
                if (x >= 0x80) { st = x < 0xF0 ? x : 0; d1 = -1; continue; }
                if (st == 0) continue;
                int c = st & 0xF0;
                if (c == 0xC0 || c == 0xD0) { recu(c, x, 0); continue; }
                if (d1 < 0) d1 = x; else { recu(c, d1, x); d1 = -1; }
            }
        }
        private void recu(int c, int a, int v) {
            boolean on = c == 0x90 && v > 0, fin = c == 0x80 || (c == 0x90 && v == 0);
            if (natif) {                               // chemin direct, sans passer par l'écran
                if (on) Moteur.cmd(0, a, v / 127f); else if (fin) Moteur.cmd(1, a, 0);
            }
            if (c == 0xB0 && a >= 1 && a <= 8) Moteur.cmd(6, a - 1, v / 127f);
            if (on || fin || c == 0xB0 || c == 0xC0) js("midi(" + (on ? 0x90 : fin ? 0x80 : c) + "," + a + "," + v + ")");
        }
    }

    // ---------- Ce que l'écran peut demander ----------
    private final class Pont {
        @JavascriptInterface public void cmd(int t, int a, float v) { Moteur.cmd(t, a, v); }
        @JavascriptInterface public String etat() { return Moteur.etat(); }
        @JavascriptInterface public void raz() { Moteur.razCoupures(); }
        @JavascriptInterface public void source(boolean n) { natif = n; Moteur.cmd(5, 0, 0); }
        @JavascriptInterface public void choisir(int s, int e, boolean p) { ui.post(() -> { entree = e; boolean change = s != sortie || p != partage; sortie = s; partage = p; if (change) lancer(); }); }
        @JavascriptInterface public String modele() { return Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE; }
        @JavascriptInterface public String midiPresent() { StringBuilder b = new StringBuilder(); if (midi != null) for (MidiDeviceInfo i : midi.getDevices()) if (i.getOutputPortCount() > 0) b.append(b.length() > 0 ? ", " : "").append(nomMidi(i)); return b.toString(); }
        @JavascriptInterface public String boucle(int a) {
            if (a == 1 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                ui.post(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1)); return "autorisation";
            }
            return Moteur.boucle(a, entree);
        }
        @JavascriptInterface public String appareils() {
            JSONObject o = new JSONObject();
            try { o.put("sorties", liste(AudioManager.GET_DEVICES_OUTPUTS)); o.put("entrees", liste(AudioManager.GET_DEVICES_INPUTS)); o.put("sortie", sortie); o.put("entree", entree); } catch (JSONException ignore) { }
            return o.toString();
        }
    }
    private JSONArray liste(int sens) throws JSONException {
        JSONArray l = new JSONArray();
        for (AudioDeviceInfo d : audio.getDevices(sens)) {
            String t = type(d.getType()); if (t == null) continue;
            boolean interne = d.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC || d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER || d.getType() == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || d.getType() == AudioDeviceInfo.TYPE_WIRED_HEADSET;
            l.put(new JSONObject().put("id", d.getId()).put("nom", interne ? t : t + " : " + d.getProductName()).put("externe", !interne || d.getType() == AudioDeviceInfo.TYPE_WIRED_HEADSET));
        }
        return l;
    }
    private static String type(int t) {
        switch (t) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "Haut-parleurs";
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: return "Mini-jack";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "Mini-jack avec micro";
            case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "Micro de la tablette";
            case AudioDeviceInfo.TYPE_USB_DEVICE: case AudioDeviceInfo.TYPE_USB_HEADSET: case AudioDeviceInfo.TYPE_USB_ACCESSORY: return "USB";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: case 26: case 27: return "Bluetooth";
            default: return null;
        }
    }
}
