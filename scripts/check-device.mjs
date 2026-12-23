import {strict as assert} from 'node:assert'
import {readFile} from 'node:fs/promises'
import createCore from '@ffmpeg/core'

// Generate independent picture and sound tracks. No account or third-party request.
async function tracks() {
  const previous=globalThis.self
  globalThis.self={location:{href:import.meta.url}}
  try {
    const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
    const ff=await createCore({wasmBinary})
    ff.exec('-v','error','-f','lavfi','-i','color=blue:s=320x180:r=10',
      '-f','lavfi','-i','sine=frequency=440:sample_rate=44100',
      '-map','0:v','-t','1','-c:v','libx264','clip.mp4',
      '-map','0:v','-t','1','-s','640x360','-c:v','libx264','large.mp4',
      '-map','1:a','-t','1','-c:a','aac','sound.m4a')
    assert.equal(ff.ret,0)
    return ['clip.mp4','large.mp4','sound.m4a'].map(file=>new Blob([ff.FS.readFile(file)]))
  } finally {globalThis.self=previous}
}

export async function checkDevice(browser,origin){
  const [picture,large,sound]=await tracks()
  const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[],requests=[],external=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://**/*',route=>{
    external.push(route.request().url())
    return route.abort()
  })
  await page.route('**/api/local',route=>route.fulfill({json:{local:true}}))
  await page.route('**/api/inspect',route=>route.fulfill({json:{title:'A sample',duration:1,large:false,choices:[]}}))
  await page.route('**/api/source',async route=>{
    const request=route.request().postDataJSON()
    requests.push(request)
    const data=new FormData()
    data.append('source',request.exact?large:picture,'source')
    if(!request.videoOnly)data.append('audio',sound,'audio')
    data.append('qualities','[180,360]')
    const payload=new Response(data)
    return route.fulfill({contentType:payload.headers.get('content-type'),body:Buffer.from(await payload.arrayBuffer())})
  })
  try{
    await page.goto(origin+'/')
    await page.waitForSelector('#total:not([hidden])')
    const count=()=>page.locator('#total').evaluate(el=>Number(el.dataset.count))
    const before=await count()
    await page.fill('form input','https://youtu.be/Abc12345678?tracking=secret')
    await page.click('#go')
    await page.waitForSelector('#offer:not([hidden])')
    assert.deepEqual(requests,[])
    await page.click('#openAsset')
    await page.waitForSelector('#download[download$="180p.mp4"]')
    await page.waitForFunction(()=>document.querySelector('video')?.videoHeight===180)
    for (const [key,suffix] of [['mp3','.mp3'],['360','360p.mp4']]){
      await page.click('#format')
      await page.click('#formatOptions [data-value="'+key+'"]')
      await page.waitForSelector('#download[download$="'+suffix+'"]')
    }
    const height=await page.evaluate(async()=>{
      const test=document.createElement('video')
      test.src=document.querySelector('#download').href
      await new Promise((resolve,reject)=>{test.onloadedmetadata=resolve;test.onerror=reject})
      return test.videoHeight
    })
    assert.equal(height,360)
    assert.equal(await count(),before+1)
    const url='https://www.youtube.com/watch?v=Abc12345678'
    assert.deepEqual(requests,[
      {url,format:'mp4',preview:true,quality:720},
      {url,format:'mp4',exact:true,quality:360,videoOnly:true}
    ])
    assert.deepEqual(external,[])
    assert.deepEqual(errors,[])
    console.log('Passed local track merging, MP3, quality change, audio reuse, link normalization and counting.')
  }finally{await page.close()}
}
