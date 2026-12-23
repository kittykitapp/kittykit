import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { mkdirSync } from 'node:fs'

const state = process.platform === 'darwin' ? join(homedir(),'Library','Application Support','KittyKit')
  : join(process.env.XDG_STATE_HOME || join(homedir(),'.local','state'),'kittykit')

// One aggregate, no raw event table. Only this process opens the database.
// Keep the database outside the site root, including the Vite development root.
export function counter(server, path = process.env.KITTYKIT_COUNTER_DB || join(state,'total.sqlite')) {
  if (path !== ':memory:') mkdirSync(dirname(path),{recursive:true,mode:0o700})
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE IF NOT EXISTS totals (id INTEGER PRIMARY KEY CHECK (id=1), links INTEGER NOT NULL);
    INSERT OR IGNORE INTO totals(id,links) VALUES(1,0);`)
  const get = db.prepare('SELECT links FROM totals WHERE id=1')
  const add = db.prepare('UPDATE totals SET links=links+1 WHERE id=1 RETURNING links')
  const listeners = new Set()
  const limits = new Map()
  const heartbeat = setInterval(() => {
    for (const [key,value] of limits) if (Date.now() >= value.until) limits.delete(key)
    for (const listener of listeners) listener.write(': live\n\n')
  },20000)
  heartbeat.unref()
  server.once('close',()=>{ clearInterval(heartbeat); db.close() })
  const send = (res, value) => res.write('data: '+ value +'\n\n')
  return (req,res,next) => {
    if (req.url !== '/api/count') return next()
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    const fail = code => { res.writeHead(code); res.end() }
    const headers = req.headers
    if (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin') return fail(403)
    if (req.method === 'GET' && headers.accept === 'text/event-stream') {
      res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
      listeners.add(res)
      res.once('close',()=>listeners.delete(res))
      send(res,get.get().links)
      return
    }
    if (req.method !== 'GET' && req.method !== 'POST') return fail(405)
    if (req.method === 'POST') {
      const origin = process.env.KITTYKIT_ORIGIN || (req.socket.encrypted ? 'https://' : 'http://') + headers.host
      if (headers.origin !== origin || headers['x-kittykit'] !== 'ready') return fail(403)
      if (headers['transfer-encoding'] || Number(headers['content-length'] || 0) !== 0) return fail(400)
      // The optional trusted proxy must overwrite this header. Never trust forwarded IPs by default.
      const key = (process.env.KITTYKIT_TRUST_PROXY === '1' && headers['x-real-ip']) || req.socket.remoteAddress
      const now = Date.now()
      const old = limits.get(key)
      const bucket = old && old.until > now ? old : {hits:0,until:now+60000}
      limits.set(key,bucket)
      if (++bucket.hits > 20) return fail(429)
      const {links} = add.get()
      for (const listener of listeners) send(listener,links)
      res.writeHead(200,{'Content-Type':'application/json'})
      return res.end(String(links))
    }
    res.writeHead(200,{'Content-Type':'application/json'})
    res.end(String(get.get().links))
  }
}
