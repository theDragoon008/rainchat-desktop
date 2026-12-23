const assert=require('node:assert/strict'),{nativePeer}=require('../rain-studio');
let a,b,opened=0,got=false;
const fail=setTimeout(()=>{console.error('Peer timeout');process.exit(1)},15000);
function route(other,d){
  if(d.type==='open'&&++opened===2){a.send(new Uint8Array(516).fill(7));return}
  if(['candidate','offer','answer'].includes(d.type))setImmediate(()=>other().accept(d));
}
a=nativePeer(true,d=>route(()=>b,d),()=>{},[]);
b=nativePeer(false,d=>route(()=>a,d),x=>{
  assert.equal(x.length,516);assert(x.every(v=>v===7));got=true;
  setTimeout(()=>{clearTimeout(fail);a.close();b.close();console.log("PASS PCM data channel");setTimeout(()=>process.exit(0),300)},100);
},[]);
