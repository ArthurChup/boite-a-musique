// Fabrique banque.bin : les percussions exactes de la version web, calculées une fois par Chromium.
// Format : "RBNK", nombre, puis (début, longueur) de chaque son, puis les échantillons 16 bits mono 48 kHz.
const {chromium}=require('playwright'),fs=require('fs');const [,,page,out]=process.argv;
(async()=>{const b=await chromium.launch(),p=await b.newPage();await p.goto('file://'+page);
const r=await p.evaluate(async()=>{const res=[],keep=[ctx,drumBus];for(const kit of ["acou","808"])for(const kind of "kscrhopgGwlxyjtT")for(let v=0;v<3;v++){const oc=new OfflineAudioContext(1,Math.ceil(48000*(DRUM_LEN[kind]||0.25)),48000);ctx=oc;drumBus=oc.destination;noiseBuf=oc.createBuffer(1,48000,48000);const d=noiseBuf.getChannelData(0);for(let i=0;i<48000;i++)d[i]=Math.random()*2-1;drumSynth(kind,0,1,kit);const x=(await oc.startRendering()).getChannelData(0);let n=x.length;while(n>1&&Math.abs(x[n-1])<1e-4)n--;res.push(Array.from(x.subarray(0,n),y=>Math.round(Math.max(-1,Math.min(1,y))*32767)))}[ctx,drumBus]=keep;return res});
await b.close();let o=0;const h=[r.length];r.forEach(x=>{h.push(o,x.length);o+=x.length});
fs.writeFileSync(out,Buffer.concat([Buffer.from("RBNK"),Buffer.from(Int32Array.from(h).buffer),Buffer.from(Int16Array.from(r.flat()).buffer)]));console.log(r.length,"sons",(o*2/1e6).toFixed(1),"Mo")})()
