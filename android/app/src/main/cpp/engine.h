// Moteur son de Ruthichord. Dans render() : ni allocation, ni verrou, ni accès fichier.
// L'écran décide quoi jouer et quand ; le moteur joue chaque événement à l'échantillon près.
#pragma once
#include <cstdio>
#include <atomic>
#include <cstring>
#include <memory>
#include <mutex>
#include "synth.h"
#include "sons.h"
#include "voixfx.h"
namespace ruthi {
constexpr int POOL = 80, MAX_NOTES = 64, KS = 2048, BLK = 128, NCLIP = 32, NPATCH = 64;
enum Bus { HARP = 0, CHORD, MEL, BASS, DRUM, SYN, MELSEC, HARPSEC, NBUS }; // MELSEC, HARPSEC : mêmes volumes que mélodie et cordes, sans réverbération (basses)
enum Mode { PERC = 0, HOLD = 1, GATE = 2 };

struct Patch { // recette d'un son, envoyée une fois par l'écran
  int nosc = 0; struct O { int w; float mult, amp, det, dec; } o[5]{};
  int mode = PERC; float gain = 1, att = .005f, rel = .05f;
  int ftype = Biquad::LP; float cut = 12000, cutEnd = 0, cutT = 0, q = 1; // cutT < 0 : fraction de la durée
  float vibR = 5.5f, vibD = 0, tremR = 5, tremD = 0, fmR = 0, fmI = 0, fmT = 0;
  float strike = 0, buzz = 0, ksB = 0, ksP = 0, ksT = 0;
  float shape = 0, fall = 1, fallT = 0, tgt = 1, tgtAt = 0, tgtTau = 0;
};
struct Ev {
  enum K : uint8_t { NOTE, REL, GLIDE, SMP, FLUSH, KILL, PARAM, CLIP, CLIPSTOP, CLIPGAIN } k = KILL; uint8_t group = 0, bus = 0; int16_t a = 0; int id = 0;
  double t = 0; float m = 0, g = 0, dur = 0, vib = 0, cut = 0;
};
enum Param { P_HARP = 0, P_CHORD, P_MEL, P_BASS, P_DRUM, P_DRY, P_WET, P_MASTER, P_CLIPS, P_BEAT, P_BAR, P_ANCHOR, P_FX = 16, P_VOIX = 24 }; // P_VOIX : filtre de la voix, dosage, trois notes de l'accord. P_FX..P_FX+7 : dosage des effets, 0 = coupé

struct Voice {
  bool on = false, rel = false; int id = 0, bus = 0; uint32_t age = 0; const Patch* p = nullptr;
  int n = 0, nGate = 0; float g = 0, env = 0, relK = 0, fade = 1, fadeK = 0; float inc = 0, incTo = 0, gl = 0, vib = 0, trem = 0, lfoV = 0, lfoT = 0;
  float ph[5]{}, amp[5]{}, k[5]{}, mult[5]{}, fmPh = 0, fmA = 0, fmK = 0, dropK = 1, drop = 1, cut = 0, cutK = 1, cutMin = 0, aux = 1, auxK = 0; int auxAt = 0;
  Biquad f, nf, bf; float ns = 0, nsK = 0, bz = 0, bzK = 0; Rng r;
  std::array<float, KS> ks{}; int w = 0, D = 0; float fr = 0, rho = 0, x1 = 0, y1 = 0, z1 = 0, z2 = 0; int life = 0;
};
struct Clip { std::vector<float> b; std::atomic<int> avail{0}; double from = -1; int at = 0; float pk = 0; };

class Engine {
 public:
  std::atomic<double> clock{0}; std::atomic<int> notes{0}; std::atomic<float> peak{0}; std::atomic<int> dropped{0}; bool brut = false; // brut : sans compresseur final (tests)
  std::array<Patch, NPATCH> patch; std::array<SynthPatch, NSYN> syn; Sons sons;
  Engine() : room(1.f, 2.2f, .55f, .21f), hall(1.9f, 4.4f, .5f, .375f), pool(POOL), mic(1 << 22), dl(SR * 2 + 8) {
    const float d[12] = {.3f, .15f, .5f, .3f, .3f, .8f, .5f, .5f, 1, .53f, 2.1f, 0}; for (int i = 0; i < 12; i++) par[i].jump(d[i]);
    for (auto& c : fbL) c.fill(0); for (auto& c : fbR) c.fill(0); mast.jump(.5f);
  }
  // ---- fil de contrôle ----
  void send(const Ev& e) {
    std::lock_guard<std::mutex> l(prod); uint32_t h = head.load(std::memory_order_relaxed);
    if (h - tail.load(std::memory_order_acquire) >= q.size()) { dropped++; return; }
    q[h % q.size()] = e; head.store(h + 1, std::memory_order_release);
  }
  // Banque d'échantillons : à charger avant de démarrer le son.
  void loadBank(std::vector<int16_t> pcm, std::vector<std::array<int, 2>> idx) { bank = std::move(pcm); index = std::move(idx); }

