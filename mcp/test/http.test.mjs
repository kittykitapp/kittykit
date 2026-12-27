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
