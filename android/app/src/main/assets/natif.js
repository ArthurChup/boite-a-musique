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
  for(const k in VOICES){ const v=VOICES[k]; if(v.smp||v.moog!=null) continue;
    recette("v:"+k,v.ks?{ks:[v.ks.bright,v.ks.pos,v.ks.t60],gain:1.7,cut:v.cut,vib:[5.5,0]}
      :{osc:v.parts.map(([t,m,a,d,pd])=>[W[t],m,a,d,pd||1]),gain:.35,att:v.att,cut:v.cut,cutFin:v.fenv?Math.max(300,v.cut/6):0,cutT:v.fenv?-.5:0,vib:v.vib,trem:v.trem,fm:v.fm,strike:v.strike,buzz:v.buzz?.08:0}); }
  for(const k in PADS){ const P=PADS[k]; if(P.moog!=null) continue; recette("p:"+k,{osc:[[W[P.w[0]],1,1,0,1],[W[P.w[1]],P.mult2||1,1,P.det||7,1]],mode:HOLD,gain:P.lv,att:P.att,rel:P.att>.2?.25:.06,cut:P.cut,vib:P.vib?[5,.347]:[5,0],trem:P.trem?[6,.4]:[6,0]}); }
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
let AT=null, groupe=0, ident=1; const LIBRE=0, RYTHME=1, ARPEGE=2;      // AT : heure imposée (lecture de la boucle)
const maintenant=()=>AT??ctx.currentTime, BUS=new Map();
let force=1; // volume de la couche de boucle en cours de lecture
const note=(bus,nom,id,t,m,g,dur,vib,cut)=>envoie("N",groupe,bus,REC[nom],id,t,m,g*force,dur,vib||0,cut||0);
// ---------- Synthé Moog : sons 0 (en cours de réglage), 1 à 40 (gardés), 41 à 95 (sons figés dans une boucle) ----------
const SY=["w1","w2","mix","det","sub","noise","cut","res","env","a","d","s","r","lfo","dep","dest","mono","gl","vol"], figes=new Map(); const neuf=()=>ident=ident%1e6+1;
const synth=window.SYNTH={ BUS:5, regle:(n,p)=>envoie("Y",n,...SY.map(k=>p[k]??(k==="vol"?.7:0))),
  joue:(n,bus,m,g,dur=0,de=0,t=maintenant())=>{ const id=neuf(); envoie("N",groupe,bus,100+n,id,t,m,g*force,dur,de,0); return id; },
  lache:(id,t=maintenant())=>envoie("R",id,t,0), glisse:(id,m)=>envoie("G",id,ctx.currentTime,m,0),
  note:(m,g,p,de,leg)=>rec("moog",m,g,{p,de:leg?de:0}), duree:e=>{ if(e&&e.d==null) e.d=L.t0!=null&&e.h!=null?Math.max(.03,ctx.currentTime-e.h):.2; } };
const fige=p=>{ const k=JSON.stringify(p); let n=figes.get(k); if(n==null){ if(figes.size<55) n=41+figes.size; else { const [k0,n0]=figes.entries().next().value; figes.delete(k0); n=n0; } synth.regle(n,p); } else figes.delete(k); figes.set(k,n); return n; };
playVoice=function(v,m,vel,level,t0,bus){ if(v&&v.moog!=null){ synth.joue(v.moog,bus??0,m,vel*level,.12+S.p.decay*1.2+Math.min(1.2,3*v.p.a**3),0,t0||maintenant()); return; }
  const k=Object.keys(VOICES).find(x=>VOICES[x]===v); if(!k||!(("v:"+k) in REC)) return;
  note(bus===undefined||bus===null?0:bus,"v:"+k,0,t0||maintenant(),m,vel*level,v.ks?.3+S.p.decay*2.2:(.3+S.p.decay*6.5)*(v.dec||1),S.p.vib*1.2); };