  // ---- micro ----
  std::atomic<int64_t> micN{0}; std::atomic<double> micT{0}; std::atomic<float> micLevel{0}; std::atomic<bool> micOn{false};
  void capture(const float* in, int n) { // fil audio d'entrée
    int64_t c = micN.load(std::memory_order_relaxed); float pk = 0; const int64_t mask = (int64_t)mic.size() - 1;
    for (int i = 0; i < n; i++) { mic[(c + i) & mask] = in[i]; pk = std::max(pk, std::fabs(in[i])); }
    double t0 = clock.load() - (double)(c + n) / SR, m = micT.load(); // heure du moteur à l'échantillon 0
    micT.store(c == 0 || std::fabs(t0 - m) > .08 ? t0 : m + .005 * (t0 - m));
    micN.store(c + n, std::memory_order_release); micLevel.store(std::max(pk, micLevel.load() * .92f));
  }
  void micReset() { micN = 0; micT = 0; micLevel = 0; }
  // Ajoute au clip la voix captée pendant le tour commencé à « from » (heure musicale), entre a et b secondes dans ce tour.
  // Un clip dure toute la boucle ; chaque tour s'ajoute au précédent. À rappeler avec les mêmes valeurs pour compléter la fin. Renvoie la crête.
  float clipTake(int s, double from, double len, double a, double b, double lat) {
    if (s < 0 || s >= NCLIP) return 0; auto& c = clips[s]; int n = (int)(len * SR); if (n < 1 || n > (int)mic.size() - (int)SR * 2) return 0;
    if ((int)c.b.size() != n) { c.avail = 0; c.b.assign(n, 0.f); c.from = -1; c.avail.store(n, std::memory_order_release); }
    int ia = std::clamp((int)(a * SR), 0, n), ib = std::clamp((int)(b * SR), ia, n); if (c.from != from) { c.from = from; c.at = ia; c.pk = 0; }
    int64_t s0 = (int64_t)std::llround((from + lat - micT.load()) * SR), have = micN.load(std::memory_order_acquire); const int64_t mask = (int64_t)mic.size() - 1; int e = (int)std::clamp<int64_t>(have - s0, c.at, std::max(c.at, ib));
    for (int i = c.at; i < e; i++) { int64_t j = s0 + i; float x = j < 0 ? 0 : mic[j & mask]; c.pk = std::max(c.pk, std::fabs(x)); c.b[i] += x * std::min(1.f, std::min(i - ia + 1, ib - i) / 240.f); }
    c.at = e; return c.pk;
  }
  // Voix gardée en mémoire : fichier « RVOX », nombre d'échantillons, puis 16 bits mono 48 kHz. À appeler sur un clip complet.
  bool clipWrite(int s, const char* path) {
    if (s < 0 || s >= NCLIP) return false; auto& c = clips[s]; int32_t n = c.avail.load(); if (n < 1) return false; n = (int32_t)c.b.size();
    std::vector<int16_t> v(n); for (int i = 0; i < n; i++) v[i] = (int16_t)std::lround(std::clamp(c.b[i], -1.f, 1.f) * 32767);
    FILE* f = std::fopen(path, "wb"); if (!f) return false; bool ok = std::fwrite("RVOX", 1, 4, f) == 4 && std::fwrite(&n, 4, 1, f) == 1 && std::fwrite(v.data(), 2, n, f) == (size_t)n; return std::fclose(f) == 0 && ok;
  }
  bool clipRead(int s, const char* path) { // le clip doit être libre
    if (s < 0 || s >= NCLIP) return false; FILE* f = std::fopen(path, "rb"); if (!f) return false; char h[4]; int32_t n = 0; std::vector<int16_t> v;
    bool ok = std::fread(h, 1, 4, f) == 4 && !std::memcmp(h, "RVOX", 4) && std::fread(&n, 4, 1, f) == 1 && n > 0 && n <= (int32_t)mic.size(); if (ok) { v.resize(n); ok = std::fread(v.data(), 2, n, f) == (size_t)n; } std::fclose(f); if (!ok) return false;
    auto& c = clips[s]; c.avail = 0; c.b.resize(n); for (int i = 0; i < n; i++) c.b[i] = v[i] / 32767.f; c.from = -1; c.avail.store(n, std::memory_order_release); return true;
  }
  // Contour de la voix pour le dessin : la crête de chacune des k tranches, de 0 à 100.
  std::vector<int> clipShape(int s, int k) {
    std::vector<int> r; if (s < 0 || s >= NCLIP || k < 1) return r; auto& c = clips[s]; int64_t n = (int64_t)c.b.size(), a = c.avail.load(); if (!n) return r; r.assign(k, 0);
    for (int j = 0; j < k; j++) { float p = 0; for (int64_t i = j * n / k; i < std::min(a, (j + 1) * n / k); i++) p = std::max(p, std::fabs(c.b[i])); r[j] = (int)std::lround(std::min(p, 1.f) * 100); } return r;
  }
  void clipFree(int s) { if (s >= 0 && s < NCLIP) { clips[s].avail = 0; std::vector<float>().swap(clips[s].b); } } // après CLIPSTOP + un court délai

