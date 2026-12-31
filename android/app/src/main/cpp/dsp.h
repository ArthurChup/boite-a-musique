// Briques de calcul du son (sans dépendance Android).
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>
namespace ruthi {
constexpr float SR = 48000.f, TAU = 6.2831853f;
inline float midiHz(float n) { return 440.f * std::exp2((n - 69.f) / 12.f); }
inline float cents(float c) { return std::exp2(c / 1200.f); }
inline float tauK(float t) { return 1.f - std::exp(-1.f / (std::max(t, 1e-4f) * SR)); }
struct Rng { uint32_t s = 0x9E3779B9; float next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (int32_t)s * 4.6566129e-10f; } };
struct Smooth { float v = 0, to = 0; void set(float x) { to = x; } void jump(float x) { v = to = x; } float step(float k) { return v += k * (to - v); } };

inline float blep(float p, float d) {
  if (p < d) { p /= d; return p + p - p * p - 1.f; }
  if (p > 1.f - d) { p = (p - 1.f) / d; return p * p + p + p + 1.f; }
  return 0.f;
}
enum Wave { SINE = 0, TRI = 1, SAW = 2, SQUARE = 3 };
inline float wave(int w, float p, float d) {
  switch (w) {
    case SINE: return std::sin(TAU * p);
    case TRI: return p < .25f ? 4 * p : p < .75f ? 2 - 4 * p : 4 * p - 4;
    case SAW: { float q = p + .5f; if (q >= 1) q -= 1; return .851f * (2 * q - 1 - blep(q, d)); }
    default: { float q = p + .5f; if (q >= 1) q -= 1; return .851f * ((p < .5f ? 1.f : -1.f) + blep(p, d) - blep(q, d)); }
  }
}
// Mêmes formules de filtres que Web Audio (Q en dB pour passe-bas / passe-haut)
struct Biquad {
  enum T { LP = 0, BP = 1, HP = 2, AP = 3 };
  float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  void clear() { x1 = x2 = y1 = y2 = 0; }
  void set(int t, float f, float q) {
    float w = TAU * std::clamp(f, 10.f, SR * .49f) / SR, c = std::cos(w), s = std::sin(w);
    float Q = (t == LP || t == HP) ? std::pow(10.f, q / 20.f) : std::max(q, 1e-3f), al = s / (2 * Q), a0 = 1 + al;
    if (t == LP) { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (t == HP) { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
    else if (t == BP) { b0 = al; b1 = 0; b2 = -al; } else { b0 = 1 - al; b1 = -2 * c; b2 = 1 + al; }
    float i = 1 / a0; b0 *= i; b1 *= i; b2 *= i; a1 = -2 * c * i; a2 = (1 - al) * i;
  }
  float run(float x) { float y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }
};

// Réverbération : 8 retards mêlés, sortie stéréo. « energie » : énergie de la réponse, calée sur celle de la version web.
class Reverb {
  std::array<std::vector<float>, 8> d; std::array<int, 8> p{}; std::array<float, 8> g{}, lp{}; float damp, norm = 1;
 public:
  Reverb(float size, float t60, float dampK, float energie) : damp(dampK) {
    const float t[8] = {.0297f, .0353f, .0411f, .0457f, .0533f, .0617f, .0677f, .0751f};
    for (int i = 0; i < 8; i++) { d[i].assign((size_t)(SR * t[i] * size) | 1, 0.f); g[i] = std::pow(10.f, -3.f * d[i].size() / (SR * t60)); }
    double e = 0; float l, r; for (int i = 0; i < (int)(SR * t60 * 1.2f); i++) { run(i == 0 ? 1.f : 0.f, l, r); e += .5 * (l * l + r * r); }
    norm = std::sqrt(energie / (float)std::max(e, 1e-12)); clear();
  }
  void clear() { for (auto& x : d) std::fill(x.begin(), x.end(), 0.f); lp.fill(0); }
  void run(float x, float& l, float& r) {
    float y[8], s = 0; for (int i = 0; i < 8; i++) { lp[i] += damp * (d[i][p[i]] * g[i] - lp[i]); y[i] = lp[i]; s += y[i]; } s *= .25f; x += 1e-18f;
    for (int i = 0; i < 8; i++) { d[i][p[i]] = y[i] - s + ((i & 1) ? -x : x); if (++p[i] >= (int)d[i].size()) p[i] = 0; }
    l = (y[0] - y[2] + y[4] - y[6]) * norm; r = (y[1] - y[3] + y[5] - y[7]) * norm;
  }
};
// Compresseur à genou doux, avec rattrapage de volume comme celui de Web Audio
struct Comp {
  float thr = -24, ratio = 12, knee = 30, env = 0, mk = 1, atk = tauK(.003f), rel = tauK(.12f);
  float curve(float x) const { float o = x - thr; if (o <= 0) return x; float s = 1 / ratio - 1; if (o < knee) return x + s * o * o / (2 * knee); return x + s * (o - knee / 2); }
  void set(float t, float r) { thr = t; ratio = r; mk = std::pow(10.f, -.6f * curve(0) / 20.f); }
  Comp() { set(-24, 12); }
  float gain(float pk) { env += (pk > env ? atk : rel) * (pk - env); if (env < 1e-3f) return mk; float x = 20 * std::log10(env); return mk * std::pow(10.f, (curve(x) - x) / 20.f); }
};
}  // namespace ruthi