let tenues=[];
padLayer=function(type,level,t,notes,hasBass=true){ if(level<.02) return;
  if(type.startsWith("v:")){ const v=VOICES[type.slice(2)]||VOICES.harpe; notes.forEach((m,k)=>playVoice(v,m,(hasBass&&k===notes.length-1)?.55:.65,level,t+k*.01,chordBus)); return; }
  if(PADS[type]&&PADS[type].moog!=null){ notes.forEach(m=>tenues.push([synth.joue(PADS[type].moog,chordBus,m,level*.55,0,0,t),0])); return; }
  const P=PADS[type]||PADS.omni, nom=PADS[type]?"p:"+type:"p:omni";
  notes.forEach((m,k)=>{ const basse=hasBass&&k===notes.length-1, id=ident=ident%1e6+1; note(chordBus,basse?"padbass":nom,id,t,m,level,1,0,basse?600:P.cut+S.p.bright*1200); tenues.push([id,!basse&&P.att>.2?.25:.06]); }); };
startPad=function(){ stopPad(); if(!ctx||!S.padSound) return;
  const t=maintenant(),c=S.chord,mix=S.p.padMix,duck=(S.rhythmOn&&S.autoChords)?.45:1,up=voicing(c),b=padBass(c),ns=b==null?up:up.concat([b]),norm=Math.min(1,Math.sqrt(4/Math.max(1,up.length)));
  padLayer(S.padType,Math.cos(mix*Math.PI/2)*duck*norm,t,ns,b!=null); padLayer(S.padType2,Math.sin(mix*Math.PI/2)*duck*norm,t,ns,b!=null); };
stopPad=function(){ if(!ctx) return; const t=maintenant(); tenues.forEach(([id,r])=>envoie("R",id,t,r)); tenues=[]; };
bassNote=function(t,len,m,kind,glide,vel=1){ const c=bassCur;
  if(kind==="808"&&glide&&c&&c.end>t-.005){ envoie("G",c.id,t,m,len); c.end=t+len; return; }
  const id=ident=ident%1e6+1; note(bassBus,"b:"+(["808","log","synth"].includes(kind)?kind:"acou"),id,t,m,vel,len); bassCur={id,end:t+len}; };
chordStab=function(t,len,kind,vel=1){ const ns=voicing(S.chord);
  if(kind==="guitar"){ ns.concat([ns[0]+12]).forEach((m,k)=>playVoice(VOICES.nylon,m,.75*vel,.55,t+k*.014,chordBus)); return; }
  if(kind==="pluck"||kind==="rhodes"||kind==="steel"){ ns.forEach(m=>playVoice(VOICES[kind],m+(kind==="rhodes"?0:12),.7*vel,kind==="steel"?.45:.6,t,chordBus)); return; }
  const b=S.p.bright; ns.forEach(m=>kind==="skank"?note(chordBus,"s:skank",0,t,m+12,vel,Math.min(len,.11)*.8):kind==="pad"?note(chordBus,"s:pad",0,t,m,vel,len*.8,0,1300+b*800):note(chordBus,"s:keys",0,t,m,vel,len*.8,0,1100+b*1500)); };
const COUPS="kscrhopgGwlxyjtT";
drum=function(kind,t,vel=1,kit="acou"){ const i=COUPS.indexOf(kind); if(i<0||vel<=.001) return; envoie("D",groupe,((kit==="acou"?0:16)+i)*3+Math.floor(Math.random()*3),t,vel,1); };
drumRender=drumPrewarm=warmVoice=warmAll=function(){};
melodyNote=function(m,vel){ if(!ctx) return; const v=S.melVoice==="plaque"?null:VOICES[S.melVoice],t=maintenant(),g=.35+.6*vel;
  if(v) playVoice(v,m,g,1,t,melBus); else { const mx=S.p.mix; playVoice(VOICES[S.voice],m,g,Math.cos(mx*Math.PI/2),t,melBus); if(mx>.02) playVoice(VOICES[S.sub]||VOICES.cordes,m,g,Math.sin(mx*Math.PI/2),t,melBus); }
  rec("note",m,vel); const ns=stringNotes(),i=ns.indexOf(ns.reduce((a,b)=>Math.abs(b-m)<Math.abs(a-m)?b:a)); if(i>=0) flash(i); };
