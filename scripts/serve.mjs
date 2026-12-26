import {createServer} from 'node:http'
import sirv from 'sirv'
import {readFile} from 'node:fs/promises'

const direct = process.argv.includes('--direct')
const port = Number(process.env.PORT || (direct ? 8796 : 8790))
const laptop = direct || process.argv.includes('--laptop')
const host = laptop ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
// The local checkout can rebuild dist while this process is running.
const assets = sirv('dist',{etag:true,dev:host === '127.0.0.1'})
const preview = sirv('dist',{dev:true})
const server = createServer()
const manifest=JSON.parse(await readFile('dist/manifest.webmanifest','utf8'))
const count = laptop || manifest.share_target?.params?.files ? (await import('./counter.mjs')).counter(server) : null
const local = laptop ? await (await import('./laptop.mjs')).localFetcher(server,port,direct) : null
function serve(req,res) {
  if (count && !local && req.url === '/api/local' && req.method === 'GET') {
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'application/json'})
    return res.end('{"local":false}')
  }
  // The local design review path is outside the PWA's cached asset URLs.
  if (host === '127.0.0.1' && req.url.startsWith('/preview/')) {
    req.url = req.url.slice('/preview'.length)
    res.setHeader('Cache-Control','no-store')
    return preview(req,res)
  }
  if(count)return count(req,res,()=>assets(req,res))
  return assets(req,res)
}
server.on('request',(req,res)=>local ? local(req,res,()=>serve(req,res)) : serve(req,res))
server.listen(port,host,()=>console.log(`KittyKit is running at http://${host}:${port}/`))
