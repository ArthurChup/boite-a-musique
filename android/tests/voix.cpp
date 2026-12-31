// Voix gardée : écrire, relire, dessiner, régler le volume.
#include "../app/src/main/cpp/protocole.h"
#include <cstdio>
using namespace ruthi;
int main() { auto e = std::make_unique<Engine>(); e->brut = true; ordres("S5,1\nS6,0\nS7,1\nS8,1", *e); std::vector<float> o(384), in(192, .5f); int bad = 0; auto ok = [&](bool c, const char* n) { if (!c) bad++; printf("%s %s\n", c ? "ok  " : "FAUX", n); };
  auto joue = [&](double t) { float p = 0; while (e->clock < t) { e->render(o.data(), 192); p = std::max(p, std::fabs(o[380])); e->capture(in.data(), 192); } return p; };
  joue(3); ok(e->clipTake(1, 1, 1, 0, 1, 0) > .4f, "voix captée"); ok(e->clipWrite(1, "/tmp/v.voix"), "écrite"); ok(e->clipRead(5, "/tmp/v.voix"), "relue"); auto s = e->clipShape(5, 10); ok(s.size() == 10 && s[4] == 50, "contour"); ok(!e->clipRead(6, "/tmp/absent"), "fichier absent refusé");
  ordres("C5,3.05,1,0", *e); joue(3.4); float a = std::fabs(o[380]); ordres("V5,0", *e); joue(3.7); float b = std::fabs(o[380]); ordres("V5,0.5", *e); joue(3.9); float c = std::fabs(o[380]); printf("%.3f %.3f %.3f\n", a, b, c); ok(a > .1f && b < .002f && std::fabs(c / a - .5f) < .02f, "volume en direct : 1, 0, 0,5"); ok(e->clipTake(7, 1, 1, .5, .9, 0) > .4f, "prise partielle"); e->clipTake(7, 2, 1, 0, .5, 0); auto z = e->clipShape(7, 10); ok(z[2] == 50 && z[7] == 50 && z[9] == 0, "deux tours dans une seule voix"); return bad; }
