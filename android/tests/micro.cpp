// Vérifie qu'une voix captée est rejouée au bon instant dans la boucle.
#include "../app/src/main/cpp/protocole.h"
#include <cstdio>
using namespace ruthi;
int main() { auto e = std::make_unique<Engine>(); e->brut = true; ordres("S5,1\nS6,0\nS7,1\nS8,1", *e); std::vector<float> o(384), in(192); std::vector<float> all; const double lat = .06; int bad = 0;
  auto pas = [&](bool clap) { e->render(o.data(), 192); for (int i = 0; i < 192; i++) all.push_back(o[2 * i]); double t = e->clock; for (int i = 0; i < 192; i++) { double x = t - .004 + i / 48000. - lat; in[i] = clap && std::fabs(x - 1.5) < .0105 && x >= 1.5 ? .9f : 0; } e->capture(in.data(), 192); };
  while (e->clock < 3.0) pas(true); float pk = e->clipTake(2, 1.0, 2.0, 0, 2.0, lat); ordres("C2,3.02,1,0", *e); for (int i = 0; i < 60; i++) pas(false); e->clipTake(2, 1.0, 2.0, 0, 2.0, lat); while (e->clock < 5.5) pas(false);
  size_t i = 48000 * 3; while (i < all.size() && std::fabs(all[i]) < .2f) i++; double t = i / 48000.; bool ok = pk > .8f && std::fabs(t - 3.52) < .008; if (!ok) bad++; printf("%s voix captée à 0,500 s de la boucle, rejouée à %.3f s\n", ok ? "ok  " : "FAUX", t - 3.02);
  ordres("X-1,0", *e); e->clipFree(2); return bad; }
