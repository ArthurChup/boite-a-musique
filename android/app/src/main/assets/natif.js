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
  const coupe={cancelScheduledValues(){},setTargetAtTime(v){ if(v===0){ file=[]; tenues=[]; bassCur=null; if(boucle) boucle.oublie(); envoie("K"); } }}; master={gain:coupe};
  harpBus=0; chordBus=1; melBus=2; bassBus=3; drumBus=4; fxIn=true; recettes(); applyParams(); };
// ---------- Rythme et arpège : ce qui est déjà programmé s'arrête net ----------
const avec=(g,fn)=>function(...a){ const k=groupe; groupe=g; try{ return fn(...a); } finally { groupe=k; } };
playStep=avec(RYTHME,playStep);
const rythme0=setRhythm; setRhythm=function(on){ if(ctx){ envoie("F",RYTHME,ctx.currentTime); bassCur=null; } rythme0(on); if(ctx) applyFx(); };
const arpege0=setArp; setArp=function(on){ if(ctx) envoie("F",ARPEGE,ctx.currentTime); arpege0(on); };
const choix0=pickRhythm; pickRhythm=function(...a){ if(ctx&&S.rhythmOn) envoie("F",RYTHME,Math.max(ctx.currentTime,nextT)); return choix0(...a); };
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
initMidi=function(){ midiNom(N.midiNoms()); };
window.midiNom=n=>{ const e=$("midi"); if(e) e.textContent=n?"MIDI : "+n+" ✓":"MIDI : aucun clavier branché"; };
window.midiRecu=(a,b,c,n)=>onMidi({data:[a,b,c]},n);
// ---------- Mise en route ----------
window.appliEnPause=()=>{ if(ctx) stopAll(); };
window.appliEtat=()=>JSON.parse(N.etat());
const etatEl=document.getElementById("midi"); if(etatEl) etatEl.addEventListener("click",()=>{ const e=appliEtat(); toast(`Coupures ${e.cuts} · réserve ${Math.round(e.reserve)} ms · retard ${Math.round(e.lat)} ms · travail ${Math.round(e.load*100)} %`); clearTimeout(toastT); toastT=setTimeout(()=>$("toast").style.opacity=0,5000); });
})();
