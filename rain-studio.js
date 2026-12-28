'use strict';
// One native peer per consenting Jam window. No audio devices opened here.
function nativePeer(offer, signal, deliver, ice=['stun:stun.l.google.com:19302']) {
  const rtc=require('node-datachannel');
  const pc=new rtc.PeerConnection('RainAudio',{iceServers:ice,maxMessageSize:2048});
  let channel,closed=false,remote=false,early=[];
  function close(){
    if(closed)return;
    closed=true;
    try{channel?.close()}catch{}
    try{pc.close()}catch{}
    signal({type:'close'});
  }
  function attach(dc){
    if(closed||channel||dc.getLabel()!=='rain-stereo'){dc.close();return}
    channel=dc;
    dc.onOpen(()=>signal({type:'open'}));
    dc.onClosed(close);
    dc.onError(close);
    dc.onMessage(b=>{if(!closed&&Buffer.isBuffer(b)&&b.length===516)deliver(new Uint8Array(b))});
  }
  pc.onLocalDescription((data,type)=>{if(!closed)signal({type,data})});
  pc.onLocalCandidate(data=>{if(!closed)signal({type:'candidate',data})});
  pc.onStateChange(state=>{if(['failed','closed','disconnected'].includes(state))close()});
  pc.onDataChannel(attach);
  if(offer)attach(pc.createDataChannel('rain-stereo',{unordered:true,maxRetransmits:0}));
  return {close,send(b){
    if(!closed && b instanceof Uint8Array && b.length===516 && channel?.isOpen()&&channel.bufferedAmount()<8192)
      channel.sendMessageBinary(Buffer.from(b));
  },accept(msg){
    if(closed||typeof msg?.data!=='string'||msg.data.length>16000)return;
    const {type,data}=msg;
    if(type==='candidate'){
      if(remote)pc.addRemoteCandidate(data,'0');else if(early.length<64)early.push(data);
    }else if(!remote&&type===(offer?'answer':'offer')&&/^m=application /m.test(data)&&!/^m=(audio|video) /m.test(data)){
      pc.setRemoteDescription(data,type);remote=true;
      for(const c of early)pc.addRemoteCandidate(c,'0');
      early=[];
    }
  }};
}
function install({app,ipcMain,globalShortcut,autoUpdater,dialog}){
  const live=new Map(),keys=new Map();
  function allowed(event,jam=false){
    try{
      if(!event.senderFrame||event.senderFrame!==event.sender.mainFrame)return false;
      const url=new URL(event.senderFrame.url);
      return url.origin==='https://chat.rainramirez.com'&&(jam?/^\/jam\/?$/:/^\/(?:jam\/?|room(?:\/[\w-]+)?\/?)?$/).test(url.pathname);
    }catch{return false}
  }
  const bound=new WeakSet();
  function stop(w){const p=live.get(w);live.delete(w);p?.close()}
  function unbind(w){
    for(const k of keys.get(w)||[])globalShortcut.unregister(k);
    keys.delete(w);
  }
  function bind(w){
    if(bound.has(w))return;
    bound.add(w);
    const clear=()=>{unbind(w);stop(w)};
    w.once('destroyed',clear);w.on('render-process-gone',clear);
    w.on('did-start-navigation',(_,url,inPlace,main)=>{if(main&&!inPlace)clear()});
  }
  ipcMain.on('studio:keys',(e,on)=>{
    if(!allowed(e))return;
    const w=e.sender;
    if(!on)return unbind(w);
    if(keys.has(w))return;
    bind(w);const registered=[];keys.set(w,registered);
    for(const [letter,op] of [['M','mute'],['D','deaf'],['Y','safe'],['F13','pttBegin'],['F14','pttEnd'],['F15','transport'],['F16','nextTrack'],['F17','panic'],...Array.from({length:7},(_,i)=>['F'+(18+i),'pad'+i])]){
      const k='CommandOrControl+Shift+'+letter;
      if(globalShortcut.register(k,()=>{if(!w.isDestroyed())w.send('studio:command',op)}))registered.push(k);
      else w.send('studio:command','conflict');
    }
  });
  ipcMain.handle('studio:start',async(e,offer)=>{
    if(!allowed(e,true)||typeof offer!=='boolean')throw Error('Jam required');
    const w=e.sender;
    stop(w);bind(w);
    const answer=await dialog.showMessageBox({type:'question',buttons:['Cancel','Connect'],defaultId:0,cancelId:0,
      message:'Connect direct desktop audio?',detail:'This sends your active Jam mic as stereo PCM to the paired desktop. Your network address may be visible to the other participant.'});
    if(answer.response!==1||!allowed(e,true))throw Error('Canceled');
    const send=(key,msg)=>{if(!w.isDestroyed())w.send(key,msg)};
    live.set(w,nativePeer(offer,m=>send('studio:signal',m),b=>send('studio:audio',b)));
  });
  for(const [name,method] of [['signal','accept'],['audio','send']])ipcMain.on('studio:'+name,(e,d)=>{
    if(allowed(e,true))try{live.get(e.sender)?.[method](d)}catch{stop(e.sender)}
  });
  ipcMain.on('studio:stop',e=>stop(e.sender));
  app.on('before-quit',()=>{for(const w of live.keys())stop(w)});
  // Only opt in at build time on installed Squirrel releases. Never use a renderer-supplied URL.
  const feed=require('./package.json').rainSignedUpdates;
  if(app.isPackaged && ['darwin','win32'].includes(process.platform)&&feed===true){
    autoUpdater.on('error',()=>console.warn('Rain update check failed'));
    autoUpdater.on('update-downloaded',()=>dialog.showMessageBox({message:'Rain Chat update ready. It will install when you quit.'}));
    autoUpdater.setFeedURL({url:'https://chat.rainramirez.com/desktop-updates/'+process.platform+'/'+process.arch+'/'+app.getVersion()});
    const check=()=>{try{autoUpdater.checkForUpdates()}catch{}};
    setTimeout(check,60000).unref();setInterval(check,6*3600000).unref();
  }
}
module.exports={nativePeer,install};
