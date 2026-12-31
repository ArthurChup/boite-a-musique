// Moteur son Ruthichord (essai). Aucune dépendance Android : se teste aussi sur ordinateur.
// Règles : dans render(), jamais d'allocation, de verrou, ni d'accès fichier.
#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <vector>

namespace ruthi {
constexpr int MAX_VOICES = 48, MAX_LOAD = 256, KS_LEN = 2048, MAX_BLOCK = 256;
enum Sound { OMNI = 0, HARPE = 1, MOOG = 2, RHODES = 3 };
enum Param { CUTOFF = 0, RESO, ATTACK, RELEASE, REVERB, DRUMS, TEMPO, VOLUME, MICVOL, NPARAM };

struct Cmd { enum T : uint8_t { ON, OFF, SOUND, RHYTHM, LOAD, PANIC, PARAM } t; int a; float v; };

inline float midiHz(float n) { return 440.f * std::exp2((n - 69.f) / 12.f); }
// tanh approché, borné : sature en douceur et coûte peu
inline float sat(float x) { x = std::clamp(x, -3.f, 3.f); return x * (27.f + x * x) / (27.f + 9.f * x * x); }
struct Rng { uint32_t s = 0x1234567; float next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (int32_t)s * 4.6566129e-10f; } };

// Dents de scie et carrés sans repliement (polyBLEP)
inline float blep(float p, float d) {
  if (p < d) { p /= d; return p + p - p * p - 1.f; }
  if (p > 1.f - d) { p = (p - 1.f) / d; return p * p + p + p + 1.f; }
  return 0.f;
}
struct Osc {
  float p = 0;
  float saw(float d) { p += d; if (p >= 1) p -= 1; return 2 * p - 1 - blep(p, d); }
  float square(float d) { p += d; if (p >= 1) p -= 1; float q = p + .5f; if (q >= 1) q -= 1; return (p < .5f ? 1.f : -1.f) + blep(p, d) - blep(q, d); }
  float sine(float d) { p += d; if (p >= 1) p -= 1; return std::sin(6.2831853f * p); }
};

// Filtre en échelle 4 pôles façon Moog
struct Ladder {
  float s[4] = {0, 0, 0, 0};
  void clear() { s[0] = s[1] = s[2] = s[3] = 0; }
  float run(float x, float g, float k) { // g : coupure déjà préparée, k : résonance 0..4
    float in = sat(x - k * s[3]);
    for (float& z : s) { float v = (in - z) * g; float y = v + z; z = y + v; in = y; }
    return s[3];
  }
};

struct Voice {
  bool on = false, held = false; int note = 0, sound = 0; uint32_t age = 0;
  float vel = 0, env = 0, fenv = 0, mod = 0, d = 0; bool attack = false;
  Osc o[3]; Ladder lad; float lp = 0;
  std::array<float, KS_LEN> ks{}; int w = 0, len = 1; float frac = 0, last = 0, ksPrev = 0;
};

struct Loop { // boucle micro : écrite par l'entrée, relue par la sortie, jamais les deux à la fois
  enum S { IDLE = 0, REC = 1, PLAY = 2 };
  std::vector<float> buf; std::atomic<int> len{0}, state{IDLE}; std::atomic<float> level{0}; int pos = 0;
};

class Engine {
 public:
  explicit Engine(float sampleRate) : sr(sampleRate) {
    voices.resize(MAX_VOICES); load.resize(MAX_LOAD); loop.buf.resize((size_t)(sr * 60));
    const float def[NPARAM] = {.55f, .35f, .02f, .35f, .3f, .75f, .52f, .75f, .8f};
    for (int i = 0; i < NPARAM; i++) par[i] = def[i];
    for (size_t i = 0; i < rev.size(); i++) rev[i].assign((size_t)(sr * revT[i]), 0.f);
    makeDrums();
  }
  float sampleRate() const { return sr; }
  // --- appelé depuis l'écran ou le MIDI (plusieurs fils possibles)
  void send(Cmd c) {
    std::lock_guard<std::mutex> l(prod);
    uint32_t h = head.load(std::memory_order_relaxed);
    if (h - tail.load(std::memory_order_acquire) >= q.size()) return;
    q[h % q.size()] = c; head.store(h + 1, std::memory_order_release);
  }
  std::atomic<int> activeVoices{0}, step{-1}; std::atomic<float> peak{0};
  Loop loop;

