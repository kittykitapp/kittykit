import assert from 'node:assert/strict'
import { test } from 'node:test'
import { captionText } from '../dist/captions.js'
import { prepareLink } from '../dist/handoff.js'

test('builds an exact Shortcut-compatible link with no query string', () => {
  for (const original of [
    'https://www.instagram.com/reel/ABC123/?a=+&b=%2F&c=✓#hello',
    'https://youtu.be/example?t=84&list=123',
    'https://cdn.example.org/movie%20%28v2%29.mp4',
  ]) {
    const output = new URL(prepareLink(original).link)
    assert.equal(output.origin + output.pathname, 'https://kittykit.app/send')
    assert.equal(output.search, '')
    assert.match(output.hash, /^#share64=/)
    const fragment = new URLSearchParams(output.hash.slice(1))
    assert.equal(fragment.get('format'), 'original')
    const payload = fragment.get('share64')
    assert.equal(Buffer.from(payload, 'base64').toString(), original)
  }
})

test('rejects obvious private addresses, credentials, and nested handoffs', () => {
  for (const raw of [
    'file:///home/private.pdf', 'http://example.org/post', 'https://127.1/a',
    'https://[::1]/', 'https://localhost/', 'https://files.local./',
    'https://user:pass@files.example.org/', 'https://example.org/a?token=test',
    'https://example.org/a?X-Amz-Signature=test', 'https://example.org/#access_token=test',
    'https://example.org/file\nfoo', 'https://kittykit.app/send#share64=abc',
    'https:///bad.host', 'https://example.org:4455/file',
  ]) assert.equal(prepareLink(raw), undefined, raw)
})

test('reads SRT with multiline cues, Windows newlines and repeated dialogue', () => {
  const cue = '00:00:01,200 --> 00:00:04,100\r\n<i>Hello</i>\r\nagain.'
  assert.equal(captionText('1\r\n' + cue + '\r\n\r\n2\r\n' + cue), 'Hello again.\nHello again.')
})

test('skips VTT metadata and keeps meaningful punctuation and entities', () => {
  const text = [
    'WEBVTT', 'NOTE timing\n00:01.000 --> 00:02.000\nignore',
    'STYLE\n::cue {color: red}', 'first\n00:01.000 --> 00:02.000 align:start\n<v Cat>3 < 4 &amp; 5 > 2',
    '00:03.000 --> 00:05.000\n<c.green>🐾</c> <00:04.000>Kitty!',
  ].join('\n\n')
  assert.equal(captionText(text), '3 < 4 & 5 > 2\n🐾 Kitty!')
  assert.equal(captionText('Hello without any cues'), '')
})
