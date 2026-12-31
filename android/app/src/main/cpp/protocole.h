// Ordres envoyés par l'écran, un par ligne : lettre puis nombres séparés par des virgules.
//  P n°,nosc,(onde,mult,ampl,cents,durée)×nosc,mode,gain,att,rel,filtre,cut,cutFin,cutT,q,vibR,vibD,tremR,tremD,fmR,fmI,fmT,strike,buzz,ksB,ksP,ksT,shape,fall,fallT,tgt,tgtAt,tgtTau
//  N groupe,bus,recette,id,t,note,gain,durée,vibrato,coupure     jouer une note
//  R id,t,relâchement     G id,t,note,durée (glissé)     D groupe,échantillon,t,gain,vitesse
//  S réglage,valeur       A t (repère des temps)         F groupe,t (oublier la suite)   K (tout couper)
//  C clip,t,gain,début    X clip,t (‑1 = tous)    V clip,gain (volume d'une voix qui joue)
//  Y son,19 réglages du synthé (ordre : enum SP de synth.h) ; ces sons se jouent avec N, recette = 100 + son
//  N avec recette = 200 + n° : son enregistré (note = hauteur, ou n° du son pour les percussions, ou n° de l'accord) ; durée 0 = jusqu'au relâchement
#pragma once
#include <cstdlib>
#include "engine.h"
namespace ruthi {
inline void ordres(const char* s, Engine& e) {
  while (*s) {
    char op = *s++; double v[64]; int n = 0;
    while (*s && *s != '\n') { char* z; double x = std::strtod(s, &z); if (z == s) { s++; continue; } if (n < 64) v[n++] = std::isfinite(x) ? x : 0; s = z; if (*s == ',') s++; }
    if (*s) s++; for (int i = n; i < 64; i++) v[i] = 0; Ev ev;
    switch (op) {
      case 'P': { int id = (int)v[0], k = std::clamp((int)v[1], 0, 5); if (id < 0 || id >= NPATCH) break; Patch p; p.nosc = k; int i = 2;
        for (int j = 0; j < k; j++) { p.o[j] = {(int)v[i], (float)v[i + 1], (float)v[i + 2], (float)v[i + 3], (float)v[i + 4]}; i += 5; }
        p.mode = (int)v[i++]; p.gain = (float)v[i++]; p.att = (float)v[i++]; p.rel = (float)v[i++]; p.ftype = (int)v[i++];
        for (float* f : {&p.cut, &p.cutEnd, &p.cutT, &p.q, &p.vibR, &p.vibD, &p.tremR, &p.tremD, &p.fmR, &p.fmI, &p.fmT, &p.strike, &p.buzz, &p.ksB, &p.ksP, &p.ksT, &p.shape, &p.fall, &p.fallT, &p.tgt, &p.tgtAt, &p.tgtTau}) *f = (float)v[i++];
        e.patch[id] = p; break; }
      case 'N': ev.k = Ev::NOTE; ev.group = (uint8_t)v[0]; ev.bus = (uint8_t)std::clamp((int)v[1], 0, NBUS - 1); ev.a = (int16_t)v[2]; ev.id = (int)v[3]; ev.t = v[4]; ev.m = (float)v[5]; ev.g = (float)v[6]; ev.dur = (float)v[7]; ev.vib = (float)v[8]; ev.cut = (float)v[9]; e.send(ev); break;
      case 'R': ev.k = Ev::REL; ev.id = (int)v[0]; ev.t = v[1]; ev.dur = (float)v[2]; e.send(ev); break;
      case 'G': ev.k = Ev::GLIDE; ev.group = 1; ev.id = (int)v[0]; ev.t = v[1]; ev.m = (float)v[2]; ev.dur = (float)v[3]; e.send(ev); break;
      case 'D': ev.k = Ev::SMP; ev.group = (uint8_t)v[0]; ev.bus = DRUM; ev.a = (int16_t)v[1]; ev.t = v[2]; ev.g = (float)v[3]; ev.m = (float)v[4]; e.send(ev); break;
      case 'S': ev.k = Ev::PARAM; ev.a = (int16_t)v[0]; ev.g = (float)v[1]; e.send(ev); break;
      case 'A': ev.k = Ev::PARAM; ev.a = P_ANCHOR; ev.t = v[0]; e.send(ev); break;
      case 'F': ev.k = Ev::FLUSH; ev.group = (uint8_t)v[0]; ev.t = v[1]; e.send(ev); break;
      case 'K': ev.k = Ev::KILL; e.send(ev); break;
      case 'C': ev.k = Ev::CLIP; ev.a = (int16_t)v[0]; ev.t = v[1]; ev.g = (float)v[2]; ev.dur = (float)v[3]; e.send(ev); break;
      case 'X': ev.k = Ev::CLIPSTOP; ev.a = (int16_t)v[0]; ev.t = v[1]; e.send(ev); break;
      case 'Y': { int k = (int)v[0]; if (k >= 0 && k < NSYN) for (int i = 0; i < NSP; i++) { float x = (float)v[i + 1]; e.syn[k].p[i].store(i < 2 ? std::clamp(x, 0.f, 3.f) : std::clamp(x, 0.f, 1.f), std::memory_order_relaxed); } break; }
      case 'V': ev.k = Ev::CLIPGAIN; ev.a = (int16_t)v[0]; ev.g = (float)v[1]; e.send(ev); break;
      default: break;
    }
  }
}
inline bool banque(const uint8_t* d, size_t n, Engine& e) {
  if (n < 8 || std::memcmp(d, "RBNK", 4)) return false; int32_t c; std::memcpy(&c, d + 4, 4); size_t h = 8 + (size_t)c * 8; if (c < 0 || h > n) return false;
  std::vector<std::array<int, 2>> ix(c); std::memcpy(ix.data(), d + 8, (size_t)c * 8); std::vector<int16_t> pcm((n - h) / 2); std::memcpy(pcm.data(), d + h, pcm.size() * 2);
  for (auto& x : ix) if (x[0] < 0 || x[1] < 1 || (size_t)x[0] + x[1] > pcm.size()) return false; e.loadBank(std::move(pcm), std::move(ix)); return true;
}
}  // namespace ruthi
