// npm omits the target CPU's optional dependency on Intel. Use the locked ARM64 artifact.
const fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process');
const dir='node_modules/@node-datachannel/darwin-arm64';
const pkg=require('../package-lock.json').packages[dir];
(async()=>{
  const r=await fetch(pkg.resolved);
  if(!r.ok)throw Error('Cannot fetch PCM module');
  const data=Buffer.from(await r.arrayBuffer());
  if('sha512-'+crypto.createHash('sha512').update(data).digest('base64')!==pkg.integrity)throw Error('Integrity check failed');
  fs.mkdirSync(dir,{recursive:true});
  cp.execFileSync('tar',['-xzf','-','--strip-components','1','-C',dir],{input:data});
  fs.rmSync('node_modules/@node-datachannel/darwin-x64',{recursive:true,force:true});
})().catch(err=>{console.error(err);process.exitCode=1});
