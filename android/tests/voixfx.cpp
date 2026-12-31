// Filtres de la voix : voixfx entrée.f32 [sortie.f32] — niveau, crête, fondu entre filtres, silence rendu au silence. Limiteur final.
#include "../app/src/main/cpp/voixfx.h"
#include <chrono>
#include <cstdio>
using namespace ruthi;
int main(int c, char** a) {
  int bad = 0; auto ok = [&](bool v, const char* n) { if (!v) bad++; printf("%s %s\n", v ? "ok  " : "FAUX", n); };
  std::vector<float> x; if (FILE* f = std::fopen(a[1], "rb")) { float v; while (std::fread(&v, 4, 1, f) == 1) x.push_back(v); std::fclose(f); } if (x.empty()) return 1;
  auto rms = [](const std::vector<float>& v) { double s = 0; for (float y : v) s += y * y; return std::sqrt(s / v.size()); }; FILE* o = c > 2 ? std::fopen(a[2], "wb") : nullptr; double r0 = rms(x);
  const char* nom[] = {"naturelle", "ouverture", "téléphone", "robot", "écho"}; float dose[] = {0, .35f, .6f, 1, .4f};
  VoixFx f; for (int t = 0; t < VoixFx::NT; t++) for (float d : {dose[t], 0.f, 1.f}) { f.voulu = t; f.dose = d; std::vector<float> y = x; auto t0 = std::chrono::steady_clock::now(); for (size_t i = 0; i + 128 <= y.size(); i += 128) f.run(&y[i], 128, .5f);
    double ms = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(), r = rms(y); float pk = 0; bool fini = true; for (float v : y) { pk = std::max(pk, std::fabs(v)); fini &= std::isfinite(v); }
    printf("     %-10s dose %.2f : niveau %+.1f dB, crête %.2f, travail %.2f %%\n", nom[t], d, 20 * std::log10(r / r0), pk, 100 * ms / (y.size() / SR)); ok(fini && pk < 1.6f && std::fabs(20 * std::log10(r / r0)) < (t == 1 && d < .3f ? 14 : 7), nom[t]); if (o && d == dose[t]) std::fwrite(y.data(), 4, y.size(), o); if (t == 0) break; }
  { VoixFx g; float m = 0, p = 0; for (int b = 0; b < 3000; b++) { float z[128]; for (int i = 0; i < 128; i++) z[i] = .3f * std::sin(TAU * 200 * (b * 128 + i) / SR); g.voulu = (b / 60) % 5; g.dose = .5f; g.run(z, 128, .5f); for (float v : z) { if (g.type != VoixFx::ROBOT) m = std::max(m, std::fabs(v - p)); p = v; } } printf("     plus grand saut %.3f (son seul : %.3f)\n", m, .3f * TAU * 200 / SR); ok(m < .05f, "changer de filtre ne claque pas"); }
  { Limiteur l; Rng r; float pk = 0, e = 0; for (int i = 0; i < 480000; i++) { float amp = (i / 24000) % 2 ? 2.5f : .5f, L = amp * std::sin(TAU * 60 * i / SR), R = L * .5f, L0 = L; l.run(L, R); pk = std::max(pk, std::fabs(L)); if (i < 24000 && i > 200) e = std::max(e, std::fabs(L - .5f * std::sin(TAU * 60 * (i - 96) / SR))); } printf("     limiteur : crête %.3f, écart sous le plafond %.5f\n", pk, e); ok(pk < .9f && e < 1e-4f, "limiteur : jamais au-dessus, transparent en dessous"); }
  if (o) std::fclose(o); return bad; }
