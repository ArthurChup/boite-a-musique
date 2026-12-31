// Sons enregistrés : instruments en mémoire vive, chargés par un fil à part. Le fil audio ne lit que ce qui est déjà décodé.
#pragma once
#include <atomic>
#include <condition_variable>
#include <functional>
#include <map>
#include <string>
#include <thread>
#ifdef __ANDROID__
#include <sys/resource.h>
#endif
#include "dsp.h"
#define DR_FLAC_IMPLEMENTATION
#define DR_FLAC_NO_STDIO
#define DR_FLAC_NO_OGG
#include "dr_flac.h"
namespace ruthi {
constexpr int NINST = 96, SMP0 = 200, SMPOOL = 64, SMVOICES = 48; // sons enregistrés = recettes 200 et suivantes
enum { TENU = 0, FRAPPE = 1, TOUCHE = 2, ACCORD = 3 };
struct Zone { float note = 0; int ls = 0, le = 0, len = 0; std::vector<int16_t> x; };
struct Inst { std::vector<Zone> z; int type = 0; size_t oct = 0;
  const Zone* zone(float m) const { const Zone* b = nullptr; if (type == TOUCHE || type == ACCORD) { for (auto& k : z) if (k.note == m) return &k; return nullptr; } for (auto& k : z) if (!b || std::fabs(k.note - m) < std::fabs(b->note - m)) b = &k; return b; } };
// Fichier « RSON » : nombre de notes, type, puis par note : hauteur, début et fin de boucle, longueur, place et taille du FLAC.
inline Inst* lireSon(const uint8_t* d, size_t n) {
  if (n < 12 || std::memcmp(d, "RSON", 4)) return nullptr; int32_t h[2]; std::memcpy(h, d + 4, 8); if (h[0] < 1 || h[0] > 200 || 12 + (size_t)h[0] * 24 > n) return nullptr;
  auto in = std::make_unique<Inst>(); in->type = h[1]; in->z.resize(h[0]);
  for (int i = 0; i < h[0]; i++) { auto& z = in->z[i]; int32_t v[5]; std::memcpy(&z.note, d + 12 + i * 24, 4); std::memcpy(v, d + 16 + i * 24, 20); z.ls = v[0]; z.le = v[1]; z.len = v[2];
    if (z.len < 2 || z.len > SR * 60 || v[3] < 0 || v[4] < 0 || (size_t)v[3] + v[4] > n || z.le > z.len || z.ls < 0 || (z.le && z.ls >= z.le)) return nullptr;
    drflac* f = drflac_open_memory(d + v[3], v[4], nullptr); if (!f) return nullptr; z.x.resize(z.len); bool ok = f->channels == 1 && drflac_read_pcm_frames_s16(f, z.len, z.x.data()) == (drflac_uint64)z.len; drflac_close(f); if (!ok) return nullptr; in->oct += z.x.size() * 2; }
  return in.release();
}
class Sons {
 public:
  std::atomic<Inst*> inst[NINST]{}; std::atomic<int> usages[NINST]{}; std::atomic<int> prets{0}; std::atomic<int64_t> memoire{0};
  size_t budget = 320u << 20;
  using Lit = std::function<Inst*(const std::string&)>;
  // Liste des sons voulus, le plus utile d'abord : on charge ce qui manque, on libère les plus anciens si la mémoire dépasse le budget.
  void veut(std::vector<std::pair<int, std::string>> l, Lit lit) {
    std::lock_guard<std::mutex> g(m); liste = std::move(l); neuf = true; lire = lit; if (!fil.joinable()) fil = std::thread([this] { travaille(); }); cv.notify_one();
  }
  ~Sons() { { std::lock_guard<std::mutex> g(m); fini = true; cv.notify_one(); } if (fil.joinable()) fil.join(); for (auto& p : inst) delete p.load(); for (auto& j : jetes) delete j.second; }
 private:
  std::mutex m; std::condition_variable cv; std::thread fil; bool neuf = false, fini = false; std::vector<std::pair<int, std::string>> liste; Lit lire; std::vector<std::pair<int, Inst*>> jetes; std::map<int, bool> rates;
  void menage() { for (size_t i = 0; i < jetes.size();) { auto [k, p] = jetes[i]; if (usages[k].load() == 0) { memoire -= p->oct; delete p; jetes.erase(jetes.begin() + i); } else i++; } } // jamais tant qu'une note le lit
  void travaille() {
#ifdef __ANDROID__
    setpriority(PRIO_PROCESS, 0, 10); // ne prend jamais la place du son
#endif
    for (;;) {
      std::vector<std::pair<int, std::string>> l; Lit lit; { std::unique_lock<std::mutex> g(m); if (jetes.empty()) cv.wait(g, [&] { return neuf || fini; }); else cv.wait_for(g, std::chrono::milliseconds(500), [&] { return neuf || fini; }); if (fini) return; neuf = false; l = liste; lit = lire; }
      menage(); size_t total = 0;
      for (auto& [k, nom] : l) { { std::lock_guard<std::mutex> g(m); if (neuf || fini) break; } // la liste a changé : on repart de la plus récente
        if (k < 0 || k >= NINST || rates[k]) continue; Inst* p = inst[k].load(); if (!p) { if (total > budget) continue; p = lit(nom); if (!p) { rates[k] = true; continue; } memoire += p->oct; inst[k].store(p); prets++; }
        total += p->oct; if (total > budget && k != l.front().first) jette(k); }
      { std::lock_guard<std::mutex> g(m); if (neuf) continue; }
      if (total <= budget) for (int k = 0; k < NINST; k++) { Inst* p = inst[k].load(); if (!p) continue; bool v = false; for (auto& x : l) v |= x.first == k; if (!v) { total += p->oct; if (total > budget) jette(k); } }
      else for (int k = 0; k < NINST; k++) { bool v = false; for (auto& x : l) v |= x.first == k; if (!v) jette(k); }
      menage();
    }
  }
  void jette(int k) { Inst* p = inst[k].exchange(nullptr); if (p) { prets--; jetes.push_back({k, p}); } }
};
struct SonVoix {
  bool on = false, rel = false; int id = 0, bus = 0, k = 0, n = 0, gate = 0, att = 96; uint32_t age = 0; const Zone* z = nullptr; float m = 0, g = 0, env = 0, relK = 0, fade = 1, fadeK = 0, vib = 0, lfo = 0; double pos = 0, pas = 1; int type = 0;
  void start(int kk, float mm, float gg, float dur, float v) { on = true; rel = false; k = kk; m = mm; g = gg; n = 0; pos = 0; z = nullptr; env = 0; fade = 1; fadeK = 0; vib = v; lfo = 0; gate = dur > 0 ? (int)(dur * SR) : 0x7fffffff; relK = std::exp(-1.f / (.09f * SR)); }
  void lache(float r) { if (!rel && type != TOUCHE) { rel = true; relK = std::exp(-1.f / (std::clamp(r, .05f, .4f) * SR)); } }
  // Vrai tant que la note vit. Un son encore en chargement attend, puis part de son début ; au bout de trois secondes, on renonce.
  bool run(const Sons& s, float* out, int len) {
    if (!z) { const Inst* p = s.inst[k].load(); if (!p) { n += len; return n < 3 * SR && !rel && fadeK == 0; } z = p->zone(m); if (!z) return false; type = p->type; pas = type == TOUCHE || type == ACCORD ? 1 : std::pow(2.0, (m - z->note) / 12); att = type == TENU || type == ACCORD ? 384 : 48; n = 0; if (type == TOUCHE) { gate = 0x7fffffff; rel = false; } }
    const int16_t* x = z->x.data(); const int le = z->le, bl = le - z->ls, fin = z->len; const float q = g / 32768.f, a = 1.f / att; bool droit = pas == 1 && vib <= 0;
    for (int i = 0; i < len; i++) {
      int j = (int)pos; float y;
      if (droit) y = x[j];
      else { float f = (float)(pos - j); auto at = [&](int c) -> float { if (le && c >= le) c -= bl; return c < 0 || c >= fin ? 0.f : x[c]; }; float y0 = at(j - 1), y1 = x[j], y2 = at(j + 1), y3 = at(j + 2), c1 = .5f * (y2 - y0), c2 = y0 - 2.5f * y1 + 2 * y2 - .5f * y3, c3 = .5f * (y3 - y0) + 1.5f * (y1 - y2); y = ((c3 * f + c2) * f + c1) * f + y1; }
      if (n >= gate) rel = true; if (rel) env *= relK; else if (env < 1) env = std::min(1.f, env + a);
      if (fadeK > 0) fade *= fadeK; out[i] += y * q * env * fade; n++;
      if (vib > 0) { lfo += 5.5f / SR; if (lfo >= 1) lfo -= 1; pos += pas * (1 + .01f * vib * std::sin(TAU * lfo)); } else pos += pas;
      if (le) { if (pos >= le) pos -= bl; } else if (pos >= fin - 1) return false;
      if ((rel && env < 5e-5f) || fade < 1e-4f) return false;
    }
    return true;
  }
};
}  // namespace ruthi