// ---------- Réglages ----------
applyParams=function(){ if(!ctx) return; const p=S.p, mv=p.melVol??.8, duck=(S.kb==="split"&&mv>.5)?1-(mv-.5)*1.4:1;
  [volCurve(p.harpVol,.6),volCurve(p.chordVol,.5)*duck,mv<.02?0:.12*Math.pow(25,mv),volCurve(p.chordVol,.9)*duck,volCurve(p.drumVol,.8),1-p.reverb*.5,p.reverb*1.5,volCurve(p.master,.9)].forEach((v,i)=>envoie("S",i,v)); applyFx(); };
applyFx=function(){ if(!ctx) return; const beat=60/tempo(); let bar=beat*4; try{ const r=CUR(); bar=beat*Math.max(1,barLen(r)/(r.div||4)); }catch(e){}
  envoie("S",9,beat); envoie("S",10,bar); if(S.rhythmOn) envoie("A",nextT-step*stepDur()); FX_LIST.forEach(([k],i)=>envoie("S",16+i,FX[k].on?FX[k].amt:0)); fxUi(); };
initAudio=function(){
  ctx={get currentTime(){ return N.temps(); },state:"running",resume(){},sampleRate:48000,baseLatency:.02,decodeAudioData:()=>Promise.reject(new Error("sons intégrés"))};
  const coupe={cancelScheduledValues(){},setTargetAtTime(v){ if(v===0){ file=[]; tenues=[]; bassCur=null; envoie("K"); } }}; master={gain:coupe};
  harpBus=0; chordBus=1; melBus=2; bassBus=3; drumBus=4; fxIn=true; recettes(); applyParams(); };
// ---------- Rythme et arpège : ce qui est déjà programmé s'arrête net ----------
const avec=(g,fn)=>function(...a){ const k=groupe; groupe=g; try{ return fn(...a); } finally { groupe=k; } };
playStep=avec(RYTHME,playStep); arpTick=avec(ARPEGE,arpTick);
const rythme0=setRhythm; setRhythm=function(on){ if(ctx){ envoie("F",RYTHME,ctx.currentTime); bassCur=null; } rythme0(on); if(ctx) applyFx(); };
const arpege0=setArp; setArp=function(on){ if(ctx) envoie("F",ARPEGE,ctx.currentTime); arpege0(on); };
const choix0=pickRhythm; pickRhythm=function(...a){ if(ctx&&S.rhythmOn) envoie("F",RYTHME,Math.max(ctx.currentTime,nextT)); return choix0(...a); };
// ---------- Boucle : clavier et micro, en couches, à l'horloge du moteur ----------
S.mic=false; let clips=0, clipLibre=[], depart=0, aJouer=[], horloge=null; const MAXMIC=80;
const nouveauClip=()=>clipLibre.length?clipLibre.pop():clips<32?clips++:-1;
const rendre=c=>{ if(c==null) return; envoie("X",c,0); setTimeout(()=>{ N.clipFin(c); clipLibre.push(c); },300); };
function prendreMicro(liste,debut,len){ // garde la voix du passage qui vient de finir, s'il y en a
  if(!S.mic||len>MAXMIC) { if(S.mic) toast("Voix trop longue : "+MAXMIC+" s au plus"); return; } const c=nouveauClip(); if(c<0){ toast("Trop de couches de voix"); return; }
  const crete=N.clipPrend(c,debut,len); liste.clip=c; liste.crete=crete; liste.duree=len; attente++;
  setTimeout(()=>{ attente--; if(liste.clip!==c) return; liste.onde=null; liste.crete=N.clipPrend(c,debut,len); if(liste.crete<.012){ delete liste.clip; rendre(c); if(!liste.length){ const i=L.layers.indexOf(liste); if(i>=0) L.layers.splice(i,1); if(liste===L.base&&!L.layers.length){ loopClear(); toast("Rien entendu au micro"); } } loopUi(); } },700); }
