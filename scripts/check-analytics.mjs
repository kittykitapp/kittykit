// Verify the consent boundary and actual gtag commands with no Google traffic.
import {strict as assert} from 'node:assert'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {readFile} from 'node:fs/promises'
process.env.KITTYKIT_COUNTER_DB=':memory:'
const host=await createServer({
  envDir:false,define:{'import.meta.env.VITE_GA4_ID':JSON.stringify('G-TEST123456')},
  server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error',
})
await host.listen()
const origin='http://127.0.0.1:'+host.httpServer.address().port
const browser=await chromium.launch()
try{
  const p=await browser.newPage({reducedMotion:'reduce',viewport:{width:390,height:844}})
  p.setDefaultTimeout(7000)
  const requests=[]
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const image=await readFile('public/art/icon-192.png')
  await p.route('https://**/*',route=>{
    const url=new URL(route.request().url())
    if(url.hostname==='secret.example')return route.fulfill({contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'},body:image})
    requests.push(url.host)
    return route.fulfill({contentType:'application/javascript',body:''})
  })
  await p.goto(origin+'/')
  await p.waitForSelector('#total:not([hidden])')
  assert.deepEqual(requests,[])
  assert.equal(await p.locator('iframe').count(),0)
  await p.click('footer nav a[href="#privacy"]')
  await p.click('#consent')
  await p.click('#closePrivacy')
  await p.click('#total')
  await p.click('dialog[open] button')
  await p.fill('form input','https://secret.example/private-alice.png?token=protected')
  await p.click('#go')
  await p.click('#openAsset')
  await p.waitForSelector('#media img')
  await p.click('#fileInfo')
  await p.click('#fileInfo')
  await p.click('#format')
  await p.click('[data-value="jpeg"]')
  await p.waitForSelector('#download[download$=".jpeg"]')
  await p.click('#done')
  await p.waitForURL(origin+'/')
  const tracker=p.frames().find(f=>f.url().includes('analytics.html'))
  assert(tracker)
  await tracker.waitForFunction(()=>window.dataLayer.some(e=>e[1]==='counter_recorded')&&window.dataLayer.some(e=>e[1]==='preview_close'))
  const events=await tracker.evaluate(()=>window.dataLayer.filter(e=>e[0]==='event').map(e=>[e[1],e[2]]))
  const names=events.map(e=>e[0])
  for(const name of ['consent_granted','counter_view','counter_tap','counter_recorded','link_submit','metadata_ready','preview_tap','link_ready','details_open','format_select','export_ready','another_link'])assert(names.includes(name),name)
  assert.equal(events.find(([name])=>name==='counter_recorded')[1].link_total,1)
  assert.equal(events.find(([name])=>name==='format_select')[1].output_format,'jpeg')
  assert.deepEqual(events.filter(([name])=>name==='page_view').map(([,params])=>params.screen_name),['home','download','home'])
  assert(!/private-alice|protected|secret\.example|blob:|token|data:image/.test(JSON.stringify(events)))
  for(const [name,params] of events){
    assert(name.length<=40 && Object.keys(params).length<=25)
    assert(Object.values(params).every(v=>String(v).length<=100))
  }
  await p.click('footer nav a[href="#privacy"]')
  await p.click('#consent')
  assert.equal(await p.locator('iframe').count(),0)
  await p.reload()
  await p.waitForSelector('#total:not([hidden])')
  assert.deepEqual(requests,['www.googletagmanager.com'])
  assert.deepEqual(errors,[])
  console.log('Passed opt-in, GA4 commands and parameters, redaction, counter events, opt-out and reload.')
} finally {
  await browser.close()
  await host.close()
}