  // ---- enregistrement de la sortie ----
  std::vector<float> tap = std::vector<float>(1 << 18); std::atomic<uint32_t> tapW{0}, tapR{0}; std::atomic<bool> tapOn{false};

  // ---- fil audio ----
  void render(float* out, int frames) {
    take();
    while (frames > 0) {
      double now = pos / (double)SR; int d = 0; while (d < nPend && pend[d].t <= now + .5 / SR) apply(pend[d++]);
      if (d) { std::move(pend.begin() + d, pend.begin() + nPend, pend.begin()); nPend -= d; }
      int n = std::min(frames, BLK); if (nPend) n = std::clamp((int)std::ceil((pend[0].t - now) * SR), 1, n);
      block(out, n); out += 2 * n; frames -= n; pos += n;
    }
    clock.store(pos / (double)SR);
  }

 private:
  Reverb room, hall; std::vector<Voice> pool; std::array<SynthVoice, SPOOL> sv; std::array<SonVoix, SMPOOL> sm; std::vector<float> mic; std::array<Clip, NCLIP> clips; Rng rng; uint32_t age = 0; int64_t pos = 0;
  std::array<Ev, 4096> q; std::atomic<uint32_t> head{0}, tail{0}; std::mutex prod; std::array<Ev, 2048> pend; int nPend = 0;
  std::array<Smooth, 16> par; std::array<Smooth, 8> fx; Smooth mast; float kill = 1; bool killing = false;
  std::vector<int16_t> bank; std::vector<std::array<int, 2>> index;
  struct Hit { int s = -1, p = 0, bus = DRUM; float g = 0, r = 1, f = 1; bool coupe = false; }; std::array<Hit, 64> hits; VoixFx vfx; Limiteur lim2; int hi = 0;
  struct Play { int c = -1, p = 0, len = 0; float g = 0, fade = 1; bool stop = false; float gT = 0; }; std::array<Play, 40> plays;
  // effets
  Biquad ap[2][6], sw[2], tone[2], dlp[2]; std::array<float, BLK> fbL[1], fbR[1]; int fbi = 0; float lf[6]{}, swP = 0, vibP = 0; double lastDrive[2]{};
  std::vector<float> dl, dr = std::vector<float>(SR * 2 + 8), vl = std::vector<float>(4096), vr = std::vector<float>(4096); int di = 0, vi = 0; Smooth dT; Comp cFx, cOut; int hallTail = 0, delTail = 0;

