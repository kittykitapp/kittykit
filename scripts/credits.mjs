// Generate the public directory from the same records as the Privacy page.
// Missing links or incomplete attributions should fail a PR, not ship quietly.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import routes from '../src/sources/video-routes.json' with { type: 'json' }
import refs from '../src/sources/references.json' with { type: 'json' }
import lock from '../package-lock.json' with { type: 'json' }

const read = file => readFile(file, 'utf8')
const check = process.argv.includes('--check')
async function save(path, content) {
  if (check) {
    if (await read(path) !== content) throw Error(path + ' is stale. Run npm run credits.')
  } else await writeFile(path, content)
}

function link(label, host) {
  assert.ok(host, 'Missing reference for ' + label)
  const url = new URL('https://' + host)
  assert.ok(url.hostname.includes('.') && !url.username && !url.search && !url.hash)
  return '[' + label + '](' + url.href + ')'
}

const rows = routes.map(({ platform, sources, backups = [] }) => {
  const publisher = link(platform, refs.policies[platform]) + ' · ' + link('Terms', refs.termsLinks[platform])
  const entries = sources.map(name => link(name, refs.services[name]) + (backups.includes(name) ? ' (backup)' : ''))
  assert.ok(backups.every(name => sources.includes(name)), 'Unknown backup for ' + platform)
  return '| ' + publisher + ' | ' + entries.join(', ') + ' |'
})

await save('docs/sources.md', [
  '# Where a link can go',
  '',
  'KittyKit can ask several services about one public post. They may see the address or post ID and your IP address. **File Info** names the source that delivered a file. Multiple routes can belong to one operator.',
  '',
  'Click a platform for its privacy page. The other links point to service policies, technical docs or project pages. Listing a service does not imply a partnership, permission to reuse a file or a guarantee that a request will work.',
  '',
  '| Platform and terms | Sources in the default build |',
  '| --- | --- |',
  ...rows,
  '',
  'A site operator can turn off FFX or configure an authorized ' + link('Cobalt instance', refs.services.Cobalt) + ' for selected platforms. The default build has no Cobalt endpoint.',
  '',
  'Direct file requests go to the publisher or its storage provider. See [other services](../ACKNOWLEDGEMENTS.md#other-services), [how routing works](providers.md) and [the policy review](source-review.md).',
  '',
  'This list comes from [the route registry](../src/sources/video-routes.json) and [reference links](../src/sources/references.json). Run `npm run credits` after editing either file.',
  '',
].join('\n'))

// The MCP workspace can be inspected separately from the web app.
await save('mcp/LICENSE', await read('LICENSE'))
const registry = JSON.parse(await read('mcp/server.json'))
const mcp = JSON.parse(await read('mcp/package.json'))
assert.equal(registry.version, mcp.version, 'Update the registry version with the MCP package')
assert.deepEqual(registry.remotes, [{type:'streamable-http',url:'https://kittykit.app/mcp'}])
assert.ok(registry.description.length <= 100 && !registry.packages, 'List just the hosted tools')

// Keep the published source pointer and checksums in sync with the pinned core.
const coreNotice = await read('public/licenses/ffmpeg-source.txt')
const version = lock.packages['node_modules/@ffmpeg/core'].version
assert.ok(coreNotice.includes('@ffmpeg/core ' + version + ' '), 'Review FFmpeg source links for ' + version)
for (const file of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  const bytes = await readFile('node_modules/@ffmpeg/core/dist/esm/' + file)
  const sha = createHash('sha256').update(bytes).digest('hex')
  assert.ok(coreNotice.includes(sha + '  ' + file), 'Review FFmpeg notices for ' + file)
}

// Preserve upstream notices verbatim. The large media libraries already have
// dedicated notices in public/licenses, linked from NOTICES.txt.
const packages = [
  '@babel/runtime', '@modelcontextprotocol/core', '@modelcontextprotocol/server',
  '@opentelemetry/api', 'ipaddr.js', 'mrmime', 'pako', 'pdf-lib/node_modules/tslib',
  'tldts', 'tldts-core', 'totalist', 'zod',
]
const texts = new Map()
for (const name of packages) {
  const dir = 'node_modules/' + name
  const { version, license } = lock.packages[dir]
  const file = name === 'mrmime' || name === 'totalist' ? 'license' : name.endsWith('/tslib') ? 'LICENSE.txt' : 'LICENSE'
  const text = (await read(dir + '/' + file)).replaceAll('\r\n', '\n').trim()
  const titles = texts.get(text) ?? []
  titles.push(name.split('node_modules/').pop() + ' ' + version + ' (' + license + ')')
  texts.set(text, titles)
}
const notices = ['Additional runtime notices for KittyKit and its MCP tools']
for (const [text, titles] of texts) notices.push(titles.join('\n'), text)
await save('public/licenses/runtime.txt', notices.join('\n\n') + '\n')
console.log((check ? 'Checked' : 'Updated') + ' references for ' + routes.length + ' platforms and runtime notices.')
