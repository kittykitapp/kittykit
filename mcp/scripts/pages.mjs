import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'

// Append to the completed static build. Do not cache the Worker in the PWA.
await build({
  entryPoints: ['src/worker.ts'],
  outfile: '../dist/_worker.js',
  bundle: true,
  minify: true,
  platform: 'browser',
  conditions: ['workerd', 'worker'],
  format: 'esm',
  target: 'es2022',
  legalComments: 'inline',
})
const routes = { version: 1, include: ['/mcp'], exclude: [] }
await writeFile('../dist/_routes.json', JSON.stringify(routes, null, 2) + '\n')
