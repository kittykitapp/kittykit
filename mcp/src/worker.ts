import { burstGuard } from './throttle.js'
import { guide } from './guide.js'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { prefixPage } from './prefix.js'
import { createServer } from './server.js'

import {countEvent,type CounterEnv,type Lifetime} from './counters.js'

// MCP stays independent of the counter endpoint.
const retryAfter = burstGuard()
const handler = createMcpHandler(createServer, {
  maxRequestBodySize: 1024 * 1024,
  maxSubscriptions: 0,
})

const clients = new Set([
  'https://kittykit.app', 'https://www.kittykit.app', 'https://www.producthunt.com',
  'https://chatgpt.com', 'https://claude.ai', 'https://cursor.com', 'https://www.cursor.com',
  'https://vscode.dev', 'https://insiders.vscode.dev', 'https://github.dev',
])
const methods = 'POST, OPTIONS'

export default {
  async fetch(request: Request, env: CounterEnv = {}, context?: Lifetime): Promise<Response> {
    const url = new URL(request.url)
    if (/^\/(?:https?:\/|www\.)/.test(url.pathname)) return prefixPage(request.method)
    if (url.pathname === '/count') return countEvent(request,env,context)
    if (url.pathname !== '/mcp') return new Response(null, { status: 404 })

    const html = request.headers.get('Accept')?.split(',').some(value => value.trim().split(';')[0] === 'text/html')
    if (html && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : guide, { headers: {
        'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store', Vary:'Accept',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
        'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff',
      } })
    }

    const origin = request.headers.get('Origin')
    if (origin !== null && origin !== url.origin && !clients.has(origin)) {
      return new Response('Origin not allowed', { status: 403 })
    }

    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin, Accept',
    })
    if (origin) {
      headers.set('Access-Control-Allow-Origin', origin)
      headers.set('Access-Control-Allow-Methods', methods)
      headers.set('Access-Control-Allow-Headers', 'Content-Type, MCP-Protocol-Version, MCP-Method, MCP-Name, MCP-Session-Id, Last-Event-ID')
      headers.set('Access-Control-Expose-Headers', 'MCP-Protocol-Version, MCP-Session-Id, Retry-After')
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST') {
      headers.set('Allow', methods)
      return new Response('Connect an MCP client using Streamable HTTP at /mcp.', { status: 405, headers })
    }
    if (request.headers.has('Authorization') || url.search) {
      return new Response('Use the plain MCP endpoint without credentials or query parameters.', { status: 400, headers })
    }

    const delay = retryAfter(request.headers.get('CF-Connecting-IP'), Date.now())
    if (delay) {
      headers.set('Retry-After', String(delay))
      return new Response('Too many requests. Please try again shortly.', { status: 429, headers })
    }

    const result = await handler.fetch(request)
    const response = new Response(result.body, result)
    headers.forEach((value, name) => response.headers.set(name, value))
    return response
  },
}
