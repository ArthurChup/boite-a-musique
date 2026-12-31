#!/usr/bin/env python3
"""Fabrique banque.bin, les percussions des rythmes : batterie.py dossier-banque ancienne-banque.bin sortie.bin
Vrais sons (TR-808, TR-909, LinnDrum, batterie acoustique, percussions ; tous CC0 ou domaine public), chacun réglé au volume
du coup correspondant de l'ancienne banque calculée (percussions.cjs), pour garder l'équilibre des rythmes.
Format : « RBNK », nombre, puis (début, longueur) de chaque son, puis 16 bits mono 48 kHz. Ordre : kit, coup, 3 versions."""
import sys, struct, glob, os
import numpy as np, soundfile as sf
B, OLD, OUT = sys.argv[1:4]; SR = 48000; K = "kscrhopgGwlxyjtT"
NOM = dict(k="kick", s="snare", c="clap", r="rim", h="hat", o="openhat", p="shaker", g="congaaigue", G="congagrave", w="cowbell", l="clave", x="crash", y="ride", j="tambourine", t="tomaigu", T="tomgrave")
DUR = dict(k=.9, s=.5, c=.45, r=.2, h=.14, o=.45, p=.2, g=.45, G=.5, w=.35, l=.2, x=2.2, y=1.2, j=.3, t=.6, T=.7)
KITS = [["acoustique","percussions","linndrum"], ["tr808","linndrum","percussions"], ["tr909","tr808","percussions"], ["linndrum","percussions"], ["percussions","linndrum"],
  ["percussions+","tr808","linndrum"], ["percussions+","linndrum"], ["percussions+","acoustique","linndrum"]]  # « + » : seulement shaker, congas, cloche et claves
SPE = {("percussions","k"):"cajon_1", ("percussions","s"):"cajon_3", ("percussions","t"):"bongo_1", ("percussions","T"):"bongo_3"}
d = open(OLD, "rb").read(); n = struct.unpack("<i", d[4:8])[0]; ix = np.frombuffer(d, "<i4", 2*n, 8).reshape(-1, 2); old = np.frombuffer(d, "<i2", offset=8+8*n)/32768
def fort(x):  # force perçue : graves atténués, moyenne sur 40 ms, au plus fort
  x = np.pad(x, (0, 4096)); F = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1/SR); F = F*(q**2/(q**2+90**2))*np.where(q > 2000, 1.35, 1); y = np.fft.irfft(F, len(x))**2; w = 1920; c = np.cumsum(np.concatenate([[0], y])); return np.sqrt((c[w:]-c[:-w]).max()/w)
cache, pcm, idx, tot = {}, [], [], 0
def son(f, k, but):
  global tot
  if (f, k) in cache: return cache[f, k]
  x, sr = sf.read(f); assert sr == SR and x.ndim == 1; F = np.fft.rfft(np.pad(x, (0, 9600))); q = np.fft.rfftfreq(len(x)+9600, 1/SR); x = np.fft.irfft(F*(q**4/(q**4+32**4)), len(x)+9600)[:len(x)]
  a = np.where(abs(x) > .02*abs(x).max())[0]; x = x[max(0, a[0]-24):a[-1]+1][:int(DUR[k]*SR)].copy(); m = min(len(x)//2, int(.35*DUR[k]*SR)); x[-m:] *= np.cos(np.linspace(0, np.pi/2, m))**2; x[:12] *= np.linspace(0, 1, 12)
  x *= min(but/fort(x), .8/abs(x).max()); y = np.round(x*32767).astype("<i2"); pcm.append(y); cache[f, k] = (tot, len(y)); tot += len(y); return cache[f, k]
for kit in KITS:
  for i, k in enumerate(K):
    fs = []
    for b in kit:
      if b.endswith("+") and k not in "pgGwl": continue
      b = b.rstrip("+"); s = SPE.get((b, k)); fs = sorted(glob.glob(f"{B}/{b}/{s or NOM[k]+'_?'}.flac"))
      if fs: break
    assert fs, (kit, k); v = 0 if "acoustique" in kit or kit[0] == "percussions" else 1; but = np.mean([fort(old[ix[(v*16+i)*3+j][0]:][:ix[(v*16+i)*3+j][1]]) for j in range(3)])
    idx += [son(fs[j % len(fs)], k, but) for j in range(3)]
open(OUT, "wb").write(b"RBNK"+struct.pack("<i", len(idx))+np.array(idx, "<i4").tobytes()+b"".join(y.tobytes() for y in pcm)); print(len(idx), "coups,", len(cache), "sons,", round(tot*2/1e6, 1), "Mo")
