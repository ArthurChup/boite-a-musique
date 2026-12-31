// Superposition : même essai sur la page web et dans l'appli (faux moteur). superposer.cjs page.html [appli]
const {chromium}=require('playwright');(async()=>{const appli=process.argv[3]==="appli",b=await chromium.launch(),p=await b.newPage({viewport:{width:1366,height:768}});let err=0;p.on('pageerror',e=>{err++;console.log('ERREUR',e.message)});
if(appli)await p.addInitScript(()=>{const t0=performance.now(),F={},T=()=>Math.floor((performance.now()-t0)/4)*.004;window.O=[];window.Natif={lot:s=>s.split("\n").forEach(l=>O.push([T(),l])),temps:T,midiNoms:()=>"MPK",etat:()=>"{}",micro:o=>o?"casque":"",wavDebut:()=>true,wavFin:()=>"x",clipPrend:()=>.3,clipFin:()=>{},clipOnde:(c,n)=>Array(n).fill(50).join(","),boucleEcrit:(i,j)=>{F[i]=j;return true},boucleLit:i=>F[i]||"",boucleIds:()=>Object.keys(F).join(","),boucleEfface:i=>{delete F[i]},voixEcrit:()=>true,voixLit:()=>true}});
await p.goto('file://'+process.argv[2]);await p.click('#startBtn');
const J=await p.evaluate(async()=>{const J=[],ok=(c,n)=>J.push((c?"ok   ":"FAUX ")+n),d=ms=>new Promise(r=>setTimeout(r,ms)),on=n=>onMidi({data:[144,n,100]},"M"),off=n=>onMidi({data:[128,n,0]},"M"),k=async(n,ms)=>{on(n);await d(ms);off(n)};
 const vus=()=>JSON.stringify(L.layers.map(l=>l.map(e=>e.type+"@"+e.t.toFixed(2)+"/"+((e.s||{}).padType||""))));
 const son=t=>{const e=$("padType");e.value=t;e.onchange({target:e})};const P=[],q=padLayer;padLayer=function(t,...a){P.push([t,L.replaying?"boucle":"doigt"]);return q(t,...a)};
 setKb("chords");S.latch=false;ARP.on=false;setRhythm(false);son("orgue");v2setMode("loop");L.mesures=0;
 loopMain();await k(48,450);await d(450);loopMain();const len=L.len;ok(L.state==="play"&&Math.abs(len-.9)<.1,"base d'environ 0,9 s : "+len.toFixed(2));
 v2setMode("omni");son("cordes");v2setMode("loop");await d(120);P.length=0;loopMain();ok(L.state==="dub","superposition lancée");
 await d(200);await k(53,250);await d(len*1000);await k(55,200);await d(len*1000);await k(57,200);await d(80);loopMain();
 ok(L.layers.length===1,"3 tours, 3 accords = 1 seule couche : "+vus());ok(L.layers[0]&&L.layers[0].filter(e=>e.type==="chord"&&e.t>0).length===3,"les 3 accords y sont");
 ok(L.layers[0].every(e=>e.type!=="chord"||e.s.padType==="cordes"),"avec le son choisi dans l'Omnichord");ok(L.base.every(e=>e.type!=="chord"||e.s.padType==="orgue"),"la première couche garde le sien");
 ok(P.some(x=>x[0]==="orgue"&&x[1]==="boucle")&&P.some(x=>x[0]==="cordes"&&x[1]==="doigt"),"les deux sons s'entendent");
 // accord tenu pendant que la boucle repasse
 loopMain();await d(100);on(60);const c0=JSON.stringify(S.chord);await d(len*2300);ok(S.held!=null&&S.held!=="boucle"&&JSON.stringify(S.chord)===c0,"l'accord tenu 2 tours n'est pas coupé par la boucle");off(60);await d(50);loopMain();ok(L.layers.length===2,"accord tenu 2 tours = 1 couche : "+vus());
 // plusieurs notes de mélodie à la fois
 loopMain();await d(60);[72,76,79].forEach(on);await d(150);[72,76,79].forEach(off);await d(60);loopMain();ok(L.layers.length===3,"3 notes ensemble = 1 couche : "+vus());
 // annuler pendant la superposition
 loopMain();await d(60);await k(53,100);await d(len*1000);await k(55,100);loopUndo();ok(L.state==="play"&&L.layers.length===3,"annuler retire toute la prise");
 loopMain();await d(100);loopMain();ok(L.layers.length===3,"rien joué = pas de couche");
 // tenir 3 couches, relire
 P.length=0;await d(len*1050);ok(P.filter(x=>x[1]==="boucle").length>=3,"les couches d'accords sonnent ensemble");
 const av=JSON.stringify(loopLayers()),id=await loopSave("Essai");loopClear();ok(!!id&&loopLoad(id)&&JSON.stringify(loopLayers())===av,"gardée puis relue à l'identique");loopDelete(id);
 // arpège enregistré
 loopStart();await d(60);setArp(true);loopMain();await d(80);await k(50,len*1000+300);await d(100);loopMain();setArp(false);const a=L.layers[L.layers.length-1]||[],n=a.filter(e=>e.type==="arp");ok(n.length>=3,"arpège enregistré dans la couche : "+n.length+" notes");ok(L.layers.length===4,"en une seule couche");
 // accord tenu (latch)
 S.latch=true;loopMain();await d(100);await k(53,60);await d(len*1500);loopMain();await d(60);ok(L.layers.length===5,"accord tenu automatique = 1 couche : "+vus().slice(-160));S.latch=false;
 loopStopPlay();ok(L.state==="stopped"&&S.held!=="boucle","arrêt");loopClear();ok(L.state==="idle"&&!loopNb(),"effacée");return J});
console.log(J.join("\n"));await b.close();process.exit(err||J.some(x=>x.startsWith("FAUX"))?1:0)})()
