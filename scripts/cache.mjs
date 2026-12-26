import {firstPaint} from './first-paint.mjs'
import {adFreeHTML} from './ad-free.mjs'
import { readdir, readFile, writeFile, unlink, mkdir, copyFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { join, relative } from 'node:path'

const videos=process.argv.includes('--videos')
const prototype=videos || process.argv.includes('--providers')
const root = process.argv[2]==='trial' ? 'output/edge/site/'
  : process.argv.includes('--dist') ? 'dist/'
  : videos ? 'output/video-pwa/' : prototype ? 'output/provider-pwa/' : 'dist/'
if(prototype) {
  if(!videos)await unlink(root + 'measure.html').catch(e=>{if(e.code!=='ENOENT')throw e})
  await writeFile(root+'index.html',adFreeHTML(await readFile(root+'index.html','utf8'),videos,videos))
}
if(videos){
  // Some share previews look up the conventional filenames without parsing the manifest.
  for(const name of ['apple-touch-icon','apple-touch-icon-precomposed']){
    await copyFile(join(root,'art/icon-180.png'),join(root,name+'.png'))
  }
  // Only package signed workflows for the stable preview or a requested origin.
  // A release URL changes with each deployment, the installed Shortcut must not.
  const host=process.env.KITTYKIT_SHORTCUT_HOST || 'merged.kittykit-direct-trial.pages.dev'
  if(!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host))throw Error('Expected a hostname for KITTYKIT_SHORTCUT_HOST')
  const shortcut=`shortcuts/${host}/Send-to-KittyKit.shortcut`
  // Keep extra edge-injected beacons out of the app and its analytics frame.
  // Leave asset compression and caching alone for binary files and scripts.
  let headers=['/','/analytics','/privacy','/terms','/about','/send','/measure'].map(path=>
    path+'\n  Cache-Control: public, max-age=0, must-revalidate, no-transform\n').join('\n')
  let shell=await firstPaint(root,await readFile(root+'index.html','utf8'))
  try{
    await mkdir(join(root,'shortcuts',host),{recursive:true})
    await copyFile(join('output',shortcut),join(root,shortcut))
    shell=shell.replace('id="signedShortcut"',`id="signedShortcut" data-host="${host}"`)
    headers+=`\n/${shortcut}\n  Content-Type: application/octet-stream\n  Content-Disposition: attachment; filename="Send to KittyKit.shortcut"\n`
  }catch(error){
    if(error.code!=='ENOENT'||process.env.KITTYKIT_SHORTCUT_HOST)throw error
  }
  await writeFile(root+'_headers',headers)
  if(process.argv.includes('--traffic')){
    const {trafficSnapshot}=await import('./traffic.mjs')
    const publicData=await trafficSnapshot(process.env.GA4_PROPERTY_ID,process.env.GA4_READ_TOKEN)
    shell=shell.replace('<body>',`<body><script type="application/json" id="publicTotals">${JSON.stringify(publicData)}</script>`)
  }
  await writeFile(root+'index.html',shell)
  await writeFile(root+'send.html',shell)
  for(const title of ['About','Privacy','Terms','Analytics']){
    await writeFile(root+title.toLowerCase()+'.html',shell
      .replace('<title>KittyKit</title>',`<title>${title} · KittyKit</title>`)
      .replace('property="og:url" content="https://kittykit.app/"',`property="og:url" content="https://kittykit.app/${title.toLowerCase()}"`))
  }
  const path=root+'manifest.webmanifest'
  const manifest=JSON.parse(await readFile(path,'utf8'))
  manifest.description='Share a file or public link to preview, convert and save a copy.'
  await writeFile(path,JSON.stringify(manifest,null,2))
}
// Compress FFmpeg for download and offline caching. The browser expands it on demand.
for (const name of await readdir(root + 'assets')) {
  if (!/^ffmpeg-core-.*\.wasm$/.test(name)) continue
  const path = root + 'assets/' + name
  await writeFile(path + '.bin', gzipSync(await readFile(path)))
  await unlink(path)
}
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'sw.js' && entry.name !== '_headers' && !entry.name.endsWith('.shortcut') && !entry.name.startsWith('whisper-node.threads-'))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort()
const template = await readFile('src/sw.js', 'utf8')
const digest = createHash('sha256').update(template)
if(videos)digest.update(await readFile(root+'_headers'))
for (const file of files) digest.update(file).update(await readFile(root + file))
await writeFile(root + 'sw.js', template
  .replace('__VERSION__', digest.digest('hex').slice(0, 16))
  .replace('__FILES__', JSON.stringify(files.map(file => {
    if(file==='index.html')return './'
    // Cache the canonical route, avoiding a redirected navigation response
    // on hosts that redirect /about.html to /about.
    return videos ? file.replace(/^(about|privacy|terms|analytics|send)\.html$/, '$1') : file
  }))))
