import { publicPost, type Post } from '../src/links'
import { extract } from './extract'

interface Env {
  LOOKUPS: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

function reply(status: number, data: object) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } })
}

async function readText(message: Request | Response, limit: number) {
  if (!message.body || Number(message.headers.get('Content-Length')) > limit) {
    await message.body?.cancel()
    throw Error('Size limit')
  }
  const reader = message.body.getReader()
  const decoder = new TextDecoder()
  let result = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) return result + decoder.decode()
    limit -= value.byteLength
    if (limit < 0) {
      await reader.cancel()
      throw Error('Size limit')
    }
    result += decoder.decode(value, { stream: true })
  }
}

async function lookup(post: Post, signal: AbortSignal): Promise<Response> {
  const platform = post.platform
  const seen = new Set<string>()
  while (seen.size < 4 && !seen.has(post.url)) {
    seen.add(post.url)
    const address = platform === 'Instagram' && !post.short ? post.url + 'embed/' : post.url
    const page = await fetch(address, {
      headers: { Accept: 'text/html', 'User-Agent': 'KittyKat/1.0 (public video link preview)' }, redirect: 'manual', signal,
    })
    const upstream = page.status
    const redirect = page.headers.get('Location')
    if (redirect && upstream >= 300 && upstream < 400) {
      await page.body?.cancel()
      const next = publicPost(new URL(redirect, address).href)
      if (!next || next.platform !== platform || (!post.short && next.id !== post.id)) break
      post = next
      continue
    }
    if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) {
      await page.body?.cancel()
      return reply(502, { platform, upstream, reason: 'source_response',
        message: platform + ' did not return a public page (HTTP ' + upstream + ').' })
    }
    if (post.short) {
      await page.body?.cancel()
      break
    }
    const html = await readText(page, 4 * 1024 * 1024)
    try {
      const result = extract(post, html)
      return reply('media' in result ? 200 : 422, { platform, id: post.id, upstream, ...result })
    } catch {
      return reply(502, { platform, upstream, reason: 'invalid_metadata',
        message: 'KittyKat could not read the post details returned by ' + platform + '.' })
    }
  }
  return reply(422, { platform, reason: 'redirect',
    message: platform + ' redirected the request. Try the full public post URL without a sign-in.' })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname !== '/api/resolve') return reply(404, { message: 'Unknown route.' })
    if (request.method !== 'POST') return reply(405, { message: 'Use POST.' })
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return reply(403, { message: 'Open KittyKat to check a post.' })
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
      return reply(415, { message: 'Send a JSON link.' })
    }
    const quota = await env.LOOKUPS.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })
    if (!quota.success) return reply(429, { message: 'Too many link checks. Please wait a minute.' })
    let post: Post | undefined
    try {
      const data = JSON.parse(await readText(request, 4096))
      if (typeof data.url === 'string') post = publicPost(data.url)
    } catch { /* Reject malformed or oversized requests. */ }
    if (!post) return reply(400, { message: 'Use a public Instagram, TikTok or YouTube video link.' })
    const signal = AbortSignal.timeout(15000)
    try {
      return await lookup(post, signal)
    } catch {
      return reply(signal.aborted ? 504 : 502, { platform: post.platform,
        reason: signal.aborted ? 'timeout' : 'fetch_failed',
        message: 'The Worker could not read the ' + post.platform + ' page. Try again later.' })
    }
  },
}