let attente=0; // voix dont la fin n'est pas encore arrivée
const couches=()=>[L.base,...L.layers], gainDe=l=>couches().some(x=>x.solo)&&!l.solo||l.mute?0:(l.vol??1);
const lesClips=()=>[L.base,...L.layers].filter(x=>x&&x.clip!=null);
const chanter=(l,p)=>{ const k=p-(l.decal||0); envoie("C",l.clip,k>0?ctx.currentTime:depart+(l.decal||0),gainDe(l),Math.max(0,k)); }; // p : position actuelle dans la boucle
const ordre=l=>l.slice().sort((a,b)=>a.t-b.t), DE=new WeakMap(), refaire=()=>{ couches().forEach(l=>l.forEach(e=>DE.set(e,l))); L.events=ordre(loopAllEvents()); };
const JOUE=["chord","note","pluck","moog"];
rec=function(type,a,b,plus){ if(L.replaying||!ctx) return; const t=ctx.currentTime, garde=(l,e)=>{ l.push(e); return e; };
  const ev=x=>{ const e={t:x,type,a,b,s:snap(),v:type==="chord"?computeVoicing(a):null}; if(plus){ Object.assign(e,plus); Object.defineProperty(e,"h",{value:t}); } return e; };
  if(L.state==="armed"&&compte){ if(t<compte-.15||!JOUE.includes(type)) return; commence(); return garde(L.events,ev(0)); }
  if(L.state==="armed"){ if(!JOUE.includes(type)) return; L.state="rec"; L.t0=t; L.events=[]; loopUi(); }
  if(L.state==="rec") return garde(L.events,ev(t-L.t0)); if(L.state==="dub"&&L.dub) return garde(L.dub,ev(((t-depart)%L.len+L.len)%L.len)); };
recToggle=function(){ if(!ctx) return;
  if(L.state==="stopped") return loopStart();
  if(L.state==="idle"&&L.decompte) return compter();
  if(L.state==="idle"){ if(S.mic){ L.state="rec"; L.t0=ctx.currentTime; L.events=[]; if(S.held!=null) L.events.push({t:0,type:"chord",a:S.chord,s:snap(),v:S.curV}); } else L.state="armed"; return loopUi(); }
  if(L.state==="armed"){ annuleCompte(); L.state="idle"; return loopUi(); }
  if(L.state==="rec"){ const t=ctx.currentTime; let len=t-L.t0; if(longueur) len=longueur; else if(S.rhythmOn){ const b=barDur(); len=Math.max(1,Math.round(len/b))*b; } L.len=Math.max(.5,len);
    if(!L.events.length&&!S.mic){ L.state="idle"; return loopUi(); }
    L.events=L.events.filter(e=>e.t<L.len); if(S.held!=null) L.events.push({t:L.len-.01,type:"release"});
    L.base=ordre(L.events); L.layers=[]; const fin=L.t0+L.len; if(S.mic){ if(t>=fin) prendreMicro(L.base,L.t0,L.len); else { const l=L.base,d=L.t0,n=L.len; setTimeout(()=>{ if(L.base===l){ prendreMicro(l,d,n); if(l.clip!=null&&(L.state==="play"||L.state==="dub")) chanter(l,ctx.currentTime-depart); } },(fin-t)*1000+5); } }
    refaire(); return lancer(fin); }
  if(L.state==="play"||L.state==="dub"){ if(L.state==="dub") dubCommit(); loopHalt(); L.state="stopped"; return loopUi(); } };
