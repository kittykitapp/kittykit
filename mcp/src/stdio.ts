#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createServer } from './server.js'

const args = process.argv.slice(2)
if (!args.length) {
  serveStdio(createServer)
} else if (args.length === 2 && args[0] === '--folder') {
  const { chosenFolder, addFileTools } = await import('./local/tools.js')
  const base = await chosenFolder(args[1]!)
  serveStdio(() => {
    const server = createServer()
    addFileTools(server, base)
    return server
  })
} else {
  throw Error('Usage: node mcp/dist/stdio.js [--folder /absolute/path]')
}
