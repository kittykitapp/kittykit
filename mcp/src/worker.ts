import { createMcpHandler } from '@modelcontextprotocol/server'
import { createServer } from './server.js'

// Each POST is independent. There is no account, database, or media proxy.
const handler = createMcpHandler(createServer, {
  maxRequestBodySize: 1024 * 1024,
  maxSubscriptions: 0,
})

const clients = new Set(['https://kittykit.app', 'https://www.kittykit.app', 'https://www.producthunt.com'])
const methods = 'POST, OPTIONS'

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname !== '/mcp') return new Response(null, { status: 404 })

    const origin = request.headers.get('Origin')
    if (origin !== null && origin !== url.origin && !clients.has(origin)) {
      return new Response('Origin not allowed', { status: 403 })
    }

    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    })
    if (origin) {
      headers.set('Access-Control-Allow-Origin', origin)
      headers.set('Access-Control-Allow-Methods', methods)
      headers.set('Access-Control-Allow-Headers', 'Content-Type, MCP-Protocol-Version, MCP-Method, MCP-Name')
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST') {
      headers.set('Allow', methods)
      return new Response('Connect an MCP client using Streamable HTTP at /mcp.', { status: 405, headers })
    }
    if (request.headers.has('Authorization') || url.search) {
      return new Response('Use the plain MCP endpoint without credentials or query parameters.', { status: 400, headers })
    }

    const result = await handler.fetch(request)
    const response = new Response(result.body, result)
    headers.forEach((value, name) => response.headers.set(name, value))
    return response
  },
}