  // --- entrée micro (fil audio d'entrée)
  void capture(const float* in, int n) {
    float pk = 0; for (int i = 0; i < n; i++) pk = std::max(pk, std::fabs(in[i]));
    loop.level.store(std::max(pk, loop.level.load() * .9f));
    if (loop.state.load(std::memory_order_acquire) != Loop::REC) return;
    int l = loop.len.load(), m = std::min(n, (int)loop.buf.size() - l);
    if (m > 0) { std::memcpy(&loop.buf[l], in, sizeof(float) * m); loop.len.store(l + m, std::memory_order_release); }
  }

  // --- sortie (fil audio) : stéréo entrelacée
  void render(float* out, int frames) {
    drain();
    while (frames > 0) { int n = std::min(frames, MAX_BLOCK); block(out, n); out += 2 * n; frames -= n; }
  }

 private:
  float sr; std::array<Cmd, 512> q; std::atomic<uint32_t> head{0}, tail{0}; std::mutex prod;
  std::vector<Voice> voices; std::vector<Voice> load; int nLoad = 0;
  std::array<float, NPARAM> par{}; int sound = MOOG; uint32_t clock = 0; Rng rng;
  float vol = 0.5f; bool rhythm = false; double toStep = 0; int st = 0;
  struct Smp { std::vector<float> b; }; std::array<Smp, 6> smp; // grosse caisse, clap, charley, ouvert, shaker, log drum
  struct Hit { int s = -1; double p = 0; double r = 1; float v = 0; }; std::array<Hit, 24> hits{}; int hi = 0;
  const std::array<float, 8> revT{.0297f, .0371f, .0411f, .0437f, .0533f, .0617f, .0677f, .0731f};
  std::array<std::vector<float>, 8> rev; std::array<int, 8> rp{}; std::array<float, 8> rl{};

