// Le synthé façon Moog : 2 ondes + grave + souffle, filtre en échelle, 2 enveloppes, une ondulation.
// Les réglages restent entre 0 et 1, comme à l'écran ; une note tenue suit les potards sans à-coup.
#pragma once
#include <atomic>
#include "dsp.h"
namespace ruthi {
constexpr int NSYN = 96, SYN0 = 100, SVOICES = 24, SPOOL = 32; // recette 100 + n° de son dans l'ordre « N »
enum SP { S_W1, S_W2, S_MIX, S_DET, S_SUB, S_NOISE, S_CUT, S_RES, S_ENV, S_A, S_D, S_S, S_R, S_LFO, S_DEP, S_DEST, S_MONO, S_GL, S_VOL, NSP };
struct SynthPatch { std::array<std::atomic<float>, NSP> p{}; float operator[](int i) const { return p[i].load(std::memory_order_relaxed); } };
inline float synT(float x) { return .004f + 3 * x * x * x; }

// Filtre passe-bas 24 dB en échelle, retour calculé sans retard, saturation douce à l'entrée.
struct Ladder {
  float s[4]{}; void clear() { s[0] = s[1] = s[2] = s[3] = 0; }
  float run(float x, float G, float k) {
    float h = 1 - G, S = ((s[0] * G + s[1]) * G + s[2]) * G * h + s[3] * h, u = (x - k * S) / (1 + k * G * G * G * G); u = std::tanh(u);
    for (float& z : s) { float v = (u - z) * G, y = v + z; z = y + v; u = y; } return u;
  }
};
struct SynthVoice {
  static constexpr int T = 16; bool on = false, rel = false; int id = 0, bus = 0, slot = 0; uint32_t age = 0; int n = 0, gate = 0; float g = 0, fade = 1, fadeK = 0;
  float note = 0, to = 0, slide = 0, amp = 0, fe = 0, lfo = 0; bool rise = true; float ph[3]{}, inc[3]{}, m[4]{}, G = 0, dG = 0, k = 0, cut = 0; int left = 0; Ladder f; Rng r;
  void start(const SynthPatch& p, float nt, float from, float gain, float dur, uint32_t seed) {
    on = true; rel = false; n = 0; gate = dur > 0 ? (int)(dur * SR) : 0x7fffffff; g = gain; fade = 1; fadeK = 0; rise = from <= 0; amp = rise ? 0 : std::max(.05f, p[S_S]); fe = rise ? 0 : p[S_S] * .5f;
    note = from > 0 ? from : nt; go(p, nt); f.clear(); r.s = seed | 1; for (int i = 0; i < 3; i++) ph[i] = i * .37f; left = 0; lfo = 0; cut = -1;
  }
  void go(const SynthPatch& p, float nt) { to = nt; slide = (to - note) / (synT(p[S_GL] * .5f) * SR / T); }
  void tick(const SynthPatch& p) { // toutes les 16 valeurs : enveloppes, ondulation, hauteur, filtre
    const float q = cut < 0 ? 1 : .03f, dt = T / SR;
    auto near = [&](float& v, float x) { v += q * (x - v); }; near(m[0], (1 - p[S_MIX]) * .6f); near(m[1], p[S_MIX] * .6f); near(m[2], p[S_SUB] * .35f); near(m[3], p[S_NOISE] * .4f); near(k, p[S_RES] * 3.7f); cut += (cut < 0 ? 1 : .06f) * ((cut < 0 ? p[S_CUT] + 1 : p[S_CUT]) - cut);
    if (slide != 0) { note += slide; if ((slide > 0) == (note >= to)) { note = to; slide = 0; } }
    lfo += .1f * std::pow(150.f, p[S_LFO]) * dt; lfo -= std::floor(lfo); float w = std::sin(TAU * lfo), dep = p[S_DEP]; bool pitch = p[S_DEST] > .5f; float vb = pitch ? w * dep * dep * 3 : 0;
    float a = synT(p[S_A]), d = (synT(p[S_D]) + .02f) / 3; if (n >= gate) rel = true;
    if (rise) { fe = std::min(1.f, fe + dt / a); if (fe >= 1) rise = false; } else fe += (1 - std::exp(-dt / d)) * (p[S_S] * .5f - fe);
    inc[0] = midiHz(note + vb - p[S_DET] * .08f) / SR; inc[1] = midiHz(note + vb + p[S_DET] * .45f) / SR; inc[2] = midiHz(note + vb - 12) / SR;
    float hz = 60 * std::exp2(std::min(1.f, cut) * 7.6439f + p[S_ENV] * 5 * fe + (pitch ? 0 : w * dep * 2.5f)), t = std::tan(3.14159f * std::clamp(hz, 25.f, 18000.f) / SR), x = t / (1 + t);
    if (n == 0) G = x; dG = (x - G) / T;
    ca = 1 / (a * SR); cd = 1 - std::exp(-1 / (d * SR)); cs = p[S_S]; cr = std::exp(-4 / ((synT(p[S_R]) + .02f) * SR)); w1 = (int)p[S_W1]; w2 = (int)p[S_W2];
  }
  float ca = 0, cd = 0, cs = 0, cr = 0; int w1 = 0, w2 = 0; bool up = true;
  void run(const SynthPatch& p, float* o, int len) {
    static constexpr int W[4] = {SAW, SQUARE, TRI, SINE};
    for (int i = 0; i < len; i++) {
      if (left == 0) { tick(p); left = T; if (n == 0) up = rise; } left--;
      if (rel) amp *= cr; else if (up) { amp += ca; if (amp >= 1) { amp = 1; up = false; } } else amp += cd * (cs - amp);
      float s = m[0] * wave(W[w1 & 3], ph[0], std::min(.49f, inc[0])) + m[1] * wave(W[w2 & 3], ph[1], std::min(.49f, inc[1])) + m[2] * wave(SQUARE, ph[2], std::min(.49f, inc[2])) + m[3] * r.next();
      for (int j = 0; j < 3; j++) { ph[j] += std::min(.49f, inc[j]); if (ph[j] >= 1) ph[j] -= 1; }
      G += dG; s = f.run(s * 1.2f, G, k) * (1 + k * .45f); if (fadeK > 0) fade *= fadeK; o[i] += s * amp * g * fade; n++;
      if ((rel && amp < 5e-5f) || fade < 1e-4f) { on = false; return; }
    }
  }
};
}  // namespace ruthi
