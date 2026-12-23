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
const routes = src.slice(src.indexOf('const DEFAULT_URL ='),src.indexOf('function createYargs()'));
const links = vm.runInNewContext(routes+'; [DEFAULT_URL,JAM_URL]',{URL});
assert.deepEqual([...links],['https://chat.rainramirez.com/','https://chat.rainramirez.com/jam']);
assert.match(src,/alias: "url"[^}]+default: DEFAULT_URL/);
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