function lancer(t0){ loopHalt(); L.state="play"; depart=t0; const p=ctx.currentTime-t0; tour(p>.02?p:0); horloge=setInterval(avancer,20); loopUi(); }
function tour(retard=0){ L.startedAt=now()-(ctx.currentTime-depart); aJouer=L.events.slice(); if(!retard) lesClips().forEach(l=>chanter(l,0));
  if(retard){ let dernier=null; while(aJouer.length&&aJouer[0].t<retard){ const e=aJouer.shift(); if(e.type==="chord"||e.type==="release"||e.type==="stop") dernier=e; } if(dernier&&dernier.type==="chord"&&S.held==null) aJouer.unshift({...dernier,t:retard}); lesClips().forEach(l=>chanter(l,retard)); }
  if(S.rhythmOn){ const b=barDur(), a=nextT-step*stepDur(), e=((depart-a)/b%1+1)%1*b; if(Math.min(e,b-e)>.004&&depart>ctx.currentTime-.01){ envoie("F",RYTHME,depart); step=0; bar=0; nextT=depart; } } }
function avancer(){ const now=ctx.currentTime, avance=now+.07;
  for(let g=0;g<4;g++){
    while(aJouer.length&&depart+aJouer[0].t<avance) rejouer(aJouer.shift());
    if(aJouer.length||depart+L.len>avance) return;
    const debut=depart; if(L.state==="dub"){ dubCommit(true,debut); L.dub=[]; }
    depart=debut+L.len; tour(); } }
function rejouer(e){ L.replaying=true; AT=Math.max(depart+e.t,ctx.currentTime);
  const l=DE.get(e), muet=l&&!gainDe(l); if(muet&&e.type!=="release"&&e.type!=="stop"){ AT=null; L.replaying=false; return; } force=l?gainDe(l)||1:1;
  try{ withSnap(e.s,()=>{ if(e.type==="chord"){ REPLAY_V=e.v; setChord(e.a,"boucle"); REPLAY_V=null; } else if(e.type==="release") releaseKey("boucle"); else if(e.type==="stop"){ S.silenced=true; stopPad(); renderChord(); } else if(e.type==="pluck") pluck(e.a,e.b); else if(e.type==="note") melodyNote(e.a,e.b); else if(e.type==="moog") synth.joue(fige(e.p),synth.BUS,e.a,e.b,Math.max(.03,Math.min(e.d??9,L.len-e.t)),e.de||0); }); } finally { AT=null; L.replaying=false; force=1; } }
playBoth=function(m,vel,t){ const mix=S.p.mix; t=t||maintenant(); if(mix<.98) playVoice(VOICES[S.voice],m,vel,Math.cos(mix*Math.PI/2),t); if(mix>.02) playVoice(VOICES[S.sub]||VOICES.cordes,m,vel,Math.sin(mix*Math.PI/2),t); };
loopStart=function(){ if(!ctx||!L.events.length&&!lesClips().length) return; lancer(ctx.currentTime+.05); };
loopHalt=function(){ clearInterval(horloge); horloge=null; aJouer=[]; envoie("X",-1,0); if(S.held==="boucle") releaseKey("boucle"); };
loopClear=function(){ annuleCompte(); loopHalt(); lesClips().forEach(l=>rendre(l.clip)); L.state="idle"; L.events=[]; L.base=[]; L.layers=[]; L.dub=null; loopUi(); };
dubStart=function(){ L.state="dub"; L.dub=[]; L.dub.t0=ctx.currentTime; loopUi(); toast(S.mic?"Superposition : joue ou chante par-dessus":"Superposition : joue par-dessus"); };
dubCommit=function(finDeTour,debut){ const l=L.dub; L.dub=null; if(!l) return; if(l.length&&S.held!=null&&S.held!=="boucle") l.push({t:L.len-.01,type:"release"});
  if(S.mic){ const tr=debut??depart, d=Math.max(tr,l.t0||0), n=(finDeTour?tr+L.len:Math.min(tr+L.len,ctx.currentTime))-d; if(n>.3){ l.decal=d-tr; prendreMicro(l,d,n); } }
  if(l.length||l.clip!=null) L.layers.push(l); refaire(); };
