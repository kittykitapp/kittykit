// The shipping build, with fixture publishers and a recording-only Firebase SDK.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import createCore from '@ffmpeg/core'
import {chromium,firefox,webkit} from 'playwright'

async function movie(){
  const before=globalThis.self
  globalThis.self={location:{href:import.meta.url}}
  try{
    const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
    const core=await createCore({wasmBinary})
    core.exec('-v','error','-f','lavfi','-i','color=purple:s=180x320:r=12',
      '-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-t','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','movie.mp4')
    assert.equal(core.ret,0)
    return Buffer.from(core.FS.readFile('movie.mp4'))
  }finally{globalThis.self=before}
}
const mp4=await movie()
const origin='https://kittykit.test'
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'content-type'}
const browser=await chromium.launch()
async function fixture(browser,region,privacy=false){
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  const calls=[],errors=[]
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(privacy=>{
    Object.defineProperty(navigator,'globalPrivacyControl',{value:privacy})
    Object.defineProperty(navigator,'share',{value:async data=>{window.shared=data}})
    Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>'Look! https://youtu.be/Abc12345678?si=privateParam'}})
  },privacy)
  await page.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url()),path=u.pathname
    if(u.protocol==='blob:'||u.protocol==='data:')return route.continue()
    if(u.origin===origin){
      if(path==='/cdn-cgi/trace')return route.fulfill({contentType:'text/plain',body:'loc='+region+'\n'})
      if(path.startsWith('/api/'))throw Error('Unexpected app service')
      const file=resolve('dist','.'+(path==='/'?'/index.html':path))
      assert(file.startsWith(resolve('dist')+'/'))
      return route.fulfill({path:file})
    }
    calls.push(u.hostname+path)
    if(r.method()==='OPTIONS')return route.fulfill({status:204,headers})
    if(u.hostname==='www.gstatic.com' && path.startsWith('/firebasejs/13.5.1/')){
      return route.fulfill({headers,contentType:'application/javascript',body:path.endsWith('firebase-app.js')?
        'export function initializeApp(config){return config}':
        'export const isSupported=async()=>true; export function initializeAnalytics(app,{config}){window.setup={id:app.measurementId,config};window.events=[];return app} export function logEvent(app,name,fields){window.events.push([name,fields])}'})
    }
    if(u.hostname==='crrvvh33-hteeg.hf.space'){
      if(path==='/s')return route.fulfill({headers,contentType:'text/html',body:'Not a video'})
      return route.fulfill({headers,json:{ok:true,type:'video',links:[{kind:'video',url:u.origin+'/s?t=example&sig=privateSig'}]}})
    }
    if(u.hostname==='save.brianrianrehan.com'){
      assert.equal(r.postDataJSON().url,'https://www.youtube.com/watch?v=Abc12345678')
      if(path==='/api/v1/info'){
        await new Promise(resolve=>setTimeout(resolve,140))
        return route.fulfill({headers,json:{success:true,data:{id:'Abc12345678',formats:[{ext:'mp4',hasVideo:true,hasAudio:true}]}}})
      }
      if(path==='/api/v1/download')return route.fulfill({headers,contentType:'video/mp4',body:mp4})
    }
    if(u.hostname==='api.dailymotion.com')return route.fulfill({headers,json:{private:true,id:'x12345'}})
    if(u.hostname==='video.example.com')return route.fulfill({headers,contentType:'video/mp4',body:mp4})
    errors.push('Unexpected '+u.hostname)
    return route.abort()
  })
  return {page,calls,errors}
}

