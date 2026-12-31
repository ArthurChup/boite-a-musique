// Boucles en couches : UNE logique pour la page web et pour l'appli Android.
// À charger en dernier. La page web l'installe seule ; dans l'appli, natif.js l'installe avec son « hôte » (moteur, micro, fichiers).
// Règles : une superposition = une seule couche, quel que soit le nombre de tours ; chaque couche tient son propre accord ;
// ce qu'on joue garde le son choisi à ce moment dans l'Omnichord ; la boucle ne coupe jamais ce que les doigts tiennent.
"use strict";
window.installeBoucle=function(H){
const JOUE=["chord","note","pluck","arp","moog"], AVANCE=.07;
if(!H){ // ---- hôte web ----
  let at=null, force=1; const quand=()=>at??ctx.currentTime, brut=playVoice, couche0=padLayer;
  playVoice=function(v,m,vel,level,t0,bus){ if(level*force>.001) brut(v,m,vel,level*force,t0||quand(),bus); };
  padLayer=function(type,level,t,n,b){ couche0(type,level*force,t,n,b); };
  playBoth=function(m,vel,t){ const x=S.p.mix; t=t||quand(); if(x<.98) playVoice(VOICES[S.voice],m,vel,Math.cos(x*Math.PI/2),t); if(x>.02) playVoice(VOICES[S.sub]||VOICES.cordes,m,vel,Math.sin(x*Math.PI/2),t); };
  const CL="ruthichord-boucles2", tout=()=>{ try{ return JSON.parse(localStorage.getItem(CL)||"{}"); }catch(e){ return {}; } }, range=o=>{ try{ localStorage.setItem(CL,JSON.stringify(o)); return true; }catch(e){ return false; } };
  H={ quand, a:(t,g,fn)=>{ at=t; force=g; try{ fn(); } finally { at=null; force=1; } },
    capture:fn=>{ const k=padVoices; padVoices=[]; try{ fn(); return padVoices; } finally { padVoices=k; } },
    fin:(l,t)=>l.forEach(v=>{ if(v.lfo){ v.o.stop(t+1.6); return; } const g=v.g.gain; if(g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t); g.setTargetAtTime(0,t,v.slow?.25:.06); v.o.stop(t+1.5); v.o2.stop(t+1.5); }),
    recale:()=>{}, compte:fn=>fn(), annule:()=>{}, synthe:null, voix:null,
    ecrit:(id,j)=>{ const o=tout(); o[id]=j; return range(o); }, lit:id=>tout()[id]||"", ids:()=>Object.keys(tout()), efface:id=>{ const o=tout(); delete o[id]; range(o); } };
}
const V=H.voix;
// ---------- État ----------
L.base=[]; L.layers=[]; L.events=[]; L.dub=null; L.state="idle"; L.mesures=0; L.decompte=false;
let depart=0, file=[], horloge=null, compte=0, longueur=0, attente=0, guide=null, coupeMoi=false, dessin=null;
const couches=()=>[L.base,...L.layers], pleines=()=>couches().filter((l,i)=>i||l.length||l.clip!=null), DE=new WeakMap(), VU=new WeakMap(); // DE : couche d'un événement ; VU : instant où on l'a joué
const gainDe=l=>couches().some(x=>x.solo)&&!l.solo||l.mute?0:(l.vol??1), chantees=()=>couches().filter(l=>l.clip!=null), tourne=()=>L.state==="play"||L.state==="dub";
const doigt=()=>S.held!=null&&S.held!=="boucle", aMoi=()=>doigt()||(S.held==null&&latchOn()), ordre=l=>l.sort((a,b)=>a.t-b.t);
const redessine=()=>{ if(!dessin) dessin=setTimeout(()=>{ dessin=null; loopUi(); },150); };
function refaire(){ L.events=[]; couches().forEach(l=>{ ordre(l).forEach(e=>{ DE.set(e,l); L.events.push(e); }); }); ordre(L.events); guide=couches().find(l=>gainDe(l)&&l.some(e=>e.type==="chord"))||null; if(guide!==meneur) meneur=guide; }
let meneur=null;
const arpDans=()=>couches().some(l=>l!==L.dub&&gainDe(l)&&l.some(e=>e.type==="arp"));
// ---------- Accords : chaque couche tient le sien ----------
function lacheCouche(l,t){ if(l.tenus&&l.tenus.length) H.fin(l.tenus,t); l.tenus=[]; l.accord=null; if(l===guide&&S.held==="boucle"){ S.held=null; renderChord(); } }
function mene(l){ const e=l.accord; if(!e||aMoi()) return; S.chord=e.a; S.curV=e.v||computeVoicing(e.a); S.held="boucle"; S.silenced=true; S.chordPlayed=true; renderChord(); drawStrings(); } // le rythme et les cordes suivent la boucle si les doigts sont libres
function accorde(l,e,t){ lacheCouche(l,t); const c=S.chord, v=S.curV; S.chord=e.a; S.curV=e.v||computeVoicing(e.a);
  if(S.padSound){ const up=voicing(S.chord), b=padBass(S.chord), ns=b==null?up:up.concat([b]), mix=S.p.padMix, duck=(S.rhythmOn&&S.autoChords)?.45:1, k=duck*Math.min(1,Math.sqrt(4/Math.max(1,up.length)));
    l.tenus=H.capture(()=>{ padLayer(S.padType,Math.cos(mix*Math.PI/2)*k,t,ns,b!=null); padLayer(S.padType2,Math.sin(mix*Math.PI/2)*k,t,ns,b!=null); }); }
  S.chord=c; S.curV=v; l.accord=e; }
function finDoigts(){ if(S.held==="boucle") return; stopPad(); downKeys.clear(); S.held=null; S.silenced=true; renderChord(); }
// ---------- Enregistrer ce qu'on joue ----------
rec=function(type,a,b,plus){ if(L.replaying||!ctx) return; const t=(plus&&plus.at)||ctx.currentTime;
  if(type==="release"){ if(S.latch) return; if(tourne()) queueMicrotask(()=>{ if(guide&&tourne()) mene(guide); }); }
  const ev=x=>{ const e={t:x,type,a,b}; if(JOUE.includes(type)) e.s=snap(); if(type==="chord") e.v=computeVoicing(a); if(plus){ if(plus.p) e.p=plus.p; if(plus.de) e.de=plus.de; Object.defineProperty(e,"h",{value:t}); } VU.set(e,t); return e; }, garde=(l,e)=>{ l.push(e); return e; };
  if(L.state==="armed"){ if(!JOUE.includes(type)||type==="arp") return; if(compte){ if(t<compte-.15) return; commence(); return garde(L.events,ev(0)); } L.state="rec"; L.t0=t; L.events=[]; loopUi(); }
  if(L.state==="rec") return type==="release"&&!L.events.length?undefined:garde(L.events,ev(Math.max(0,t-L.t0)));
  if(L.state!=="dub"||!L.dub) return; const D=L.dub, p=((t-depart)%L.len+L.len)%L.len;
  if(type==="release"){ const o=D.ouvert; D.ouvert=null; if(!o||entier(D,o,t)) return; }
  if(type==="arp") for(let i=D.length-1;i>=0;i--) if(D[i].type==="arp"&&t-VU.get(D[i])>.5&&Math.min(Math.abs(D[i].t-p),L.len-Math.abs(D[i].t-p))<.04) D.splice(i,1); // tour suivant : on remplace, on n'empile pas
  const e=garde(D,ev(p)); if(type==="chord") D.ouvert=e; DE.set(e,D); if(!L.layers.includes(D)) L.layers.push(D); redessine(); return e; };
// ---------- Longueur et décompte ----------
// Accord tenu un tour entier : il occupe toute la boucle, un seul départ au début suffit.
function entier(D,o,t){ if(t-VU.get(o)<L.len-.02) return false; const i=D.indexOf(o); if(i>=0&&o.t>0&&D.some(e=>e.type==="chord"&&e.t===0)) D.splice(i,1); return true; }
const mesure=()=>stepDur()*barLen(CUR());
function annuleCompte(){ if(compte&&ctx) H.annule(); compte=0; }
function commence(){ L.state="rec"; L.t0=compte; L.events=[]; compte=0; loopUi(); }
function dejaTenu(l,x){ if(!aMoi()) return; const e={t:x,type:"chord",a:S.chord,s:snap(),v:S.curV}; VU.set(e,ctx.currentTime); l.push(e); return e; }
function compter(){ const m=mesure(), n=Math.max(1,Math.round(m/(60/tempo()))); let t=ctx.currentTime+.1; if(S.rhythmOn){ const b=barDur(), a=nextT-step*stepDur(); t=a+Math.ceil((t+m-a)/b)*b-m; }
  H.compte(()=>{ for(let i=0;i<n;i++) drum("r",t+i*m/n,i?.6:1); }); compte=t+m; L.state="armed"; loopUi(); }
setInterval(()=>{ if(!ctx) return; const t=ctx.currentTime; if(L.state==="armed"&&compte&&t>=compte){ commence(); dejaTenu(L.events,0); }
  if(L.state==="rec"&&L.mesures){ const len=L.mesures*mesure(); if(t>=L.t0+len-.03){ longueur=len; if(!L.events.length&&!S.mic) toast("Rien joué : boucle vide"); try{ recToggle(); } finally { longueur=0; } } } },15);
window.loopSetBars=n=>{ L.mesures=[1,2,4,8].includes(+n)?+n:0; }; window.loopCount=on=>{ L.decompte=!!on; if(!on&&L.state==="armed"&&compte){ annuleCompte(); L.state="idle"; loopUi(); } };
// ---------- Voix : une prise par couche, les tours suivants s'y ajoutent ----------
function prendsVoix(l,tour,a,b){ if(!V||!S.mic||b-a<.05) return; if(L.len>80){ toast("Voix trop longue : 80 s au plus"); return; } let c=l.clip; if(c==null){ c=V.neuf(); if(c<0){ toast("Trop de couches de voix"); return; } l.clip=c; l.crete=0; l.decal=0; l.duree=L.len; }
  const passe=()=>{ l.crete=Math.max(l.crete||0,V.prend(c,tour,L.len,a,b)); }; if(l.fini) l.fini(); passe(); attente++; let fait=false;
  const fini=l.fini=()=>{ if(fait) return; fait=true; attente--; if(l.fini===fini) l.fini=null; if(l.clip!==c) return; passe(); l.onde=null; if(l.crete<.012){ delete l.clip; V.rend(c); if(!l.length&&l!==L.dub) retire(l); if(!pleines().length&&L.state!=="dub"){ loopClear(); toast("Rien entendu au micro"); } } loopUi(); }; setTimeout(fini,450); }
const chante=(l,p)=>{ const k=p-(l.decal||0); V.joue(l.clip,k>0?ctx.currentTime:depart+(l.decal||0),gainDe(l),Math.max(0,k)); };
// ---------- Lecture ----------
recToggle=function(){ if(!ctx) return; if(L.state==="stopped") return loopStart(); if(L.state==="idle"&&L.decompte) return compter();
  if(L.state==="idle"){ if(S.mic){ L.state="rec"; L.t0=ctx.currentTime; L.events=[]; dejaTenu(L.events,0); } else L.state="armed"; return loopUi(); }
  if(L.state==="armed"){ annuleCompte(); L.state="idle"; return loopUi(); }
  if(L.state==="rec"){ const t=ctx.currentTime; let len=t-L.t0; if(longueur) len=longueur; else if(S.rhythmOn){ const b=barDur(); len=Math.max(1,Math.round(len/b))*b; } L.len=Math.max(.5,len);
    if(!L.events.length&&!S.mic){ L.state="idle"; return loopUi(); }
    L.base=L.events.filter(e=>e.t<L.len-.005); L.layers=[]; const fin=L.t0+L.len; if(S.mic){ const l=L.base, d=L.t0, n=L.len, fais=()=>{ if(L.base===l){ prendsVoix(l,d,0,n); if(l.clip!=null&&tourne()) chante(l,ctx.currentTime-depart); } }; if(t>=fin) prendsVoix(l,d,0,n); else setTimeout(fais,(fin-t)*1000+5); }
    coupeMoi=aMoi(); refaire(); return lancer(fin); }
  if(tourne()){ if(L.state==="dub") dubCommit(); loopHalt(); L.state="stopped"; return loopUi(); } };
function lancer(t0){ loopHalt(true); L.state="play"; depart=t0; const p=ctx.currentTime-t0; tour(p>.02?p:0); horloge=setInterval(avancer,20); loopUi(); }
function tour(retard=0){ refaire(); L.startedAt=now()-(ctx.currentTime-depart); file=L.events.map(e=>({t:e.t,e,l:DE.get(e)})); if(coupeMoi){ coupeMoi=false; file.unshift({t:0,doigts:true}); }
  file.unshift({t:0,neuf:true}); if(retard){ const reprend=[]; couches().forEach(l=>{ const x=l.filter(e=>e.t<retard&&(e.type==="chord"||e.type==="release")).pop(); if(x&&x.type==="chord") reprend.push({t:retard,e:x,l}); }); const debut=file.filter(x=>!x.e); file=[...debut,...reprend,...file.filter(x=>x.e&&x.t>=retard)]; }
  if(V) chantees().forEach(l=>chante(l,retard)); if(S.rhythmOn){ const b=barDur(), a=nextT-step*stepDur(), e=((depart-a)/b%1+1)%1*b; if(Math.min(e,b-e)>.004&&depart>ctx.currentTime-.01){ H.recale(depart); step=0; bar=0; nextT=depart; } } }
function avancer(){ const fin=ctx.currentTime+AVANCE;
  for(let g=0;g<4;g++){ while(file.length&&depart+file[0].t<fin) rejouer(file.shift()); if(file.length||depart+L.len>fin) return;
    const debut=depart; if(L.state==="dub") tourDub(debut); depart=debut+L.len; tour(); } }
function rejouer({t:x,e,l,neuf,doigts}){ const t=Math.max(depart+x,ctx.currentTime); if(neuf){ couches().forEach(k=>lacheCouche(k,t)); return; } if(doigts){ H.a(t,1,finDoigts); return; }
  const g=gainDe(l); if((!g&&e.type!=="release")||(VU.get(e)??-9)>t-.05) return; // déjà entendu en le jouant
  if(l===L.dub&&((l.ouvert&&(e.type==="chord"||e.type==="release"))||(e.type==="arp"&&ARP.on&&(aMoi()||suit())))) return; // les doigts ou l'arpège le jouent encore
  L.replaying=true; try{ H.a(t,g||1,()=>withSnap(e.s,()=>{ if(e.type==="chord"){ accorde(l,e,t); } else if(e.type==="release"||e.type==="stop") lacheCouche(l,t); else if(e.type==="pluck") pluck(e.a,e.b); else if(e.type==="arp") playBoth(e.a,e.b,t); else if(e.type==="note") melodyNote(e.a,e.b,Math.max(.05,Math.min(e.d??.8,L.len-e.t))); else if(e.type==="moog"&&H.synthe) H.synthe(e,Math.max(.03,Math.min(e.d??9,L.len-e.t))); })); if(e.type==="chord"&&l===guide) mene(l); } finally { L.replaying=false; } }
loopStart=function(){ if(!ctx||!pleines().length) return; if(L.state==="dub") dubCommit(); lancer(ctx.currentTime+.05); };
loopHalt=function(garde){ clearInterval(horloge); horloge=null; file=[]; if(V) V.arrete(); if(ctx) couches().forEach(l=>lacheCouche(l,ctx.currentTime)); if(!garde) coupeMoi=false; if(S.held==="boucle"){ S.held=null; renderChord(); } };
loopClear=function(){ annuleCompte(); loopHalt(); if(V) chantees().forEach(l=>V.rend(l.clip)); L.state="idle"; L.events=[]; L.base=[]; L.layers=[]; L.dub=null; guide=null; loopUi(); };
// ---------- Superposer ----------
dubStart=function(){ L.state="dub"; const D=L.dub=[], t=ctx.currentTime, p=((t-depart)%L.len+L.len)%L.len; D.de=p; D.tour=depart+Math.floor((t-depart)/L.len)*L.len; const e=dejaTenu(D,p); if(e){ D.ouvert=e; L.layers.push(D); DE.set(e,D); } loopUi(); toast(S.mic?"Superposition : joue ou chante par-dessus":"Superposition : joue par-dessus"); };
function tourDub(debut){ const D=L.dub; if(!D) return; if(S.mic){ prendsVoix(D,debut,D.tour===debut?D.de:0,L.len); if(D.clip!=null&&!L.layers.includes(D)) L.layers.push(D); }
  const o=D.ouvert; if(o&&!D.some(e=>e.type==="chord"&&e.t===0)){ const e={...o,t:0}; D.push(e); VU.set(e,debut+L.len); if(!doigt()){ D.ouvert=null; VU.delete(e); file.push({t:L.len,doigts:true}); const q=file.pop(); rejouer(q); } } } // accord tenu par-dessus la fin : il continue au début du tour suivant
dubCommit=function(){ const D=L.dub; if(!D) return; const t=ctx.currentTime, p=((t-depart)%L.len+L.len)%L.len;
  if(D.ouvert&&!entier(D,D.ouvert,t)&&doigt()) D.push({t:p,type:"release"}); if(D.ouvert&&!doigt()) finDoigts(); D.ouvert=null;
  if(S.mic&&t>depart){ prendsVoix(D,depart,D.tour===depart?D.de:0,p); if(D.clip!=null&&!L.layers.includes(D)) L.layers.push(D); } L.dub=null; if(!doigt()) S.silenced=true; refaire(); };
function retire(l){ const i=L.layers.indexOf(l); if(i>=0) L.layers.splice(i,1); else if(l===L.base&&L.layers.length) L.base=L.layers.shift(); else return; if(ctx) lacheCouche(l,ctx.currentTime); if(l.clip!=null){ V.rend(l.clip); delete l.clip; } file=file.filter(x=>x.l!==l); refaire(); }
loopMain=function(){ if(!ctx) return; if(["idle","armed","rec"].includes(L.state)) return recToggle(); if(L.state==="stopped") return loopStart(); if(L.state==="play") return dubStart();
  const D=L.dub; dubCommit(); L.state="play"; loopUi(); toast(L.layers.includes(D)?"Couche ajoutée ("+pleines().length+" en tout)":"Rien joué : pas de couche ajoutée"); };
loopStopPlay=function(){ if(!ctx) return; if(L.state==="rec"){ recToggle(); if(L.state==="play"){ loopHalt(); L.state="stopped"; loopUi(); } return; } if(L.state==="dub"){ dubCommit(); L.state="play"; }
  if(L.state==="play"){ loopHalt(); L.state="stopped"; loopUi(); toast("Boucle arrêtée"); return; } if(L.state==="stopped"){ loopStart(); toast("Boucle relancée"); return; } toast("Pas encore de boucle : pad Boucle pour enregistrer"); };
loopUndo=function(){ if(L.state==="dub"){ const D=L.dub; L.dub=null; D.ouvert=null; retire(D); L.state="play"; loopUi(); toast("Superposition annulée"); return; }
  if(L.layers.length){ retire(L.layers[L.layers.length-1]); toast("Dernière couche retirée"); loopUi(); return; } toast("Rien à annuler"); };
[[4,loopMain],[5,loopStopPlay],[6,loopUndo]].forEach(([i,fn])=>PAD_ACTIONS[i][1]=fn);
PAD_ACTIONS[7][1]=()=>{ const t=performance.now(); if(t-clearArm<1500){ clearArm=0; loopClear(); toast("Boucle effacée"); } else { clearArm=t; toast("Appuie encore sur Effacer pour confirmer"); } };
// ---------- Basse et accords automatiques (demande d'Arthur, 31/12) : éteints à l'ouverture ; pads 7 et 8 en mode Omnichord, interrupteurs dans le cadre Mélodie ----------
if(typeof v2sw==="function"&&$("v2pads")&&$("autoBassBtn")){
  const omni=()=>v2mode==="omni", AUTO=[["Basse auto","autoBassBtn",()=>S.autoBass],["Accord auto","autoChordsBtn",()=>S.autoChords]];
  AUTO.forEach(([,id,on])=>{ if(on()) $(id).click(); });
  const bascule=n=>{ const [nom,id,on]=AUTO[n]; $(id).click(); majAuto(); toast(nom+" : "+(on()?"oui"+(S.rhythmOn?"":" (lance le rythme)"):"non")); };
  const rang=document.createElement("div"); rang.id="v2auto"; AUTO.forEach(([nom,id])=>{ const e=v2sw($(id),nom); e.title=nom; e.onclick=ev=>{ ev.stopPropagation(); bascule(AUTO.findIndex(x=>x[1]===id)); }; rang.appendChild(e); });
  $("colC").parentNode.appendChild(rang);
  const pads=[6,7].map(p=>document.querySelector(`#v2pads .pad[data-p="${p}"]`)), noms=[["Annuler","Effacer"],["Basse","Accords"]]; let vu="";
  function majAuto(){ const o=omni(), k=[o,S.autoBass,S.autoChords].join(); if(k===vu) return; vu=k; [...rang.children].forEach((e,n)=>e.classList.toggle("on",!!AUTO[n][2]()));
    pads.forEach((e,n)=>{ e.lastChild.textContent=noms[+o][n]; e.classList.toggle("lp",!o); e.classList.toggle("on",o&&!!AUTO[n][2]()); }); }
  const mode0=v2setMode; v2setMode=function(m){ mode0(m); majAuto(); }; const tick0=v2tick; v2tick=function(){ tick0(); majAuto(); }; setInterval(majAuto,100); majAuto();
  // la boucle tient sur deux pads : 5 enregistrer / superposer, 6 arrêter / relancer, 6 deux fois de suite = effacer
  const annule=PAD_ACTIONS[6][1], efface=PAD_ACTIONS[7][1]; PAD_ACTIONS[6][1]=()=>omni()?bascule(0):annule(); PAD_ACTIONS[7][1]=()=>omni()?bascule(1):efface();
  let stop=-9e9; PAD_ACTIONS[5][1]=()=>{ const t=performance.now(); if(omni()&&t-stop<500&&L.state!=="idle"){ stop=-9e9; loopClear(); toast("Boucle effacée"); return; } stop=t; loopStopPlay(); };
}
// ---------- Arpège : enregistré note par note, il devient une couche comme les autres ----------
const suit=()=>!aMoi()&&tourne()&&guide&&!arpDans();
arpTick=function(){ if(!ctx) return; const t0=ctx.currentTime, d=60/tempo()/ARP.rate, ancre=S.rhythmOn?nextT-step*stepDur():ARP.anchor; let k=Math.ceil((Math.max(t0+.005,ARP.lastT+d*.5)-ancre)/d);
  while(ancre+k*d<t0+LOOKAHEAD){ let t=ancre+k*d; const r=RHYTHMS[S.rhythm]; if(S.rhythmOn&&r.swing&&ARP.rate===r.div&&(((k%2)+2)%2)===1) t+=r.swing*d;
    let c=S.chord, joue=aMoi()||(!tourne()&&S.chordPlayed&&!S.silenced); if(!joue&&suit()){ const p=((t-depart)%L.len+L.len)%L.len, l=guide.filter(e=>e.type==="chord"), e=l.filter(e=>e.t<=p+.01).pop()||l[l.length-1]; c=e.a; joue=true; }
    if(joue){ const c0=S.chord; S.chord=c; const ns=arpNotes(), ks=arpIndex(ns.length); S.chord=c0; const fort=Number.isInteger(ARP.rate)&&(((k%ARP.rate)+ARP.rate)%ARP.rate===0), vel=(fort?.85:.62)*(ks.length>1?.7:1);
      ks.forEach((x,j)=>{ playBoth(ns[x],vel,t+j*.004); rec("arp",ns[x],vel,{at:t}); }); setTimeout(()=>ks.forEach(flash),Math.max(0,(t-t0)*1000)); ARP.i++; } else ARP.i=0;
    ARP.lastT=ancre+k*d; k++; } };
// ---------- Couches : les lire, les couper, les régler, les supprimer ----------
const NOMS={chord:"accords",arp:"arpège",note:"mélodie",pluck:"cordes",moog:"synthé"};
function nomDe(l){ const ty=JOUE.filter(t=>l.some(e=>e.type===t)); if(!ty.length) return {type:"voix",son:"Micro"}; const v=k=>(VOICES[k]||{}).name||"";
  const son=t=>{ const e=l.find(e=>e.type===t), s=e.s||{}; return t==="moog"?"Moog · "+(e.nom||"son libre"):t==="chord"?(PADS[s.padType]||{}).name||v((s.padType||"").replace("v:","")):t==="note"?v(s.melVoice==="plaque"?s.voice:s.melVoice):v(s.voice); };
  return {type:ty.map(t=>NOMS[t]).join(" + "),son:[...new Set(ty.map(son))].filter(Boolean).join(" + ")}; }
window.loopNb=()=>pleines().length;
window.loopLayers=function(){ return pleines().map((l,i)=>{ const ev=ordre([...l]), blocs=[];
  ev.forEach((e,k)=>{ if(e.type==="chord"){ const f=ev.slice(k+1).find(x=>x.type==="chord"||x.type==="release"||x.type==="stop"); blocs.push({t:e.t,d:(f?f.t:L.len)-e.t,type:"accord",label:chordSymbol(e.a)}); }
    else if(e.type==="moog") blocs.push({t:e.t,d:Math.min(e.d??.25,L.len-e.t),type:"note",note:e.a}); else if(e.type==="arp") blocs.push({t:e.t,d:Math.min(.12,L.len-e.t),type:"corde",note:e.a}); else if(e.type==="note"||e.type==="pluck") blocs.push({t:e.t,d:Math.min(e.d??.25,L.len-e.t),type:e.type==="note"?"note":"corde",note:e.a}); });
  let voix=null; if(l.clip!=null){ if(!l.onde||attente) l.onde=V.onde(l.clip,120); voix={t:l.decal||0,d:l.duree||L.len,onde:l.onde}; }
  return {i,...nomDe(l),blocs,voix,muet:!!l.mute,solo:!!l.solo,vol:l.vol??1}; }); };
function appliquer(){ if(V) chantees().forEach(l=>V.gain(l.clip,gainDe(l))); couches().forEach(l=>{ if(!gainDe(l)) lacheCouche(l,ctx.currentTime); }); refaire(); }
const regle=(i,fn,trace=true)=>{ const l=pleines()[i]; if(!l||!ctx) return false; fn(l); appliquer(); if(trace) loopUi(); return true; };
window.loopMute=(i,on)=>regle(i,l=>{ l.mute=on??!l.mute; }); window.loopSolo=(i,on)=>regle(i,l=>{ l.solo=on??!l.solo; }); window.loopVol=(i,v)=>regle(i,l=>{ l.vol=Math.max(0,Math.min(1,+v||0)); },false); // sans redessiner : le curseur est sous le doigt
window.loopRemove=function(i){ const l=pleines()[i]; if(!l||!ctx) return false; if(l===L.dub){ loopUndo(); return true; } if(pleines().length<2){ loopClear(); return true; } retire(l); appliquer(); loopUi(); return true; };
// ---------- Boucles gardées ----------
const dors=ms=>new Promise(r=>setTimeout(r,ms)), lire=id=>{ try{ return JSON.parse(H.lit(id)); }catch(e){ return null; } }, prete=()=>["play","dub","stopped"].includes(L.state);
window.loopSave=async function(nom){ if(!ctx||!prete()){ toast("Pas encore de boucle à garder"); return null; } if(L.state==="dub"){ dubCommit(); L.state="play"; loopUi(); } for(let k=0;attente&&k<40;k++) await dors(50); if(!prete()||!pleines().length) return null;
  const id="b"+Date.now().toString(36), rate=()=>{ H.efface(id); toast("La boucle n'a pas pu être gardée"); return null; }, l=pleines(), cl=l.map(x=>x.clip);
  const d={v:1,nom:String(nom||"").trim().slice(0,40)||"Ma boucle",date:Date.now(),len:L.len,rythme:S.rhythm,rythmeOn:S.rhythmOn,variante:S.variant,tempo:S.p.tempo,ton:S.tonic,mode:S.mode,
    couches:l.map(x=>({ev:[...x],voix:x.clip!=null,decal:x.decal||0,duree:x.duree||0,crete:x.crete||0,vol:x.vol??1,mute:!!x.mute,solo:!!x.solo}))};
  for(let n=0;n<cl.length;n++) if(cl[n]!=null){ if(!V.ecrit(id,n,cl[n])) return rate(); await dors(0); }
  if(!H.ecrit(id,JSON.stringify(d))) return rate(); toast("Boucle gardée : "+d.nom); return id; };
window.loopList=()=>H.ids().map(id=>{ const d=lire(id); return d&&{id,nom:d.nom,date:d.date,len:d.len,rythme:d.rythme,bpm:Math.round(60+d.tempo*100),couches:d.couches.length,voix:d.couches.some(c=>c.voix)}; }).filter(Boolean).sort((a,b)=>b.date-a.date);
window.loopDelete=id=>{ H.efface(id); return true; };
window.loopRename=(id,nom)=>{ const d=lire(id); nom=String(nom||"").trim().slice(0,40); if(!d||!nom) return false; d.nom=nom; return H.ecrit(id,JSON.stringify(d)); };
window.loopLoad=function(id){ if(!ctx) return false; const d=lire(id); if(!d||d.v!==1){ toast("Boucle illisible"); return false; }
  const l=d.couches.map((c,n)=>{ const x=[...c.ev]; Object.assign(x,{decal:c.decal,duree:c.duree,crete:c.crete,vol:c.vol,mute:c.mute,solo:c.solo}); if(c.voix){ const k=V?V.neuf():-1; if(k>=0&&V.lit(id,n,k)) x.clip=k; else { if(k>=0) V.libre(k); x.perdue=true; } } return x; });
  loopClear(); if(RHYTHMS[d.rythme]&&d.rythme!==S.rhythm) pickRhythm(d.rythme,false); if(VARIANTS[d.variante]){ S.variant=d.variante; const e=$("variant"); if(e) e.value=d.variante; }
  S.p.tempo=d.tempo; const k=$("k_tempo"); if(k) k.value=d.tempo; onParam("tempo"); if(S.rhythmOn!==d.rythmeOn) setRhythm(d.rythmeOn);
  L.len=d.len; L.base=l[0]||[]; L.layers=l.slice(1); refaire(); L.state="stopped"; loopUi(); toast(l.some(x=>x.perdue)?"Boucle chargée, mais une voix manque":"Boucle chargée : "+d.nom); return true; };
{ const b=$("recBtn"); if(b) b.onclick=()=>recToggle(); }
if(typeof v2savedUi==="function") v2savedUi();
return {oublie:()=>{ couches().forEach(l=>{ l.tenus=[]; l.accord=null; }); }}; // après « tout couper », le moteur a déjà tout éteint
};
if(!window.Natif) installeBoucle();