loopMain=function(){ if(!ctx) return;
  if(["idle","armed","rec"].includes(L.state)) return recToggle(); if(L.state==="stopped") return loopStart(); if(L.state==="play") return dubStart();
  if(L.state==="dub"){ dubCommit(); L.state="play"; loopUi(); toast("Couche ajoutée ("+L.layers.length+")"); } };
loopStopPlay=function(){ if(!ctx) return;
  if(L.state==="rec"){ recToggle(); if(L.state==="play"){ loopHalt(); L.state="stopped"; loopUi(); } return; } if(L.state==="dub") dubCommit();
  if(L.state==="play"||L.state==="dub"){ loopHalt(); L.state="stopped"; loopUi(); toast("Boucle arrêtée"); return; }
  if(L.state==="stopped"){ loopStart(); toast("Boucle relancée"); return; } toast("Pas encore de boucle : pad Boucle pour enregistrer"); };
loopUndo=function(){ if(L.state==="dub"){ L.dub=null; L.state="play"; loopUi(); toast("Superposition annulée"); return; }
  if(L.layers.length){ const l=L.layers.pop(); rendre(l.clip); refaire(); aJouer=L.events.filter(e=>depart+e.t>ctx.currentTime+.07); if(S.held==="boucle") releaseKey("boucle"); toast("Dernière couche retirée ("+L.layers.length+" restantes)"); loopUi(); return; } toast("Rien à annuler"); };
[[4,loopMain],[5,loopStopPlay],[6,loopUndo]].forEach(([i,fn])=>PAD_ACTIONS[i][1]=fn);
PAD_ACTIONS[7][1]=()=>{ const t=performance.now(); if(t-clearArm<1500){ clearArm=0; loopClear(); toast("Boucle effacée"); } else { clearArm=t; toast("Appuie encore sur Effacer pour confirmer"); } };
// ---------- Longueur choisie et décompte ----------
// Fonctions appelées par l'écran « Boucles » : voir android/README.md.
L.mesures=0; L.decompte=false; let compte=0, veille=null, longueur=0; const COMPTE=3;
const mesure=()=>stepDur()*barLen(CUR());
function annuleCompte(){ if(compte&&ctx) envoie("F",COMPTE,0); compte=0; }
function commence(){ L.state="rec"; L.t0=compte; L.events=[]; compte=0; loopUi(); }
function compter(){ const m=mesure(), beat=60/tempo(), n=Math.max(1,Math.round(m/beat)); let t=ctx.currentTime+.1;
  if(S.rhythmOn){ const b=barDur(), a=nextT-step*stepDur(); t=a+Math.ceil((t+m-a)/b)*b-m; }
  const g=groupe; groupe=COMPTE; for(let i=0;i<n;i++) drum("r",t+i*m/n,i?.6:1); groupe=g; compte=t+m; L.state="armed"; loopUi(); }
veille=setInterval(()=>{ if(!ctx) return; const t=ctx.currentTime;
  if(L.state==="armed"&&compte&&t>=compte){ commence(); if(S.held!=null) L.events.push({t:0,type:"chord",a:S.chord,s:snap(),v:S.curV}); }
  if(L.state==="rec"&&L.mesures){ const len=L.mesures*mesure(); if(t>=L.t0+len-.03){ longueur=len; if(!L.events.length&&!S.mic) toast("Rien joué : boucle vide"); try{ recToggle(); } finally { longueur=0; } } } },15);
