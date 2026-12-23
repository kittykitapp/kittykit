import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const version = '2026.12.12'
const hash = '64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf'
const checksum = data => createHash('sha256').update(data).digest('hex')

export async function ensureDownloader(file) {
  const local = await readFile(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (local && checksum(local) === hash) return
  console.log('Fetching pinned yt-dlp ' + version)
  const response = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/download/${version}/yt-dlp`)
  if (!response.ok) throw new Error('yt-dlp download failed: ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (checksum(bytes) !== hash) throw new Error('Incorrect yt-dlp checksum.')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, bytes)
}
