// Hold the final bytes back. A preview must never need an enabled save link.
import {firefox,webkit,devices} from 'playwright'
import {mediaBrowsers} from './media-browsers.mjs'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import createCore from '@ffmpeg/core'
import sirv from 'sirv'

globalThis.self={location:{href:import.meta.url}}
const core=await createCore({wasmBinary:await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))})
core.exec('-v','error','-f','lavfi','-i','testsrc2=s=360x640:r=15','-f','lavfi','-i','anoisesrc=r=44100:a=0.05',
  '-t','9','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','tail.mp4')
assert.equal(core.ret,0)
core.reset()
core.exec('-v','error','-i','tail.mp4','-c','copy','-movflags','+faststart','head.mp4')
assert.equal(core.ret,0)
// Pad mdat after the last sample, preserving all chunk offsets and a real index.
function padded(name){
  const raw=Buffer.from(core.FS.readFile(name+'.mp4'))
  const data=raw.indexOf('mdat')-4
  const end=data+raw.readUInt32BE(data)
  const gap=5*1024*1024
  raw.writeUInt32BE(end-data+gap,data)
  return Buffer.concat([raw.subarray(0,end),Buffer.alloc(gap),raw.subarray(end)])
}
const samples={head:padded('head'),tail:padded('tail')}
const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const origin='http://127.0.0.1:'+server.address().port
const photo=await readFile('public/art/icon-192.png')

async function check(engine){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage({...devices[engine===webkit?'iPhone 13':'Pixel 7'],
      ...(engine===firefox?{isMobile:false}:{}),deviceScaleFactor:1,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.setDefaultTimeout(10000)
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
      Object.defineProperty(window,'EventSource',{value:undefined})
    })
    await page.route('https://**/*',r=>{
      const url=new URL(r.request().url())
      if(url.hostname==='i.ytimg.com')return r.fulfill({body:photo,contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'}})
      if(url.hostname.includes('firebaseio.com'))return r.fulfill({json:0,headers:{'Access-Control-Allow-Origin':'*'}})
      return r.abort()
    })
    await page.goto(origin)
    await page.waitForSelector('.videoMode')
    await page.evaluate(()=>{
      const real=window.fetch
      window.fetch=async(url,options)=>{
        const address=String(url)
        if(address.includes('crrvvh33-hteeg.hf.space/ffx/'))return new Promise((_,reject)=>{
          options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true})
        })
        if(!address.startsWith('https://media.example.org/'))return real(url,options)
        const data=window.movie
        const range=options.headers?.Range
        window.requests.push(range||'GET')
        if(range){
          const offset=Number(range.slice(6).split('-')[0])
          return new Response(data.subarray(offset),{status:206,headers:{'Content-Range':'bytes '+offset+'-'+(data.length-1)+'/'+data.length}})
        }
        const stream=new ReadableStream({start(controller){
          controller.enqueue(data.subarray(0,192*1024))
          window.more=()=>controller.enqueue(data.subarray(192*1024,1200*1024))
          window.finish=()=>{controller.enqueue(data.subarray(1200*1024));controller.close()}
        }})
        const response=new Response(stream,{headers:{'Content-Type':'video/mp4','Accept-Ranges':'bytes'}})
        Object.defineProperty(response,'url',{value:address})
        return response
      }
    })
    const enter=async link=>{
      await page.fill('#entry input',link)
      await page.click('#go')
    }
    const checkControls=async selector=>{
      const footer=page.locator('.study > footer')
      assert.match(await footer.innerText(),/Built by two humans/)
      assert.equal(await footer.evaluate(el=>getComputedStyle(el).position),'sticky')
      assert.equal(await footer.locator('a').getAttribute('href'),'./about#makers')
      const info=page.locator(selector)
      assert.ok(await info.isVisible(),selector)
      assert.deepEqual(await page.evaluate(()=>Array.from(document.querySelectorAll(
        'a,button,button svg,summary,[role=switch],[role=option]'
      )).filter(node=>{
        const color=getComputedStyle(node).webkitTapHighlightColor
        return color && color!=='transparent' && color!=='rgba(0, 0, 0, 0)'
      }).map(node=>node.id||node.tagName)),[])
      await info.tap()
      assert.ok(await info.evaluate(el=>el.matches('details[open] > summary,[aria-expanded=true]')))
      await info.tap()
      assert.ok(await info.evaluate(el=>!el.matches('details[open] > summary,[aria-expanded=true]')))
    }
    await enter('https://youtu.be/Abc12345678?si=captions')
    await page.waitForSelector('.earlyFrame .postCover')
    assert.equal(await page.locator('#download[href]').count(),0)
    const cancel=page.getByRole('button',{name:'Cancel',exact:true})
    assert(await cancel.locator('svg').isVisible())
    await cancel.tap()
    await page.waitForURL(origin+'/')
    assert.equal(await page.inputValue('#entry input'),'')
    for(const [key,bytes] of Object.entries(samples)){
      await page.evaluate(data=>{
        window.movie=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
        window.requests=[]
      },bytes.toString('base64'))
      await enter('https://media.example.org/'+key+'.mp4')
      await page.waitForSelector('.earlyFrame canvas')
      await checkControls('.transferInfo summary')
      assert.ok(await page.evaluate(()=>{
        const bar=document.querySelector('.adFreeFile progress').getBoundingClientRect()
        return bar.height>0 && bar.bottom<=document.querySelector('.study > footer').getBoundingClientRect().top
      }),'The sticky footer must leave progress visible')
      assert.equal(await page.locator('#download[href]').count(),0)
      const sent=await page.evaluate(()=>window.requests)
      const offset=bytes.indexOf('moov')-4
      assert.deepEqual(sent,key==='head'?['GET']:['GET','bytes='+offset+'-'+(offset+2*1024*1024-1)])
      await page.evaluate(()=>window.more())
      await page.waitForSelector('.peekPlay')
      if(process.env.SNAP)await page.screenshot({path:'output/launch/'+engine.name()+'-peek.png'})
      await page.click('.peekPlay')
      await page.waitForFunction(()=>document.querySelector('video.peekMovie')?.currentTime>.1)
      assert.equal(await page.locator('#download[href]').count(),0)
      await page.evaluate(()=>window.finish())
      // Only the final save can wait for the 6 s check and its 8 s retry.
      // Earlier assertions still require a playable preview before EOF.
      await page.waitForSelector('#download[href]',{timeout:22000})
      await checkControls('#fileInfo')
      assert.equal(await page.locator('.peekMovie,.earlyFrame').count(),0)
      const [save]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
      assert.deepEqual(await readFile(await save.path()),bytes)
      if(process.env.SNAP && key==='head'){
        await page.click('.playback')
        await page.waitForSelector('.soundViz.playing')
        for(const width of [390,1080]){
          await page.setViewportSize({width,height:844})
          await page.waitForFunction(()=>document.querySelector('.cinema video').currentTime>.4)
          await page.screenshot({path:'output/launch/'+engine.name()+'-whiskers-'+width+'.png'})
        }
      }
      await page.click('#done')
      await page.waitForURL(origin+'/')
      console.log(engine.name(),key,'frame at 192 KiB, muted playback by 1200 KiB, original saved byte-for-byte')
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
try{
  for(const engine of mediaBrowsers)await check(engine)
}finally{server.close()}