window.loopSetBars=n=>{ L.mesures=[1,2,4,8].includes(+n)?+n:0; }; window.loopCount=on=>{ L.decompte=!!on; if(!on&&L.state==="armed"&&compte){ annuleCompte(); L.state="idle"; loopUi(); } };
// ---------- Couches : les lire, les couper, les régler, les supprimer ----------
const nomDe=(l)=>{ const s=(l.find(e=>JOUE.includes(e.type))||{}).s||{}, ty=[...new Set(l.map(e=>e.type).filter(t=>JOUE.includes(t)))];
  const v=k=>(VOICES[k]||{}).name||"", son=ty[0]==="moog"?"Moog · "+(l.find(e=>e.type==="moog").nom||"son libre"):ty[0]==="chord"?(PADS[s.padType]||{}).name||v((s.padType||"").replace("v:","")):ty[0]==="note"?v(s.melVoice==="plaque"?s.voice:s.melVoice):v(s.voice);
  return {type:!ty.length?"voix":ty.length>1?"mixte":{chord:"accords",note:"mélodie",pluck:"cordes",moog:"synthé"}[ty[0]], son:ty.length?son:"Micro"}; };
const pleines=()=>couches().filter((l,i)=>i||l.length||l.clip!=null); window.loopNb=()=>pleines().length;
window.loopLayers=function(){ return pleines().map((l,i)=>{ const ev=ordre(l), blocs=[];
  ev.forEach((e,k)=>{ if(e.type==="chord"){ const f=ev.slice(k+1).find(x=>x.type==="chord"||x.type==="release"||x.type==="stop"); blocs.push({t:e.t,d:(f?f.t:L.len)-e.t,type:"accord",label:chordSymbol(e.a)}); }
    else if(e.type==="moog") blocs.push({t:e.t,d:Math.min(e.d??.25,L.len-e.t),type:"note",note:e.a});
    else if(e.type==="note"||e.type==="pluck") blocs.push({t:e.t,d:Math.min(.25,L.len-e.t),type:e.type==="note"?"note":"corde",note:e.a}); });
  let voix=null; if(l.clip!=null){ if(!l.onde||attente) l.onde=N.clipOnde(l.clip,120).split(",").map(Number); voix={t:l.decal||0,d:l.duree||L.len,onde:l.onde}; }
  return {i,...nomDe(l),blocs,voix,muet:!!l.mute,solo:!!l.solo,vol:l.vol??1}; }); };
const appliquer=()=>{ lesClips().forEach(l=>envoie("V",l.clip,gainDe(l))); if(S.held==="boucle"&&couches().every(l=>!gainDe(l)||!l.some(e=>e.type==="chord"))){ L.replaying=true; releaseKey("boucle"); L.replaying=false; } };
const regle=(i,fn,dessin=true)=>{ const l=couches()[i]; if(!l||!ctx) return false; fn(l); appliquer(); if(dessin) loopUi(); return true; };
window.loopMute=(i,on)=>regle(i,l=>{ l.mute=on??!l.mute; }); window.loopSolo=(i,on)=>regle(i,l=>{ l.solo=on??!l.solo; }); window.loopVol=(i,v)=>regle(i,l=>{ l.vol=Math.max(0,Math.min(1,+v||0)); },false); // sans redessiner : le curseur est sous le doigt
window.loopRemove=function(i){ const l=couches()[i]; if(!l||!ctx) return false; if(!L.layers.length){ loopClear(); return true; }
  if(i) L.layers.splice(i-1,1); else L.base=L.layers.shift(); rendre(l.clip); refaire(); aJouer=aJouer.filter(e=>DE.get(e)!==l); appliquer(); loopUi(); return true; };
