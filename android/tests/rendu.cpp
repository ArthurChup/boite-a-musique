// Rejoue des ordres sans tablette : rendu < ordres.txt > son.f32   (lignes « @t » : avancer jusqu'à t secondes)
#include "../app/src/main/cpp/protocole.h"
#include <chrono>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
using namespace ruthi;
static void sonsDe(Engine& e, char** a, const std::string& l) { // « #n°:nom,… » : charge et attend
  std::vector<std::pair<int, std::string>> v; std::string x; for (char c : l + ",") if (c == ',') { v.push_back({std::atoi(x.c_str()), x.substr(x.find(':') + 1)}); x.clear(); } else x += c; int n = (int)v.size(); std::string d = std::string(a[1]).substr(0, std::string(a[1]).rfind('/')) + "/sons/";
  e.sons.budget = 2000u << 20; e.sons.veut(v, [d](const std::string& n) -> Inst* { std::ifstream f(d + n + ".son", std::ios::binary); std::vector<uint8_t> b((std::istreambuf_iterator<char>(f)), {}); return lireSon(b.data(), b.size()); }); for (int i = 0; i < 4000 && e.sons.prets < n; i++) std::this_thread::sleep_for(std::chrono::milliseconds(5)); if (e.sons.prets < n) fprintf(stderr, "sons prêts %d/%d\n", e.sons.prets.load(), n); }
int main(int c, char** a) {
  auto e = std::make_unique<Engine>(); std::ifstream b(a[1], std::ios::binary); std::vector<uint8_t> d((std::istreambuf_iterator<char>(b)), {}); if (!banque(d.data(), d.size(), *e)) { fprintf(stderr, "banque illisible\n"); return 1; }
  e->brut = c > 2; std::string l; float o[384]; double cpu = 0, maxB = 0; long nb = 0; int maxN = 0;
  while (std::getline(std::cin, l)) { if (l[0] == '#') { sonsDe(*e, a, l.substr(1)); continue; } if (l[0] != '@') { ordres(l.c_str(), *e); continue; } double t = std::atof(l.c_str() + 1);
    while (e->clock < t) { auto x = std::chrono::steady_clock::now(); e->render(o, 192); double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - x).count(); cpu += s; maxB = std::max(maxB, s); nb++; maxN = std::max(maxN, e->notes.load()); fwrite(o, 4, 384, stdout); } }
  fprintf(stderr, "%.1f s de son, travail moyen %.1f %%, notes max %d, ordres perdus %d\n", nb * .004, 100 * cpu / (nb * .004), maxN, e->dropped.load()); }
