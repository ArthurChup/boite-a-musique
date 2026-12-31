// Toutes les commandes visibles de la version web intermédiaire existent-elles et répondent-elles dans l'appli ?
const {chromium}=require('playwright');const [,,web,app]=process.argv;
(async()=>{const b=await chromium.launch();const vis=()=>[...document.querySelectorAll('button[id],select[id],input[id],.mem,canvas[id]')].filter(e=>e.offsetParent&&!e.disabled).map(e=>e.id||'mem'+e.dataset.m);
const w=await b.newPage({viewport:{width:1280,height:800}});await w.goto('file://'+web);await w.evaluate(()=>{try{localStorage.setItem("ruthichord-stage","1")}catch(e){}});await w.click('#startBtn');await w.waitForTimeout(400);await w.selectOption('#splitSel','split');const V=await w.evaluate(vis);
const p=await b.newPage({viewport:{width:1280,height:800}});const err=[];p.on('pageerror',e=>err.push(e.message));p.on('console',m=>{if(m.type()==='error')err.push(m.text())});
await p.addInitScript(()=>{window.LOTS=[];const t0=performance.now();window.Natif={sons(){},lot:s=>LOTS.push(s),temps:()=>(performance.now()-t0)/1000,boucleIds:()=>"",midiNoms:()=>"MPK",etat:()=>'{"cuts":0,"reserve":20,"lat":40,"load":0.1}',micro:o=>o?"x":"",clipPrend:()=>.3,clipFin(){},wavDebut:()=>true,wavFin:()=>"x.wav"}});
await p.goto('file://'+app);await p.click('#startBtn');await p.waitForTimeout(300);await p.selectOption('#splitSel','split');const A0=await p.evaluate(vis);await p.locator('button',{hasText:'⚙'}).first().click();await p.waitForTimeout(500);const A=new Set([...A0,...await p.evaluate(vis)]);
console.log('écran seul :',A0.join(' '));console.log('ABSENTS de l\'appli :',V.filter(x=>!A.has(x)).join(' ')||'aucun');
const r=await p.evaluate(async()=>{const d=ms=>new Promise(r=>setTimeout(r,ms)),muets=[];const s=await d(0);
 for(const el of document.querySelectorAll('select[id]')){if(el.id==='uiLevel')continue;const v=el.value;for(const o of [...el.options]){el.value=o.value;el.dispatchEvent(new Event('change',{bubbles:true}));await d(1)}el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))}
 setRhythm(true);for(const k of RHY_KEYS)for(const v in VARIANTS){pickRhythm(k);S.variant=v;S.fill=true;setChord(chordFromKey(48),48);LOTS=[];for(let i=0;i<rlen(CUR());i++)playStep(i,ctx.currentTime+.1);await 0;await 0;if(!/N1|D1/.test(LOTS.join("\n")))muets.push(k+"/"+v)}
 for(const el of document.querySelectorAll('input[type=range]')){el.value=.9;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
 for(const el of document.querySelectorAll('button[id]')){if(['startBtn','bankBtn','stageBtn'].includes(el.id))continue;el.click();await d(5);el.click();await d(5)}
 for(const v of VOICE_KEYS){LOTS=[];S.melVoice=v;melodyNote(72,.8);await 0;await 0;if(!/N0,[26]/.test(LOTS.join()))muets.push("mélodie "+v)}
 for(const [t] of padTypes()){LOTS=[];S.padType=t;S.padSound=true;setChord(chordFromKey(50),50);await 0;await 0;if(!/N0,1/.test(LOTS.join()))muets.push("accord "+t)}
 memSave(0);S.tonic=5;memLoad(0);LOTS=[];FX_LIST.forEach(([k])=>FX[k]={on:true,amt:.5});applyFx();await 0;await 0;const fx=[16,17,18,19,20,21,22,23].filter(i=>!LOTS.join("\n").includes("S"+i+",0.5"));return {muets,fx,nan:/NaN|undefined/.test(LOTS.join())}});
console.log('sons ou rythmes muets :',r.muets.join(', ')||'aucun','· effets non transmis :',r.fx.length,'· erreurs :',[...new Set(err)].join(' | ')||'aucune');await b.close()})()
