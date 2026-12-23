'use strict';
const {spawn,execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {join} = require('node:path');

function validate(o, devices) {
  const d=devices.find(x=>x.index===o.deviceIndex && x.name===o.device);
  if (!d || d.rate!==48000) throw Error('Set the selected interface to 48 kHz in Audio MIDI Setup and scan again.');
  if (![64,128,256,512,1024].includes(o.bufferSize) || !Array.isArray(o.source) ||
      ![1,2].includes(o.source.length) || !o.source.every((n,i)=>Number.isInteger(n)&&n>=0&&n<d.maxInputChannels&&n===o.source[0]+i))
    throw Error('Invalid Core Audio input or block size.');
  return d;
}
function decoder(frames,width,emit) {
  const bytes=4+4*frames*width;
  let tail=Buffer.alloc(0);
  return chunk=>{
    let b=tail.length?Buffer.concat([tail,chunk]):chunk;
    while(b.length>=bytes){
      const pcm=new Float32Array(frames*width);
      new Uint8Array(pcm.buffer).set(b.subarray(4,bytes));
      emit(Array.from({length:width},(_,i)=>pcm.subarray(i*frames,(i+1)*frames)),b.readUInt32LE());
      b=b.subarray(bytes);
    }
    tail=b;
  };
}
function setup({ipcMain,dialog,systemPreferences,BrowserWindow,app}) {
  const bin=join(process.resourcesPath,'rain-input');
  const list=async()=>JSON.parse((await promisify(execFile)(bin,[],{timeout:5000})).stdout);
  let owner=null;
  function guard(e){
    const url=new URL(e.sender.getURL());
    if(!e.senderFrame || e.senderFrame!==e.sender.mainFrame || url.origin!=='https://chat.rainramirez.com' ||
       !/^\/jam\/?$/.test(url.pathname)) throw Error('Core Audio is available only in Jam.');
  }
  ipcMain.handle('rain:list',e=>{guard(e);return list();});
  ipcMain.handle('rain:stop',(e,id)=>{
    if(owner?.sender===e.sender && owner.id===id) return owner.stop();
  });
  ipcMain.handle('rain:start',async(e,o)=>{
    guard(e);
    if(owner) throw Error('A Core Audio input is already open.');
    const sender=e.sender, id=require('node:crypto').randomUUID();
    let child, timer, stopped=false, done;
    const closed=new Promise(resolve=>{done=resolve;});
    const close=()=>{
      clearTimeout(timer);
      sender.removeListener('did-start-navigation',navigate);
      sender.removeListener('destroyed',stop);
      sender.removeListener('render-process-gone',stop);
      if(owner?.id===id) owner=null;
      done();
    };
    function stop(){
      if(!stopped){
        stopped=true;
        if(child){child.kill();timer=setTimeout(()=>child.kill('SIGKILL'),1500);}
        else close();
      }
      return closed;
    }
    function navigate(_ev,_url,inPlace,main){if(main!==false && !inPlace) stop();}
    owner={sender,id,stop};
    sender.on('did-start-navigation',navigate);
    sender.once('destroyed',stop);
    sender.once('render-process-gone',stop);
    try {
      const device=validate(o,await list());
      if(stopped) throw Error('Input canceled.');
      guard(e);
      const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(sender),{
        type:'question',buttons:['Cancel','Enable input'],defaultId:0,cancelId:0,
        message:'Allow Jam to capture '+device.name+'?',
        detail:'Inputs '+o.source.map(x=>x+1).join(' + ')+' at 48 kHz. Requesting '+o.bufferSize+' frames may change the buffer for other apps. Rain Chat will try to restore it when capture ends.'
      });
      if(stopped || !answer.response || !await systemPreferences.askForMediaAccess('microphone') || stopped)
        throw Error('Microphone access canceled or unavailable.');
      guard(e);
      child=spawn(bin,[device.index,o.bufferSize,o.source[0],o.source.length].map(String),{stdio:['ignore','pipe','ignore']});
      const fail=msg=>{if(!stopped&&!sender.isDestroyed()) sender.send('rain:failure',id,msg);};
      child.on('error',()=>fail('Core Audio helper could not start.'));
      child.once('close',code=>{
        fail(({3:'Set the interface to 48 kHz.',4:'Hardware block size unavailable or changed. Try a different size.',6:'Audio format changed. Scan again.'})[code]||'Core Audio stopped. Check device access.');
        close();
      });
      child.stdout.on('data',decoder(o.bufferSize,o.source.length,(channels,drops)=>{
        if(!stopped&&!sender.isDestroyed()) sender.send('rain:pcm',id,channels,drops);
      }));
      return id;
    } catch(err){stop();throw err;}
  });
  app.on('before-quit',()=>owner?.stop());
}
module.exports={setup,validate,decoder};
