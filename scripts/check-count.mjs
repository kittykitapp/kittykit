import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {counter} from './counter.mjs'

const dir = await mkdtemp(join(tmpdir(),'kittykit-counter-'))
const path = join(dir,'test.sqlite')
async function run(check) {
  const server = createServer()
  server.on('request',counter(server,path))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin = 'http://127.0.0.1:'+server.address().port
  const endpoint = origin + '/api/count'
  const options = {method:'POST',headers:{Origin:origin,'X-KittyKit':'ready'}}
  try { await check(endpoint,options) }
  finally { await new Promise(resolve=>server.close(resolve)) }
}
try {
  await run(async (url,options)=>{
    assert.equal(await (await fetch(url)).json(),0)
    assert.equal((await fetch(url,{method:'DELETE'})).status,405)
    assert.equal((await fetch(url,{...options,body:'11111'})).status,400)
    assert.equal((await fetch(url,{...options,headers:{...options.headers,Origin:'https://other.example'}})).status,403)
    const results=await Promise.all(Array.from({length:20},()=>fetch(url,options).then(r=>r.json())))
    assert.deepEqual(results.sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i+1))
    assert.equal((await fetch(url,options)).status,429)
  })
  await run(async url=>assert.equal(await (await fetch(url)).json(),20))
  console.log('Passed private counter write limits, concurrency and restart persistence.')
} finally {
  await rm(dir,{recursive:true,force:true})
}
