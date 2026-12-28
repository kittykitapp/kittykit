import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../dist/worker.js'

const endpoint = 'https://kittykit.app/mcp'
const request = (options, url = endpoint) => worker.fetch(new Request(url, options))
const post = (method, params, extra = {}) => request({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...extra },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
})

test('only the MCP endpoint accepts tool requests, without credentials', async () => {
  assert.equal((await request({}, 'https://kittykit.app/send')).status, 404)
  assert.equal((await request({})).status, 405)
  assert.equal((await request({ method: 'POST' }, endpoint + '?x=42')).status, 400)
  assert.equal((await post('tools/list', {}, { Authorization: 'Bearer dummy' })).status, 400)
  assert.equal((await post('tools/list', {}, { Origin: 'https://example.org' })).status, 403)
  const preflight = await request({ method: 'OPTIONS', headers: { Origin: 'https://www.producthunt.com' } })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://www.producthunt.com')
})

test('an independent client can negotiate Streamable HTTP and discover tools', async () => {
  const response = await post('initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.has('mcp-session-id'), false)
  assert.match(await response.text(), /"serverInfo":\{"name":"kittykit"/)
  const listing = await post('tools/list', {})
  assert.equal(listing.status, 200)
  assert.match(await listing.text(), /prepare_kittykit_link/)
})

test('malformed JSON and oversized requests do not reach the tools', async () => {
  const invalid = await request({ method: 'POST', headers: {
    'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
  }, body: '{' })
  assert.equal(invalid.status, 400)
  const oversized = await post('tools/call', { name: 'captions_to_text', arguments: { captions: 'a'.repeat(1024 * 1024) } })
  assert.equal(oversized.status, 413)
})

test('prefix pages keep addresses out of HTML and prevent caching and referrers', async () => {
  for (const path of ['/https://example.org/photo.png?private=query', '/https:/example.org/file', '/www.example.org/file']) {
    const response = await request({}, 'https://kittykit.app' + path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.doesNotMatch(await response.text(), /example\.org|private=query/)
  }
  assert.equal((await request({ method: 'POST' }, 'https://kittykit.app/https://example.org')).status, 405)
})

test('browser clients can preflight and request a format without enabling generic origins', async () => {
  for (const origin of ['https://claude.ai','https://chatgpt.com','https://cursor.com','https://vscode.dev']) {
    const res = await request({method:'OPTIONS',headers:{Origin:origin}})
    assert.equal(res.status,204)
    assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin)
    assert.match(res.headers.get('Access-Control-Allow-Headers'),/MCP-Protocol-Version/)
    const listed = await post('tools/list', {}, {Origin:origin})
    assert.equal(listed.status,200)
    assert.equal(listed.headers.get('Access-Control-Allow-Origin'), origin)
  }
  const response = await post('tools/call', { name:'prepare_kittykit_link', arguments:{ url:'https://example.org/movie.mp4',format:'mp3' } })
  assert.match(await response.text(), /&format=mp3/)
})

test('browser visits see setup while MCP clients still get protocol responses', async () => {
  const browser = await request({ headers:{Accept:'text/html,application/xhtml+xml'} })
  assert.equal(browser.status,200)
  assert.match(browser.headers.get('content-type'), /text\/html/)
  assert.match(await browser.text(), /https:\/\/kittykit\.app\/mcp/)
  assert.equal((await request({headers:{Accept:'text/event-stream'}})).status,405)
})

test('bursts affect only the calling address, never the setup page or preflights',async()=>{
  const {burstGuard}=await import('../dist/throttle.js')
  const guard=burstGuard()
  for(let i=0;i<120;i++)assert.equal(guard('a',500),0)
  assert.equal(guard('a',8500),2)
  assert.equal(guard('b',8500),0)
  assert.equal(guard('a',10500),0)
  const headers={'CF-Connecting-IP':'192.0.2.1'}
  const now=Date.now
  try{
    Date.now=()=>15000
    for(let i=0;i<120;i++)await request({method:'POST',headers})
    const limited=await post('tools/list',{},headers)
    assert.equal(limited.status,429)
    assert.equal(limited.headers.get('Retry-After'),'10')
    assert.equal(limited.headers.get('Cache-Control'),'no-store')
    assert.equal((await request({method:'OPTIONS',headers})).status,204)
    assert.equal((await request({headers:{...headers,Accept:'text/html'}})).status,200)
    assert.equal((await post('tools/list',{},{'CF-Connecting-IP':'192.0.2.2'})).status,200)
  }finally{Date.now=now}
})