try{
  const {page:p,calls,errors}=await fixture(browser,'FR')
  await p.goto(origin+'/?utm_source=producthunt&unknown=privateQuery')
  await p.waitForSelector('#analyticsChoice:not([hidden])')
  assert.equal(await p.locator('#file,#picker,#entry .handoff,#siteList,iframe').count(),0)
  assert.deepEqual(calls,[])
  await p.click('#analyticsChoice button:last-child')
  await p.waitForSelector('iframe#kittykit-analytics',{state:'attached'})
  const tracker=p.frameLocator('#kittykit-analytics')
  const events=()=>tracker.locator('html').evaluate(()=>window.events)
  await p.click('#share')
  assert.deepEqual(await p.evaluate(()=>window.shared),{title:'KittyKit',url:'https://kittykit.app/'})
  await p.click('.perch')
  await p.click('#total')
  assert.equal(await p.locator('.stamps .earned').count(),1)
  await p.keyboard.press('Escape')
  await p.click('#paste')
  await p.waitForSelector('#download[href]')
  assert.equal(await p.locator('#sourceCredit').count(),1)
  assert.match(await p.innerText('#sourceCredit'),/WebDownloader/)
  assert.equal(await p.innerText('#total'),'1 link eaten')
  assert(calls.includes('crrvvh33-hteeg.hf.space/s'))
  assert.equal(calls.filter(s=>s.endsWith('/download')).length,1)
  async function save(){
    const result=p.waitForEvent('download')
    await p.click('#download')
    const item=await result
    const bytes=await readFile(await item.path())
    await item.delete()
    return bytes
  }
  assert.deepEqual(await save(),mp4)
  await p.click('#format')
  await p.getByRole('option',{name:'MP3'}).click()
  await p.waitForSelector('#download[download$=".mp3"][href]',{timeout:30000})
  assert((await save()).length>500)
  await p.click('#done')
  await p.click('#stats')
  assert.match(await p.innerText('.ranks'),/YouTube/)
  assert.deepEqual(await p.locator('.saves b').allInnerTexts(),['1','1'])
  await p.click('[data-days="30"]')
  assert.equal(await p.locator('.week li').count(),30)
  await p.click('[data-panel="stamps"]')
  assert.equal(await p.locator('.stamps .earned').count(),4)
  await p.keyboard.press('Escape')
  const count=calls.length
  await p.fill('form input','https://www.dailymotion.com/video/x12345')
  await p.click('#go')
  await p.waitForSelector('.unavailable')
  assert.deepEqual(calls.slice(count),['api.dailymotion.com/video/x12345'])
  assert.equal(await p.innerText('#total'),'1 link eaten')
  await p.click('#done')
  await p.click('footer nav [href="#privacy"]')
  const data=await events()
  const setup=await tracker.locator('html').evaluate(()=>window.setup)
  assert.equal(setup.id,'G-XYGBX42BLY')
  assert.equal(setup.config.send_page_view,false)
  const match=name=>data.filter(([n])=>n===name).map(([,f])=>f)
  for(const name of ['consent_granted','share_tap','paste_tap','link_submit','source_result','link_ready','preview_open',
    'counter_recorded','open_error','format_open','format_select','export_ready','dashboard_view'])assert(match(name).length>0,name)
  assert.equal(match('stamp_earned').length,4)
  assert.equal(match('link_ready').length,1)
  assert.equal(match('link_ready')[0].provider,'youtube')
  assert.equal(match('link_ready')[0].entry_method,'clipboard')
  assert.equal(match('link_ready')[0].resolver,'WebDownloader')
  assert.deepEqual(match('transfer_result').map(e=>e.action_result),['failed','success'])
  assert.deepEqual(match('save_tap').map(e=>e.output_format),['mp4','mp3'])
  assert.deepEqual(match('page_view').map(e=>e.screen_name),['home','download','home','download','home'])
  for(const [name,fields] of data){
    assert.equal(fields.traffic_source,'producthunt')
    assert(name.length<=40 && Object.keys(fields).length<=25)
    assert(Object.values(fields).every(v=>String(v).length<=100))
  }
  assert(!/private|Abc12345678|x12345|youtu\.be|blob:|https:\/\/www\./.test(JSON.stringify(data)))
  assert(!/private|Abc12345678|x12345|https:/.test(await p.evaluate(()=>JSON.stringify(localStorage))))
  await p.click('#consent')
  assert.equal(await p.locator('iframe').count(),0)
  const requests=calls.length
  await p.reload()
  await p.click('#stats')
  await p.click('[data-panel=stamps]')
  assert.equal(await p.locator('.earned').count(),4)
  assert.equal(calls.length,requests)
  assert.deepEqual(errors,[])
  await p.close()
  console.log('Passed fallback, preview, MP4/MP3 downloads, nonpublic post rejection, stamps, stats, opt-in, event fields, redaction and opt-out.')
  for(const [region,signal] of [['US',false],['US',true],['XX',false]]){
    const {page,calls,errors}=await fixture(browser,region,signal)
    await page.goto(origin)
    if(!signal)await page.waitForSelector('#analyticsChoice:not([hidden])')
    if(!signal && region==='US'){
      await page.waitForSelector('#kittykit-analytics',{state:'attached'})
      await page.click('#analyticsChoice button:first-child')
      await page.reload()
      await page.waitForSelector('.videoMode')
      assert.equal(await page.locator('#analyticsChoice:visible').count(),0)
    }else assert.deepEqual(calls,[])
    assert.equal(await page.locator('iframe').count(),0)
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('Passed US default, persistent opt-out, Global Privacy Control and unknown location.')
}finally{await browser.close()}

for(const engine of [chromium,firefox,webkit]){
  const b=await engine.launch()
  try{
    const {page,errors}=await fixture(b,'GB')
    await page.goto(origin+'/#text='+encodeURIComponent('Watch https://video.example.com/clip.mp4'))
    await page.waitForSelector('#download[href]')
    assert.equal(new URL(page.url()).hash,'#/download')
    assert.equal(await page.innerText('#total'),'1 link eaten')
    assert.deepEqual(errors,[])
    console.log('Passed shared video preview in '+engine.name())
  }finally{await b.close()}
}