// ---------- Boucles gardées dans la tablette ----------
const dors=ms=>new Promise(r=>setTimeout(r,ms));
const lireBoucle=id=>{ try{ return JSON.parse(N.boucleLit(id)); }catch(e){ return null; } };
window.loopSave=async function(nom){ if(!ctx||!["play","dub","stopped"].includes(L.state)){ toast("Pas encore de boucle à garder"); return null; }
  if(L.state==="dub"){ dubCommit(); L.state="play"; loopUi(); } for(let k=0;attente&&k<40;k++) await dors(50);
  if(!["play","dub","stopped"].includes(L.state)) return null;
  const id="b"+Date.now().toString(36), rate=()=>{ N.boucleEfface(id); toast("La boucle n'a pas pu être gardée"); return null; };
  const d={v:1,nom:String(nom||"").trim().slice(0,40)||"Ma boucle",date:Date.now(),len:L.len,rythme:S.rhythm,rythmeOn:S.rhythmOn,variante:S.variant,tempo:S.p.tempo,ton:S.tonic,mode:S.mode,
    couches:couches().map(l=>({ev:[...l],voix:l.clip!=null,decal:l.decal||0,duree:l.duree||0,crete:l.crete||0,vol:l.vol??1,mute:!!l.mute,solo:!!l.solo}))}, cl=couches().map(l=>l.clip);
  for(let n=0;n<cl.length;n++) if(cl[n]!=null){ if(!N.voixEcrit(id,n,cl[n])) return rate(); await dors(0); }
  if(!N.boucleEcrit(id,JSON.stringify(d))) return rate(); toast("Boucle gardée : "+d.nom); return id; };
window.loopList=()=>N.boucleIds().split(",").filter(Boolean).map(id=>{ const d=lireBoucle(id); return d&&{id,nom:d.nom,date:d.date,len:d.len,rythme:d.rythme,bpm:Math.round(60+d.tempo*100),couches:d.couches.length,voix:d.couches.some(c=>c.voix)}; }).filter(Boolean).sort((a,b)=>b.date-a.date);
window.loopDelete=id=>{ N.boucleEfface(id); return true; };
window.loopRename=(id,nom)=>{ const d=lireBoucle(id); nom=String(nom||"").trim().slice(0,40); if(!d||!nom) return false; d.nom=nom; return N.boucleEcrit(id,JSON.stringify(d)); };
window.loopLoad=function(id){ if(!ctx) return false; const d=lireBoucle(id); if(!d||d.v!==1){ toast("Boucle illisible"); return false; }
  const l=d.couches.map((c,n)=>{ const x=[...c.ev]; Object.assign(x,{decal:c.decal,duree:c.duree,crete:c.crete,vol:c.vol,mute:c.mute,solo:c.solo}); if(c.voix){ const k=nouveauClip(); if(k>=0&&N.voixLit(id,n,k)) x.clip=k; else { if(k>=0) clipLibre.push(k); x.perdue=true; } } return x; });
  loopClear(); if(RHYTHMS[d.rythme]&&d.rythme!==S.rhythm) pickRhythm(d.rythme,false); if(VARIANTS[d.variante]){ S.variant=d.variante; const e=$("variant"); if(e) e.value=d.variante; }
  S.p.tempo=d.tempo; const k=$("k_tempo"); if(k) k.value=d.tempo; onParam("tempo"); if(S.rhythmOn!==d.rythmeOn) setRhythm(d.rythmeOn);
  L.len=d.len; L.base=l[0]||[]; L.layers=l.slice(1); refaire(); L.state="stopped"; loopUi(); toast(l.some(x=>x.perdue)?"Boucle chargée, mais une voix manque":"Boucle chargée : "+d.nom); return true; };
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
initMidi=function(){ midiNom(N.midiNoms()); };
window.midiNom=n=>{ const e=$("midi"); if(e) e.textContent=n?"MIDI : "+n+" ✓":"MIDI : aucun clavier branché"; };
window.midiRecu=(a,b,c,n)=>onMidi({data:[a,b,c]},n);
// ---------- Mise en route ----------
window.appliEnPause=()=>{ if(ctx) stopAll(); };
if(typeof v2savedUi==="function") v2savedUi(); // la liste « Mes boucles » vient de la tablette
window.appliEtat=()=>JSON.parse(N.etat());
const etatEl=document.getElementById("midi"); if(etatEl) etatEl.addEventListener("click",()=>{ const e=appliEtat(); toast(`Coupures ${e.cuts} · réserve ${Math.round(e.reserve)} ms · retard ${Math.round(e.lat)} ms · travail ${Math.round(e.load*100)} %`); clearTimeout(toastT); toastT=setTimeout(()=>$("toast").style.opacity=0,5000); });
})();
