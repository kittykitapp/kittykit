import {build} from 'vite'
import {execFileSync} from 'node:child_process'
import {writeFile,unlink} from 'node:fs/promises'
const outDir='output/edge/site'
const resolver=process.argv.includes('--resolver')
const router=process.argv.includes('--router')
const handoff=process.argv.includes('--handoff')
if([router,resolver,handoff].filter(Boolean).length>1)throw Error('Choose one experiment per deployment.')
const partner=handoff&&process.env.KITTYKIT_PROVIDER
const frame=handoff?(partner||'https://kitclip.kittykit-direct-trial.pages.dev/'):''
if(handoff){
  const u=new URL(frame)
  if((u.protocol!=='https:' && u.hostname!=='127.0.0.1')||u.username||u.password||u.search||u.hash)throw Error('Use a fixed partner page.')
}
await build({mode:'trial',define:{
  'import.meta.env.VITE_SAMPLE_RESOLVER':JSON.stringify(resolver?'enabled':'disabled'),
  'import.meta.env.VITE_SOURCE_ROUTER':JSON.stringify(router?'enabled':'disabled'),
  'import.meta.env.VITE_HANDOFF_MODE':JSON.stringify(handoff?(partner?'partner':'demo'):''),
  'import.meta.env.VITE_HANDOFF_FRAME':JSON.stringify(frame),
},build:{outDir,emptyOutDir:true}})
execFileSync(process.execPath,['scripts/cache.mjs','trial'])
// No service worker or offline persistence on the temporary preview origin.
await unlink(outDir+'/sw.js')
if(router){
  await writeFile(outDir+'/_worker.js',"export {default} from '../../../trial/router.ts'\n")
  await writeFile(outDir+'/_routes.json',JSON.stringify({version:1,include:['/source'],exclude:[]}))
}
if(resolver){
  await writeFile(outDir+'/_worker.js',"export {default} from '../../../trial/worker.mjs'\n")
  await writeFile(outDir+'/_routes.json',JSON.stringify({version:1,include:['/api/*'],exclude:[]}))
}
const policy=handoff?"  Content-Security-Policy: frame-ancestors 'none'; frame-src "+new URL(frame).origin+"\n":''
await writeFile(outDir+'/_headers','/*\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n'+policy)
