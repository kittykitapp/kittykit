// Compare the running site to this checkout's signed build. Never submit a link,
// open a browser, run analytics or send a request to a download provider.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const origin = new URL(process.argv[2])
assert.equal(origin.protocol, 'https:')
assert.equal(origin.href, origin.origin + '/')
const read = path => readFile(new URL('../dist/' + path, import.meta.url))
const get = async (path, headers = {}) => {
  const response = await fetch(new URL(path, origin), {
    signal: AbortSignal.timeout(15000), redirect: 'error', cache: 'no-store', headers,
  })
  assert.equal(response.status, 200, path + ' returned ' + response.status)
  return response
}

const routes = JSON.parse(await read('_routes.json'))
assert.deepEqual(routes, { version: 1, include: ['/mcp', '/count', '/https:/*', '/http:/*', '/www.*'], exclude: [] })
const sw = await read('sw.js')
assert.doesNotMatch(sw.toString(), /_worker\.js|_routes\.json/)
const script = await get('/sw.js')
assert.ok(sw.equals(Buffer.from(await script.arrayBuffer())), 'The service worker differs from the local build')
const shortcut = 'shortcuts/kittykit.app/Send-to-KittyKit.shortcut'
const file = await get('/' + shortcut)
assert.match(file.headers.get('content-type'), /^application\/octet-stream/)
assert.match(file.headers.get('content-disposition'), /attachment.*Send to KittyKit\.shortcut/)
assert.ok((await read(shortcut)).equals(Buffer.from(await file.arrayBuffer())), 'Shortcut bytes changed')

for (const name of ['index','about','help','setup','privacy','terms','analytics','send']) {
  const path = name === 'index' ? '/' : '/' + name
  const response = await get(path)
  const html = await response.text()
  const local = (await read(name + '.html')).toString()
  const title = local.match(/<title>.*?<\/title>/)?.[0]
  const bundle = local.match(/assets\/[^"' ]+\.js/)?.[0]
  assert.ok(title && html.includes(title), 'Wrong page at ' + path)
  assert.ok(bundle && html.includes(bundle), 'Stale app bundle at ' + path)
  if (name === 'privacy') assert.ok(html.includes('kittykit.app/mcp'))
  if (name === 'send') assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/)
}
assert.equal((await fetch(new URL('/count',origin),{redirect:'error'})).status,405)
const rejected=await fetch(new URL('/count',origin),{method:'POST',headers:{'Content-Type':'application/json',Origin:origin.origin},body:'{}'})
assert.equal(rejected.status,400)
const guide = await get('/mcp', { Accept:'text/html' })
assert.match(await guide.text(), /KittyKit MCP/)
for (const asset of ['SKILL.md', 'mcp-setup.css', 'mcp-setup.js', 'mcp-icons/openai.svg', 'art/peek.webp']) {
  const response = await get('/' + asset)
  assert.ok((await read(asset)).equals(Buffer.from(await response.arrayBuffer())), 'Missing or stale ' + asset)
}
const path = await get('/https://example.org/photo.png?part=1&color=a%2Bb')
assert.match(path.headers.get('cache-control') ?? '', /no-store/)
assert.equal(path.headers.get('referrer-policy'),'no-referrer')
assert.match(await path.text(), /location.replace/)
const manifest = await (await get('/manifest.webmanifest')).json()
assert.equal(manifest.name, 'KittyKit')
assert.equal(manifest.share_target.method, 'POST')
console.log('Checked all public routes, /send, share target, signed shortcut and service worker at', origin.origin)
