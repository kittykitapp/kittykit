import {chromium,devices} from 'playwright'
import {strict as assert} from 'node:assert'
import {preview} from 'vite'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {checkSources} from './check-sources.mjs'
import {checkFiles} from './check-files.mjs'
import {checkInspect} from './check-inspect.mjs'
import {checkDevice} from './check-device.mjs'
import {checkShares} from './check-shares.mjs'
process.env.KITTYKIT_COUNTER_DB=':memory:'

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
    Object.defineProperty(navigator,'canShare',{value:()=>false})
    Object.defineProperty(navigator,'share',{value:async data=>window.shared=data})
  })
  await page.goto(origin)
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await page.reload()
  const input=page.locator('form input')
  await page.waitForSelector('#total:not([hidden])')
  assert.equal(await input.getAttribute('placeholder'),'Paste any URL')
  assert.equal(await page.locator('#install svg,#share svg,#go svg').count(),3)
  const watcher=await browser.newPage()
  await watcher.goto(origin)
  await watcher.waitForSelector('#total:not([hidden])')
  assert.equal(await watcher.innerText('#total'),'0 links eaten')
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
  await page.waitForFunction(()=>window.shared)
  assert.deepEqual(await page.evaluate(()=>window.shared),{title:'KittyKit',text:'I found a cat who plays fetch. 🐾 Send her a link and she’ll bring back a download.',url:'https://kittykit.app/'})
  await page.emulateMedia({reducedMotion:'reduce'})
  const remote='http://127.0.0.1:'+fixture.address().port
  for(const url of [origin+'/index.html',remote+'/fake.png',remote+'/blocked.png']){
    await input.fill(url)
    await input.press('Enter')
    await page.click('#openAsset')
    await page.waitForSelector('.shared.unavailable')
    await page.click('#done')
    await page.waitForURL(origin+'/')
    assert.equal(await page.innerText('#total'),'0 links eaten')
  }
  await input.fill(remote+'/allowed.png')
  await input.press('Enter')
  await page.click('#openAsset')
  await page.waitForSelector('#media img')
  await page.getByText('1 link eaten',{exact:true}).waitFor()
  await watcher.getByText('1 link eaten',{exact:true}).waitFor()
  await watcher.click('nav a[href="#privacy"]')
  assert.equal(await watcher.locator('#clear').count(),0)
  await watcher.close()
  assert.equal(page.url(),origin+'/#/download')
  assert.equal(await input.isVisible(),false)
  assert.equal(await page.locator('#local').evaluate(el=>el.tagName),'SECTION')
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#download')).backgroundColor===getComputedStyle(document.querySelector('#total')).backgroundColor),true)
  const menuSurface = () => page.locator('#format').evaluate(el=>getComputedStyle(el).backgroundColor)
  const closed = await menuSurface()
  await page.tap('#format')
  assert.equal(await menuSurface(),closed)
  assert.equal(await page.locator('#format').evaluate(e=>getComputedStyle(e).webkitTapHighlightColor),'rgba(0, 0, 0, 0)')
  await page.getByRole('option',{name:'JPEG',exact:true}).tap()
  await page.waitForSelector('#download[href][download$=".jpeg"]')
  assert.equal(await page.locator('#name').isVisible(),false)
  const trigger = page.locator('#fileInfo')
  const info = await trigger.boundingBox()
  assert(info.height>=44 && Number(await trigger.evaluate(e=>parseFloat(getComputedStyle(e).paddingRight)))>=14)
  await page.touchscreen.tap(info.x+info.width-7,info.y+info.height/2)
  assert.equal(await page.innerText('#name'),'allowed.jpeg')
  assert.match(await page.innerText('#fileDetails'),/192 × 192 px/)
  assert.match(await page.innerText('#fileDetails'),/image\/jpeg/)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#fileDetails').isVisible(),false)
  const saved=page.waitForEvent('download')
  await page.click('#download')
  assert.equal((await saved).suggestedFilename(),'allowed.jpeg')
  assert.equal(await page.innerText('#download'),'Started')
  await page.goBack()
  await page.waitForSelector('form input')
  assert.equal(await page.locator('#media>*').count(),0)
  await page.context().setOffline(true)
  await page.reload()
  const bytes=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=180
    canvas.height=320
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
  await page.waitForSelector('.cinema.tall')
  await page.tap('button[aria-label="Mute"]')
  assert(await page.locator('video').evaluate(v=>v.muted))
  await page.tap('button[aria-label="Play"]')
  await page.waitForFunction(()=>document.querySelector('video').currentTime>0.05)
  await page.tap('.playback')
  assert(await page.locator('video').evaluate(v=>v.paused))
  await page.evaluate(()=>{
    const target=document.querySelector('#making')
    new MutationObserver(()=>{if(!target.hidden)window.convertedStatus=target.textContent}).observe(target,{attributes:true,subtree:true})
  })
  for(const [format,suffix] of [['mp4','.mp4'],['mp3','.mp3'],['144','144p.mp4']]){
    await page.click('#format')
    await page.click('#formatOptions [data-value="'+format+'"]')
    await page.waitForSelector('#download[href][download$="'+suffix+'"]')
  }
  assert.match(await page.evaluate(()=>window.convertedStatus),/Creating/)
  await page.click('#done')
  await page.waitForSelector('form input')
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
  assert.match(await ios.innerText('#setupMessage'),/Paste a link/)
  await ios.click('#finishSetup')
  await ios.goto(origin+'/#url='+encodeURIComponent('https://www.instagram.com/reel/abcdefghi/?tracking=secret'))
  await ios.waitForSelector('#offer:not([hidden])')
  assert.equal(ios.url(),origin+'/#/download')
  assert.match(await ios.innerText('#offer'),/Instagram/)
  assert.equal(await ios.isVisible('#saveAsset'),false)
  assert.equal(await ios.locator('#download[href]').count(),0)
  assert.equal(await ios.locator('#saves').isVisible(),false)
  assert.deepEqual(requests,['https://www.instagram.com/reel/abcdefghi/'])
  assert.equal(await ios.innerText('#total'),'1 link eaten')
  await ios.close()
  await page.close()
  await checkSources(browser,origin,image)
  await checkFiles(browser,origin)
  await checkShares(browser,origin,image)
  await checkDevice(browser,origin)
  await checkInspect(browser,origin,image)
  assert.deepEqual(errors,[])
  console.log('Passed UI, CORS allowed/blocked, invalid media, share URL, JPEG, offline MP4/MP3 and 144p export, Android share target and iOS setup checks.')
}finally{
  await browser.close()
  fixture.close()
  await host.close()
}