  void take() {
    uint32_t t = tail.load(std::memory_order_relaxed), h = head.load(std::memory_order_acquire); double now = pos / (double)SR;
    for (; t != h; t++) {
      Ev e = q[t % q.size()];
      if (e.k == Ev::PARAM) { apply(e); continue; }
      if (e.k == Ev::FLUSH) { int j = 0; for (int i = 0; i < nPend; i++) if (pend[i].group != e.group || pend[i].t < e.t) pend[j++] = pend[i]; nPend = j; continue; }
      if (e.k == Ev::KILL) { nPend = 0; killing = true; continue; }
      if (e.t < now) e.t = now;
      if (nPend >= (int)pend.size()) { dropped++; continue; }
      int i = nPend++; while (i > 0 && pend[i - 1].t > e.t) { pend[i] = pend[i - 1]; i--; } pend[i] = e;
    }
    tail.store(t, std::memory_order_release);
  }
  void apply(const Ev& e) {
    switch (e.k) {
      case Ev::NOTE: killing = false; start(e); break;
      case Ev::REL: for (auto& v : pool) if (v.on && v.id == e.id && !v.rel) { v.rel = true; v.relK = std::exp(-1.f / (std::max(e.dur, .002f) * SR)); } if (e.id) for (auto& v : sm) if (v.on && v.id == e.id) v.lache(e.dur); if (e.id) for (auto& v : sv) if (v.on && v.id == e.id) v.rel = true; break;
      case Ev::GLIDE: for (auto& v : pool) if (v.on && v.id == e.id) { v.incTo = midiHz(e.m) / SR; v.gl = std::pow(v.incTo / (v.inc * v.drop), 1.f / (.09f * SR)); v.inc *= v.drop; v.drop = 1; v.nGate = v.n + (int)(e.dur * SR); v.rel = false; v.env = 1; v.aux = .8f; v.auxK = 0; } if (e.id) for (auto& v : sv) if (v.on && v.id == e.id) v.go(syn[v.slot], e.m); break;
      case Ev::SMP: killing = false; if (e.a >= 0 && e.a < (int)index.size()) { if ((e.a / 3) % 16 == 4) for (auto& h : hits) if (h.s >= 0 && (h.s / 3) % 16 == 5) h.coupe = true; /* la charleston fermée étouffe l'ouverte */ hits[hi] = {e.a, 0, e.bus, e.g, e.m > 0 ? e.m : 1}; hi = (hi + 1) % (int)hits.size(); } break;
      case Ev::PARAM: if (e.a < 16) { if (e.a == P_BEAT || e.a == P_BAR || e.a == P_ANCHOR) { if (e.a == P_ANCHOR) anchor = e.t; else par[e.a].jump(e.g); } else par[e.a].set(e.g); } else if (e.a < 24) fx[e.a - 16].set(e.g); else if (e.a == P_VOIX) vfx.voulu = std::clamp((int)e.g, 0, VoixFx::NT - 1); else if (e.a == P_VOIX + 1) vfx.dose = std::clamp(e.g, 0.f, 1.f); else if (e.a < P_VOIX + 5) vfx.note[e.a - P_VOIX - 2] = std::clamp(e.g, 24.f, 84.f); break;
      case Ev::CLIP: killing = false; if (e.a >= 0 && e.a < NCLIP) for (auto& p : plays) if (p.c < 0) { int off = std::max(0, (int)(e.dur * SR)), n = (int)clips[e.a].b.size(); if (off < n) p = {e.a, off, n, e.g, 1, false, e.g}; break; } break;
      case Ev::CLIPGAIN: for (auto& p : plays) if (p.c == e.a) p.gT = e.g; break;
      case Ev::CLIPSTOP: for (auto& p : plays) if (p.c >= 0 && (e.a < 0 || p.c == e.a)) p.stop = true; break;
      default: break;
    }
  }
  double anchor = 0;
  void startSyn(const Ev& e) { // e.vib : note d'où l'on glisse, 0 = attaque normale ; durée 0 = jusqu'au relâchement
    int live = 0; SynthVoice *v = nullptr, *old = nullptr; for (auto& x : sv) { if (!x.on) { if (!v) v = &x; } else if (x.fadeK == 0) { live++; if (!old || (x.rel && !old->rel) || (x.rel == old->rel && x.age < old->age)) old = &x; } }
    if (live >= SVOICES && old) old->fadeK = std::exp(-1.f / (.004f * SR)); if (!v) { for (auto& x : sv) if (!v || x.age < v->age) v = &x; }
    v->slot = e.a - SYN0; v->id = e.id; v->bus = e.bus; v->age = ++age; v->start(syn[v->slot], e.m, e.vib, e.g, e.dur, rng.s ^ age * 2654435761u);
  }
  void startSon(const Ev& e) {
    int k = e.a - SMP0, live = 0; SonVoix *v = nullptr, *old = nullptr; for (auto& x : sm) { if (!x.on) { if (!v) v = &x; } else if (x.fadeK == 0) { live++; if (!old || (x.rel && !old->rel) || (x.rel == old->rel && x.age < old->age)) old = &x; } }
    if (live >= SMVOICES && old) old->fadeK = std::exp(-1.f / (.004f * SR)); if (!v) { for (auto& x : sm) if (!v || x.age < v->age) v = &x; sons.usages[v->k]--; }
    sons.usages[k]++; v->id = e.id; v->bus = e.bus; v->age = ++age; v->start(k, e.m, e.g, e.dur, e.vib);
  }
  void start(const Ev& e) {
    if (e.a >= SMP0 && e.a < SMP0 + NINST) return startSon(e);
    if (e.a >= SYN0 && e.a < SYN0 + NSYN) return startSyn(e);
    if (e.a < 0 || e.a >= NPATCH || !(patch[e.a].nosc || patch[e.a].ksT > 0)) return; const Patch& p = patch[e.a];
    int live = 0; Voice *v = nullptr, *old = nullptr;
    for (auto& x : pool) { if (!x.on) { if (!v) v = &x; continue; } if (x.fadeK == 0) { live++; if (!old || x.age < old->age) old = &x; } else if (!v && false) v = &x; }
    if (live >= MAX_NOTES && old) old->fadeK = std::exp(-1.f / (.01f * SR));
    if (!v) { for (auto& x : pool) if (!v || x.age < v->age) v = &x; }
    float f = midiHz(e.m), dur = std::max(e.dur, .02f); Rng keep = rng; keep.s ^= (++age) * 2654435761u; if (!keep.s) keep.s = 1;
    v->on = true; v->rel = false; v->id = e.id; v->bus = e.bus; v->age = age; v->p = &p; v->n = 0; v->r = keep; v->g = p.gain * e.g; v->env = 0; v->fade = 1; v->fadeK = 0;
    v->nGate = p.mode == GATE ? (int)(dur * SR) : 0x7fffffff; v->relK = std::exp(-1.f / (p.rel * SR)); v->inc = f / SR; v->gl = 0; v->incTo = v->inc;
    v->vib = p.vibD + e.vib; v->trem = p.tremD; v->lfoV = v->lfoT = 0; v->fmPh = 0; v->fmA = p.fmI; v->fmK = p.fmT > 0 ? std::pow(.02f / p.fmI, 1.f / (p.fmT * SR)) : 1;
    v->drop = p.fall; v->dropK = p.fallT > 0 ? std::pow(1.f / p.fall, 1.f / (p.fallT * SR)) : 1;
    v->aux = 1; v->auxAt = (int)(p.tgtAt * SR); v->auxK = p.tgtTau > 0 ? tauK(p.tgtTau) : 0;
    v->cut = e.cut > 0 ? e.cut : p.cut; v->cutMin = p.cutEnd; float ct = p.cutT < 0 ? -p.cutT * dur : std::min(p.cutT, dur); v->cutK = p.cutEnd > 0 && ct > 0 ? std::pow(p.cutEnd / v->cut, 32.f / (ct * SR)) : 1;
    v->f.clear(); v->f.set(p.ftype, v->cut, p.q); float longest = 0;
    for (int i = 0; i < p.nosc; i++) { v->ph[i] = 0; v->mult[i] = p.o[i].mult * cents(p.o[i].det); v->amp[i] = p.o[i].amp; float d = dur * p.o[i].dec; longest = std::max(longest, d); v->k[i] = p.mode == PERC ? std::exp(-9.21034f / (d * SR)) : 1; }
    v->life = p.mode == PERC ? (int)((longest + p.att + .02f) * SR) : 0x7fffffff;
    v->ns = p.strike / p.gain; v->nsK = std::exp(-9.21034f / (.012f * SR)); if (p.strike > 0) { v->nf.clear(); v->nf.set(Biquad::BP, std::min(16000.f, f * 4), 1.5f); }
    v->bz = p.buzz / p.gain; v->bzK = std::exp(-9.21034f / (.18f * SR)); if (p.buzz > 0) { v->bf.clear(); v->bf.set(Biquad::BP, std::min(16000.f, f * 2), 6); }
    if (p.ksT > 0) { // corde pincée
      float P = SR / f, t60 = std::max(.1f, std::round(p.ksT * e.dur * 4) / 4); int N = std::clamp((int)P, 2, KS - 4); float exc[KS], lp = 0, a = .12f + p.ksB * .85f;
      for (int i = 0; i < N; i++) { lp += a * (v->r.next() - lp); exc[i] = lp; }
      int pd = std::max(1, (int)std::lround(p.ksP * N)); v->ks.fill(0); float pk = 1e-6f, x1 = 0, y1 = 0;
      for (int i = 0; i < N; i++) { float s = exc[i] - (i >= pd ? exc[i - pd] * .9f : 0); v->ks[i] = s; float o = s - x1 + .995f * y1; x1 = s; y1 = o; pk = std::max(pk, std::fabs(o)); }
      for (int i = N; i < N + pd && i < KS; i++) v->ks[i] = -exc[i - pd] * .9f; // queue de l'excitation
      for (int i = 0; i < KS; i++) v->ks[i] *= .5f / pk;
      float D = P - .5f; v->D = std::max(1, (int)D); v->fr = D - v->D; v->rho = std::pow(10.f, -3.f / (f * t60)); v->w = 0; v->x1 = v->y1 = v->z1 = v->z2 = 0; v->life = (int)(std::min(5.f, t60 * .9f + .25f) * SR); v->nGate = 0x7fffffff;
    }
  }
  void voice(Voice& v, float* bus, int n) {
    const Patch& p = *v.p; float atk = 1.f / (std::max(p.att, .0005f) * SR);
    for (int i = 0; i < n; i++) {
      if ((v.n & 31) == 0 && v.cutK != 1) { v.cut *= v.cutK; if (v.cutK < 1 ? v.cut <= v.cutMin : v.cut >= v.cutMin) { v.cut = v.cutMin; v.cutK = 1; } v.f.set(p.ftype, v.cut, p.q); }
      float s = 0;
      if (p.ksT > 0) {
        // lecture à retard fixe dans une mémoire circulaire ; l'excitation est déjà écrite devant
        auto at = [&](int d) { return v.ks[(v.n - d) & (KS - 1)]; }; int N = v.n;
        float e = N < 2 * v.D && N < KS ? v.ks[N & (KS - 1)] : 0, y = e;
        if (N >= v.D) y += v.rho * .5f * ((1 - v.fr) * at(v.D) + (N > v.D ? at(v.D + 1) : 0) + (N > v.D + 1 ? v.fr * at(v.D + 2) : 0));
        v.ks[N & (KS - 1)] = y; float o = y - v.x1 + .995f * v.y1; v.x1 = y; v.y1 = o; s = o; v.env = 1;
        int left = v.life - v.n; if (left < 9600) s *= std::max(0, left) / 9600.f;
      } else {
        float vb = 1; if (v.vib > 0) { v.lfoV += p.vibR / SR; if (v.lfoV >= 1) v.lfoV -= 1; vb = 1 + .01f * v.vib * std::sin(TAU * v.lfoV); }
        if (v.gl != 0) { v.inc *= v.gl; if (v.gl > 1 ? v.inc >= v.incTo : v.inc <= v.incTo) { v.inc = v.incTo; v.gl = 0; } }
        if (v.dropK != 1) { v.drop *= v.dropK; if (v.dropK < 1 ? v.drop <= 1 : v.drop >= 1) { v.drop = 1; v.dropK = 1; } }
        float base = v.inc * v.drop * vb, fm = 0;
        if (p.fmI > 0) { v.fmPh += v.inc * p.fmR; if (v.fmPh >= 1) v.fmPh -= 1; if (v.fmA > .02f) v.fmA *= v.fmK; fm = v.inc * v.fmA * std::sin(TAU * v.fmPh); }
        bool grow = v.env < 1 && !v.rel;
        for (int j = 0; j < p.nosc; j++) {
          float d = base * v.mult[j]; if (d >= .48f) continue; s += v.amp[j] * wave(p.o[j].w, v.ph[j], d);
          v.ph[j] += d + (j == 0 ? fm : 0); if (v.ph[j] >= 1) v.ph[j] -= 1; else if (v.ph[j] < 0) v.ph[j] += 1; if (!grow) v.amp[j] *= v.k[j];
        }
        if (grow) v.env = std::min(1.f, v.env + atk);
        if (p.shape > 0) s = std::tanh(p.shape * std::clamp(s, -1.f, 1.f));
        if (v.auxK > 0 && v.n >= v.auxAt) v.aux += v.auxK * (p.tgt - v.aux);
        if (v.n >= v.nGate) v.rel = true; if (v.rel) v.env *= v.relK;
        s *= v.env * v.aux;
        if (v.ns > 1e-4f) { s += v.nf.run(v.r.next()) * v.ns; v.ns *= v.nsK; }
        if (v.bz > 1e-4f) { s += v.bf.run(v.r.next()) * v.bz; v.bz *= v.bzK; }
      }
      if (v.trem > 0) { v.lfoT += p.tremR / SR; if (v.lfoT >= 1) v.lfoT -= 1; s *= 1 - v.trem * .5f + v.trem * .5f * std::sin(TAU * v.lfoT); }
      s = v.f.run(s); if (v.fadeK > 0) v.fade *= v.fadeK;
      bus[i] += s * v.g * v.fade; v.n++;
      if (v.n >= v.life || (v.rel && v.env < 5e-5f) || v.fade < 1e-4f) { v.on = false; return; }
    }
  }
  void block(float* out, int n) {
    float b[NBUS][BLK] = {}, cl[BLK] = {}; int act = 0;
    for (auto& v : pool) if (v.on) { act++; voice(v, b[v.bus], n); }
    for (auto& v : sv) if (v.on) { act++; const auto& p = syn[v.slot]; v.run(p, b[v.bus], n); }
    for (auto& v : sm) if (v.on) { act++; if (!v.run(sons, b[v.bus], n)) { v.on = false; sons.usages[v.k]--; } }
    notes.store(act, std::memory_order_relaxed);
    for (auto& h : hits) if (h.s >= 0) { auto [o, len] = index[h.s]; const int16_t* s = &bank[o]; int m = std::min(n, len - h.p); for (int i = 0; i < m; i++) { if (h.coupe) h.f *= .995f; b[h.bus][i] += s[h.p + i] * h.g * h.f * (1.f / 32768.f); } h.p += m; if (h.p >= len || h.f < 1e-4f) h.s = -1; }
    for (auto& c : plays) if (c.c >= 0) { auto& k = clips[c.c]; int av = k.avail.load(std::memory_order_acquire);
      for (int i = 0; i < n; i++) { if (c.p >= c.len) { c.c = -1; break; } if (c.stop) { c.fade -= 1 / (.01f * SR); if (c.fade <= 0) { c.c = -1; break; } }
        float e = std::min(1.f, std::min(c.p + 1, c.len - c.p) / 240.f); c.g += .002f * (c.gT - c.g); if (c.p < av) cl[i] += k.b[c.p] * e * c.g * c.fade; c.p++; } }
    vfx.run(cl, n, par[P_BEAT].v);
    float pk = 0; const float ks = tauK(.05f); fxPrep(n); bool tp = tapOn.load(std::memory_order_acquire); uint32_t tw = tapW.load(std::memory_order_relaxed), tr = tapR.load(std::memory_order_acquire);
    for (int i = 0; i < n; i++) {
      float g[9]; for (int j = 0; j < 9; j++) g[j] = par[j].step(ks);
      float w = b[HARP][i] * g[P_HARP] + b[CHORD][i] * g[P_CHORD] + b[MEL][i] * g[P_MEL] + b[SYN][i], c = cl[i] * g[P_CLIPS], d = w + c + b[BASS][i] * g[P_BASS] + b[DRUM][i] * g[P_DRUM] + b[MELSEC][i] * g[P_MEL] + b[HARPSEC][i] * g[P_HARP], rl, rr;
      room.run(w + c * .5f, rl, rr); kill += (killing ? .002f : .01f) * ((killing ? 0.f : 1.f) - kill);
      float m = g[P_MASTER] * kill, L = (d * g[P_DRY] + rl * g[P_WET]) * m, R = (d * g[P_DRY] + rr * g[P_WET]) * m;
      fxRun(L, R); if (brut) { out[2 * i] = L; out[2 * i + 1] = R; continue; } float cg = cOut.gain(std::max(std::fabs(L), std::fabs(R))); L *= cg; R *= cg; lim2.run(L, R); L = lim(L); R = lim(R);
      out[2 * i] = L; out[2 * i + 1] = R; pk = std::max(pk, std::max(std::fabs(L), std::fabs(R)));
      if (tp && tw - tr + 2 <= tap.size()) { tap[tw++ & (tap.size() - 1)] = L; tap[tw++ & (tap.size() - 1)] = R; }
    }
    tapW.store(tw, std::memory_order_release); if (killing && kill < 1e-3f) { vfx.vide(); for (auto& v : pool) v.on = false; for (auto& v : sv) v.on = false; for (auto& v : sm) if (v.on) { v.on = false; sons.usages[v.k]--; } for (auto& h : hits) h.s = -1; for (auto& p : plays) p.c = -1; killing = false; kill = 0; }
    peak.store(std::max(pk, peak.load() * .97f));
  }
  static float lim(float x) { float a = std::fabs(x); if (a <= .85f) return x; float y = .85f + .15f * std::tanh((a - .85f) / .15f); return x < 0 ? -y : y; }

