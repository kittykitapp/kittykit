import {adFreeHTML} from './ad-free.mjs'
import { readdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { join, relative } from 'node:path'

const videos=process.argv.includes('--videos')
const prototype=videos || process.argv.includes('--providers')
const root = process.argv[2]==='trial' ? 'output/edge/site/'
  : process.argv.includes('--dist') ? 'dist/'
  : videos ? 'output/video-pwa/' : prototype ? 'output/provider-pwa/' : 'dist/'
if(prototype) {
  if(!videos)await unlink(root + 'analytics.html').catch(e=>{if(e.code!=='ENOENT')throw e})
  await writeFile(root+'index.html',adFreeHTML(await readFile(root+'index.html','utf8'),videos,videos))
}
if(videos){
  let shell=await readFile(root+'index.html','utf8')
  if(process.argv.includes('--traffic')){
    const {trafficSnapshot}=await import('./traffic.mjs')
    const publicData=await trafficSnapshot(process.env.GA4_PROPERTY_ID,process.env.GA4_READ_TOKEN)
    shell=shell.replace('<body>',`<body><script type="application/json" id="publicTotals">${JSON.stringify(publicData)}</script>`)
    await writeFile(root+'index.html',shell)
  }
  for(const title of ['About','Privacy','Terms']){
    await writeFile(root+title.toLowerCase()+'.html',shell.replace('<title>KittyKit</title>',`<title>${title} · KittyKit</title>`))
  }
  const path=root+'manifest.webmanifest'
  const manifest=JSON.parse(await readFile(path,'utf8'))
  delete manifest.share_target.params.files
  manifest.description='Share a public post or file link to preview and save a copy.'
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
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort()
const template = await readFile('src/sw.js', 'utf8')
const digest = createHash('sha256').update(template)
for (const file of files) digest.update(file).update(await readFile(root + file))
await writeFile(root + 'sw.js', template
  .replace('/* link-only */ false',String(videos))
  .replace('__VERSION__', digest.digest('hex').slice(0, 16))
  .replace('__FILES__', JSON.stringify(files.map(file => {
    if(file==='index.html')return './'
    // Cache the canonical route, avoiding a redirected navigation response
    // on hosts that redirect /about.html to /about.
    return videos ? file.replace(/^(about|privacy|terms)\.html$/, '$1') : file
  }))))
