// Simulate an opted-in provider (including its normal Cobalt response shape)
// on another origin. All requests are fulfilled by these fixtures.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import sirv from 'sirv'
const provider='https://sender.example'
const tunnel='https://files.example'
const mp4=await readFile('output/edge/clip/kitty.mp4')
execFileSync(process.execPath,['trial/build.mjs','--handoff'],{
  env:{...process.env,KITTYKIT_PROVIDER:provider+'/share'}
})
const server=createServer(sirv('output/edge/site',{dev:true}))
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch()
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(7000)
  const access=[]
  let mode
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin===origin)return route.continue()
    access.push(url.href)
    if(url.origin===provider){
      if(url.pathname==='/share')return route.fulfill({contentType:'text/html',body:`
        <script type="module">
          import {connectCobalt} from '/cobalt.mjs'
          connectCobalt('${origin}','${tunnel}',async request=>{
            if(request.url!=='https://www.youtube.com/watch?v=rboninyLdiU')throw Error()
            return {status:'${mode==='denied'?'error':'tunnel'}',
              url:'${mode==='wrong'?'https://wrong.example':tunnel}/tunnel?file=example'}
          })
        </script>`})
      if(['/partner.mjs','/cobalt.mjs'].includes(url.pathname))return route.fulfill({contentType:'text/javascript',path:'trial/bridge'+url.pathname})
    }
    if(url.origin===tunnel && url.pathname==='/tunnel'){
      assert.equal(req.headers().referer,undefined)
      return route.fulfill({contentType:'video/mp4',headers:{'Access-Control-Allow-Origin':provider},body:mp4})
    }
    throw Error('Unexpected destination '+url.host)
  })
  for(mode of ['good','wrong','denied']){
    access.length=0
    await page.goto(origin)
    await page.fill('form input','https://youtu.be/rboninyLdiU?si=discard-this')
    await page.click('#go')
    await page.waitForSelector('#offer.source-offer')
    assert.deepEqual(access,[])
    await page.click('#saveAsset')
    if(mode==='good'){
      await page.waitForSelector('#download[href]')
      const saved=page.waitForEvent('download')
      await page.click('#download')
      const download=await saved
      assert.deepEqual(await readFile(await download.path()),mp4)
      await download.delete()
    }else{
      await page.waitForSelector('#offerStatus:not(:empty)')
      assert.equal(await page.locator('#download[href]').count(),0)
    }
    assert.equal(access.filter(url=>url.startsWith(tunnel)).length,mode==='good'?1:0)
    assert.equal(await page.locator('iframe').count(),0)
    assert.equal(page.url(),origin+'/#/download')
    await page.click('#done')
    await page.waitForURL(origin+'/')
  }
  console.log('Passed simulated Cobalt MP4 tunnel, canonicalization, denial and mismatched file host.')
}finally{await browser.close();server.close()}