  // ---- 8 effets, dans l'ordre de la version web ----
  float X[8]{}; float pre = 1, post = 0; bool act[8]{};
  void fxPrep(int n) {
    float k = 1 - std::exp(-n / (.05f * SR)); double beat = par[P_BEAT].v, bar = par[P_BAR].v;
    for (int i = 0; i < 8; i++) { X[i] = fx[i].step(k); act[i] = X[i] > .002f; }
    if (act[0]) for (int i = 0; i < 6; i++) { float r = .15f * std::pow(70.f, X[0]) * (1 + i * .03f); lf[i] += r * n / SR; lf[i] -= std::floor(lf[i]); float f = (900 + 820 * std::sin(TAU * lf[i])) * (1 + i * .15f); ap[0][i].set(Biquad::AP, f, .6f); ap[1][i].set(Biquad::AP, f, .6f); }
    if (act[1]) { swP += n / SR / bar; swP -= std::floor(swP); float fc = 6000 * std::pow(.06f, X[1]), f = fc * (1 + .85f * std::sin(TAU * swP)); sw[0].set(Biquad::LP, f, 2 + X[1] * 14); sw[1].set(Biquad::LP, f, 2 + X[1] * 14); }
    if (act[2]) { pre = 1 + X[2] * 24; post = .4f / (1 + X[2] * 4); tone[0].set(Biquad::LP, 9000 - X[2] * 5000, 1); tone[1].set(Biquad::LP, 9000 - X[2] * 5000, 1); }
    if (act[5]) { delTail = (int)(SR * 6); dlp[0].set(Biquad::LP, 3500, 1); dlp[1].set(Biquad::LP, 3500, 1); } else if (delTail > 0) { delTail -= n; if (delTail <= 0) { std::fill(dl.begin(), dl.end(), 0.f); std::fill(dr.begin(), dr.end(), 0.f); } }
    dT.set(std::min(1.95f, (float)beat * .75f) * SR); if (dT.v < 1) dT.jump(dT.to);
    if (act[6]) hallTail = (int)(SR * 6); else if (hallTail > 0) { hallTail -= n; if (hallTail <= 0) hall.clear(); }
    if (act[7]) cFx.set(-10 - X[7] * 30, 2 + X[7] * 10);
    beatPos = beat > 0 ? (pos / (double)SR - anchor) / beat : 0; beatPos -= std::floor(beatPos); beatInc = beat > 0 ? 1 / (beat * SR) : 0;
  }
  double beatPos = 0, beatInc = 0;
  float frac(const std::vector<float>& b, int w, float d) { int i = (int)d; float f = d - i; int s = (int)b.size(); int a = w - i; if (a < 0) a += s; int c = a - 1; if (c < 0) c += s; return b[a] * (1 - f) + b[c] * f; }
  void fxRun(float& L, float& R) {
    if (act[0]) { float a = L + fbL[0][fbi] * (.35f + X[0] * .3f), c = R + fbR[0][fbi] * (.35f + X[0] * .3f); for (int i = 0; i < 6; i++) { a = ap[0][i].run(a); c = ap[1][i].run(c); } fbL[0][fbi] = std::clamp(a, -4.f, 4.f); fbR[0][fbi] = std::clamp(c, -4.f, 4.f); fbi = (fbi + 1) % BLK; float e = std::min(1.f, X[0] * 50); L += e * (.8f * L + .8f * a - L); R += e * (.8f * R + .8f * c - R); }
    if (act[1]) { float e = std::min(1.f, X[1] * 50); L += e * (sw[0].run(L) - L); R += e * (sw[1].run(R) - R); }
    if (act[2]) { float e = std::min(1.f, X[2] * 50); L += e * (drive(0, L) - L); R += e * (drive(1, R) - R); }
    if (act[3]) { float g = 1 - X[3] * .9f * (float)(1 - beatPos); L *= g; R *= g; } beatPos += beatInc; if (beatPos >= 1) beatPos -= 1;
    vl[vi] = L; vr[vi] = R; if (act[4]) { vibP += 5.5f / SR; if (vibP >= 1) vibP -= 1; float d = (.01f + X[4] * .004f * std::sin(TAU * vibP)) * SR, e = std::min(1.f, X[4] * 50); L += e * (frac(vl, vi, d) - L); R += e * (frac(vr, vi, d) - R); } vi = (vi + 1) & 4095;
    if (delTail > 0) { float d = std::max(1.f, dT.step(.0001f)), a = dlp[0].run(frac(dl, di, d)), c = dlp[1].run(frac(dr, di, d)), fb = act[5] ? .2f + X[5] * .5f : .3f; int w = di + 1 >= (int)dl.size() ? 0 : di + 1; dl[w] = (act[5] ? L : 0) + a * fb; dr[w] = (act[5] ? R : 0) + c * fb; di = w; L += a * std::max(X[5], 0.f) * .6f; R += c * std::max(X[5], 0.f) * .6f; }
    if (hallTail > 0) { float a, c; hall.run(act[6] ? (L + R) * .5f : 0, a, c); L = L * (1 - X[6] * .3f) + a * X[6] * .9f; R = R * (1 - X[6] * .3f) + c * X[6] * .9f; }
    if (act[7]) { float g = cFx.gain(std::max(std::fabs(L), std::fabs(R))) * (1 + X[7] * 1.5f), e = std::min(1.f, X[7] * 50); L += e * (L * g - L); R += e * (R * g - R); }
  }
  float drive(int c, float x) { // sur-échantillonnage ×2 : moins de repliement
    x *= pre; auto t = [](float y) { return std::tanh(3 * std::clamp(y, -1.f, 1.f)) * 1.00496f; }; float m = .5f * (x + (float)lastDrive[c]); lastDrive[c] = x; return tone[c].run(.5f * (t(m) + t(x))) * post;
  }
};
}  // namespace ruthi
