import assert from 'node:assert/strict'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const endpoint = new URL(process.argv[2] ?? 'http://127.0.0.1:8788/mcp')
const client = new Client({ name: 'kittykit-smoke', version: '1.0.0' })
try {
  await client.connect(new StreamableHTTPClientTransport(endpoint))
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(t => t.name).sort(), ['captions_to_text', 'prepare_kittykit_link'])
  const url = 'https://example.org/sunset.mp4?part=1&name=a%2Bb'
  const handoff = await client.callTool({ name: 'prepare_kittykit_link', arguments: { url } })
  assert.equal(handoff.structuredContent?.host, 'example.org')
  const fragment = new URLSearchParams(new URL(handoff.structuredContent.link).hash.slice(1))
  assert.equal(fragment.get('format'), 'original')
  assert.equal(Buffer.from(fragment.get('share64'), 'base64').toString(), url)
  const transcript = await client.callTool({
    name: 'captions_to_text',
    arguments: { captions: 'WEBVTT\n\n00:01.000 --> 00:03.000\nHello, Kitty.' },
  })
  assert.equal(transcript.structuredContent?.text, 'Hello, Kitty.')
  console.log('Both MCP tools passed at', endpoint.href)
} finally {
  await client.close()
}
