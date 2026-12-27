import {strict as assert} from 'node:assert'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import sirv from 'sirv'
import createCore from '@ffmpeg/core'
import {locate} from './router.ts'
import {sites} from '../src/sources/routes.ts'

const root='https://try.example'
const path='/reel/Abcd1234/'
const file='https://content.cdninstagram.com/file.mp4?temporary=example'
function req(site='ig',post=path,origin=root){
  return new Request(root+'/source',{method:'POST',headers:{origin,'X-Source':site,'X-Post':post}})
}
let asked=[]
const send=location=>async (uri,init)=>{
  asked.push([uri,init.redirect,init.credentials])
  return new Response(null,{status:302,headers:{location}})
}
for(const request of [
  req('bad'),req('ig',path,'https://else.example'),req('ig','//else.example/reel/Abcd1234/'),
  req('ig',path+'?secret=abc'),req('ig','/reel/Abcd1234/../'),req('tok','/@demo/video/123456789123'),
  req('ig','/share/reel/Abcd1234/'),req('fix'),
]){
  assert((await locate(request,send(file))).status>=400)
}
assert.equal(asked.length,0)
for(const target of ['https://127.0.0.1/test','http://x.cdninstagram.com/file','https://x.cdninstagram.com.bad.example/a',
  'https://user:pass@content.cdninstagram.com/photo','https://content.cdninstagram.com:8000/photo']){
  const result=await locate(req(),send(target))
  assert.equal(result.status,422)
}
assert.equal(asked.length,5)
assert(asked.every(([url,redirect,credentials])=>url==='https://d.oginstagram.com'+path&&redirect==='manual'&&credentials==='omit'))
asked=[]
const resolved=await locate(req('fix'),async (url,init)=>send(asked.length?file:'/videos/Abcd1234/1')(url,init),true)
assert.equal((await resolved.json()).url,file)
assert.equal(asked.length,2)
assert.equal(resolved.headers.get('cache-control'),'private, no-store')
assert.equal((await locate(req(),send('/accounts/login/'))).status,403)
assert.equal((await locate(req(),async()=>new Response(null,{status:429}))).status,429)
console.log('Passed source routing permissions, redirect boundaries and no media relay.')

// A short silent fixture exercises the real browser decoder.
const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
globalThis.self={location:{href:import.meta.url}}
const core=await createCore({wasmBinary})
core.exec('-v','error','-f','lavfi','-i','color=blue:s=240x320:r=12','-t','1','-an','-c:v','libx264','file.mp4')
assert.equal(core.ret,0)
const mp4=Buffer.from(core.FS.readFile('file.mp4'))
delete globalThis.self
const server=createServer(sirv('output/edge/site',{dev:true}))
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch()
try{
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844},reducedMotion:'reduce'})
  page.setDefaultTimeout(12000)
  const errors=[],sources=[],transfers=[],outside=[]
  let mode='miss'
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const r=route.request(), url=new URL(r.url())
    if(url.origin===origin&&url.pathname!=='/source')return route.continue()
    if(url.origin===origin){
      sources.push(r.headers()['x-source'])
      assert.equal(r.headers()['x-post'],path)
      assert.equal(r.postData(),null)
      if(mode==='blocked')return route.fulfill({status:403,json:{reason:'restricted'}})
      if(mode==='miss'&&sources.length===1)return route.fulfill({status:422,json:{reason:'unavailable'}})
      if(mode==='all')return route.fulfill({status:422,json:{reason:'unavailable'}})
      if(mode==='hold')return
      return route.fulfill({json:{url:file}})
    }
    if(r.url()!==file){outside.push(url.hostname);return route.abort()}
    transfers.push(r.method())
    assert.equal(r.headers().referer,undefined)
    const data=sources.length===1&&mode==='html'?Buffer.alloc(mp4.length,32):mp4
    const size=mode==='tiny'?'20':String(data.length)
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*','Content-Type':'video/mp4','Content-Length':size},
      body:r.method()==='HEAD'?undefined:data})
  })
  await page.goto(origin+'/#url='+encodeURIComponent('https://www.instagram.com'+path+'?token=removed'))
  await page.waitForSelector('.source-offer')
  assert.equal(page.url(),origin+'/#/download')
  assert.equal(sources.length,0)
  await back()
  async function start(test){
    mode=test
    sources.length=transfers.length=0
    await page.fill('form input','https://instagram.com'+path+'?igsh=private-token')
    await page.click('#go')
    await page.waitForSelector('.source-offer')
    assert.equal(sources.length,0)
    assert.equal(transfers.length,0)
    await page.click('#saveAsset')
  }
  async function back(){
    await page.click('#done')
    await page.waitForURL(origin+'/')
    assert.equal(await page.locator('#sourceCredit').textContent(),'')
    assert.equal(await page.locator('#download[href],#media video').count(),0)
  }
  for(const test of ['miss','html','good']){
    await start(test)
    await page.waitForSelector('#download[href]')
    assert.equal(sources.length,test==='good'?1:2)
    assert.equal(new Set(sources).size,sources.length)
    assert.equal(await page.locator('#sourceCredit').innerText(),'Instagram · Found via '+sites[sources.at(-1)].label)
    assert.deepEqual(transfers,test==='html'?['HEAD','GET','HEAD','GET']:['HEAD','GET'])
    await page.waitForFunction(()=>document.querySelector('#media video')?.videoWidth===240)
    const saved=page.waitForEvent('download')
    await page.click('#download')
    const download=await saved
    assert.deepEqual(await readFile(await download.path()),mp4)
    await download.delete()
    assert(!page.url().includes('Abcd1234'))
    assert.equal(await page.locator('iframe').count(),0)
    await back()
  }
  for(const test of ['all','tiny','blocked']){
    await start(test)
    await page.waitForSelector('.unavailable')
    assert.equal(sources.length,test==='blocked'?1:2)
    assert(!transfers.includes('GET'))
    assert.equal(await page.locator('#download[href]').count(),0)
    await back()
  }
  await start('hold')
  await page.waitForSelector('.shared')
  await back()
  assert.equal(sources.length,1)
  assert.deepEqual(outside,[])
  assert.deepEqual(errors,[])
  console.log('Passed source selection, soft failures, direct playback, byte-exact save, access denial, size, invalid media, cancellation and privacy.')
}finally{
  await browser.close()
  server.close()
}
