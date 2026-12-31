// Pire cas : chargements et libérations pendant que ça joue, voix maximales. charge dossier-sons
#include "../app/src/main/cpp/protocole.h"
#include <chrono>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <iterator>
using namespace ruthi; using H = std::chrono::steady_clock;
int main(int, char** a) {
  auto e = std::make_unique<Engine>(); std::vector<std::string> n; for (auto& f : std::filesystem::directory_iterator(a[1])) if (f.path().extension() == ".son") n.push_back(f.path().stem()); std::sort(n.begin(), n.end()); int N = (int)n.size(); std::string d = a[1];
  auto lit = [d](const std::string& x) -> Inst* { std::ifstream f(d + "/" + x + ".son", std::ios::binary); std::vector<uint8_t> b((std::istreambuf_iterator<char>(f)), {}); return lireSon(b.data(), b.size()); };
  double t0 = 0, pire = 0; size_t oct = 0; std::string lent; for (auto& x : n) { auto h = H::now(); auto* p = lit(x); double s = std::chrono::duration<double>(H::now() - h).count(); if (!p) { printf("FAUX %s illisible\n", x.c_str()); return 1; } oct += p->oct; t0 += s; if (s > pire) { pire = s; lent = x; } delete p; }
  printf("%d sons, %.0f Mo décodés, chargement moyen %.0f ms, le plus long %.0f ms (%s)\n", N, oct / 1e6, t0 / N * 1000, pire * 1000, lent.c_str());
  e->sons.budget = 90u << 20; Rng r; r.s = 7; float o[384]; int64_t maxMem = 0; int maxN = 0; bool nan = false; double tr = 0; int nb = 0; char b[200]; auto deb = H::now();
  while (std::chrono::duration<double>(H::now() - deb).count() < 12) { // le moteur tourne en temps réel ou presque, la liste change sans cesse
    if (nb % 12 == 0) { std::vector<std::pair<int, std::string>> l; for (int i = 0; i < 6; i++) { int k = (int)((r.next() * .5f + .5f) * (N - 1)); l.push_back({k, n[k]}); } e->sons.veut(l, lit);
      for (auto& [k, x] : l) for (int j = 0; j < 4; j++) { snprintf(b, sizeof b, "N0,0,%d,%d,0,%d,0.1,%g,0,0", 200 + k, nb + j + 1, 40 + j * 7, j % 2 ? 0.0 : 1.5); ordres(b, *e); if (nb > 300) { snprintf(b, sizeof b, "R%d,0,0.1", nb - 300 + j + 1); ordres(b, *e); } } }
    if (nb % 900 == 899) ordres("K", *e);
    auto h = H::now(); e->render(o, 192); double s = std::chrono::duration<double>(H::now() - h).count(); tr += s; nb++; for (float x : o) if (!std::isfinite(x)) nan = true; maxN = std::max(maxN, e->notes.load()); maxMem = std::max(maxMem, e->sons.memoire.load()); std::this_thread::sleep_for(std::chrono::microseconds(1500)); }
  ordres("K", *e); for (int i = 0; i < 100; i++) e->render(o, 192); int u = 0; for (auto& x : e->sons.usages) u += x.load();
  printf("%d blocs de 4 ms, travail moyen %.1f %%, notes max %d, mémoire max %.0f Mo (budget 90)\n", nb, 100 * tr / (nb * .004), maxN, maxMem / 1e6);
  printf("%s usages revenus à zéro (%d)\n%s aucune valeur invalide\n", u ? "FAUX" : "ok  ", u, nan ? "FAUX" : "ok  "); return u || nan; }
