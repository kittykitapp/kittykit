import {chromium,devices} from 'playwright'
import {strict as assert} from 'node:assert'
import {preview} from 'vite'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {checkSources} from './check-sources.mjs'

const host=await preview({preview:{host:'127.0.0.1',port:0}})
const origin='http://127.0.0.1:'+host.httpServer.address().port
const image=await readFile('public/art/icon-192.png')
const fixture=createServer((req,res)=>{
  res.setHeader('Content-Type','image/png')
  if(req.url!=='/blocked.png')res.setHeader('Access-Control-Allow-Origin','*')
  res.end(req.url==='/fake.png'?'not an image':image)
})
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve))
const browser=await chromium.launch()
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(12000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:async data=>window.shared=data})
  })
  await page.goto(origin)
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await page.reload()
  const input=page.locator('form input')
  const box=await page.locator('form').boundingBox()
  await page.touchscreen.tap(box.x+3,box.y+6)
  assert(await input.evaluate(e=>e===document.activeElement))
  await input.fill('https://example.org/my-long-private-link')
  const eyes=()=>page.locator('.pupils').evaluate(e=>e.style.transform)
  await page.waitForFunction(()=>parseFloat(document.querySelector('.pupils').style.transform.slice(10))>0)
  const end=await eyes()
  await input.press('Home')
  await page.waitForFunction(old=>document.querySelector('.pupils').style.transform!==old,end)
  await page.tap('#share')
  assert.deepEqual(await page.evaluate(()=>window.shared),{title:'KittyKit',url:'https://kittykit.app/'})
  await page.emulateMedia({reducedMotion:'reduce'})
  const remote='http://127.0.0.1:'+fixture.address().port
  for(const url of [origin+'/index.html',remote+'/fake.png',remote+'/blocked.png']){
    await input.fill(url)
    await input.press('Enter')
    await page.waitForSelector('#feedback.error')
    assert.equal(await page.innerText('#total'),'0 links eaten')
  }
  await input.fill(remote+'/allowed.png')
  await input.press('Enter')
  await page.waitForSelector('#media img')
  assert.equal(await page.innerText('#total'),'1 link eaten')
  await page.selectOption('#format','jpeg')
  await page.waitForSelector('#download[href][download$=".jpeg"]')
  const saved=page.waitForEvent('download')
  await page.click('#download')
  assert.equal((await saved).suggestedFilename(),'allowed.jpeg')
  await page.click('#done')
  await page.context().setOffline(true)
  await page.reload()
  const bytes=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    const audio=new AudioContext()
    await audio.resume()
    const track=audio.createMediaStreamDestination()
    const oscillator=audio.createOscillator()
    oscillator.connect(track)
    oscillator.start()
    const stream=canvas.captureStream(20)
    stream.addTrack(track.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm'})
    const result=new Promise(resolve=>recorder.ondataavailable=async e=>resolve(Array.from(new Uint8Array(await e.data.arrayBuffer()))))
    recorder.start()
    for(let i=0;i<12;i++){
      canvas.getContext('2d').fillRect(i*5,0,5,10)
      await new Promise(resolve=>setTimeout(resolve,60))
    }
    recorder.stop()
    await audio.close()
    return result
  })
  await page.setInputFiles('#picker',{name:'sample.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)})
  for(const [format,suffix] of [['mp4','.mp4'],['mp3','.mp3'],['144','144p.mp4']]){
    await page.selectOption('#format',format)
    await page.waitForSelector('#download[href][download$="'+suffix+'"]')
  }
  await page.click('#done')
  await page.evaluate(async()=>{
    const f=document.createElement('form')
    f.action='./receive'
    f.method='post'
    f.enctype='multipart/form-data'
    const input=document.createElement('input')
    input.type='file'
    input.name='media'
    const dt=new DataTransfer()
    dt.items.add(new File([await (await fetch('./art/icon-192.png')).blob()],'test.png',{type:'image/png'}))
    input.files=dt.files
    f.append(input)
    document.body.append(f)
    f.submit()
  })
  await page.waitForSelector('#media img')
  assert.equal(await page.innerText('#name'),'test.png')
  const ios=await browser.newPage({...devices['iPhone 13'],serviceWorkers:'block',reducedMotion:'reduce'})
  const requests=[]
  ios.on('request',req=>{if(req.method()!=='GET'||req.url().includes('instagram.com'))requests.push(req.url())})
  await ios.route('https://www.instagram.com/**', route=>route.abort('failed'))
  await ios.goto(origin+'/?setup=ios')
  await ios.waitForSelector('#shortcut[open]')
  assert.equal(await ios.inputValue('#shortcutPrefix'),origin+'/#url=')
  await ios.click('#finishSetup')
  await ios.goto(origin+'/#url='+encodeURIComponent('https://www.instagram.com/reel/abcdefghi/?tracking=secret'))
  await ios.waitForSelector('#feedback.error')
  assert.deepEqual(requests,['https://www.instagram.com/reel/abcdefghi/'])
  assert.equal(await ios.innerText('#total'),'0 links eaten')
  await ios.close()
  await checkSources(browser,origin,image)
  assert.deepEqual(errors,[])
  console.log('Passed UI, CORS allowed/blocked, invalid media, share URL, JPEG, offline MP4/MP3 and 144p export, Android share target and iOS setup checks.')
}finally{
  await browser.close()
  fixture.close()
  await host.close()
}
