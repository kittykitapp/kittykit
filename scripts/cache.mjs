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
  const path=root+'manifest.webmanifest'
  const manifest=JSON.parse(await readFile(path,'utf8'))
  delete manifest.share_target.params.files
  manifest.description='Share a video link to preview and save MP4 or MP3.'
  await writeFile(path,JSON.stringify(manifest,null,2))
}
// Compress FFmpeg for download and offline caching. The browser expands it on demand.
for (const name of await readdir(root + 'assets')) {
  // Vite emits PDF.js's worker URL even when the document reader is eliminated.
  if (videos && /^pdf\.worker\.min-.*\.mjs$/.test(name)) {
    await unlink(root + 'assets/' + name)
    continue
  }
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
  .replace('__FILES__', JSON.stringify(files.map(file => file === 'index.html' ? './' : file))))
