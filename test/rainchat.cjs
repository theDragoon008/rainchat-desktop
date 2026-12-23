const fs = require('node:fs');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const vm = require('node:vm');
const pkg = require('../package.json');
const lock = require('../package-lock.json');
const src = fs.readFileSync('main.js','utf8');
for (const f of ['main.js','preload.js','native-modules/electron-asio/preload/ipc-handlers.js']) {
  execFileSync(process.execPath,['--check',f]);
}
const routes = src.slice(src.indexOf('const GAMING_URL ='),src.indexOf('function createYargs()'));
const profile = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'rain-home-'));
try {
  const {homeUrl, rememberRoom, roomPreference} = vm.runInNewContext(
    routes+'; ({homeUrl, rememberRoom, roomPreference})',
    {URL,fs,path:require('node:path'),earlyDataPaths:{userData:profile},console});
  const site = 'https://chat.rainramirez.com/';
  assert.equal(homeUrl(), site+'jam');
  rememberRoom(null,site+'room/test?key=example#secret',200);
  assert.equal(fs.readFileSync(roomPreference,'utf8'),'gaming');
  assert.equal(homeUrl(),site);
  for (const route of ['admin','_call','jam/other']) rememberRoom(null,site+route,200);
  rememberRoom(null,'https://example.org/jam',200);
  rememberRoom(null,site+'jam',503);
  assert.equal(homeUrl(),site);
  rememberRoom(null,site+'jam#invite',200);
  assert.equal(homeUrl(),site+'jam');
  rememberRoom(null,site,200);
  assert.equal(homeUrl(),site);
  fs.writeFileSync(roomPreference,'https://example.org/');
  assert.equal(homeUrl(),site+'jam');
} finally { fs.rmSync(profile,{recursive:true,force:true}); }
assert.match(src,/alias: "url"[^}]+default: homeUrl\(\)/);
assert.match(src,/frame: true,[^}]+titleBarStyle: 'default'/);
assert.match(src,/url: JAM_URL, u: JAM_URL/);
assert.doesNotMatch(src,/app\.setAsDefaultProtocolClient\(/);
assert.match(src,/assignNodeIntegration\(false\);\s*nodeExplicitFlag = true;/);
assert.match(src,/asioIpcHandlers\.setupAsioIpc\(ipcMain\)/);
assert.equal(pkg.name,lock.packages[''].name);
assert.equal(pkg.productName,pkg.build.productName);
assert.equal(pkg.build.appId,'com.rainramirez.chat.desktop');
assert.equal(pkg.license,'GPL-3.0-only');
assert.ok(pkg.build.files.some(item=>item.filter.includes('electron_asio.node')));
assert.ok(pkg.build.files.every(item=>!item.from.includes('window-audio-capture')));
for (const f of [pkg.build.win.icon,pkg.build.mac.icon,'assets/rainchat/app.png','LICENSE.md']) assert.ok(fs.statSync(f).size>500);
console.log('Verified Rain Chat launch settings, isolated windows, package identity and assets.');

// Exercise the exact preload function with the lobby and call visibility contract.
const preload = fs.readFileSync('preload.js','utf8');
const bar = preload.slice(preload.indexOf('function mountRoomBar()'),preload.indexOf("window.addEventListener('DOMContentLoaded', mountRoomBar"));
function checkBar(pathname, isMainFrame=true) {
  const buttons = [], visits = [];
  const call = {hidden:true,style:{}};
  let confirm = false;
  const document = {
    getElementById(id) { return {call,lobby:{},exit:{click:()=>visits.push('leave')}}[id]; },
    body:{prepend(){}},
    createElement(tag) {
      const el = {style:{},append(){},attachShadow(){return this;},
        setAttribute(k,v){this[k]=v;},addEventListener(k,v){this[k]=v;}};
      if (tag==='button') buttons.push(el);
      return el;
    }
  };
  vm.runInNewContext(bar+';mountRoomBar()', {document,process:{isMainFrame},
    window:{confirm:()=>confirm},location:{origin:'https://chat.rainramirez.com',pathname,assign:url=>visits.push(url)}});
  if (!isMainFrame || pathname==='/admin') return assert.equal(buttons.length,0);
  assert.equal(buttons.length,2);
  const active = pathname==='/jam' ? 0 : 1;
  assert.equal(buttons[active]['aria-current'],'page');
  buttons[active].click();
  call.hidden=false;
  buttons[1-active].click();
  assert.deepEqual(visits,[]);
  confirm=true;
  buttons[1-active].click();
  assert.deepEqual(visits,['leave',active ? '/jam' : '/']);
}
checkBar('/jam');
checkBar('/room/test');
checkBar('/');
checkBar('/admin');
checkBar('/jam',false);

const {validate,decoder}=require('../rain-core');
const devices=[{index:5,name:'Scarlett',maxInputChannels:4,rate:48000}];
const opt={deviceIndex:5,device:'Scarlett',bufferSize:128,source:[0,1]};
assert.equal(validate(opt,devices),devices[0]);
for (const source of [[-1],[4],[0,2],[],[1,2,3]]) assert.throws(()=>validate({...opt,source},devices));
assert.throws(()=>validate({...opt,bufferSize:2048},devices));
assert.throws(()=>validate(opt,[{...devices[0],rate:44100}]));
for(const width of [1,2]){
  const frame=Buffer.alloc(4+128*width*4);
  frame.writeUInt32LE(3);
  frame.writeFloatLE(.25,4);
  if(width===2)frame.writeFloatLE(-.75,516);
  let count=0;
  const feed=decoder(128,width,(pcm,drops)=>{
    count++;
    assert.equal(drops,3);
    assert.equal(pcm.length,width);
    assert.equal(pcm[0][0],.25);
    if(width===2)assert.equal(pcm[1][0],-.75);
  });
  feed(frame.subarray(0,17));
  feed(Buffer.concat([frame.subarray(17),frame]));
  assert.equal(count,2);
}
