// Pont entre l'écran (Java / JavaScript), les flux audio Oboe et le moteur.
#include <android/asset_manager_jni.h>
#include <jni.h>
#include <oboe/Oboe.h>
#include <oboe/OboeExtensions.h>
#include <chrono>
#include <cstdio>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include "protocole.h"
using namespace ruthi;
constexpr int SR_I = 48000;
static Engine& eng() { static Engine* e = new Engine(); return *e; }
static int64_t now() { return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count(); }

struct Out : oboe::AudioStreamDataCallback, oboe::AudioStreamErrorCallback {
  std::shared_ptr<oboe::AudioStream> s; std::mutex m; bool want = false; int device = 0; bool shared = false;
  std::atomic<int> reserve{0}, cuts{0}, grows{0}, buffer{0}, reopen{0}; std::atomic<float> load{0}, loadMax{0}; int lastX = 0;
  oboe::DataCallbackResult onAudioReady(oboe::AudioStream* st, void* data, int32_t n) override {
    int64_t t = now(); eng().render((float*)data, n);
    float l = (float)((now() - t) * 1e-9 * SR_I / n);
    load.store(load.load() * .98f + l * .02f); if (l > loadMax.load()) loadMax.store(l);
    auto x = st->getXRunCount();
    if (x && x.value() > lastX) { // une micro-coupure : on la compte et on agrandit la réserve d'un cran
      cuts += x.value() - lastX; lastX = x.value();
      int b = st->getBufferSizeInFrames(), c = st->getBufferCapacityInFrames();
      if (b < c) { auto r = st->setBufferSizeInFrames(std::min(c, b + st->getFramesPerBurst())); if (r) { buffer = r.value(); reserve = r.value(); grows++; } }
    }
    return oboe::DataCallbackResult::Continue;
  }
  void onErrorAfterClose(oboe::AudioStream*, oboe::Result) override { // casque branché ou retiré : on rouvre
    std::lock_guard<std::mutex> l(m); device = 0; reopen++; if (want) openL();
  }
  std::string openL() {
    oboe::AudioStreamBuilder b;
    b.setDirection(oboe::Direction::Output)->setPerformanceMode(oboe::PerformanceMode::LowLatency)
     ->setSharingMode(shared ? oboe::SharingMode::Shared : oboe::SharingMode::Exclusive)->setUsage(oboe::Usage::Game)
     ->setFormat(oboe::AudioFormat::Float)->setFormatConversionAllowed(true)->setChannelCount(2)->setChannelConversionAllowed(true)
     ->setSampleRate(SR_I)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium)
     ->setDataCallback(this)->setErrorCallback(this);
    if (device) b.setDeviceId(device);
    auto r = b.openStream(s); if (r != oboe::Result::OK) { s.reset(); return oboe::convertToText(r); }
    lastX = 0; loadMax = 0; s->setPerformanceHintEnabled(true);
    int bu = s->getFramesPerBurst(); // réserve de départ : 20 ms, ou celle qui a déjà suffi
    auto z = s->setBufferSizeInFrames(std::max(reserve.load(), (SR_I / 50 + bu - 1) / bu * bu)); buffer = z ? z.value() : s->getBufferSizeInFrames();
    r = s->requestStart(); return r == oboe::Result::OK ? "" : oboe::convertToText(r);
  }
  void closeL() { if (s) { s->stop(); s->close(); s.reset(); } }
  std::string start() { std::lock_guard<std::mutex> l(m); want = true; closeL(); return openL(); }
  void stop() { std::lock_guard<std::mutex> l(m); want = false; closeL(); }
  double latence() { std::lock_guard<std::mutex> l(m); if (s) { auto z = s->calculateLatencyMillis(); if (z && z.value() > 0 && z.value() < 800) return z.value() / 1000; } return .04; }
};
struct In : oboe::AudioStreamDataCallback, oboe::AudioStreamErrorCallback {
  double latence() { std::lock_guard<std::mutex> l(m); if (s) { auto z = s->calculateLatencyMillis(); if (z && z.value() > 0 && z.value() < 300) return z.value() / 1000; } return .02; }
  std::shared_ptr<oboe::AudioStream> s; std::mutex m;
  oboe::DataCallbackResult onAudioReady(oboe::AudioStream*, void* d, int32_t n) override { eng().capture((const float*)d, n); return oboe::DataCallbackResult::Continue; }
  std::string start(int dev) {
    stop(); eng().micReset(); std::lock_guard<std::mutex> l(m); oboe::AudioStreamBuilder b;
    b.setDirection(oboe::Direction::Input)->setPerformanceMode(oboe::PerformanceMode::LowLatency)->setSharingMode(oboe::SharingMode::Shared)
     ->setInputPreset(oboe::InputPreset::Unprocessed)->setFormat(oboe::AudioFormat::Float)->setFormatConversionAllowed(true)
     ->setChannelCount(1)->setChannelConversionAllowed(true)->setSampleRate(SR_I)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium)
     ->setDataCallback(this)->setErrorCallback(this);
    if (dev) b.setDeviceId(dev);
    auto r = b.openStream(s); if (r != oboe::Result::OK) { s.reset(); return oboe::convertToText(r); }
    r = s->requestStart(); return r == oboe::Result::OK ? "" : oboe::convertToText(r);
  }
  void stop() { std::lock_guard<std::mutex> l(m); if (s) { s->stop(); s->close(); s.reset(); } }
};
static Out& out = *new Out; static In& in = *new In;

