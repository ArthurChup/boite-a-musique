#!/usr/bin/env python3
"""Prépare la banque de sons de l'appli : sons.py dossier-banque dossier-sortie [dossier-voix-tenues, fait par voix.py]
Un fichier .son par instrument (notes en FLAC, points de boucle) et sons.js (la liste).
Certains sons ne doivent pas être publiés : la sortie (assets/sons/) n'est jamais dans le dépôt."""
import sys, os, json, glob, struct, io, re
import numpy as np, soundfile as sf
B, O = sys.argv[1], sys.argv[2]; os.makedirs(O, exist_ok=True)
# type : t = tenu (boucle), p = frappé ou pincé (s'éteint seul), k = un son par touche, a = accords entiers ; décalage en octaves
L = [("Omnichord", [("omnichord_accords","Omnichord, accords","a"),("omnichord_clavier","Omnichord, clavier","t"),("omnichord_cordes1","Omnichord, cordes 1","p"),("omnichord_cordes2","Omnichord, cordes 2","p"),("omnichord_basse","Omnichord, basse","p",-2)]),
 ("Orgues", [("orgue_eglise_plein","Orgue d'église, plein jeu","t"),("orgue_eglise_doux","Orgue d'église, doux","t"),("orgue_renaissance","Orgue Renaissance","t"),("orgue_pedalier","Orgue, pédalier","t",-1)]),
 ("Pianos", [("piano_steinway","Piano Steinway","p"),("piano_droit","Piano droit","p"),("piano_fm","Piano électrique FM","p"),("wurlitzer","Wurlitzer","p")]),
 ("Guitares", [("guitare_folk","Guitare folk","p"),("guitare_classique","Guitare classique","p"),("guitare_electrique_claire","Guitare électrique claire","p"),("guitare_saturee","Guitare saturée","p")]),
 ("Cordes et vents", [("violons","Violons","t"),("violoncelles","Violoncelles","t"),("violon_solo","Violon solo","t"),("flute","Flûte","t"),("clarinette","Clarinette","t"),("saxophone","Saxophone","t"),("trompette","Trompette","t"),("cor","Cor","t")]),
 ("Chœurs et voix", [("choeur_ah","Chœur « ah »","t"),("choeur_oh","Chœur « oh »","t"),("choeur_ou","Chœur « ou »","t"),("voix_femme_ah","Voix de femme « ah »","t"),("voix_femme_ou","Voix de femme « ou »","t"),("voix_homme_ah","Voix d'homme « ah »","t"),("voix_robot","Voix de robot","t")]),
 ("Électro", [("daft_lead","Daft, mélodie","t"),("daft_basse","Daft, basse","p",-2),("synthwave_nappe","Nappe synthwave","t"),("synthwave_cuivres","Cuivres synthwave","t"),("electro_supersaw","Supersaw","t"),("electro_pluck","Pluck électro","p")]),
 ("Basses", [("basse_doigts","Basse aux doigts","p",-2),("basse_mediator","Basse au médiator","p",-2),("basse_vintage","Basse vintage","p",-2),("basse_moog","Basse Moog","p",-2),("basse_808","Basse 808","p",-2),("basse_fm","Basse FM","p",-2),("basse_reese","Basse Reese","t",-2),("basse_acide","Basse acide","p",-2)]),
 ("Percussions (une par touche)", [("tr808","TR-808","k"),("tr909","TR-909","k"),("linndrum","LinnDrum","k"),("omnichord_batterie","Omnichord, batterie","k"),("acoustique","Batterie acoustique","k"),("grosses_caisses","Grosses caisses","k"),("percussions","Percussions","k"),("percussions_bouche","Percussions à la bouche","k")]),
 ("Cris et phrases (un par touche)", [("cris_dance","Cris dance","k"),("cris_femme","Cris de femme","k"),("cris_yamaha","Cris et scratchs Yamaha","k"),("phrases_soul","Phrases soul","k"),("gospel_phrases","Phrases gospel","k")])]
NOM = {n:i for i,n in enumerate("C C# D D# E F F# G G# A A# B".split())}; QUAL = ["maj","min","7","m7","maj7","aug","dim"]
bo = json.load(open(B+"/boucles.json"))["boucles"]; om = json.load(open(B+"/omnichord_boucles.json"))["boucles"]
V = sys.argv[3] if len(sys.argv) > 3 else None; bv = json.load(open(V+"/boucles.json"))["boucles"] if V else {}; bo.update(bv)
ORDRE = "kick snare clap hat openhat rim tom conga bongo".split()
prevus = {x[0] for _,l in L for x in l}; ignores = {"ecartes","extraits","sources","avant-boucles", "cordes_inversees"}  # cordes_inversees : refusé par Arthur pour l'instant
oublies = {d for d in os.listdir(B) if os.path.isdir(B+"/"+d)} - prevus - ignores; assert not oublies, oublies

