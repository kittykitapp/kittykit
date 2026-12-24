// Run the redirect reader locally without Python, hosted functions or storage.
import {createServer} from 'node:http'
import sirv from 'sirv'
import {locate} from './router.ts'

const host='127.0.0.1'
const port=Number(process.env.PORT||8797)
const assets=sirv('output/edge/site',{dev:true})
const origin='http://'+host+':'+port
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  if(req.headers.host!==host+':'+port){res.writeHead(403);return res.end()}
  if(req.method==='GET'||req.method==='HEAD')return assets(req,res)
  if(req.url!=='/source'||req.method!=='POST'){res.writeHead(404);return res.end()}
  const abort=new AbortController()
  res.once('close',()=>abort.abort())
  try{
    const query=new Request(origin+'/source',{method:'POST',headers:req.headers,signal:abort.signal})
    const result=await locate(query,fetch,true)
    res.writeHead(result.status,Object.fromEntries(result.headers))
    res.end(await result.text())
  }catch{
    if(!res.headersSent)res.writeHead(400)
    res.end()
  }
}).listen(port,host,()=>console.log('KittyKit source trial · '+origin))
