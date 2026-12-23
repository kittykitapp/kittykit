import {createServer} from 'node:http'
import sirv from 'sirv'
import {counter} from './counter.mjs'

const port = Number(process.env.PORT || 8790)
const host = process.env.HOST || '127.0.0.1'
// The local checkout can rebuild dist while this process is running.
const assets = sirv('dist',{etag:true,dev:host === '127.0.0.1'})
const preview = sirv('dist',{dev:true})
const server = createServer()
const count = counter(server)
server.on('request',(req,res)=>{
  // The local design review path is outside the PWA's cached asset URLs.
  if (host === '127.0.0.1' && req.url.startsWith('/preview/')) {
    req.url = req.url.slice('/preview'.length)
    res.setHeader('Cache-Control','no-store')
    return preview(req,res)
  }
  count(req,res,()=>assets(req,res))
})
server.listen(port,host,()=>console.log(`KittyKit is running at http://${host}:${port}/`))
