import {strict as assert} from 'node:assert'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import sirv from 'sirv'
import {chromium,webkit,firefox} from 'playwright'

const live=process.argv.includes('--live')
const embed='https://kitclip.kittykit-direct-trial.pages.dev'
const mp4=await readFile('output/edge/clip/kitty.mp4')
const server=createServer(sirv('output/edge/site',{dev:true}))
if(!live)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin=live?'https://handoff.kittykit-direct-trial.pages.dev':'http://127.0.0.1:'+server.address().port

async function check(engine){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'})
    page.setDefaultTimeout(12000)
    let mode='good'
    const touched=[],errors=[]
    page.on('pageerror',e=>errors.push(e.name))
    page.on('request',r=>{if(r.url().startsWith(embed))touched.push(r.url().slice(embed.length))})
    if(!live)await page.route('**/*',async route=>{
      const {origin:host,pathname}=new URL(route.request().url())
      if(host===origin)return route.continue()
      assert.equal(host,embed)
      if(pathname==='/'){
        assert.equal(route.request().headers().referer,undefined)
        return route.fulfill({path:'output/edge/clip/index.html',headers:{'Referrer-Policy':'no-referrer'}})
      }
      if(pathname==='/partner.mjs')return route.fulfill({path:'output/edge/clip/partner.mjs',contentType:'text/javascript'})
      if(pathname==='/clip.mjs'){
        const script=mode==='silent'?
          `window.onmessage=e=>{
            if(e.data.type==='hello'){
              parent.postMessage({channel:'kittykit/1',type:'ready',id:'wrong'},'${origin}')
              parent.postMessage({testId:e.data.id},'${origin}')
            }else if(e.data.type==='open')fetch('/unexpected')
          }`:
          (await readFile('output/edge/clip/clip.mjs','utf8')).replace('https://handoff.kittykit-direct-trial.pages.dev',origin)
        return route.fulfill({body:script,contentType:'text/javascript'})
      }
      if(pathname==='/kitty.mp4')return route.fulfill({contentType:'video/mp4',body:mode==='invalid'?Buffer.alloc(1024):mp4})
      return route.abort()
    })
    async function start(){
      touched.length=0
      await page.goto(origin+'/#handoff')
      await page.waitForSelector('#offer.source-offer')
      assert.equal(page.url(),origin+'/#/download')
      assert.deepEqual(touched,[])
      if(live)await page.screenshot({path:'output/router/'+engine.name()+'-handoff-intro.png'})
      await page.click('#saveAsset')
    }
    async function back(){
      await page.click('#done')
      await page.waitForURL(origin+'/')
      assert.equal(await page.locator('iframe,#media video,#download[href]').count(),0)
    }
    await start()
    await page.waitForSelector('#download[href]')
    await page.waitForFunction(()=>document.querySelector('#media video')?.videoWidth===640)
    assert.equal(await page.locator('iframe').count(),0)
    assert.equal(touched.filter(t=>t==='/kitty.mp4').length,1)
    assert.equal(await page.locator('#media video').evaluate(v=>v.src.startsWith('blob:')),true)
    assert.equal(page.url(),origin+'/#/download')
    if(live)await page.screenshot({path:'output/router/'+engine.name()+'-handoff-clip.png'})
    const saved=page.waitForEvent('download')
    await page.click('#download')
    const download=await saved
    assert.equal(download.suggestedFilename(),'KittyKit-hop.mp4')
    assert.deepEqual(await readFile(await download.path()),mp4)
    await download.delete()
    await back()
    console.log(engine.name(),live?'hosted':'isolated','cross-site MP4 preview, exact save and cleanup passed',mp4.length)
    if(!live){
      mode='invalid'
      await start()
      await page.waitForSelector('#offerStatus:not(:empty)')
      assert.equal(await page.locator('#download[href],iframe').count(),0)
      await back()
      mode='silent'
      // Present the real id from the wrong origin or a different window.
      await page.addInitScript(origin=>addEventListener('message',e=>{
        if(!e.data?.testId)return
        const data={type:'ready',channel:'kittykit/1',id:e.data.testId}
        dispatchEvent(new MessageEvent('message',{source:window,origin,data}))
        dispatchEvent(new MessageEvent('message',{source:e.source,origin:location.origin,data}))
      }),embed)
      await start()
      await page.waitForSelector('iframe',{state:'attached'})
      await page.waitForSelector('#offerStatus:not(:empty)')
      assert.match(await page.locator('#offerStatus').innerText(),/didn’t respond/)
      assert(!touched.includes('/kitty.mp4'))
      assert(!touched.includes('/unexpected'))
      await back()
      await start()
      await page.waitForSelector('iframe',{state:'attached'})
      await back()
      assert.deepEqual(errors,[])
      console.log('Passed invalid media, mismatched id, no reply and cancellation.')
    }
  }finally{await browser.close()}
}
try{
  for(const engine of live?[chromium,webkit,firefox]:[chromium])await check(engine)
}finally{if(!live)server.close()}
