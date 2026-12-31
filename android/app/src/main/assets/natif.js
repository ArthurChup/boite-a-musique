// Branche l'écran (HTML) sur le moteur natif : remplace les fonctions qui fabriquaient le son dans le navigateur.
"use strict";
(function(){
const N=window.Natif; if(!N) return;
const f=x=>Number.isFinite(x)?+x.toFixed(6):0;
let file=[], prevu=false;
const envoie=(op,...a)=>{ file.push(op+a.map(f).join(",")); if(!prevu){ prevu=true; queueMicrotask(()=>{ prevu=false; const s=file.join("\n"); file=[]; N.lot(s); }); } };
// ---------- Recettes des sons ----------
const W={sine:0,triangle:1,sawtooth:2,square:3}, HOLD=1, GATE=2, REC={}; let nRec=0;
function recette(nom,o){ if(!(nom in REC)) REC[nom]=nRec++; const osc=o.osc||[];
  envoie("P",REC[nom],osc.length,...osc.flat(),o.mode||0,o.gain??1,o.att??.005,o.rel??.05,o.bp?1:0,o.cut??12000,o.cutFin||0,o.cutT||0,o.q??1,...(o.vib||[5.5,0]),...(o.trem||[5,0]),...(o.fm||[0,0,0]),o.strike||0,o.buzz||0,...(o.ks||[0,0,0]),o.shape||0,o.fall||1,o.fallT||0,o.tgt??1,o.tgtAt||0,o.tgtTau||0); }
function recettes(){
  for(const k in VOICES){ const v=VOICES[k]; if(v.smp||v.son||v.moog!=null) continue;
    recette("v:"+k,v.ks?{ks:[v.ks.bright,v.ks.pos,v.ks.t60],gain:1.7,cut:v.cut,vib:[5.5,0]}
      :{osc:v.parts.map(([t,m,a,d,pd])=>[W[t],m,a,d,pd||1]),gain:.35,att:v.att,cut:v.cut,cutFin:v.fenv?Math.max(300,v.cut/6):0,cutT:v.fenv?-.5:0,vib:v.vib,trem:v.trem,fm:v.fm,strike:v.strike,buzz:v.buzz?.08:0}); }
  for(const k in PADS){ const P=PADS[k]; if(P.son||P.moog!=null) continue; recette("p:"+k,{osc:[[W[P.w[0]],1,1,0,1],[W[P.w[1]],P.mult2||1,1,P.det||7,1]],mode:HOLD,gain:P.lv,att:P.att,rel:P.att>.2?.25:.06,cut:P.cut,vib:P.vib?[5,.347]:[5,0],trem:P.trem?[6,.4]:[6,0]}); }
  recette("padbass",{osc:[[1,1,1,0,1],[0,1.004,1,0,1]],mode:HOLD,gain:.22,att:.04,rel:.06,cut:600});
  recette("s:skank",{osc:[[3,1,1,0,1],[3,1.005,1,0,1]],mode:GATE,gain:.09,att:.01,rel:.04,bp:1,cut:1800,q:.8});
  recette("s:pad",{osc:[[2,1,1,0,1],[2,1.005,1,0,1]],mode:GATE,gain:.045,att:.12,rel:.25,cut:1300});
  recette("s:keys",{osc:[[2,1,1,0,1],[1,1.005,1,0,1]],mode:GATE,gain:.07,att:.01,rel:.04,cut:1100});
  recette("b:acou",{osc:[[1,1,1,0,1]],mode:GATE,gain:.32,att:.006,rel:.05,cut:700});
  recette("b:synth",{osc:[[2,1,1,0,1]],mode:GATE,gain:.26,att:.006,rel:.05,cut:1400,cutFin:260,cutT:.4,q:4});
  recette("b:808",{osc:[[0,1,1,0,1]],mode:GATE,gain:.5,att:.006,rel:.05,cut:900,shape:3,fall:1.25,fallT:.04,tgt:.55,tgtAt:.05,tgtTau:.5});
  recette("b:log",{osc:[[0,1,1,0,1]],mode:GATE,gain:.42,att:.006,rel:.05,cut:2200,shape:3,fall:1.9,fallT:.035,tgt:0,tgtAt:.04,tgtTau:.12});
}
// ---------- Notes ----------
let AT=null, groupe=0, ident=1; const LIBRE=0, RYTHME=1, ARPEGE=2, COMPTE=3; let boucle=null;      // AT : heure imposée (lecture de la boucle)
const maintenant=()=>AT??ctx.currentTime, BUS=new Map();
let force=1; // volume de la couche de boucle en cours de lecture
const note=(bus,nom,id,t,m,g,dur,vib,cut)=>envoie("N",groupe,bus,REC[nom],id,t,m,g*force,dur,vib||0,cut||0);
// ---------- Synthé Moog : sons 0 (en cours de réglage), 1 à 40 (gardés), 41 à 95 (sons figés dans une boucle) ----------
const SY=["w1","w2","mix","det","sub","noise","cut","res","env","a","d","s","r","lfo","dep","dest","mono","gl","vol"], figes=new Map(); const neuf=()=>ident=ident%1e6+1;
const synth=window.SYNTH={ BUS:5, regle:(n,p)=>envoie("Y",n,...SY.map(k=>p[k]??(k==="vol"?.7:0))),
  joue:(n,bus,m,g,dur=0,de=0,t=maintenant())=>{ const id=neuf(); envoie("N",groupe,bus,100+n,id,t,m,g*force,dur,de,0); return id; },
  lache:(id,t=maintenant())=>envoie("R",id,t,0), glisse:(id,m)=>envoie("G",id,ctx.currentTime,m,0),
  note:(m,g,p,de,leg)=>rec("moog",m,g,{p,de:leg?de:0}), duree:e=>{ if(e&&e.d==null) e.d=e.h!=null?Math.max(.03,ctx.currentTime-e.h):.2; } };
const fige=p=>{ const k=JSON.stringify(p); let n=figes.get(k); if(n==null){ if(figes.size<55) n=41+figes.size; else { const [k0,n0]=figes.entries().next().value; figes.delete(k0); n=n0; } synth.regle(n,p); } else figes.delete(k); figes.set(k,n); return n; };
// ---------- Sons enregistrés (assets/sons/, fabriqués par outils/sons.py) ----------
const SONS=window.SONS||[], parId={}, recents=[]; let demandes="", direct=false; const tenues2=new Map(), NIVEAU={t:1.1,p:1.15,k:.55}, NBASSE=1.8, NRYTHME=3, NACC={t:1.85,p:2.2,a:2.6}; // calés sur les sons de départ (tests/sons.cjs)
SONS.forEach((s,i)=>{ s.i=i; parId[s.id]=s; const o={name:s.nom,son:s,parts:[],w:["sine","sine"],dec:1,att:.005,cut:12000,lv:.1}; if(s.type!=="a") VOICES["son_"+s.id]=o; if(s.type!=="k"&&!s.oct) PADS["son_"+s.id]=o; }); // percussions et basses : pas dans les accords
if(SONS.length) VOICE_KEYS=Object.keys(VOICES);
const veut=(...l)=>{ l.reverse().forEach(s=>{ const k=recents.indexOf(s); if(k>0) recents.splice(k,1); if(k) recents.unshift(s); }); recents.length=Math.min(recents.length,40); const cle=[...recents].map(s=>s.i).sort().join(); if(cle!==demandes){ demandes=cle; if(N.sons) N.sons(recents.map(s=>s.i+":"+s.id).join(",")); } };
const sonDe=k=>k&&(VOICES[k.replace("v:","")]||PADS[k]||{}).son, prepare=()=>{ if(!SONS.length) return; const l=[S.padType,S.voice,S.melVoice,S.sub,S.padType2].map(sonDe).concat(basseDe()).filter(Boolean); if(l.some(s=>s.type==="a")) l.push(parId.omnichord_clavier);
  let m=[]; try{ m=(JSON.stringify(Object.values(localStorage)).match(/son_[a-z0-9_]+/g)||[]).map(sonDe).filter(Boolean); }catch(e){} veut(...new Set([...l,...m.slice(0,12)])); }; // les sons des préréglages sont prêts d'avance
function hauteur(s,m){ if(s.type==="k") return ((Math.round(m)-48)%s.n+s.n)%s.n; m+=12*s.oct; while(m>s.haut+7) m-=12; while(m<s.bas-9) m+=12; return m; }
// Basses : sans réverbération, une seule note à la fois, arrêtée quand on lâche la touche (comme une vraie basse).
const estBasse=s=>s.oct<=-2, derniere=[0,0];
const joueSon=(s,bus,m,g,dur,t,id=0)=>{ veut(s); const B=estBasse(s); if(B){ if(bus===harpBus){ const k=AT==null?0:1; if(derniere[k]) envoie("R",derniere[k],t,.05); id=derniere[k]=neuf(); } bus=bus===melBus?6:bus===harpBus?7:bus; }
  envoie("N",groupe,bus,200+s.i,id,t,hauteur(s,m),g*s.g*(B?NBASSE:NIVEAU[s.type])*force,dur,s.type==="k"?0:S.p.vib*1.2,0); };
const dureeSon=s=>s.type==="t"?.15+S.p.decay*1.5:.3+S.p.decay*6.5;
const QUAL={maj:0,min:1,"7":2,m7:3,maj7:4,aug:5,dim:6,add9:0,"9":2,m9:3}; // accords enregistrés ; les suspendus sont joués note à note au clavier de l'Omnichord
function accordSon(s,level,t,notes){ const tient=(x,m,g,direct)=>{ const id=neuf(); veut(x); envoie("N",groupe,chordBus,200+x.i,id,t,direct?m:hauteur(x,m),g*x.g*NACC[x.type]*force,0,0,0); tenues.push([id,x.type==="t"?.18:.12]); };
  if(s.type==="a"){ const q=QUAL[S.chord.type], c=parId.omnichord_clavier; veut(s,c); if(q!=null) return tient(s,q*12+((S.chord.root%12)+12)%12,level,true); s=c; }
  notes.forEach(m=>tient(s,m,level)); }
if(SONS.length){
  const groupes=(el,l)=>{ el.innerHTML=""; const g={}; l.forEach(([k,n,c])=>{ if(!g[c]){ g[c]=document.createElement("optgroup"); g[c].label=c; el.appendChild(g[c]); } const o=document.createElement("option"); o.value=k; o.textContent=n; g[c].appendChild(o); }); };
  const cat=o=>o.son?o.son.cat:o.moog!=null?"Mes sons Moog":"Sons de départ", debut=["Omnichord","Sons de départ","Mes sons Moog"], tri=l=>[...debut.flatMap(c=>l.filter(x=>x[2]===c)),...l.filter(x=>!debut.includes(x[2]))]; // Omnichord en premier (demande d'Arthur, 31/12)
  const voix=touches=>tri(VOICE_KEYS.filter(k=>VOICES[k]&&(touches||!VOICES[k].son||VOICES[k].son.type!=="k")).map(k=>[k,VOICES[k].name,cat(VOICES[k])]));
  // les accords « Frappé » ne sont plus proposés (demande d'Arthur, 31/12) ; une ancienne tuile qui en utilise un le garde
  padTypes=()=>[...tri(Object.keys(PADS).map(k=>[k,PADS[k].name,cat(PADS[k])])),...VOICE_KEYS.filter(k=>VOICES[k]&&("v:"+k===S.padType||"v:"+k===S.padType2)).map(k=>["v:"+k,"Frappé : "+VOICES[k].name,"Accords frappés"])];
  fillVoiceSelects=function(){ if(!VOICES[S.voice]) S.voice="omni"; if(!VOICES[S.sub]) S.sub="cordes"; [["voice",S.voice],["subvoice",S.sub]].forEach(([id,v])=>{ const el=$(id); if(el){ groupes(el,voix(false)); el.value=v; } }); };
  fillMelSelect=function(){ const el=$("melVoice"); if(!el) return; const l=voix(true); if(UI_LEVEL!=="inter") l.unshift(["plaque","comme la plaque","Sons de départ"]); if(S.melVoice!=="plaque"&&!VOICES[S.melVoice]) S.melVoice="plaque"; if(UI_LEVEL==="inter"&&S.melVoice==="plaque") S.melVoice=S.voice||"omni"; groupes(el,l); el.value=S.melVoice; };
  fillPadSelects=function(){ fillMelSelect(); [["padType",S.padType],["padType2",S.padType2]].forEach(([id,v])=>{ const el=$(id); if(el){ groupes(el,padTypes()); el.value=v; } }); };
  fillVoiceSelects(); fillPadSelects(); document.addEventListener("change",()=>{ if(ctx) prepare(); });
  const memUi0=memUi; memUi=function(i){ memUi0(document.querySelector(`.mem[data-m="${i}"]`)?i:undefined); }; // les tuiles sont plus nombreuses que les anciens boutons de mémoire
  const mem0=memLoad; memLoad=function(...a){ const marche=setRhythm; setRhythm=()=>{}; let r; try{ r=mem0(...a); }finally{ setRhythm=marche; } if(ctx) prepare(); return r; };
  // ^ rappeler une tuile ne lance ni n'arrête le rythme (demande d'Arthur, 31/12) : il change de motif s'il tourne, sinon il attend
  // mélodie : un son tenu dure tant que la touche est enfoncée
  const midi0=onMidi; onMidi=function(ev,port){ const [st,m,v]=ev.data, ty=st&0xF0, on=ty===0x90&&v>0; if(on) direct=true; try{ return midi0(ev,port); } finally { direct=false;
    if((ty===0x80||(ty===0x90&&!v))&&tenues2.has(m)) lacheNote(m); } };
  const d=document.createElement("div"); d.style.cssText="font-size:12px;opacity:.8;margin-top:14px;line-height:1.5"; d.textContent="Crédits des sons : Choir samples derived from VocalSet (Wilkins, Seetharaman, Wahl, Pardo 2018), CC BY 4.0, doi.org/10.5281/zenodo.1442513, epic-choir by thepok (voix mélangées, accordées et mises en boucle). Wurlitzer : Greg Sullivan, CC BY 3.0. Omnichord : Omni-84, Benjamin Dehli (Dehli Musikk)."; const tir=$("legacy"); if(tir) tir.appendChild(d);
}
function lacheNote(m){ const x=tenues2.get(m); tenues2.delete(m); envoie("R",x.id,ctx.currentTime,x.b?.06:.15); if(x.e) x.e.d=Math.max(.05,ctx.currentTime-x.t); }
function melodieSon(s,m,g,vel,d){ const t=maintenant(), b=estBasse(s), tient=(s.type==="t"||b)&&direct&&AT==null, id=tient?neuf():0; if(tenues2.has(m)&&AT==null) lacheNote(m); if(b&&tient) [...tenues2].forEach(([k,x])=>{ if(x.b) lacheNote(k); });
  joueSon(s,melBus,m,g,tient?0:s.type==="t"||b?(d??dureeSon(s)):dureeSon(s),t,id); const e=rec("note",m,vel); if(tient) tenues2.set(m,{id,t,e,b}); }
playVoice=function(v,m,vel,level,t0,bus){ if(v&&v.son){ joueSon(v.son,bus??0,m,vel*level,dureeSon(v.son),t0||maintenant()); return; }
  if(v&&v.moog!=null){ synth.joue(v.moog,bus??0,m,vel*level,.12+S.p.decay*1.2+Math.min(1.2,3*v.p.a**3),0,t0||maintenant()); return; }
  const k=Object.keys(VOICES).find(x=>VOICES[x]===v); if(!k||!(("v:"+k) in REC)) return;
  note(bus===undefined||bus===null?0:bus,"v:"+k,0,t0||maintenant(),m,vel*level,v.ks?.3+S.p.decay*2.2:(.3+S.p.decay*6.5)*(v.dec||1),S.p.vib*1.2); };
let tenues=[];
padLayer=function(type,level,t,notes,hasBass=true){ if(level<.02) return;
  if(type.startsWith("v:")){ const v=VOICES[type.slice(2)]||VOICES.harpe; notes.forEach((m,k)=>playVoice(v,m,(hasBass&&k===notes.length-1)?.55:.65,level,t+k*.01,chordBus)); return; }
  if(PADS[type]&&PADS[type].son){ accordSon(PADS[type].son,level,t,notes); return; }
  if(PADS[type]&&PADS[type].moog!=null){ notes.forEach(m=>tenues.push([synth.joue(PADS[type].moog,chordBus,m,level*.55,0,0,t),0])); return; }
  const P=PADS[type]||PADS.omni, nom=PADS[type]?"p:"+type:"p:omni";
  notes.forEach((m,k)=>{ const basse=hasBass&&k===notes.length-1, id=ident=ident%1e6+1; note(chordBus,basse?"padbass":nom,id,t,m,level,1,0,basse?600:P.cut+S.p.bright*1200); tenues.push([id,!basse&&P.att>.2?.25:.06]); }); };
startPad=function(){ stopPad(); if(!ctx||!S.padSound) return;
  const t=maintenant(),c=S.chord,mix=S.p.padMix,duck=(S.rhythmOn&&S.autoChords)?.45:1,up=voicing(c),b=padBass(c),ns=b==null?up:up.concat([b]),norm=Math.min(1,Math.sqrt(4/Math.max(1,up.length)));
  padLayer(S.padType,Math.cos(mix*Math.PI/2)*duck*norm,t,ns,b!=null); padLayer(S.padType2,Math.sin(mix*Math.PI/2)*duck*norm,t,ns,b!=null); };
stopPad=function(){ if(!ctx) return; const t=maintenant(); tenues.forEach(([id,r])=>envoie("R",id,t,r)); tenues=[]; };
// ---------- Rythmes : vrais sons de batterie et de basse, basse et accords automatiques au choix, sons assortis (demandes d'Arthur, 31/12) ----------
// kit de batterie, basse, puis sons des accords, de l'arpège et de la mélodie
const KITS={acou:0,"808":1,"909":2,linn:3,perc:4,"808p":5,linnp:6,acoup:7}, RYT={
  "Pop":["acou","basse_doigts","son_piano_steinway","son_guitare_folk","son_piano_steinway"],
  "Valse":["acou","basse_doigts","accordeon","son_guitare_classique","son_violon_solo"],
  "Bossa":["acou","basse_doigts","son_guitare_classique","son_guitare_classique","son_flute"],
  "Disco":["linn","basse_mediator","son_violons","son_guitare_electrique_claire","son_synthwave_cuivres"],
  "Ballade":["acou","basse_doigts","son_violons","son_piano_steinway","son_piano_steinway"],
  "Swing":["acou","basse_doigts","son_piano_droit","son_piano_droit","son_clarinette"],
  "Afrobeats":["808p","basse_808","son_wurlitzer","son_guitare_electrique_claire","son_saxophone"],
  "Amapiano":["808p","basse_fm","son_piano_fm","kalimba","son_flute"],
  "Coupé-décalé":["808p","basse_fm","son_guitare_electrique_claire","pluck","son_synthwave_cuivres"],
  "Dancehall":["808","basse_808","son_orgue_eglise_doux","steel","son_electro_pluck"],
  "Reggae":["acou","basse_doigts","orgue","son_guitare_electrique_claire","son_trompette"],
  "Zouk":["linnp","basse_fm","son_piano_fm","son_guitare_electrique_claire","son_synthwave_cuivres"],
  "Kompa":["acoup","basse_doigts","son_guitare_electrique_claire","son_guitare_electrique_claire","son_saxophone"],
  "Kizomba":["808","basse_808","son_synthwave_nappe","son_guitare_classique","son_voix_femme_ah"],
  "Soca":["808p","basse_fm","son_synthwave_cuivres","steel","steel"],
  "Bouyon":["808p","basse_808","son_synthwave_cuivres","steel","son_daft_lead"],
  "Shatta":["808","basse_808","son_synthwave_nappe","son_electro_pluck","son_voix_robot"],
  "Boom bap":["acou","basse_vintage","son_wurlitzer","son_wurlitzer","son_trompette"],
  "Trap":["808","basse_808","son_choeur_ou","son_electro_pluck","son_flute"],
  "Drill":["808","basse_808","son_violoncelles","son_piano_droit","son_voix_femme_ou"],
  "2/4 marche":["acou","basse_doigts","son_cor","son_clarinette","son_trompette"],
  "6/8 balancé":["acou","basse_doigts","son_guitare_folk","son_guitare_folk","son_violon_solo"],
  "12/8 shuffle":["acou","basse_vintage","son_wurlitzer","son_guitare_electrique_claire","son_saxophone"],
  "5/4 dansant":["acou","basse_moog","son_wurlitzer","son_electro_pluck","son_saxophone"],
  "5/4 hypnotique":["909","basse_reese","son_synthwave_nappe","son_electro_pluck","son_daft_lead"],
  "7/4 (4+3)":["acou","basse_mediator","son_piano_fm","son_guitare_electrique_claire","son_daft_lead"],
  "7/8 nerveux":["909","basse_acide","son_electro_supersaw","son_electro_pluck","son_daft_lead"],
  "9/8 balkan":["perc","basse_doigts","accordeon","son_guitare_classique","son_clarinette"],
  "10/4 flottant":["acou","basse_moog","son_choeur_ou","harpe","son_voix_femme_ou"],
  "16/8 pyramide":["perc","basse_moog","son_synthwave_nappe","marimba","son_flute"]};
for(const k in RYT) if(RHYTHMS[k]) Object.assign(RHYTHMS[k],{kit:RYT[k][0],basse:RYT[k][1]}); varCache.clear();
const basseDe=()=>parId[(RHYTHMS[S.rhythm]||{}).basse];
function assortis(k){ const r=RYT[k]; if(!r) return; const [,,a,b,c]=r; if(PADS[a]) S.padType=S.padType2=a; if(VOICES[b]) S.voice=b; if(VOICES[c]) S.melVoice=c; fillVoiceSelects(); fillPadSelects(); if(ctx){ prepare(); refreshPad(); } }
bassNote=function(t,len,m,kind,glide,vel=1){ const c=bassCur, s=basseDe();
  if(s){ if(c&&c.end>t-.02) envoie("R",c.id,t,.04); const id=neuf(); if(S.chord.root%12>=4) m-=12; /* de Mi grave à Mi bémol, comme une vraie basse */ veut(s); envoie("N",groupe,bassBus,200+s.i,id,t,m,vel*s.g*NRYTHME,len,0,0); bassCur={id,end:t+len}; return; }
  if(kind==="808"&&glide&&c&&c.end>t-.005){ envoie("G",c.id,t,m,len); c.end=t+len; return; }
  const id=ident=ident%1e6+1; note(bassBus,"b:"+(["808","log","synth"].includes(kind)?kind:"acou"),id,t,m,vel,len); bassCur={id,end:t+len}; };
chordStab=function(t,len,kind,vel=1){ const ns=voicing(S.chord);
  const P=PADS[S.padType]; if(P&&P.son){ const k=tenues; tenues=[]; try{ accordSon(P.son,.8*vel*Math.min(1,Math.sqrt(4/Math.max(1,ns.length))),t,ns); tenues.forEach(([id,r])=>envoie("R",id,t+len,r)); } finally { tenues=k; } return; } // le son d'accord choisi
  if(kind==="guitar"){ ns.concat([ns[0]+12]).forEach((m,k)=>playVoice(VOICES.nylon,m,.75*vel,.55,t+k*.014,chordBus)); return; }
  if(kind==="pluck"||kind==="rhodes"||kind==="steel"){ ns.forEach(m=>playVoice(VOICES[kind],m+(kind==="rhodes"?0:12),.7*vel,kind==="steel"?.45:.6,t,chordBus)); return; }
  const b=S.p.bright; ns.forEach(m=>kind==="skank"?note(chordBus,"s:skank",0,t,m+12,vel,Math.min(len,.11)*.8):kind==="pad"?note(chordBus,"s:pad",0,t,m,vel,len*.8,0,1300+b*800):note(chordBus,"s:keys",0,t,m,vel,len*.8,0,1100+b*1500)); };
const COUPS="kscrhopgGwlxyjtT";
drum=function(kind,t,vel=1,kit="acou"){ const i=COUPS.indexOf(kind); if(i<0||vel<=.001) return; envoie("D",groupe,((KITS[kit]||0)*16+i)*3+Math.floor(Math.random()*3),t,vel,1); };
drumRender=drumPrewarm=warmVoice=warmAll=function(){};
melodyNote=function(m,vel,d){ if(!ctx) return; const v=S.melVoice==="plaque"?null:VOICES[S.melVoice],t=maintenant(),g=.35+.6*vel;
  if(v&&v.son){ melodieSon(v.son,m,g,vel,d); } else if(v) playVoice(v,m,g,1,t,melBus); else { const mx=S.p.mix; playVoice(VOICES[S.voice],m,g,Math.cos(mx*Math.PI/2),t,melBus); if(mx>.02) playVoice(VOICES[S.sub]||VOICES.cordes,m,g,Math.sin(mx*Math.PI/2),t,melBus); }
  if(!v||!v.son) rec("note",m,vel); const ns=stringNotes(),i=ns.indexOf(ns.reduce((a,b)=>Math.abs(b-m)<Math.abs(a-m)?b:a)); if(i>=0) flash(i); };
// ---------- Réglages ----------
applyParams=function(){ if(!ctx) return; const p=S.p, mv=p.melVol??.8, duck=(S.kb==="split"&&mv>.5)?1-(mv-.5)*1.4:1;
  [volCurve(p.harpVol,.6),volCurve(p.chordVol,.5)*duck,mv<.02?0:.12*Math.pow(25,mv),volCurve(p.chordVol,.9)*duck,volCurve(p.drumVol,.8),1-p.reverb*.5,p.reverb*1.5,volCurve(p.master,.9)].forEach((v,i)=>envoie("S",i,v)); applyFx(); };
applyFx=function(){ if(!ctx) return; const beat=60/tempo(); let bar=beat*4; try{ const r=CUR(); bar=beat*Math.max(1,barLen(r)/(r.div||4)); }catch(e){}
  envoie("S",9,beat); envoie("S",10,bar); if(S.rhythmOn) envoie("A",nextT-step*stepDur()); FX_LIST.forEach(([k],i)=>envoie("S",16+i,FX[k].on?FX[k].amt:0)); fxUi(); };
initAudio=function(){
  ctx={get currentTime(){ return N.temps(); },state:"running",resume(){},sampleRate:48000,baseLatency:.02,decodeAudioData:()=>Promise.reject(new Error("sons intégrés"))};
  const coupe={cancelScheduledValues(){},setTargetAtTime(v){ if(v===0){ file=[]; tenues=[]; bassCur=null; tenues2.clear(); if(boucle) boucle.oublie(); envoie("K"); } }}; master={gain:coupe};
  harpBus=0; chordBus=1; melBus=2; bassBus=3; drumBus=4; fxIn=true; recettes(); prepare(); applyParams(); };
// ---------- Rythme et arpège : ce qui est déjà programmé s'arrête net ----------
const avec=(g,fn)=>function(...a){ const k=groupe; groupe=g; try{ return fn(...a); } finally { groupe=k; } };
playStep=avec(RYTHME,playStep);
const rythme0=setRhythm; setRhythm=function(on){ if(ctx){ envoie("F",RYTHME,ctx.currentTime); bassCur=null; } rythme0(on); if(ctx) applyFx(); };
const arpege0=setArp; setArp=function(on){ if(ctx) envoie("F",ARPEGE,ctx.currentTime); arpege0(on); };
const choix0=pickRhythm; pickRhythm=function(...a){ if(ctx&&S.rhythmOn) envoie("F",RYTHME,Math.max(ctx.currentTime,nextT)); const r=choix0(...a); if(a[1]!==false) assortis(a[0]); return r; };
// ---------- Boucles : la logique est dans ecran/boucle.js, commune avec la page web ----------
S.mic=false; let clips=0; const clipLibre=[];
playBoth=function(m,vel,t){ const mix=S.p.mix; t=t||maintenant(); if(mix<.98) playVoice(VOICES[S.voice],m,vel,Math.cos(mix*Math.PI/2),t); if(mix>.02) playVoice(VOICES[S.sub]||VOICES.cordes,m,vel,Math.sin(mix*Math.PI/2),t); };
boucle=installeBoucle({ quand:maintenant, a:(t,g,fn)=>{ AT=t; force=g; try{ fn(); } finally { AT=null; force=1; } },
  capture:fn=>{ const k=tenues; tenues=[]; try{ fn(); return tenues; } finally { tenues=k; } }, fin:(l,t)=>l.forEach(([id,r])=>envoie("R",id,t,r)),
  recale:t=>envoie("F",RYTHME,t), compte:fn=>{ const g=groupe; groupe=COMPTE; try{ fn(); } finally { groupe=g; } }, annule:()=>envoie("F",COMPTE,0),
  synthe:(e,d)=>synth.joue(fige(e.p),synth.BUS,e.a,e.b,d,e.de||0),
  voix:{ neuf:()=>clipLibre.length?clipLibre.pop():clips<32?clips++:-1, libre:c=>clipLibre.push(c), rend:c=>{ envoie("X",c,0); setTimeout(()=>{ N.clipFin(c); clipLibre.push(c); },300); },
    prend:(c,tour,len,a,b)=>N.clipPrend(c,tour,len,a,b), joue:(c,t,g,k)=>envoie("C",c,t,g,k), gain:(c,g)=>envoie("V",c,g), arrete:()=>envoie("X",-1,0), onde:(c,n)=>N.clipOnde(c,n).split(",").map(Number), ecrit:(id,n,c)=>N.voixEcrit(id,n,c), lit:(id,n,c)=>N.voixLit(id,n,c) },
  ecrit:(id,j)=>N.boucleEcrit(id,j), lit:id=>N.boucleLit(id), ids:()=>N.boucleIds().split(",").filter(Boolean), efface:id=>N.boucleEfface(id) });
arpTick=avec(ARPEGE,arpTick);
// ---------- Micro ----------
const microUi=()=>{ if(typeof micUi==="function") micUi(); else { const b=document.getElementById("micBtn"); if(b){ b.classList.toggle("on",S.mic); b.textContent="Micro : "+(S.mic?"oui":"non"); } } };
window.toggleMic=function(){ if(!ctx){ toast("Touche d'abord « Jouer »"); return; }
  if(S.mic){ S.mic=false; N.micro(false); microUi(); toast("Micro coupé"); return; } const r=N.micro(true);
  if(r==="autorisation"){ toast("Autorise le micro, puis réappuie"); return; } if(r.startsWith("!")){ toast("Micro indisponible : "+r.slice(1)); return; }
  S.mic=true; microUi(); toast(r==="interne"?"Micro de la tablette : mets un casque, sinon il reprend la musique":"Micro branché : "+r); };
window.microPerdu=function(){ if(S.mic){ S.mic=false; N.micro(false); microUi(); toast("Micro débranché"); } };
if(!document.getElementById("micBtn")&&typeof micUi!=="function"){ const r=document.getElementById("recBtn"); if(r){ const b=document.createElement("button"); b.id="micBtn"; b.title="Enregistre aussi la voix dans la boucle"; r.after(b); b.onclick=()=>toggleMic(); microUi(); } }
// ---------- Enregistrer en WAV ----------
audioRecStart=function(){ if(!N.wavDebut()){ toast("Enregistrement impossible"); return false; } mrec={state:"recording"}; $("recAudio").classList.add("on"); $("recAudio").textContent="■ Arrêter l'enregistrement"; return true; };
audioRecStop=function(){ if(mrec&&mrec.state==="recording"){ mrec.state="inactive"; const n=N.wavFin(mrec._name||"session"); toast(n?"Enregistré dans Téléchargements : "+n:"L'enregistrement a échoué"); } clearTimeout(mstop); $("recAudio").classList.remove("on"); $("recAudio").textContent="⏺ Enregistrer l'audio"; $("exportLoop").classList.remove("on"); };
// ---------- Sons : intégrés dans l'appli ----------
bankLoad=async function(){ const e=$("bankInfo"); if(e) e.textContent="sons intégrés à l'appli"; };
bankAdd=async function(){ toast("Les sons sont intégrés dans l'appli"); };
// ---------- MPK ----------
initMidi=function(){ midiNom(N.midiNoms()); regleMpk(); };
{ // à l'ouverture : sons et réglages de la tuile Néons (demande d'Arthur, 31/12) ; le rythme attend qu'on le lance
  const i=typeof v2order==="function"?v2order().find(k=>(v2memName(k)||{}).factory==="Néons"):null;
  if(i!=null){ memLoad(i); v2cur=i; v2presetsUi(); } }
if(window.setKb) setKb("split"); // à l'ouverture : accords à gauche, mélodie à droite (demande d'Arthur, 31/12)
// ---------- MPK Mini MK2 : les pads deviennent des boutons de l'appli dès le branchement ----------
// On relit les réglages en cours du clavier (mémoire temporaire, programme 0) et on ne change que les pads : canal 10, notes 36 à 51.
// Les quatre programmes enregistrés dans le clavier ne sont jamais touchés ; éteindre le clavier efface ce réglage.
// Message de 117 octets : 0-7 en-tête, 8 canal des pads, 9 canal des touches, 27-90 les 16 pads (note, programme, CC, bascule).
let padsRegles=false, ecrits=0, ping=0, manques=0, repos=0, essais=0, attend=null; const hexa=l=>l.map(x=>x.toString(16).padStart(2,"0")).join(""), DEMANDE="f047002666000100f7";
const pretMpk=m=>m[8]===9&&Array.from({length:16},(_,i)=>27+4*i).every((p,i)=>m[p]===36+i&&m[p+1]===i&&m[p+3]===0);
function regleMpk(){ if(!N.midiEnvoie) return; padsRegles=false; essais=ecrits=0; clearTimeout(attend); (function demande(){ if(padsRegles||essais++>=4) return; N.midiEnvoie(DEMANDE); attend=setTimeout(demande,900); })(); }
window.midiPret=()=>{ if(ctx) regleMpk(); };
window.midiLong=h=>{ const m=(h.match(/../g)||[]).map(x=>parseInt(x,16)); if(m.length!==117||!h.startsWith("f047002667006d00")||m[116]!==0xF7) return;
  if(ping){ ping=0; if(manques){ manques=0; toast("MPK de nouveau connecté"); } }
  if(pretMpk(m)){ clearTimeout(attend); if(!padsRegles){ padsRegles=true; v2padsOk=true; } return; }
  if(m[9]===9) return; // touches et pads sur le même canal : on ne pourrait pas les distinguer
  if(ecrits++>=2) return; // on n'insiste pas : les pads restent utilisables avec PROG CHANGE
  m[4]=0x64; m[8]=9; for(let i=0;i<16;i++){ const p=27+4*i; m[p]=36+i; m[p+1]=i; m[p+3]=0; } N.midiEnvoie(hexa(m)); setTimeout(()=>{ if(!padsRegles) N.midiEnvoie(DEMANDE); },150); };
window.midiNom=n=>{ const e=$("midi"); if(e) e.textContent=n?"MIDI : "+n+" ✓":"MIDI : aucun clavier branché"; };
// Garde : si le clavier est muet depuis 8 s, on lui demande s'il est là ; sans réponse deux fois de suite, on rouvre la liaison.
const etatMidi=()=>N.midiEtat?N.midiEtat().split(",").map(Number):[0,-1,0,0]; // messages reçus, ms depuis le dernier, reprises, appareils ouverts
setInterval(()=>{ if(!ctx||!N.midiEtat||document.hidden) return; const [,age,,app]=etatMidi(); if(!app||!padsRegles&&!manques||(age>=0&&age<8000)){ if(age>=0&&age<8000) ping=manques=0; return; } if(repos-->0) return;
  if(!ping){ ping=1; N.midiEnvoie(DEMANDE); return; }
  if(++ping<4) { N.midiEnvoie(DEMANDE); return; }
  ping=0; manques++; repos=Math.min(20,3*manques); if(manques===1) toast("MPK muet : je rétablis la liaison"); if(manques===3) toast("MPK toujours muet : débranche-le et rebranche-le"); if(manques<=5) N.midiRouvre(); },1000);
window.midiRecu=(a,b,c,n)=>{ if(padsRegles&&(a&15)===9){ const t=a&0xF0; if(t===0x90&&c>0&&b>=36&&b<52) onMidi({data:[0xC0,b-36,0]},n); else if(t===0xC0) onMidi({data:[a,b,c]},n); return; } onMidi({data:[a,b,c]},n); };
// ---------- Filtres sur la voix enregistrée (demande d'Arthur, 31/12) : réglables pendant que la boucle tourne ----------
const VFX=[["Naturelle",0],["Ouverture",.35],["Téléphone",.6],["Robot",1],["Écho",.4]], vx={t:0,a:VFX.map(x=>x[1])}; let accVoix="";
const envoieVoix=()=>{ if(!ctx) return; envoie("S",25,vx.a[vx.t]); envoie("S",24,vx.t); }, vxCle=id=>"ruthichord-voixfx-"+id;
const accordVoix=()=>{ if(!ctx||vx.t!==3) return; const n=[...voicing(S.chord)].sort((a,b)=>a-b).slice(0,3).map(m=>{ while(m>62) m-=12; while(m<43) m+=12; return m; }), k=n.join(); if(k!==accVoix&&n.length===3){ accVoix=k; n.forEach((m,i)=>envoie("S",26+i,m)); } };
setInterval(accordVoix,60);
const tp=document.querySelector("#v2loop .tp"); if(tp){ const st=document.createElement("style"); st.textContent="#v2 .vfx{display:flex;gap:10px;align-items:center;padding:.7vh 14px;border-radius:13px;background:var(--rouge);color:var(--creme);font-size:13px}#v2 .vfx b{white-space:nowrap}#v2 .vfx .seg button{font-size:14px;padding:.8vh 14px}#v2 .vfx input{flex:1;min-width:90px;height:32px}#v2 .vfx.nat input{opacity:.35}"; document.head.appendChild(st);
  const d=document.createElement("div"); d.className="vfx"; d.id="vfx"; d.innerHTML='<b>🎤 Filtre voix</b><span class="seg">'+VFX.map((x,i)=>`<button data-v="${i}">${x[0]}</button>`).join("")+'</span><input type="range" min="0" max="1" step=".01" aria-label="Dosage du filtre">'; tp.before(d);
  const cur=d.querySelector("input"), ui=()=>{ d.classList.toggle("nat",!vx.t); cur.disabled=!vx.t; cur.value=vx.a[vx.t]; d.querySelectorAll("button").forEach((b,i)=>b.classList.toggle("on",i===vx.t)); };
  d.querySelectorAll("button").forEach((b,i)=>b.onclick=()=>{ vx.t=i; accVoix=""; accordVoix(); envoieVoix(); ui(); }); cur.oninput=()=>{ vx.a[vx.t]=+cur.value; envoieVoix(); }; ui();
  // le filtre est gardé avec la boucle
  const g0=window.loopSave, l0=window.loopLoad, e0=window.loopDelete; window.loopSave=async(...a)=>{ const id=await g0(...a); if(id) try{ localStorage.setItem(vxCle(id),JSON.stringify(vx)); }catch(e){} return id; };
  window.loopLoad=id=>{ const r=l0(id); if(r){ let x=null; try{ x=JSON.parse(localStorage.getItem(vxCle(id))); }catch(e){} vx.t=x&&VFX[x.t]?x.t:0; if(x&&Array.isArray(x.a)&&x.a.length===VFX.length) vx.a=x.a.map(v=>Math.max(0,Math.min(1,+v||0))); accVoix=""; accordVoix(); envoieVoix(); ui(); } return r; };
  window.loopDelete=id=>{ localStorage.removeItem(vxCle(id)); return e0(id); }; }
// ---------- Mise en route ----------
window.appliEnPause=()=>{ if(ctx) stopAll(); };
window.appliEtat=()=>JSON.parse(N.etat());
const etatEl=document.getElementById("midi"); if(etatEl) etatEl.addEventListener("click",()=>{ const e=appliEtat(); toast(`Coupures ${e.cuts} · réserve ${Math.round(e.reserve)} ms · retard ${Math.round(e.lat)} ms · travail ${Math.round(e.load*100)} % · MPK : ${etatMidi()[0]} messages, dernier il y a ${etatMidi()[1]<0?"—":Math.round(etatMidi()[1]/1000)+" s"}, ${etatMidi()[2]} reprise(s)`); clearTimeout(toastT); toastT=setTimeout(()=>$("toast").style.opacity=0,5000); });
})();
