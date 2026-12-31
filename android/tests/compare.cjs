// Compare chaque son : version web (Chromium hors ligne) et moteur natif. Écart de niveau (dB) et de hauteur, début et fin de note.
const {chromium}=require('playwright'),fs=require('fs'),{execFileSync}=require('child_process');const [,,web,app,rendu,banque]=process.argv;
(async()=>{const b=await chromium.launch();
const cas=`(()=>{const c=[];for(const k in VOICES)for(const m of [48,60,72])c.push(["v:"+k+" "+m,()=>playVoice(VOICES[k],m,.8,1,.05,CH())]);
for(const k in PADS)c.push(["nappe "+k,()=>padLayer(k,1,.05,[60,64,67,36],true)]);
for(const k of ["skank","pad","keys","guitar"])c.push(["accomp "+k,()=>chordStab(.05,.6,k,1)]);
for(const k of ["acou","synth","808","log"])c.push(["basse "+k,()=>bassNote(.05,.6,40,k,false,1)]);
for(const k of "kshoxyw")c.push(["batterie "+k,()=>drum(k,.05,1,"808")]);return c})()`;
const w=await b.newPage();await w.goto('file://'+web);
const R=await w.evaluate(async cas=>{window.CH=()=>chordBus;S.chord={root:0,type:"maj"};const out=[];const list=eval(cas);S.curV=null;
 for(const [n,f] of list){const oc=new OfflineAudioContext(1,48000*2,48000);const save=[ctx];ctx=oc;const g=()=>{const x=oc.createGain();x.connect(oc.destination);return x};harpBus=g();chordBus=g();melBus=g();bassBus=g();drumBus=g();noiseBuf=oc.createBuffer(1,48000,48000);const d=noiseBuf.getChannelData(0);for(let i=0;i<48000;i++)d[i]=Math.random()*2-1;S.held=1;bassCur=null;padVoices=[];
  if(n.startsWith("batterie"))drumSynth(n.slice(9),.05,1,"808");else f();const x=(await oc.startRendering()).getChannelData(0);let s="";const u=new Uint8Array(x.buffer);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));out.push([n,btoa(s)]);ctx=save[0]}return out},cas);
const p=await b.newPage();p.on('pageerror',e=>console.log('ERREUR PAGE',e.message));await p.addInitScript(()=>{window.LOTS=[];window.Natif={lot:s=>LOTS.push(s),temps:()=>0,midiNoms:()=>"",etat:()=>"{}"}});
await p.goto('file://'+app);const O=await p.evaluate(async cas=>{window.CH=()=>chordBus;initAudio();S.chord={root:0,type:"maj"};await 0;await 0;const init=LOTS.join("\n");LOTS=[];const out=[];for(const [n,f] of eval(cas)){bassCur=null;f();await 0;await 0;out.push([n,LOTS.join("\n")]);LOTS=[]}return [init,out]},cas);await b.close();
const neutre="S0,1\nS1,1\nS2,1\nS3,1\nS4,1\nS5,1\nS6,0\nS7,1";let pire=0;
const F=(buf)=>new Float32Array(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length));
const rms=(x,a,z)=>{let s=0;for(let i=a*48000|0;i<z*48000;i++)s+=x[i]*x[i];return Math.sqrt(s/((z-a)*48000))};
const cen=(x)=>{let s=0,d=0;for(let i=2401;i<40000;i++){s+=x[i]*x[i];d+=(x[i]-x[i-1])**2}return Math.sqrt(d/s)*48000/6.283};
const L=[];for(let i=0;i<R.length;i++){const a=F(Buffer.from(R[i][1],'base64'));
 const st=F(execFileSync(rendu,[banque,'brut'],{input:O[0]+"\n"+neutre+"\n@0.6\n"+O[1][i][1].replace(/^(N(?:[^,]*,){4})([^,]*)/gm,(m,h,t)=>h+(+t+.6)).replace(/^(D(?:[^,]*,){2})([^,]*)/gm,(m,h,t)=>h+(+t+.6))+"\n@2.6",maxBuffer:1e9,stdio:['pipe','pipe','ignore']}));
 const n=new Float32Array(96000);for(let k=0;k<96000;k++)n[k]=st[2*(k+28800)]||0;const db=(u,v)=>20*Math.log10((rms(n,u,v)+1e-6)/(rms(a,u,v)+1e-6));
 L.push([R[i][0],db(.05,.25).toFixed(1),db(.25,.7).toFixed(1),(rms(a,.05,.4)).toFixed(3),Math.round(cen(a)),Math.round(cen(n))])}
console.log("son | écart début dB | écart suite dB | niveau web | brillance web | brillance natif");L.forEach(l=>console.log(l.join(" | ")))})()
