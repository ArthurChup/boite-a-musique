// Mode Moog (maquette figée par Arthur le 31/12) : l'écran, les pads 1 à 4, les potards, les sons gardés.
// Tout le son passe par window.SYNTH (natif.js). Réglages entre 0 et 1, sauf les ondes (0 à 3).
"use strict";
(function(){
const SY=window.SYNTH; if(!SY||typeof v2setMode!=="function") return;
const borne=(x,a,b)=>Math.min(b,Math.max(a,x));
// ---------- Réglages : nom, n° de potard, bloc, section (-1 : potard fixe) ----------
const K={w1:["Onde 1",1,"",0],w2:["Onde 2",2,"",0],mix:["Mélange",3,"g1",0],det:["Écart",4,"g1",0],sub:["Grave",5,"g1",0],noise:["Souffle",6,"g1",0],
  res:["Résonance",1,"g2",1],env:["Mordant",2,"g2",1],a:["Montée",1,"g3",2],d:["Chute",2,"g3",2],s:["Tenue",3,"g3",2],r:["Fin",4,"g3",2],
  lfo:["Vitesse",1,"g4",3],dep:["Quantité",2,"g4",3],dest:["Cible",3,"",3],mono:["Jeu",4,"",3],gl:["Glissé",5,"g5",3],cut:["Ouverture",7,"gc",-1],vol:["Volume",8,"",-1]};
const CHOIX={w1:4,w2:4,dest:2,mono:2}, SEC=["Matière","Couleur","Forme","Mouvement"], CLE="ruthichord-moog";
const ONDES=[["M2 16L15 2V16L28 2V16","Scie"],["M2 16V2H15V16H28V2","Carré"],["M2 16L9 2L21 16L28 2","Triangle"],["M2 9C7-3 11-3 15 9S23 21 28 9","Ronde"]];
const BASE=[["Basse ronde","Grave, une note",{w1:0,w2:1,mix:.4,det:.12,sub:.7,noise:0,cut:.3,res:.35,env:.45,a:0,d:.35,s:.35,r:.15,lfo:.3,dep:0,dest:0,mono:1}],
  ["Solo qui chante","Notes glissées",{w1:0,w2:0,mix:.5,det:.3,sub:.15,noise:0,cut:.6,res:.35,env:.25,a:.05,d:.45,s:.75,r:.25,lfo:.62,dep:.22,dest:1,mono:1}],
  ["Nappe douce","Accords longs",{w1:0,w2:2,mix:.5,det:.4,sub:.2,noise:.04,cut:.46,res:.12,env:.15,a:.55,d:.6,s:.8,r:.6,lfo:.2,dep:.2,dest:0,mono:0}],
  ["Cuivres 80","Accords francs",{w1:0,w2:0,mix:.5,det:.35,sub:0,noise:0,cut:.42,res:.15,env:.6,a:.2,d:.45,s:.7,r:.25,lfo:.5,dep:0,dest:1,mono:0}],
  ["Wobble","Filtre qui ondule",{w1:1,w2:0,mix:.5,det:.2,sub:.6,noise:0,cut:.38,res:.55,env:.1,a:0,d:.5,s:.9,r:.1,lfo:.45,dep:.75,dest:0,mono:1}]];
const NEUF={w1:0,w2:0,mix:0,det:0,sub:0,noise:0,cut:.7,res:0,env:0,a:0,d:.4,s:.8,r:.15,lfo:.4,dep:0,dest:0,mono:0,gl:0};
let moi=[]; try{ moi=JSON.parse(localStorage.getItem(CLE)||"[]").filter(x=>x&&x.id&&x.p); }catch(e){}
const SONS_MAX=40, tous=()=>BASE.map(([nom,info,p])=>({nom,info,p})).concat(moi.map(x=>({nom:x.nom,info:"Mes sons",p:x.p,id:x.id})));
let cur=0, sec=1, modifie=false, nouveau=false, P={gl:.3,vol:.7,...BASE[0][2]}, photo=null;
// ---------- Jeu ----------
const tenues=new Map(); let pile=[], uneId=0, uneEv=null, derniere=0;   // tenues : note → [n° de voix, événement de boucle]
const actif=()=>v2mode==="moog";
const nomSon=()=>nouveau?"Nouveau son":tous()[cur].nom;
const instant=()=>photo||(photo={...P}); // les notes d'une boucle gardent le son du moment
const inscris=(m,v,de,leg)=>SY.note(m,v,instant(),de,leg);
const nomme=e=>{ if(e) e.nom=nomSon(); return e; };
function joue(m,v){ if(!ctx) return; const g=.35+.65*v; allume(m,true);
  if(P.mono){ pile=pile.filter(x=>x!==m); pile.push(m); if(uneId){ SY.glisse(uneId,m); SY.duree(uneEv); uneEv=nomme(inscris(m,g*P.vol,derniere,true)); derniere=m; return; }
    const de=P.gl>0?derniere:0; uneId=SY.joue(0,SY.BUS,m,g*P.vol,0,0); uneEv=nomme(inscris(m,g*P.vol,de,false)); derniere=m; return; }
  if(tenues.has(m)) lache(m,true); tenues.set(m,[SY.joue(0,SY.BUS,m,g*P.vol),nomme(inscris(m,g*P.vol))]); }
function lache(m,reprise){ if(!reprise) allume(m,false);
  if(pile.includes(m)){ const haut=pile[pile.length-1]===m; pile=pile.filter(x=>x!==m);
    if(!pile.length){ SY.lache(uneId); SY.duree(uneEv); uneId=0; uneEv=null; } else if(haut){ const n=pile[pile.length-1]; SY.glisse(uneId,n); SY.duree(uneEv); uneEv=nomme(inscris(n,(uneEv&&uneEv.b)||.5,m,true)); derniere=n; } return; }
  const t=tenues.get(m); if(t){ tenues.delete(m); SY.lache(t[0]); SY.duree(t[1]); } }
function coupe(){ if(!ctx) return; tenues.forEach(([id,e])=>{ SY.lache(id); SY.duree(e); }); tenues.clear(); if(uneId){ SY.lache(uneId); SY.duree(uneEv); } uneId=0; uneEv=null; pile=[]; derniere=0;
  document.querySelectorAll("#v2piano .dn").forEach(k=>k.classList.remove("dn")); }
const allume=(m,on)=>{ const k=document.querySelector(`#v2piano [data-n="${m}"]`); if(k) k.classList.toggle("dn",on); };
const envoieSon=()=>{ if(ctx) SY.regle(0,P); };
// ---------- Écran ----------
const css=document.createElement("style"); css.textContent=`
#v2{--u:min(calc(100vw/1280),calc(100vh/800))}
#v2 #mg,#v2 #mgsons,#v2 #mgk,#v2 .mgh,#v2 .mgp{display:none}
#v2.moogmode{grid-template-rows:auto auto auto 1fr}
#v2.moogmode #v2instr,#v2.moogmode #v2presets,#v2.moogmode #v2loop,#v2.moogmode #v2knobs,#v2.moogmode #v2kmode,#v2.moogmode #v2ktag,#v2.moogmode #v2var,#v2.moogmode #v2mode,#v2.moogmode #v2ton,#v2.moogmode .name,#v2.moogmode #v2pads .pad:not(.lp):not(.mgp){display:none}
#v2.moogmode #mg{display:grid;grid-column:1;grid-template-columns:1.12fr 1fr 1fr 1fr;gap:.8vw}
#v2.moogmode #mgsons{display:flex;grid-column:1;gap:.9vw;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:none;padding-bottom:5px}
#v2.moogmode #mgk{display:grid;margin:0}#v2.moogmode .mgh{display:flex}#v2.moogmode .mgp{display:flex}
#mgnom{flex:1;justify-content:center;align-items:baseline;gap:8px;font-size:24px;font-weight:700;color:var(--ivoire);white-space:nowrap;overflow:hidden}#mgnom small{font-size:14px;font-weight:400}
#mg .mc{background:rgba(255,250,240,.1);border:2px solid transparent;border-radius:16px;padding:calc(10*var(--u)) .8vw;opacity:.62;min-width:0;height:calc(292*var(--u))}
#mg .mc.act{opacity:1;background:rgba(255,250,240,.2);border-color:var(--or)}#mg h2{font-size:14px;letter-spacing:.08em;margin:0 0 calc(8*var(--u));color:var(--creme)}
#mg .ks{display:grid;grid-template-columns:1fr 1fr;gap:calc(7*var(--u)) 4px}#mg .ks.un{grid-template-columns:1fr}
.mk{display:flex;flex-direction:column;align-items:center;gap:calc(3*var(--u));font-size:13px;color:var(--creme);text-align:center;touch-action:none;user-select:none;-webkit-user-select:none;position:relative}
#v2 .mk .md1{--t:calc(54*var(--u));width:var(--t);height:var(--t);border-radius:50%;position:relative;background:radial-gradient(circle at 35% 30%,#f6e3b0,var(--or) 45%,#8d6a1f);box-shadow:0 3px 5px rgba(0,0,0,.4)}
#v2 .mk .md1::after{content:"";position:absolute;left:50%;top:9%;width:4px;height:30%;margin-left:-2px;background:var(--noyer);border-radius:2px;transform-origin:50% 137%;transform:rotate(var(--a,0deg))}
#v2 #mgc .md1{--t:calc(78*var(--u))}#v2 #mgk .md1{--t:40px}#v2 #mgk .mk{font-size:11px;color:#f3d6cf}#mgk .vide{opacity:.35}
.mk u{position:absolute;top:-2px;left:calc(50% + 20*var(--u));width:19px;height:19px;border-radius:50%;background:var(--ivoire);color:var(--rouge);font-size:12px;font-weight:700;text-decoration:none;line-height:19px}#mgc u{left:calc(50% + 30*var(--u))}#mg .mc:not(.act) u{display:none}
#mg .sg{display:flex;gap:4px;margin-bottom:calc(8*var(--u))}#v2 #mg .sg button{flex:1;height:calc(35*var(--u));border:2px solid rgba(241,230,205,.5);background:none;color:var(--creme);border-radius:9px;padding:0;font-size:13px;display:grid;place-items:center;min-width:0}
#v2 #mg .sg button.on{background:var(--ivoire);border-color:var(--ivoire);color:var(--rouge);font-weight:700}#mg .sg svg{width:30px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linejoin:round}
#mgenv{width:100%;height:calc(44*var(--u));display:block;margin-bottom:calc(8*var(--u));background:rgba(94,11,13,.45);border-radius:9px}
#v2 #mgsons .ps{flex:0 0 calc((100% - 4.5vw)/6);min-height:0;height:calc(96*var(--u));scroll-snap-align:start}#v2 #mgsons .ps small{color:#8e4a4a;font-size:12px}#v2 #mgsons .ps.cur small{color:#5c3d0c}#v2 #mgsons .ps.empty small{color:#f3d6cf}
#v2.moogmode #v2pads{grid-template-columns:repeat(4,minmax(0,1fr))}#v2 .mgp{padding:0;font-size:12px}
#v2 .mgp.act{background:linear-gradient(180deg,#f6e3b0,var(--or));color:var(--noyer)}
#mgd{border:0;border-radius:18px;background:#fffaf0;color:#5e0b0d;padding:22px;width:min(420px,92vw);font-family:"Segoe UI",system-ui,sans-serif;margin:6vh auto auto}#mgd::backdrop{background:rgba(60,5,6,.6)}#mgd h3{margin:0 0 12px;font-size:21px}#mgd p{font-size:15px;line-height:1.45}
#mgd input{width:100%;box-sizing:border-box;font:inherit;font-size:18px;padding:11px;border:2px solid #c9b384;border-radius:10px;background:#fff;color:inherit}#mgd div{display:flex;gap:10px;justify-content:flex-end}#mgd button{font:inherit;border:2px solid #c8191c;background:none;color:#c8191c;border-radius:10px;padding:11px 18px;font-weight:700}#mgd .ok{background:#c8191c;color:#fff}`;
document.head.appendChild(css);
const potard=(k,mini)=>`<div class="mk" data-k="${k}"><span class="md1"></span>${mini?"":`<u>${K[k][1]}</u>`}<span>${K[k][0]}</span></div>`, bloc=id=>Object.keys(K).filter(k=>K[k][2]===id).map(k=>potard(k)).join("");
const ondes=k=>`<div class="sg">${ONDES.map((o,i)=>`<button data-c="${k}" data-v="${i}" aria-label="${o[1]}"><svg viewBox="0 0 30 18"><path d="${o[0]}"/></svg></button>`).join("")}</div>`, deux=(k,a)=>`<div class="sg">${a.map((x,i)=>`<button data-c="${k}" data-v="${i}">${x}</button>`).join("")}</div>`;
const pan=v2el("section",""); pan.id="mg";
pan.innerHTML=`<div class="mc"><h2>Matière</h2>${ondes("w1")}${ondes("w2")}<div class="ks">${bloc("g1")}</div></div>
<div class="mc"><h2>Couleur</h2><div id="mgc" style="margin-bottom:calc(10*var(--u))">${bloc("gc")}</div><div class="ks">${bloc("g2")}</div></div>
<div class="mc"><h2>Forme</h2><svg id="mgenv" viewBox="0 0 200 46" preserveAspectRatio="none"><path fill="rgba(217,168,54,.35)" stroke="#f6e3b0" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="ks">${bloc("g3")}</div></div>
<div class="mc"><h2>Mouvement</h2>${deux("dest",["Filtre","Hauteur"])}<div class="ks">${bloc("g4")}</div><div style="height:calc(8*var(--u))"></div>${deux("mono",["Accords","Une note"])}<div class="ks un">${bloc("g5")}</div></div>`;
const sons=v2el("section",""); sons.id="mgsons"; $("v2instr").before(pan,sons);
const nom=v2el("div","mgh"); nom.id="mgnom"; const gard=v2el("button","chip w mgh","Garder ce son"); $("v2midi").before(nom); $("v2gear").before(gard);
const mk=v2el("div","knobs2"); mk.id="mgk"; $("v2knobs").after(mk); const titre=v2el("span","mgh"); $("v2ktag").after(titre);
SEC.forEach((s,i)=>{ const b=v2el("button","pad mgp",`<small>${i+1}</small>${i===3?"Mouvem.":s}`); b.dataset.p=-1; b.onclick=()=>section(i); $("v2pads").appendChild(b); });
const dlg=v2el("dialog",""); dlg.id="mgd"; dlg.innerHTML=`<form method="dialog"><h3>Garder ce son</h3><input id="mgn" maxlength="18" autocomplete="off" aria-label="Nom du son"><p>Il apparaîtra ensuite dans les listes « Son » des accords, de l'arpège et de la mélodie, sous « Mes sons ».</p><div><button value="non" type="button" id="mgnon">Annuler</button><button class="ok" value="oui">Garder</button></div></form>`; document.body.appendChild(dlg);
const vers1=k=>CHOIX[k]?P[k]/(CHOIX[k]-1):P[k];
function ui(){ document.querySelectorAll("#v2 .mk[data-k]").forEach(e=>e.style.setProperty("--a",(-135+270*vers1(e.dataset.k)).toFixed(1)+"deg"));
  pan.querySelectorAll("[data-c]").forEach(b=>b.classList.toggle("on",P[b.dataset.c]==b.dataset.v));
  const x1=8+P.a*50,x2=x1+8+P.d*45,x3=150,x4=x3+6+P.r*38,y=42-P.s*36; $("mgenv").firstElementChild.setAttribute("d",`M6 42L${x1} 6L${x2} ${y}L${x3} ${y}L${x4} 42Z`);
  nom.textContent=nomSon(); if(modifie&&!nouveau) nom.appendChild(v2el("small","","modifié")); }
let prevu=false; const plusTard=()=>{ if(prevu) return; prevu=true; requestAnimationFrame(()=>{ prevu=false; ui(); }); }; // un seul dessin par image, même si le potard envoie 100 messages
function pose(k,x){ x=borne(x,0,1); if(CHOIX[k]){ const v=Math.min(CHOIX[k]-1,Math.floor(x*CHOIX[k])); if(v===P[k]) return; if(k==="mono") coupe(); P[k]=v; } else { if(P[k]===x) return; P[k]=x; }
  if(k!=="vol"){ modifie=true; photo=null; } envoieSon(); plusTard(); }
function brancher(e){ let y=null,v0=0; const k=e.dataset.k;
  e.addEventListener("pointerdown",q=>{ q.preventDefault(); if(K[k][3]>=0&&K[k][3]!==sec) section(K[k][3]); e.setPointerCapture(q.pointerId); y=q.clientY; v0=vers1(k); });
  e.addEventListener("pointermove",q=>{ if(y!=null&&Math.abs(y-q.clientY)>2) pose(k,v0+(y-q.clientY)/170); }); ["pointerup","pointercancel"].forEach(t=>e.addEventListener(t,()=>{ y=null; })); }
const auPotard=n=>Object.keys(K).find(k=>K[k][1]===n&&(K[k][3]===sec||K[k][3]<0));
const main=new Map(); // position réelle des potards : le réglage rejoint la main sans saut
function section(n){ sec=n; main.clear(); pan.querySelectorAll(".mc").forEach((c,i)=>c.classList.toggle("act",i===n)); document.querySelectorAll("#v2 .mgp").forEach((b,i)=>b.classList.toggle("act",i===n)); titre.textContent="Potards : "+SEC[n].toLowerCase();
  mk.innerHTML=[1,2,3,4,5,6,7,8].map(i=>{ const k=auPotard(i); return k?potard(k,true):'<div class="mk vide"><span class="md1"></span><span>libre</span></div>'; }).join(""); mk.querySelectorAll("[data-k]").forEach(brancher); ui(); }
function tourne(n,v){ const k=auPotard(n); if(!k) return; const av=main.get(n); main.set(n,v); if(av==null) return; if(CHOIX[k]) return pose(k,v); const x=P[k],d=v-av; pose(k,d>0?x+(1-x)*d/Math.max(.001,1-av):x+x*d/Math.max(.001,av)); }
function charge(i){ coupe(); cur=i; nouveau=modifie=false; photo=null; P={gl:.3,...tous()[i].p,vol:P.vol}; envoieSon(); ui(); tuiles(); }
function tuiles(){ sons.replaceChildren(); tous().forEach((s,i)=>{ const b=v2el("button","ps"+(i===cur&&!nouveau?" cur":"")), n=document.createElement("b"), t=document.createElement("small"); n.textContent=s.nom; t.textContent=s.info; b.append(n,t); b.onclick=()=>charge(i); sons.append(b); });
  const b=v2el("button","ps empty","<b>+ Nouveau</b><small>son de départ</small>"); b.onclick=()=>{ coupe(); nouveau=true; modifie=true; photo=null; P={...NEUF,vol:P.vol}; envoieSon(); ui(); tuiles(); }; sons.append(b); }
const montre=()=>{ const b=sons.querySelector(".cur"); if(b) b.scrollIntoView({block:"nearest",inline:"nearest"}); };
// ---------- Sons gardés : proposés dans les listes de l'Omnichord ----------
const cle=x=>"moog_"+x.id;
const types0=padTypes; padTypes=function(){ return types0().filter(([k])=>!k.startsWith("v:moog_")); };
function publie(){ for(const k in VOICES) if(k.startsWith("moog_")) delete VOICES[k]; for(const k in PADS) if(k.startsWith("moog_")) delete PADS[k];
  moi.forEach((x,i)=>{ const o={name:x.nom,moog:i+1,p:x.p}; VOICES[cle(x)]={...o,parts:[],dec:1,att:.005,cut:12000}; PADS[cle(x)]={...o,w:["sine","sine"],lv:.2,att:.05,cut:1000}; if(ctx) SY.regle(i+1,{...x.p,gl:x.p.gl??.3}); });
  VOICE_KEYS=Object.keys(VOICES); const v=S.voice,p=S.padType,m=S.melVoice; if(!PADS[p]&&!p.startsWith("v:")) S.padType="omni"; fillVoiceSelects(); fillPadSelects(); void v; void m;
  ["voice","subvoice","padType","padType2","melVoice"].forEach(id=>{ const e=$(id); if(!e) return; const l=[...e.options].filter(o=>o.value.startsWith("moog_")); if(!l.length) return; const val=e.value, g=document.createElement("optgroup"); g.label="Mes sons"; l.forEach(o=>g.appendChild(o)); e.insertBefore(g,e.firstChild); e.value=val; }); }
function garde(n){ n=n.trim().slice(0,18)||"Mon son"; const p={...P}; delete p.vol; let x=moi.find(y=>y.nom===n); if(!x){ if(moi.length>=SONS_MAX){ toast(SONS_MAX+" sons au plus"); return; } x={id:Date.now().toString(36),nom:n}; moi.push(x); } x.p=p;
  try{ localStorage.setItem(CLE,JSON.stringify(moi)); }catch(e){ toast("Le son n'a pas pu être gardé"); return; }
  cur=BASE.length+moi.indexOf(x); nouveau=modifie=false; publie(); ui(); tuiles(); montre(); toast("Son gardé : "+n); }
gard.onclick=()=>{ const s=tous()[cur]; $("mgn").value=!nouveau&&s.id?s.nom:"Mon son "+(moi.length+1); dlg.returnValue=""; dlg.showModal(); $("mgn").select(); };
$("mgnon").onclick=()=>dlg.close("non"); dlg.addEventListener("close",()=>{ if(dlg.returnValue==="oui") garde($("mgn").value); });
// ---------- Branchements ----------
pan.querySelectorAll(".mk").forEach(brancher); pan.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>{ if(b.dataset.c==="mono") coupe(); P[b.dataset.c]=+b.dataset.v; modifie=true; photo=null; envoieSon(); ui(); });
pan.querySelectorAll(".mc").forEach((c,i)=>c.addEventListener("click",()=>{ if(sec!==i) section(i); }));
const mode0=v2setMode; v2setMode=function(m){ if(v2mode==="moog"&&m!=="moog") coupe(); else if(m==="moog"&&v2mode!=="moog"&&ctx&&S.held!=null&&S.held!=="boucle"&&!S.latch) releaseKey(S.held); main.clear(); mode0(m); $("v2").classList.toggle("moogmode",m==="moog"); v2pianoLabels(); if(m==="moog") montre(); };
document.querySelectorAll('#v2 .md[data-mode="moog"]').forEach(b=>b.onclick=()=>v2setMode("moog"));
const lab0=v2pianoLabels; v2pianoLabels=function(){ if(!actif()) return lab0(); const p=$("v2piano"); if(!p) return; p.querySelectorAll(".wk,.bk").forEach(k=>{ const n=+k.dataset.n; k.textContent=k.classList.contains("wk")&&n%12===0?"Do"+(n/12-1):""; k.classList.remove("on","mel"); }); p.querySelector(".split").style.display="none"; $("v2plL").textContent="Moog sur tout le clavier"; $("v2plR").textContent=""; };
const midi0=onMidi; onMidi=function(ev,port){ if(!actif()) return midi0(ev,port); const [st,a,b]=ev.data, t=st&0xF0;
  if(t===0x90&&b>0){ if(port!=="Écran") trackKbBase(a); return joue(a,b/127); } if(t===0x80||t===0x90) return lache(a);
  if(t===0xC0&&a<16){ v2padsOk=true; return a%8<4?section(a%8):padCommand(a%8,true); }
  if(t===0xB0&&a>=1&&a<=8) return tourne(a,b/127);
  if(t===0xB0||t===0xE0) return; return midi0(ev,port); };
const init0=initAudio; initAudio=function(){ init0(); envoieSon(); publie(); };
const pause0=window.appliEnPause; window.appliEnPause=()=>{ coupe(); if(pause0) pause0(); };
const kill0=PAD_ACTIONS[3][1]; PAD_ACTIONS[3][1]=()=>{ coupe(); kill0(); };
publie(); tuiles(); section(1);
})();
