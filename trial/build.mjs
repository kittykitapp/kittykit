import {build} from 'vite'
import {execFileSync} from 'node:child_process'
import {writeFile,unlink} from 'node:fs/promises'
const outDir='output/edge/site'
const resolver=process.argv.includes('--resolver')
const router=process.argv.includes('--router')
if(router&&resolver)throw Error('Choose one experiment per deployment.')
await build({mode:'trial',define:{
  'import.meta.env.VITE_SAMPLE_RESOLVER':JSON.stringify(resolver?'enabled':'disabled'),
  'import.meta.env.VITE_SOURCE_ROUTER':JSON.stringify(router?'enabled':'disabled'),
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
await writeFile(outDir+'/_headers','/*\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n')
