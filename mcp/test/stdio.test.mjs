import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

test('the installed CLI advertises and calls both tools over stdio', { timeout: 10000 }, async t => {
  const client = new Client({ name: 'kittykit-test', version: '1.0.0' })
  t.after(() => client.close())
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/stdio.js', import.meta.url))],
  }))
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(tool => tool.name).sort(), ['captions_to_text', 'prepare_kittykit_link'])
  for (const tool of tools) assert.equal(tool.annotations.readOnlyHint, true)

  const call = (name, args) => client.callTool({ name, arguments: args })
  const link = await call('prepare_kittykit_link', { url: 'https://example.org/photo.png' })
  assert.match(link.content[0].text, /https:\/\/kittykit\.app\/send#share64=/)
  const transcript = await call('captions_to_text', { captions: '1\n00:00:00,000 --> 00:00:02,000\nHi' })
  assert.equal(transcript.content[0].text, 'Hi')

  const bad = await call('prepare_kittykit_link', { url: 'https://example.org/?token=private_sample' })
  assert.equal(bad.isError, true)
  assert.doesNotMatch(JSON.stringify(bad), /private_sample/)
  assert.equal((await call('captions_to_text', { captions: 'x'.repeat(150001) })).isError, true)
  assert.equal((await call('captions_to_text', { captions: 'oops' })).isError, true)
})