  void drain() {
    uint32_t t = tail.load(std::memory_order_relaxed), h = head.load(std::memory_order_acquire);
    for (; t != h; t++) {
      const Cmd& c = q[t % q.size()];
      switch (c.t) {
        case Cmd::ON: noteOn(c.a, c.v); break;
        case Cmd::OFF: for (auto& v : voices) if (v.on && v.held && v.note == c.a) v.held = false; break;
        case Cmd::SOUND: sound = std::clamp(c.a, 0, 3); break;
        case Cmd::RHYTHM: rhythm = c.a != 0; st = 0; toStep = 0; if (!rhythm) step.store(-1); break;
        case Cmd::LOAD: setLoad(c.a); break;
        case Cmd::PANIC: for (auto& v : voices) v.on = false; for (auto& x : hits) x.s = -1; rhythm = false; step.store(-1); break;
        case Cmd::PARAM: if (c.a >= 0 && c.a < NPARAM) par[c.a] = std::clamp(c.v, 0.f, 1.f); break;
      }
    }
    tail.store(t, std::memory_order_release);
  }
  void start(Voice& v, int note, float vel, int snd) {
    v.on = v.held = v.attack = true; v.note = note; v.vel = vel; v.sound = snd; v.age = ++clock;
    v.env = 0; v.fenv = 1; v.mod = 1; v.lp = 0; v.lad.clear(); v.d = midiHz((float)note) / sr;
    for (auto& o : v.o) o.p = .5f * (rng.next() + 1) * .99f;
    if (snd == HARPE) {
      float per = 1.f / v.d - .5f; v.len = std::clamp((int)per, 2, KS_LEN - 1); v.frac = std::clamp(per - v.len, 0.f, 1.f); v.w = 0; v.last = v.ksPrev = 0;
      float a = .25f + .6f * vel, l = 0; for (int i = 0; i < v.len; i++) { l += a * (rng.next() - l); v.ks[i] = l * 1.6f; }
    }
  }
  void noteOn(int n, float vel) {
    if (n < 12 || n > 115) return;
    Voice* best = &voices[0];
    for (auto& v : voices) { if (!v.on) { best = &v; break; } if (v.held == best->held ? v.age < best->age : !v.held) best = &v; }
    start(*best, n, vel, sound);
  }
  void setLoad(int n) {
    n = std::clamp(n, 0, MAX_LOAD); for (int i = nLoad; i < n; i++) start(load[i], 36 + i % 48, .7f, MOOG); nLoad = n;
  }
  // Rend une voix en l'additionnant dans mix ; renvoie faux quand elle est éteinte
  bool voice(Voice& v, float* mix, int n, float gain) {
    float atk = 1.f / (sr * (.002f + par[ATTACK] * par[ATTACK] * 1.5f));
    float relT = .04f + par[RELEASE] * par[RELEASE] * 4.f;
    bool pluck = v.sound == HARPE || v.sound == RHODES;
    float dec = pluck ? std::exp(-1.f / (sr * (v.held ? 1.6f : relT * .6f))) : std::exp(-1.f / (sr * (v.held ? 6.f : relT * .4f)));
    if (pluck) atk = 1.f / (sr * .002f);
    float fd = std::exp(-1.f / (sr * .35f)), md = std::exp(-1.f / (sr * .25f));
    float cut = 90.f * std::exp2(par[CUTOFF] * 6.2f + v.fenv * 2.2f + (v.note - 60) / 36.f);
    if (v.sound == OMNI) cut = 1800;
    float w = std::tan(3.14159f * std::min(cut, sr * .42f) / sr), g = w / (1 + w), k = v.sound == MOOG ? par[RESO] * 3.7f : 0;
    float a = gain * (.35f + .65f * v.vel) * .22f;
    for (int i = 0; i < n; i++) {
      if (v.attack) { v.env += atk; if (v.env >= 1) { v.env = 1; v.attack = false; } } else v.env *= dec;
      v.fenv *= fd; float s;
      switch (v.sound) {
        case MOOG: s = v.lad.run((v.o[0].saw(v.d) + v.o[1].saw(v.d * 1.0045f) + .8f * v.o[2].square(v.d * .5f)) * .55f, g, k) * (1 + k * .35f); break;
        case OMNI: s = v.lad.run(v.o[0].square(v.d) * .5f + v.o[1].sine(v.d * .5f) * .6f, g, 0) * 1.3f; break;
        case RHODES: { v.mod *= md; float m = v.o[1].sine(v.d) * (.25f + 1.5f * v.mod * v.vel); v.o[0].p += v.d; if (v.o[0].p >= 1) v.o[0].p -= 1;
          s = std::sin(6.2831853f * v.o[0].p + m) + .12f * v.mod * v.o[2].sine(std::min(v.d * 7.f, .45f)); break; }
        default: { int j = v.w + 1 >= v.len ? 0 : v.w + 1; float x = v.ks[v.w] * (1 - v.frac) + v.last * v.frac; v.last = v.ks[v.w];
          float y = .5f * (x + v.ksPrev) * .9975f; v.ksPrev = x; v.ks[v.w] = y; v.w = j; s = y * 2.2f; }
      }
      mix[i] += s * v.env * a;
    }
    return v.attack || v.env > 1e-4f;
  }
  void hit(int s, float v, double r = 1) { hits[hi] = {s, 0, r, v}; hi = (hi + 1) % (int)hits.size(); }
  void seq() { // Amapiano chargé, à dessein
    static const char *K = "x...x...x...x...", *C = "....x.......x...", *P = "xoxxoxoxxoxoxoxo", *O = "..x...x...x...x.", *H = "x.xxx.xxx.xxx.xx", *L = "...x..x..xx...x.";
    static const int ln[16] = {0, 0, 0, 0, 0, 0, 3, 0, 0, 7, 5, 0, 0, 0, -2, 0};
    int i = st; if (K[i] == 'x') hit(0, .8f); if (C[i] == 'x') hit(1, .6f); hit(4, P[i] == 'x' ? .4f : .2f);
    if (O[i] == 'x') hit(3, .28f); if (H[i] == 'x') hit(2, .3f); if (L[i] == 'x') hit(5, .8f, std::exp2(ln[i] / 12.));
    step.store(i); st = (i + 1) % 16;
  }
  void block(float* out, int n) {
    float mix[MAX_BLOCK] = {0}, dr[MAX_BLOCK] = {0}, mute[MAX_BLOCK] = {0}; int act = 0;
    for (auto& v : voices) if (v.on) { act++; v.on = voice(v, mix, n, 1.f); }
    for (int i = 0; i < nLoad; i++) { load[i].env = 1; load[i].attack = false; load[i].fenv = .5f; voice(load[i], mute, n, 1.f); }
    activeVoices.store(act);
    double stepLen = sr * 60. / (60. + par[TEMPO] * 100.) / 4.;
    if (rhythm) { // au plus une cadence par petit bloc : placée à l'échantillon près
      int done = 0; while (done < n) { if (toStep < 1) { seq(); toStep += stepLen; } int m = std::min(n - done, (int)toStep); if (m < 1) m = 1; drums(dr + done, m); toStep -= m; done += m; }
    } else drums(dr, n);
    int ls = loop.state.load(std::memory_order_acquire), ll = loop.len.load(std::memory_order_acquire);
    if (ls != Loop::PLAY) loop.pos = 0;
    float tv = par[VOLUME] * par[VOLUME] * 1.4f, wetG = par[REVERB] * .55f, dv = par[DRUMS] * par[DRUMS] * 1.3f, mv = par[MICVOL] * 2.f, pk = 0;
    for (int i = 0; i < n; i++) {
      float x = mix[i] + mute[i] * 1e-12f, mic = 0;
      if (ls == Loop::PLAY && ll > 0) {
        int f = std::min(480, ll / 2); float e = std::min(1.f, std::min(loop.pos, ll - 1 - loop.pos) / (float)std::max(1, f));
        mic = loop.buf[loop.pos] * e * mv; if (++loop.pos >= ll) loop.pos = 0;
      }
      // réverbération : 8 retards mêlés (matrice de Householder)
      float r[8], sum = 0; for (int j = 0; j < 8; j++) { r[j] = rev[j][rp[j]]; sum += r[j]; } sum *= .25f;
      float in = (x + mic * .3f) * .35f + 1e-18f;
      for (int j = 0; j < 8; j++) { float y = (r[j] - sum) * .86f + in; rl[j] += .45f * (y - rl[j]); rev[j][rp[j]] = rl[j]; if (++rp[j] >= (int)rev[j].size()) rp[j] = 0; }
      vol += .001f * (tv - vol);
      float dry = x + dr[i] * dv + mic, L = sat((dry + (r[0] + r[2] + r[4] + r[6]) * wetG) * vol), R = sat((dry + (r[1] + r[3] + r[5] + r[7]) * wetG) * vol);
      out[2 * i] = L; out[2 * i + 1] = R; pk = std::max(pk, std::max(std::fabs(L), std::fabs(R)));
    }
    peak.store(std::max(pk, peak.load() * .98f));
  }
  void drums(float* o, int n) {
    for (auto& h : hits) if (h.s >= 0) {
      auto& b = smp[h.s].b; for (int i = 0; i < n; i++) { int p = (int)h.p; if (p + 1 >= (int)b.size()) { h.s = -1; break; } float f = (float)(h.p - p); o[i] += (b[p] * (1 - f) + b[p + 1] * f) * h.v; h.p += h.r; }
    }
  }
  void makeDrums() { // percussions calculées une seule fois, puis simplement relues
    Rng z; auto mk = [&](int i, float sec, auto f) { int n = (int)(sr * sec); smp[i].b.resize(n); for (int k = 0; k < n; k++) smp[i].b[k] = f(k / sr) * std::min(1.f, (n - k) / (sr * .005f)); };
    float ph = 0; mk(0, .4f, [&](float t) { ph += (48 + 130 * std::exp(-t * 32)) / sr; return std::sin(6.2831853f * ph) * std::exp(-t * 9); });
    float b1 = 0, b2 = 0; mk(1, .25f, [&](float t) { float x = z.next(); b1 += .35f * (x - b1); b2 += .08f * (b1 - b2); float e = std::exp(-t * 22) + (t < .03f ? .6f * std::exp(-std::fmod(t, .01f) * 300) : 0.f); return (b1 - b2) * e; });
    float h1 = 0; mk(2, .06f, [&](float t) { float x = z.next(); h1 += .6f * (x - h1); return (x - h1) * std::exp(-t * 80); });
    float h2 = 0; mk(3, .3f, [&](float t) { float x = z.next(); h2 += .6f * (x - h2); return (x - h2) * std::exp(-t * 14); });
    float h3 = 0; mk(4, .09f, [&](float t) { float x = z.next(); h3 += .4f * (x - h3); return (x - h3) * std::min(1.f, t * 60) * std::exp(-t * 45); });
    float lp = 0; mk(5, .6f, [&](float t) { lp += (58 + 40 * std::exp(-t * 40)) / sr; return sat(1.8f * std::sin(6.2831853f * lp + .9f * std::exp(-t * 12) * std::sin(12.566f * lp))) * std::exp(-t * 5.5f) * .8f; });
  }
};
}  // namespace ruthi
