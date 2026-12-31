// Filtres de la voix enregistrée, réglables pendant qu'elle joue. Le passage de l'un à l'autre se fait en fondu.
#pragma once
#include "dsp.h"
namespace ruthi {
struct VoixFx {
  enum T { RIEN = 0, OUVERTURE, TELEPHONE, ROBOT, ECHO, NT }; static constexpr int NB = 18;
  int type = 0, voulu = 0; float dose = 0, doseV = 0, mel = 0; float note[3] = {48, 55, 60};
  Biquad lp[2], hp[2], an[NB][2], sy[NB][2], son; float env[NB]{}, ph[3]{}, fr[3]{}; Rng r; std::vector<float> d = std::vector<float>(SR * 2 + 8); int di = 0; float dT = 0;
  VoixFx() { for (int b = 0; b < NB; b++) { float f = 130 * std::pow(60.f, b / (NB - 1.f)); for (int k = 0; k < 2; k++) { an[b][k].set(Biquad::BP, f, 4.2f); sy[b][k].set(Biquad::BP, f, 4.2f); } } }
  void vide() { for (auto& x : lp) x.clear(); for (auto& x : hp) x.clear(); for (int b = 0; b < NB; b++) { env[b] = 0; for (int k = 0; k < 2; k++) { an[b][k].clear(); sy[b][k].clear(); } } std::fill(d.begin(), d.end(), 0.f); }
  void run(float* x, int n, float temps) { // temps : durée d'un temps du rythme, en secondes
    if (type != voulu && mel < 1e-3f) { type = voulu; mel = 0; doseV = dose; vide(); } if (type == RIEN) return;
    const float cible = type == voulu ? 1 : 0, km = 1.f / (.03f * SR), kd = 1 - std::exp(-n / (.04f * SR)); doseV += kd * (dose - doseV); const float a = doseV;
    if (type == OUVERTURE) { float f = 260 * std::pow(60.f, a); for (auto& q : lp) q.set(Biquad::LP, f, a > .97f ? -3 : 3); }
    if (type == TELEPHONE) { for (auto& q : hp) q.set(Biquad::HP, 180 + 420 * a, -2); for (auto& q : lp) q.set(Biquad::LP, 5200 - 2700 * a, 1); }
    if (type == ROBOT) for (int k = 0; k < 3; k++) fr[k] += .3f * (midiHz(note[k]) / SR - fr[k]);
    float dt = std::clamp(temps * .75f, .08f, 1.95f) * SR; if (dT < 1) dT = dt; const float ke = 1.f / (.010f * SR);
    for (int i = 0; i < n; i++) {
      float s = x[i], y = s; mel += std::clamp(cible - mel, -km, km);
      if (type == OUVERTURE) y = lp[1].run(lp[0].run(s));
      else if (type == TELEPHONE) { y = lp[1].run(lp[0].run(hp[1].run(hp[0].run(s)))); float g = 1 + 5 * a; y = std::tanh(y * g) / std::sqrt(g) * .75f; }
      else if (type == ROBOT) { // la voix sculpte un son de synthé qui joue l'accord en cours
        float c = 0; for (int k = 0; k < 3; k++) { ph[k] += fr[k]; if (ph[k] >= 1) ph[k] -= 1; c += wave(SAW, ph[k], fr[k]); } float b = r.next(), w = 0;
        for (int k = 0; k < NB; k++) { float e = std::fabs(an[k][1].run(an[k][0].run(s))); env[k] += ke * (e - env[k]); w += sy[k][1].run(sy[k][0].run(k > 12 ? c * .6f + b * .8f : c)) * env[k]; }
        float m = std::min(1.f, .3f + a * .7f); y = s * (1 - m) + w * 11.5f * m; }
      else if (type == ECHO) { dT += .0002f * (dt - dT); int z = (int)d.size(), j = (int)dT; float f = dT - j; int p = di - j; if (p < 0) p += z; int q = p - 1; if (q < 0) q += z; float e = lp[0].run(d[p] * (1 - f) + d[q] * f); d[di] = s + e * (.25f + .45f * a); if (++di >= z) di = 0; y = s + e * (.25f + .55f * a); }
      x[i] = s + mel * (y - s);
    }
    if (type == ECHO) lp[0].set(Biquad::LP, 3800, 0);
  }
};
// Limiteur final : il voit le son 2 ms à l'avance et baisse le volume en douceur, au lieu de déformer les crêtes.
struct Limiteur {
  static constexpr int D = 96; float l[D]{}, r[D]{}, g = 1, pas = 0, but = 1; int i = 0, tient = 0; float plafond = .89f, rel = tauK(.12f);
  void run(float& L, float& R) {
    float pk = std::max(std::fabs(L), std::fabs(R)), q = pk > plafond ? plafond / pk : 1; if (!(q > 0)) q = 1e-3f;
    if (q <= but) { but = q; tient = D; pas = std::max(pas, (g - but) / D); } else if (tient > 0) tient--; else { but += rel * (q - but); if (but > q) but = q; }
    if (g > but) { g = std::max(but, g - pas); } else { g = but; pas = 0; }
    std::swap(L, l[i]); std::swap(R, r[i]); if (++i >= D) i = 0; L *= g; R *= g;
  }
};
}  // namespace ruthi