// Enregistrement de la sortie en WAV : un fil à part écrit le fichier, le fil audio ne fait que déposer.
struct Wav { std::thread th; std::atomic<bool> run{false}; FILE* f = nullptr; uint32_t n = 0;
  static void entete(FILE* f, uint32_t n) { uint32_t h[11] = {0x46464952, 36 + n, 0x45564157, 0x20746d66, 16, 0x00020001, SR_I, SR_I * 4, 0x00100004, 0x61746164, n}; fseek(f, 0, SEEK_SET); fwrite(h, 1, 44, f); }
  bool start(const char* p) { if (run) return false; f = fopen(p, "wb"); if (!f) return false; n = 0; entete(f, 0); auto& e = eng(); e.tapR = e.tapW.load(); run = true; e.tapOn = true;
    th = std::thread([this] { std::vector<int16_t> b; auto& e = eng(); for (;;) { bool fin = !run; uint32_t r = e.tapR, w = e.tapW.load(std::memory_order_acquire); b.clear(); for (; r != w; r++) b.push_back((int16_t)std::lround(std::clamp(e.tap[r & (e.tap.size() - 1)], -1.f, 1.f) * 32767)); e.tapR.store(r, std::memory_order_release); if (!b.empty()) { fwrite(b.data(), 2, b.size(), f); n += b.size() * 2; } if (fin) break; std::this_thread::sleep_for(std::chrono::milliseconds(100)); } entete(f, n); fclose(f); f = nullptr; }); return true; }
  bool stop() { if (!run) return false; eng().tapOn = false; std::this_thread::sleep_for(std::chrono::milliseconds(20)); run = false; th.join(); return n > 0; } };
static Wav& wav = *new Wav;

#define J(R, N) extern "C" JNIEXPORT R JNICALL Java_app_ruthichord_Moteur_##N
static AAssetManager* fichiers = nullptr;
J(jboolean, charger)(JNIEnv* e, jclass, jobject am) {
  static bool fait = false; if (fait) return true; fichiers = AAssetManager_fromJava(e, e->NewGlobalRef(am)); AAsset* a = AAssetManager_open(AAssetManager_fromJava(e, am), "banque.bin", AASSET_MODE_BUFFER); if (!a) return false;
  fait = banque((const uint8_t*)AAsset_getBuffer(a), (size_t)AAsset_getLength(a), eng()); AAsset_close(a); return fait; }
