#!/usr/bin/env python3
"""Voix tenues : voix.py dossier-banque dossier-sortie
Part des enregistrements d'origine (pas de synthèse) : la hauteur, le niveau et le timbre cessent de dériver après l'attaque,
puis la tenue est rallongée avec des morceaux du même son, pour qu'aucun motif court ne se répète."""
import sys, os, json, glob
import numpy as np, soundfile as sf
from concurrent.futures import ProcessPoolExecutor
SR = 48000; N = {n:i for i,n in enumerate("C C# D D# E F F# G G# A A# B".split())}
# seul = une seule voix (hauteur corrigée), sinon chœur ou voix à plusieurs couches
L = {"voix_femme_ah":1, "voix_femme_ou":1, "voix_homme_ah":1, "voix_robot":0, "choeur_ah":0, "choeur_oh":0, "choeur_ou":0}
def f0(x, m, hop=240, W=3072):
  f = 440*2**((m-69)/12); lo, hi = int(SR/f/1.13), int(SR/f*1.13)+2; o = []
  for i in range(0, len(x), hop):
    a0 = min(max(i-(W+hi)//2, 0), len(x)-W-hi); z = x[a0:a0+W+hi]; a = z[:W]; F = 8192; c = np.fft.irfft(np.fft.rfft(z, F)*np.conj(np.fft.rfft(a, F)), F)[lo:hi+1]
    e = np.concatenate([[0], np.cumsum(z**2)]); c = c/np.sqrt((e[lo+W:hi+W+1]-e[lo:hi+1])*(e[W])+1e-12); k = int(c[1:-1].argmax())+1; d = c[k-1]-2*c[k]+c[k+1]
    o.append((12*np.log2(SR/(lo+k+(.5*(c[k-1]-c[k+1])/d if d else 0))/f), c[k]))
  o = np.array(o); bon = o[:,1] > .7; return np.interp(np.arange(len(o)), np.where(bon)[0], o[bon,0]) if bon.sum() > 4 else np.zeros(len(o))
def lisse(v, n): n = max(1, n)|1; w = np.hanning(n+2)[1:-1]; return np.convolve(np.pad(v, n//2, "edge"), w/w.sum(), "valid")
def droit(x, m):  # lecture à vitesse variable : la note reste sur sa hauteur, sans toucher au grain de la voix
  hop = 240; c = lisse(f0(x, m), 13); t = np.arange(len(c))*hop/SR; p = np.clip((t-.1)/.3, 0, 1); v = 2**(-c*p/12)
  pas = np.interp(np.arange(len(x)*2), np.arange(len(v))*hop, v); pos = np.concatenate([[0], np.cumsum(pas)]); pos = pos[pos < len(x)-3]
  j = pos.astype(int); f = pos-j; X = np.pad(x, (1, 3)); a, b, c2, d = X[j], X[j+1], X[j+2], X[j+3]
  return ((((d-a)*.5+1.5*(b-c2))*f+(a-2.5*b+2*c2-.5*d))*f+.5*(c2-a))*f+b
def egal(x, t0, t1, force=.9):  # tiers d'octave par tiers d'octave, ramené à sa moyenne de la partie tenue
  n, h = 2048, 512; w = np.sqrt(np.hanning(n+1)[:-1]); X = np.pad(x, (n, 2*n)); K = (len(X)-n)//h; S = np.array([np.fft.rfft(X[i*h:i*h+n]*w) for i in range(K)]); q = np.fft.rfftfreq(n, 1/SR); t = (np.arange(K)*h-n+n/2)/SR
  ce = 80*2**(np.arange(0, 24)/3); ce = ce[ce < 18000]; G = np.zeros((K, len(ce))); z = (t >= t0) & (t <= t1); E = np.zeros((K, len(ce)))
  for j, c in enumerate(ce): b = np.exp(-.5*(np.log2(np.maximum(q, 20)/c)*3/.6)**2); E[:, j] = 10*np.log10((abs(S)**2*b).sum(1)+1e-9)
  for j in range(len(ce)): e = lisse(E[:, j], 9); G[:, j] = np.clip((np.median(e[z])-e)*force, -12, 9)
  p = np.clip((t-.3)/(t0-.3+1e-3), 0, 1)[:, None]; G = np.where(t[:, None] > t1, G[np.where(z)[0][-1]], G)*p
  g = np.array([np.interp(np.log2(np.maximum(q, 20)), np.log2(ce), r) for r in G]); Y = np.zeros(len(X)); W = np.zeros(len(X))
  for i in range(K): Y[i*h:i*h+n] += np.fft.irfft(S[i]*10**(g[i]/20), n)*w; W[i*h:i*h+n] += w*w
  return (Y/np.maximum(W, 1e-3))[n:n+len(x)]
def colle(y, s, F):  # y puis s, fondu de F échantillons dont la force suit la ressemblance des deux
  a, b = y[-F:], s[:F]; r = np.clip(np.dot(a, b)/np.sqrt(np.dot(a, a)*np.dot(b, b)+1e-12), 0, 1); u = np.linspace(0, np.pi/2, F); c, d = np.cos(u)**2, np.sin(u)**2
  return np.concatenate([y[:-F], (a*c+b*d)/np.sqrt(c*c+d*d+2*r*c*d), s[F:]])
def cale(ref, x, c, R):  # décalage autour de c où x ressemble le plus à ref
  W = len(ref); lo, hi = max(0, c-R), min(len(x)-W, c+R); s = x[lo:hi+W]; F = 1 << int(np.ceil(np.log2(len(s)+W))); q = np.fft.irfft(np.fft.rfft(s, F)*np.conj(np.fft.rfft(ref, F)), F)[:len(s)-W+1]
  e = np.concatenate([[0], np.cumsum(s**2)]); q = q/np.sqrt(e[W:]-e[:-W]+1e-9); return lo+int(q.argmax())
def fais(a):
  B, O, idd, f = a; nm = os.path.basename(f)[:-5]; no = nm.split("_")[-1]; m = N[no[:-1]]+12*(int(no[-1])+1); seul = L[idd]; x, sr = sf.read(f); assert sr == SR and x.ndim == 1
  if nm in BO and "avant-boucles" not in f: x = x[:BO[nm][1]]; fin = .05
  else: fin = .25
  if seul: x = droit(x, m)
  D = len(x)/SR; r = lisse(np.sqrt(np.convolve(x**2, np.ones(2400)/2400, "same")), 2401); ok = np.where(r > .5*np.median(r))[0]; t1 = min(D-fin, ok[-1]/SR-.05); t0 = min(1.0, .42*t1) if seul else min(1.5, .4*t1)
  x = egal(x, t0, t1); A, Z = int(t0*SR), int(t1*SR); F = int(.12*SR) if seul else int(.3*SR); rg = np.random.default_rng(m); y = x[:Z]; R = int(.012*SR); seg = min(int((.9 if seul else 1.8)*SR), int(.75*(Z-A)))
  prec = A; but = A+int(6*SR)
  while len(y) < but:
    l = rg.permutation(np.linspace(A, Z-seg-1, 12).astype(int)); c = max(l[:4], key=lambda v: abs(v-prec)); c = cale(y[-F:], x[:Z], int(c), R); prec = c; e = min(Z, c+int(seg*rg.uniform(.8, 1))); y = colle(y, x[c:e], F)
  # fermeture : la fin se fond dans ce qui précède le début de la boucle
  s = A+F+R; c = cale(y[-F:], y, s-F, R); s = c+F; y = colle(y, y[c:c+F], F); e = len(y); y = y*min(1, .95/abs(y).max())
  os.makedirs(f"{O}/{idd}", exist_ok=True); sf.write(f"{O}/{idd}/{nm}.flac", y, SR, subtype="PCM_16"); return nm, [int(s), int(e)]
B, O = sys.argv[1:3]; BO = json.load(open(B+"/boucles.json"))["boucles"]
if __name__ == "__main__":
  J = []
  for idd in L:
    for f in sorted(glob.glob(f"{B}/{idd}/*.flac")): v = f"{B}/avant-boucles/{idd}/{os.path.basename(f)}"; J.append((B, O, idd, v if os.path.exists(v) else f))
  with ProcessPoolExecutor() as ex: R = dict(ex.map(fais, J))
  json.dump({"info": "voix stabilisées par outils/voix.py, points de boucle à 48 kHz", "boucles": R}, open(O+"/boucles.json", "w"), indent=0); print(len(R), "notes")
