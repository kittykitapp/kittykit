import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { strict as assert } from 'node:assert'

const root = process.cwd()
const files = ['README.md', 'SECURITY.md', 'ACKNOWLEDGEMENTS.md', 'CONTRIBUTING.md', 'mcp/README.md']
for (const dir of ['docs', 'trial', 'design']) {
  for (const file of await readdir(dir, { recursive: true })) {
    if (file.endsWith('.md')) files.push(join(dir, file))
  }
}
let total = 0
for (const file of files) {
  const text = await readFile(file, 'utf8')
  for (const match of text.matchAll(/\]\(([^)\s]+)\)|(?:href|src)="([^"]+)"/g)) {
    const address = match[1] ?? match[2]
    if (/^(https?:|mailto:)/i.test(address)) continue
    const [path, anchor] = address.split('#')
    const target = path ? resolve(dirname(file), decodeURIComponent(path)) : resolve(file)
    assert.ok(!relative(root, target).startsWith('..'), file + ' points outside the repo')
    assert.ok(await stat(target).catch(() => false), file + ' has a missing link to ' + address)
    if (anchor && target.endsWith('.md')) {
      const content = await readFile(target, 'utf8')
      const ids = Array.from(content.matchAll(/^#+ (.+)$/gm), m =>
        m[1].toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-'))
      assert.ok(ids.includes(anchor), file + ' has a missing heading at ' + address)
    }
    total++
  }
}
console.log('Checked', total, 'local links across', files.length, 'documents.')