// Sons enregistrés : « n°:nom,n°:nom… », le plus utile d'abord. Le chargement se fait sur un fil à part.
J(void, sons)(JNIEnv* e, jclass, jstring s) {
  const char* c = e->GetStringUTFChars(s, nullptr); if (!c) return; std::vector<std::pair<int, std::string>> l; std::string t = c, x; e->ReleaseStringUTFChars(s, c);
  for (size_t i = 0; i <= t.size(); i++) if (i == t.size() || t[i] == ',') { size_t d = x.find(':'); if (d != std::string::npos) l.push_back({std::atoi(x.c_str()), x.substr(d + 1)}); x.clear(); } else x += t[i];
  eng().sons.veut(std::move(l), [](const std::string& n) -> Inst* { AAsset* a = fichiers ? AAssetManager_open(fichiers, ("sons/" + n + ".son").c_str(), AASSET_MODE_BUFFER) : nullptr; if (!a) return nullptr; const void* b = AAsset_getBuffer(a); Inst* p = b ? lireSon((const uint8_t*)b, (size_t)AAsset_getLength64(a)) : nullptr; AAsset_close(a); return p; }); }
J(jstring, demarrer)(JNIEnv* e, jclass, jint dev) { { std::lock_guard<std::mutex> l(out.m); out.device = dev; } return e->NewStringUTF(out.start().c_str()); }
J(void, arreter)(JNIEnv*, jclass) { out.stop(); }
J(void, lot)(JNIEnv* e, jclass, jstring s) { const char* c = e->GetStringUTFChars(s, nullptr); if (c) { ordres(c, eng()); e->ReleaseStringUTFChars(s, c); } }
J(jdouble, temps)(JNIEnv*, jclass) { return eng().clock.load(); }
J(jstring, micro)(JNIEnv* e, jclass, jboolean on, jint dev) { std::string r; if (on) r = in.start(dev); else in.stop(); return e->NewStringUTF(r.c_str()); }
J(jfloat, clipPrend)(JNIEnv*, jclass, jint c, jdouble t, jdouble n, jdouble a, jdouble b) { return eng().clipTake(c, t, n, a, b, out.latence() + in.latence()); }
J(void, clipFin)(JNIEnv*, jclass, jint c) { eng().clipFree(c); }
J(jboolean, clipEcrit)(JNIEnv* e, jclass, jint c, jstring p) { const char* s = e->GetStringUTFChars(p, nullptr); bool r = s && eng().clipWrite(c, s); if (s) e->ReleaseStringUTFChars(p, s); return r; }
J(jboolean, clipLit)(JNIEnv* e, jclass, jint c, jstring p) { const char* s = e->GetStringUTFChars(p, nullptr); bool r = s && eng().clipRead(c, s); if (s) e->ReleaseStringUTFChars(p, s); return r; }
J(jstring, clipOnde)(JNIEnv* e, jclass, jint c, jint k) { std::string r; for (int x : eng().clipShape(c, std::min((int)k, 2000))) r += (r.empty() ? "" : ",") + std::to_string(x); return e->NewStringUTF(r.c_str()); }
J(jboolean, wavDebut)(JNIEnv* e, jclass, jstring p) { const char* c = e->GetStringUTFChars(p, nullptr); bool r = c && wav.start(c); if (c) e->ReleaseStringUTFChars(p, c); return r; }
J(jboolean, wavFin)(JNIEnv*, jclass) { return wav.stop(); }
J(jstring, etat)(JNIEnv* e, jclass) {
  auto& g = eng(); char b[500]; double lat = out.latence() * 1000; int burst = 0; { std::lock_guard<std::mutex> l(out.m); if (out.s) burst = out.s->getFramesPerBurst(); }
  snprintf(b, sizeof b, "{\"lat\":%.1f,\"cuts\":%d,\"grows\":%d,\"reserve\":%.1f,\"bloc\":%d,\"load\":%.3f,\"loadMax\":%.3f,\"notes\":%d,\"perdus\":%d,\"sons\":%d,\"memSons\":%d,\"mic\":%.3f,\"peak\":%.3f}", lat, out.cuts.load(), out.grows.load(), out.buffer / 48.0, burst, out.load.load(), out.loadMax.load(), g.notes.load(), g.dropped.load(), g.sons.prets.load(), (int)(g.sons.memoire.load() >> 20), g.micLevel.load(), g.peak.load());
  return e->NewStringUTF(b); }