FAUX = {"voix_femme_ou_G#4", "voix_homme_ah_C#2"}  # hauteur fausse ou instable : les notes voisines les remplacent
def fais(a):
    cat, (idd, nom, ty, *oc) = a; sansboucle = []
    fs = sorted(glob.glob(f"{B}/{idd}/*.flac")); fs = [f for f in fs if os.path.basename(f)[:-5] not in FAUX]; assert fs, idd; z, niv, mots = [], [], []
    if ty == "k":  # d'abord un exemplaire de chaque son, puis les variantes
      def cle(f):
        m = re.match(r"(.+?)(?:_(\d+))?\.flac$", os.path.basename(f)); r = next((i for i,o in enumerate(ORDRE) if m[1].startswith(o)), 99); return (int(m[2] or 1), r, m[1])
      fs.sort(key=cle)
    for i, f in enumerate(fs):
      nm = os.path.basename(f)[:-5]; f = f"{V}/{idd}/{nm}.flac" if nm in bv else f; x, sr = sf.read(f, dtype="float64"); assert sr == 48000 and x.ndim == 1, f; ls = le = 0
      if ty == "a": m = re.match(r"([A-G]#?)(maj7|m7|maj|min|aug|dim|7)$", nm[len(idd)+1:]); note = QUAL.index(m[2])*12 + NOM[m[1]]
      elif ty == "k": note = i; mots.append(re.sub(r"_\d+$", "", nm))
      else: m = re.match(r"([A-G]#?)(-?\d)$", nm[len(idd)+1:]); note = NOM[m[1]] + 12*(int(m[2])+1)
      if nm in om:
        ls, le = om[nm]; le = min(le, len(x)); F = min(480, ls); r = np.linspace(0, 1, F, endpoint=False)  # fondu de 10 ms calculé une fois pour toutes
        assert F >= 10 and le-ls > F, (nm, ls, le); x = x[:le].copy(); x[le-F:] = x[le-F:]*np.cos(r*np.pi/2)**2 + x[ls-F:ls]*np.sin(r*np.pi/2)**2
      elif nm in bo: ls, le = bo[nm]; assert le <= len(x), nm; x = x[:le]
      elif ty in "ta": sansboucle.append(nm)
      if not le: n = min(480, len(x)); x = x.copy(); x[-n:] *= np.linspace(1, 0, n)
      w = 9600; niv.append((note, max(np.sqrt(np.mean(x[a:a+w]**2)) for a in range(0, max(1, min(len(x), 72000)-w), 2400)), np.abs(x).max()))
      b = io.BytesIO(); sf.write(b, x, 48000, format="FLAC", subtype="PCM_16"); z.append((float(note), ls, le, len(x), b.getvalue()))
    h = b"RSON" + struct.pack("<ii", len(z), {"t":0,"p":1,"k":2,"a":3}[ty]); off = len(h) + 24*len(z)
    for n, a, e, k, d in z: h += struct.pack("<fiiiii", n, a, e, k, off, len(d)); off += len(d)
    open(f"{O}/{idd}.son", "wb").write(h + b"".join(d for *_, d in z))
    r = float(np.median([v for _, v, _ in niv])); g = .1/r if ty != "k" else .9/max(p for *_, p in niv)
    o = dict(id=idd, nom=nom, cat=cat, type=ty, oct=oc[0] if oc else 0, g=round(g, 3), bas=int(min(n for n, *_ in z)), haut=int(max(n for n, *_ in z)))
    if ty == "k": o["n"] = len(z); o["mots"] = mots
    return o, off, sansboucle
from concurrent.futures import ProcessPoolExecutor
with ProcessPoolExecutor() as ex: r = list(ex.map(fais, [(c, x) for c, l in L for x in l]))
liste = [o for o, *_ in r]; assert not [n for *_, n in r if n], [n for *_, n in r if n]
open(O+"/sons.js", "w", encoding="utf-8").write("window.SONS="+json.dumps(liste, ensure_ascii=False, separators=(",", ":"))+";\n")
print(len(liste), "instruments", round(sum(o for _, o, _ in r)/1e6, 1), "Mo")
