// Rejoue des ordres sans tablette : rendu < ordres.txt > son.f32   (lignes « @t » : avancer jusqu'à t secondes)
#include "../app/src/main/cpp/protocole.h"
#include <chrono>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
using namespace ruthi;
int main(int c, char** a) {
  auto e = std::make_unique<Engine>(); std::ifstream b(a[1], std::ios::binary); std::vector<uint8_t> d((std::istreambuf_iterator<char>(b)), {}); if (!banque(d.data(), d.size(), *e)) { fprintf(stderr, "banque illisible\n"); return 1; }
  e->brut = c > 2; std::string l; float o[384]; double cpu = 0, maxB = 0; long nb = 0; int maxN = 0;
  while (std::getline(std::cin, l)) { if (l[0] != '@') { ordres(l.c_str(), *e); continue; } double t = std::atof(l.c_str() + 1);
    while (e->clock < t) { auto x = std::chrono::steady_clock::now(); e->render(o, 192); double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - x).count(); cpu += s; maxB = std::max(maxB, s); nb++; maxN = std::max(maxN, e->notes.load()); fwrite(o, 4, 384, stdout); } }
  fprintf(stderr, "%.1f s de son, travail moyen %.1f %%, notes max %d, ordres perdus %d\n", nb * .004, 100 * cpu / (nb * .004), maxN, e->dropped.load()); }
