import { build } from 'esbuild'
import { copyFile, cp, readFile, writeFile } from 'node:fs/promises'

// Append to the completed static build. Do not cache the Worker in the PWA.
await build({
  entryPoints: ['dist/worker.js'],
  outfile: '../dist/_worker.js',
  bundle: true,
  minify: true,
  platform: 'browser',
  conditions: ['workerd', 'worker'],
  format: 'esm',
  target: 'es2022',
  legalComments: 'inline',
})
const routes = { version: 1, include: ['/mcp', '/count', '/https:/*', '/http:/*', '/www.*'], exclude: [] }
await writeFile('../dist/_routes.json', JSON.stringify(routes, null, 2) + '\n')

// The PWA inlines its design tokens and removes the source CSS. Bundle the
// same tokens for the human-facing guide without adding it to offline precache.
const tokens = await readFile('../public/tokens.css','utf8')
const styles = await readFile('guide.css','utf8')
await writeFile('../dist/mcp-setup.css', tokens + '\n' + styles)
await copyFile('guide.js', '../dist/mcp-setup.js')
await cp('icons', '../dist/mcp-icons', {recursive:true})
await copyFile('../.agents/skills/kittykit/SKILL.md', '../dist/SKILL.md')
