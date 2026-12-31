// Pont entre l'écran (Java), les flux audio Oboe et le moteur.
#include <jni.h>
#include <oboe/Oboe.h>
#include <oboe/OboeExtensions.h>
#include <chrono>
#include <cstdio>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include "engine.h"
using namespace ruthi;
constexpr int SR = 48000;
static Engine& eng() { static Engine* e = new Engine((float)SR); return *e; }
static int64_t now() { return std::chrono::steady_clock::now().time_since_epoch().count(); }

struct Out : oboe::AudioStreamDataCallback, oboe::AudioStreamErrorCallback {
  std::shared_ptr<oboe::AudioStream> s; std::mutex m; bool want = false; int device = 0; bool shared = false;
  std::atomic<int> cuts{0}, grows{0}, buffer{0}, reopen{0}; std::atomic<float> load{0}, loadMax{0}; int lastX = 0;
  oboe::DataCallbackResult onAudioReady(oboe::AudioStream* st, void* data, int32_t n) override {
    int64_t t = now(); eng().render((float*)data, n);
    float l = (float)((now() - t) * 1e-9 * SR / n);
    load.store(load.load() * .98f + l * .02f); if (l > loadMax.load()) loadMax.store(l);
    auto x = st->getXRunCount();
    if (x && x.value() > lastX) { // une micro-coupure : on la compte et on agrandit la réserve d'un cran
      cuts += x.value() - lastX; lastX = x.value();
      int b = st->getBufferSizeInFrames(), c = st->getBufferCapacityInFrames();
      if (b < c) { auto r = st->setBufferSizeInFrames(std::min(c, b + st->getFramesPerBurst())); if (r) { buffer = r.value(); grows++; } }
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
     ->setSampleRate(SR)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium)
     ->setDataCallback(this)->setErrorCallback(this);
    if (device) b.setDeviceId(device);
    auto r = b.openStream(s); if (r != oboe::Result::OK) { s.reset(); return oboe::convertToText(r); }
    lastX = 0; loadMax = 0; s->setPerformanceHintEnabled(true);
    auto z = s->setBufferSizeInFrames(s->getFramesPerBurst() * 2); buffer = z ? z.value() : s->getBufferSizeInFrames();
    r = s->requestStart(); return r == oboe::Result::OK ? "" : oboe::convertToText(r);
  }
  void closeL() { if (s) { s->stop(); s->close(); s.reset(); } }
  std::string start() { std::lock_guard<std::mutex> l(m); want = true; closeL(); return openL(); }
  void stop() { std::lock_guard<std::mutex> l(m); want = false; closeL(); }
};
struct In : oboe::AudioStreamDataCallback, oboe::AudioStreamErrorCallback {
  std::shared_ptr<oboe::AudioStream> s; std::mutex m;
  oboe::DataCallbackResult onAudioReady(oboe::AudioStream*, void* d, int32_t n) override { eng().capture((const float*)d, n); return oboe::DataCallbackResult::Continue; }
  std::string start(int dev) {
    stop(); std::lock_guard<std::mutex> l(m); oboe::AudioStreamBuilder b;
    b.setDirection(oboe::Direction::Input)->setPerformanceMode(oboe::PerformanceMode::LowLatency)->setSharingMode(oboe::SharingMode::Shared)
     ->setInputPreset(oboe::InputPreset::Unprocessed)->setFormat(oboe::AudioFormat::Float)->setFormatConversionAllowed(true)
     ->setChannelCount(1)->setChannelConversionAllowed(true)->setSampleRate(SR)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium)
     ->setDataCallback(this)->setErrorCallback(this);
    if (dev) b.setDeviceId(dev);
    auto r = b.openStream(s); if (r != oboe::Result::OK) { s.reset(); return oboe::convertToText(r); }
    r = s->requestStart(); return r == oboe::Result::OK ? "" : oboe::convertToText(r);
  }
  void stop() { std::lock_guard<std::mutex> l(m); if (s) { s->stop(); s->close(); s.reset(); } }
};
static Out out; static In in;

#define J(R, N) extern "C" JNIEXPORT R JNICALL Java_app_ruthichord_essai_Moteur_##N
J(jstring, demarrer)(JNIEnv* e, jclass, jint dev, jboolean shared) { eng(); { std::lock_guard<std::mutex> l(out.m); out.device = dev; out.shared = shared; } return e->NewStringUTF(out.start().c_str()); }
J(void, arreter)(JNIEnv*, jclass) { in.stop(); if (eng().loop.state == Loop::REC) eng().loop.state = Loop::IDLE; out.stop(); }
J(void, cmd)(JNIEnv*, jclass, jint t, jint a, jfloat v) { if (t >= 0 && t <= Cmd::PARAM) eng().send({(Cmd::T)t, a, v}); }
J(void, razCoupures)(JNIEnv*, jclass) { out.cuts = 0; out.grows = 0; out.loadMax = 0; }
// Boucle micro : 0 effacer, 1 enregistrer, 2 lire, 3 arrêter la lecture
J(jstring, boucle)(JNIEnv* e, jclass, jint a, jint dev) {
  auto& l = eng().loop; std::string r;
  if (a == 1) { l.state = Loop::IDLE; in.stop(); std::this_thread::sleep_for(std::chrono::milliseconds(30)); l.len = 0; l.level = 0; r = in.start(dev); if (r.empty()) l.state = Loop::REC; }
  else { l.state = Loop::IDLE; in.stop(); if (a == 0) l.len = 0; if (a == 2 && l.len > 0) l.state = Loop::PLAY; }
  return e->NewStringUTF(r.c_str());
}
J(jstring, etat)(JNIEnv* e, jclass) {
  auto& g = eng(); char b[700]; double lat = -1; int burst = 0, cap = 0, dev = 0; const char *sh = "", *api = "", *pm = ""; bool mm = false, on = false;
  { std::lock_guard<std::mutex> l(out.m); if (auto s = out.s) { on = s->getState() == oboe::StreamState::Started; auto z = s->calculateLatencyMillis(); if (z) lat = z.value();
      burst = s->getFramesPerBurst(); cap = s->getBufferCapacityInFrames(); dev = s->getDeviceId(); sh = oboe::convertToText(s->getSharingMode()); api = oboe::convertToText(s->getAudioApi()); pm = oboe::convertToText(s->getPerformanceMode()); mm = oboe::OboeExtensions::isMMapUsed(s.get()); } }
  snprintf(b, sizeof b, "{\"on\":%s,\"lat\":%.1f,\"cuts\":%d,\"grows\":%d,\"buffer\":%d,\"burst\":%d,\"cap\":%d,\"load\":%.3f,\"loadMax\":%.3f,\"voices\":%d,\"step\":%d,\"peak\":%.3f,\"dev\":%d,\"share\":\"%s\",\"api\":\"%s\",\"perf\":\"%s\",\"mmap\":%s,\"reopen\":%d,\"loop\":%d,\"loopLen\":%.2f,\"mic\":%.3f}",
    on ? "true" : "false", lat, out.cuts.load(), out.grows.load(), out.buffer.load(), burst, cap, out.load.load(), out.loadMax.load(), g.activeVoices.load(), g.step.load(), g.peak.load(), dev, sh, api, pm, mm ? "true" : "false", out.reopen.load(), g.loop.state.load(), g.loop.len.load() / (float)SR, g.loop.level.load());
  return e->NewStringUTF(b);
}
