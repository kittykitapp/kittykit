// Run with node scripts/phone-qr.mjs if the public setup address changes.
// No runtime generator, third-party graphics host, session or shared URL.
import qr from 'qrcode-generator'
import {writeFile} from 'node:fs/promises'

const code=qr(0,'Q')
code.addData('https://kittykit.app/setup#qr')
code.make()
const n=code.getModuleCount()
let path=''
for(let y=0;y<n;y++){
  for(let x=0;x<n;){
    if(!code.isDark(y,x)){x++;continue}
    const start=x
    while(x<n && code.isDark(y,x))x++
    path+='M'+start+' '+y+'h'+(x-start)+'v1H'+start+'z'
  }
}
// Four empty modules on every edge, even when displayed at a small size.
await writeFile('public/art/setup.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${n+8} ${n+8}" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${n+8}" height="${n+8}" fill="#fff"/><path fill="#211929" d="${path}"/></svg>\n`)
