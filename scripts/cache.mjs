import { readdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { join, relative } from 'node:path'

const root = process.argv[2] === 'dist-laptop' ? 'dist-laptop/' : 'dist/'
// Store the converter as opaque gzip data under the Workers 25 MiB file cap.
// Only the browser, including an offline browser, needs to unpack it.
for (const name of await readdir(root + 'assets')) {
  if (!/^ffmpeg-core-.*\.wasm$/.test(name)) continue
  const path = root + 'assets/' + name
  await writeFile(path + '.bin', gzipSync(await readFile(path)))
  await unlink(path)
}
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'sw.js' && entry.name !== '.assetsignore' && !entry.name.endsWith('.apk'))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort()
const template = await readFile('src/sw.js', 'utf8')
const digest = createHash('sha256').update(template)
for (const file of files) digest.update(file).update(await readFile(root + file))
await writeFile(root + 'sw.js', template
  .replace('__VERSION__', digest.digest('hex').slice(0, 16))
  .replace('__FILES__', JSON.stringify(files.map(file => file === 'index.html' ? './' : file))))
