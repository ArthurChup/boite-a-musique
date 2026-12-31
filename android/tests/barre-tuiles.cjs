// Barre de tuiles dans l'appli : cinq ambiances, « Nouveau » toujours en dernier, défilement au doigt, reprise d'une ancienne version.
// Usage : barre-tuiles.cjs index.html image.png
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let bad=0;const ok=(c,n)=>{if(!c)bad++;console.log((c?'ok   ':'FAUX ')+n)};
const ouvre=async avant=>{const c=await b.newContext({viewport:{width:1280,height:800},hasTouch:true}),p=await c.newPage();p.on('pageerror',e=>{bad++;console.log('ERREUR',e.message)});
 await p.addInitScript(()=>{window.AUDIOS=[];const A=window.Audio;window.Audio=function(u){AUDIOS.push(u);return new A()};window.Natif={lot(){},sons(){},temps:()=>performance.now()/1000,midiNoms:()=>"",etat:()=>"{}",micro:()=>"",clipOnde:()=>"",clipFin(){},voixEcrit:()=>true,boucleEcrit:()=>true,boucleIds:()=>"",boucleLit:()=>"",boucleEfface(){}}});
 if(avant)await p.addInitScript(avant);await p.goto('file://'+process.argv[2]);await p.click('#startBtn');await p.waitForTimeout(300);return p};
const noms=p=>p.$$eval('#v2presets .ps b',l=>l.map(x=>x.textContent));
let p=await ouvre();const n0=await noms(p);ok(n0.join()==="Nuit au piano,Néons,Bossa en terrasse,Cathédrale,Fin de soirée,Nouveau","départ : "+n0.join(', '));
ok(await p.evaluate(()=>S.melVoice==='son_synthwave_cuivres'&&S.padType==='son_synthwave_nappe'&&S.voice==='son_electro_pluck'&&S.rhythm==='Disco'&&!S.rhythmOn&&S.kb==='split'&&tempo()===112&&ARP.on&&$('rhythm').value==='Disco'&&document.querySelector('#v2presets .cur b').textContent==='Néons'),'ouverture sur Néons, rythme prêt mais arrêté, accords + mélodie');
const menus=await p.evaluate(()=>['padType','voice','melVoice'].map(i=>[$(i).querySelector('optgroup').label,$(i).textContent.includes('Frappé'),$(i).value===S[i]]));ok(menus.every(x=>x[0]==='Omnichord'&&!x[1]&&x[2]),'menus : Omnichord en premier, plus aucun « Frappé »');
ok(await p.evaluate(()=>{const a=S.padType;S.padType='v:piano';fillPadSelects();const r=$('padType').value==='v:piano';S.padType=a;fillPadSelects();return r&&$('padType').value===a&&!$('padType').textContent.includes('Frappé')}),'une ancienne tuile « Frappé » reste jouable');
const tape=n=>p.locator('#v2presets .ps').nth(n).tap();
for(let i=0;i<5;i++){await tape(i);const r=await p.evaluate(i=>{const m=JSON.parse(localStorage.getItem(memKey(i)));return [m.padType===S.padType&&m.voice===S.voice&&m.melVoice===S.melVoice&&m.rhythm===S.rhythm&&m.p.tempo===S.p.tempo&&S.kb==="split",!!SONS.find(s=>s.id===S.melVoice.replace(/^son_/,""))||S.melVoice in VOICES,Object.keys(m.p).length]},i);ok(r[0]&&r[1]&&r[2]>8,n0[i]+' : sons, rythme, tempo et clavier appliqués')}
ok((await p.evaluate(()=>AUDIOS.length))===0,"aucun aperçu MP3 dans l'appli");
for(let i=0;i<4;i++){await p.locator('#v2presets .ps').last().tap();await p.waitForTimeout(500)}
const n1=await noms(p);ok(n1.length===10&&n1[9]==="Nouveau","quatre nouvelles tuiles, « Nouveau » en dernier : "+n1.slice(5).join(', '));
await tape(0);await tape(8);ok(await p.evaluate(()=>S.melVoice===JSON.parse(localStorage.getItem(memKey(4))).melVoice),'une tuile ajoutée rappelle ses sons');
await p.evaluate(()=>{$("v2presets").scrollLeft=0});await p.waitForTimeout(300);const q=await p.locator('#v2presets').boundingBox(),s=await p.context().newCDPSession(p),y=q.y+q.height/2,av=await p.evaluate(()=>[document.getElementById('v2').className,S.melVoice].join());
const t=(type,x)=>s.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y}]});await t('touchStart',750);for(let i=1;i<=20;i++){await t('touchMove',750-i*25);await p.waitForTimeout(16)}await t('touchEnd');await p.waitForTimeout(500);
ok(await p.evaluate(()=>$("v2presets").scrollLeft>200),'balayer fait défiler la barre');ok(av===await p.evaluate(()=>[document.getElementById('v2').className,S.melVoice].join()),'balayer ne change ni le mode ni les sons');if(process.argv[3])await p.screenshot({path:process.argv[3]});
p=await ouvre(()=>{if(localStorage.getItem('fait'))return;localStorage.setItem('fait','1');localStorage.setItem('ruthichord-v2seeded','1');const m={voice:'kora',padType:'omni',melVoice:'kora',rhythm:'Trap',p:{tempo:100},fx:{},arp:{}};
 ['Nuit électro','Ma scène 2','Balade piano'].forEach((n,i)=>{localStorage.setItem('ruthichord-mem-'+i,JSON.stringify(m));localStorage.setItem('ruthichord-v2name-'+i,JSON.stringify({name:n,icon:'⭐'}))})});
const n2=await noms(p);ok(n2.includes('Ma scène 2')&&!n2.includes('Nuit électro')&&n2.includes('Néons')&&n2.at(-1)==='Nouveau','mise à jour : '+n2.join(', '));
await b.close();process.exit(bad?1:0)})()
