// Optional HTTPS entrance to KittyKit. The existing laptop process stays bound
// to loopback. Anyone with the tunnel address can use the web app.
import { createServer, request as connect } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import QRCode from 'qrcode'

const laptop = 'http://127.0.0.1:8790'
const dir = 'output/laptop'
let origin

function reject(res, status, message) {
  if (res.destroyed) return
  if (res.headersSent) return res.destroy()
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ message }))
}

const gateway = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Frame-Options', req.url.split('?')[0]==='/analytics.html'?'SAMEORIGIN':'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  try {
    if (!origin || 'https://' + req.headers.host !== origin) return reject(res, 403, 'Invalid host.')
    const route = req.url.split('?')[0]
    let body
    const headers = {}
    if (route === '/api/source') {
      if (req.method !== 'POST' || req.headers.origin !== origin) return reject(res, 403, 'Open KittyKit in your browser.')
      if (req.headers['content-type'] !== 'application/json') return reject(res, 415, 'Use JSON.')
      const chunks = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        if (length > 4096) return reject(res, 413, 'Link too long.')
        chunks.push(chunk)
      }
      body = Buffer.concat(chunks)
      headers.origin = laptop
      headers['content-type'] = 'application/json'
      headers['content-length'] = String(length)
    } else if (!['GET','HEAD'].includes(req.method) ||
      !/^\/(?:index\.html|manifest\.webmanifest|sw\.js|icon-[\w-]+\.png|analytics\.html|(?:app|tokens|kit)\.css|(?:assets|art|fonts|licenses)\/[\w.-]+)?$/.test(route)) {
      return reject(res, 404, 'Unknown route.')
    }
    const upstream = connect(laptop + route, { method: req.method, headers })
    res.once('close', () => upstream.destroy())
    const reply = once(upstream, 'response')
    upstream.end(body)
    const [result] = await reply
    res.setHeader('Content-Type', result.headers['content-type'] || 'application/octet-stream')
    if (result.headers['content-length']) res.setHeader('Content-Length', result.headers['content-length'])
    if (result.headers['content-disposition']) res.setHeader('Content-Disposition', result.headers['content-disposition'])
    res.writeHead(result.statusCode)
    await pipeline(result, res)
  } catch {
    reject(res, 502, 'The laptop is unavailable. Check that KittyKit is still running.')
  }
})

await mkdir(dir, { recursive: true })
const status = await fetch(laptop, { signal: AbortSignal.timeout(4000) }).catch(() => null)
if (!status?.ok || !(await status.text()).includes('rel="manifest" href="./manifest.webmanifest"')) {
  throw new Error('Start npm run laptop in a separate terminal first.')
}
gateway.listen(0, '127.0.0.1')
await once(gateway, 'listening')
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url',
  'http://127.0.0.1:' + gateway.address().port], { stdio: ['ignore', 'pipe', 'pipe'] })

async function announce() {
  const link = origin + '/'
  const qr = await QRCode.toBuffer(link, { width: 480, margin: 4, errorCorrectionLevel: 'M' })
  await writeFile(dir + '/phone.png', qr, { mode: 0o600 })
  await writeFile(dir + '/phone-link.txt', link + '\n', { mode: 0o600 })
  console.log('Anyone with this address can request downloads while the tunnel is running.')
  console.log('Scan output/laptop/phone.png to open KittyKit. On a Mac, run npm run shortcut to sign an iPhone Shortcut for this address.')
  if (process.stdout.isTTY) console.log(link)
}

function close() {
  gateway.close()
  gateway.closeAllConnections()
  tunnel.kill('SIGTERM')
}
for (const stream of [tunnel.stdout, tunnel.stderr]) {
  stream.on('data', chunk => {
    const line = chunk.toString()
    const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
    if (match && !origin) {
      origin = match[0]
      announce().catch(error => { console.error(error.message); close() })
    }
    if (line.includes('Registered tunnel connection')) console.log('HTTPS tunnel connected')
    if (line.includes(' ERR ')) console.error(line.trim().slice(0,360))
  })
}
tunnel.once('error', error => { console.error(error.message); close() })
tunnel.once('exit', code => {
  console.log('Phone tunnel stopped.')
  gateway.close()
  gateway.closeAllConnections()
  process.exitCode = code || 0
})
for (const event of ['SIGTERM','SIGINT']) process.once(event, close)
