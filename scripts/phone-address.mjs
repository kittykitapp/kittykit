import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Each new tunnel has its own Shortcut pointing at that exact address.
export async function phoneAddress() {
  const dir = 'output/laptop'
  const link = await readFile(join(dir, 'phone-link.txt'), 'utf8').catch(() => '')
  const host = /^https:\/\/([a-z0-9-]+\.trycloudflare\.com)\/$/.exec(link.trim())?.[1]
  if (!host) return
  return {
    origin: 'https://' + host,
    file: join(dir, 'shortcuts', host, 'Send to KittyKat.shortcut'),
  }
}
