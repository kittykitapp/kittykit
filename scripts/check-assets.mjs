// Exercise the shipped page, service worker and original-file handoff offline.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {chromium,devices} from 'playwright'
import sirv from 'sirv'
import sharp from 'sharp'
import {PDFDocument} from 'pdf-lib'

const app=createServer(sirv('dist',{dev:true}))
await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+app.address().port
const browser=await chromium.launch()
const phone=await browser.newPage({...devices['Pixel 7'],deviceScaleFactor:1})
const errors=[],requests=[]
phone.setDefaultTimeout(8000)
phone.on('pageerror',e=>errors.push(e.message))
await phone.addInitScript(()=>{
  Object.defineProperty(navigator,'standalone',{value:true})
  Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
})
const pdf=await PDFDocument.create()
pdf.addPage()
const scan=Buffer.from(await pdf.save())
const png=await readFile('public/art/icon-192.png')
const raw=Buffer.from([0,255,128,54,0,19,2,3,9])
const sample='https://files.example.org'
const adobe='https://acrobat.adobe.com/id/urn:aaid:sc:EXAMPLE'
const ffx='https://crrvvh33-hteeg.hf.space'
const pin='https://www.pinterest.com/pin/123456789/'
const pinBodies=[]
const headers={'Access-Control-Allow-Origin':'*'}
await phone.route('https://**/*',async r=>{
  const request=r.request()
  const url=new URL(request.url())
  requests.push(url.href)
  const send=(contentType,body)=>r.fulfill({headers,contentType,body})
  if(url.origin==='https://save.brianrianrehan.com'){
    const body=request.postDataJSON()
    if(url.pathname==='/api/v1/info'){
      const count=body.url===pin?1:2
      return r.fulfill({headers,json:{success:true,data:{
        id:'ffba12af39e9',uploader:'Pinterest',downloadEngine:'gallery-dl',
        galleryFileCount:count,galleryImageCount:count,galleryHasAudio:false,
        galleryWillCreateVideo:false,durationSeconds:0,thumbnail:sample+'/logo.png',
        formats:body.url.endsWith('/123456791/')?[]:[{formatId:'gallery-zip',ext:'zip'}],
      }}})
    }
    if(url.pathname==='/api/v1/download'){
      pinBodies.push(body)
      return send('image/png',png)
    }
  }
  if(url.origin===ffx && url.pathname.startsWith('/ffx/')){
    const post=decodeURIComponent(url.pathname.slice(5))
    if(post.endsWith('/comments/abc123/'))return r.fulfill({headers,json:{
      ok:true,type:'photos',caption:'Not an attachment',cover:sample+'/logo.png',
      slides:[{video:true,url:ffx+'/s?t=clip&sig=ok'},
       {video:false,url:ffx+'/img?sig=ok&u='+encodeURIComponent('https://i.redd.it/scene.png')},
       {video:false,url:'https://untrusted.example.org/anything.jpg'}]}})
    return r.fulfill({headers,json:{ok:true,type:'text',caption:'Just text',cover:sample+'/logo.png'}})
  }
  if(url.origin===ffx && url.pathname==='/img')return send('image/png',png)
  if(url.href===adobe)return send('text/html','<title>Shared document</title><video src="/intro.mp4"></video>')
  if(url.href===adobe+'-pdf')return send('application/pdf',scan)
  if(url.origin===sample){
    if(url.pathname==='/scan')return send('text/html','<meta property="og:image" content="/logo.png"><object data="/receipt.pdf" type="application/pdf"></object>')
    if(url.pathname==='/receipt.pdf')return send('application/pdf',scan)
    if(url.pathname==='/source')return send('text/html','<script type="application/ld+json">'+JSON.stringify({'@type':'ImageObject',contentUrl:'/original.png',thumbnailUrl:'/logo.png'})+'</script>')
    if(url.pathname==='/original.png')return send('image/png',png)
    if(url.pathname==='/export')return send('text/html','<a download href="/archive.7z">Export</a>')
    if(url.pathname==='/archive.7z')return send('application/x-7z-compressed',raw)
    if(url.pathname==='/binary')return send('application/octet-stream',raw)
    if(url.pathname==='/fake.bin')return send('application/octet-stream','<!doctype html><body>Sign in</body>')
    if(url.pathname==='/viewer')return send('text/html','<a href="/login?next=video.mp4">Sign in</a><img src="/logo.png">')
    // fetch exposes the decoded body, but CORS can hide Content-Encoding.
    if(url.pathname==='/readme.md')return r.fulfill({headers:{...headers,'Content-Length':'34'},contentType:'text/plain',body:'# KittyKit\n'.repeat(16)})
  }
  errors.push(url.hostname+url.pathname)
  return r.abort()
})
const download=async expected=>{
  await phone.waitForSelector('#download[href]')
  const bytes=await phone.locator('#download').evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())))
  assert(Buffer.from(bytes).equals(expected),'Expected exact bytes')
}
const link=async url=>{
  await phone.goto(origin+'/send#share64='+Buffer.from('Shared from my phone\n'+url).toString('base64'))
  await phone.waitForSelector('#download[href],.unavailable,#choices[open]')
  assert.equal(await phone.locator('#kittyLaunch').count(),0)
}
try{
  const seen=[]
  phone.on('request',r=>{if(r.url().endsWith('/kitty-launch.gif'))seen.push(r.url())})
  await phone.goto(origin,{waitUntil:'domcontentloaded'})
  await phone.waitForSelector('#kittyLaunch')
  await phone.waitForSelector('#kittyLaunch',{state:'detached'})
  assert(seen.length)
  const rule=await phone.evaluate(()=>['header','footer'].map((tag,i)=>{
    const style=getComputedStyle(document.querySelector('.study>'+tag),i?'::before':'::after')
    return [style.height,style.backgroundImage]
  }))
  assert.equal(rule[0][0],'1px')
  assert.deepEqual(rule[0],rule[1])
  for(const size of [32,48,192]){
    const pixels=await sharp('dist/art/favicon-'+size+'.png').ensureAlpha().raw().toBuffer()
    for(const i of [0,size-1,size*(size-1),size*size-1])assert.equal(pixels[i*4+3],0)
    assert.equal(pixels[2*size*(size+1)+3],255)
  }
  const gif=await sharp('dist/art/kitty-launch.gif',{animated:true}).metadata()
  assert(gif.pages>=20)
  const cdp=await phone.context().newCDPSession(phone)
  for(const bottom of [0,24,48]){
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom,bottomMax:bottom}})
    await phone.waitForFunction(inset=>Math.abs(innerHeight-document.querySelector('.study>footer').getBoundingClientRect().bottom-inset)<1,bottom)
    const shot=sharp(await phone.screenshot())
    const dims=await shot.metadata()
    const color=await shot.extract({left:20,top:dims.height-2,width:1,height:1}).raw().toBuffer()
    assert.equal(color.toString('hex'),bottom?'c5cef6':'f6f6f6')
  }
  console.log('Passed animated installed launch and Android footer colors.')
  await phone.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await phone.reload()
  await phone.waitForFunction(()=>!!navigator.serviceWorker.controller)
  const share=async file=>{
    const id=await phone.evaluate(async ({file,adobe})=>{
      const data=new FormData()
      data.append('text',file?adobe:'Here it is! https://www.reddit.com/gallery/abc123?share=mobile')
      if(file)data.append('media',new File([Uint8Array.from(file)],'Scan.pdf',{type:'application/pdf'}))
      await fetch('/receive',{method:'POST',body:data,redirect:'manual'})
      const [request]=await (await caches.open('kittykat-inbox')).keys()
      return request.url.split('/').pop()
    },{file,adobe})
    await phone.goto(origin+'/?share='+id)
  }
  await share([...scan])
  await download(scan)
  assert(!requests.includes(adobe))
  await share()
  await phone.waitForSelector('#download[href],.unavailable,#choices[open]')
  await phone.click('#pickSource')
  assert.deepEqual(await phone.locator('#choices [role=option]').allTextContents(),['Video 1','Photo 2'])
  await phone.getByRole('option',{name:'Photo 2'}).click()
  await phone.click('#fetchSource')
  await download(png)
  assert(!requests.some(url=>url.includes('/s?t=clip')))
  await link('https://redd.it/txt123')
  assert.match(await phone.innerText('.fileHandoff'),/No media/)
  await link(adobe)
  assert.match(await phone.innerText('.fileHandoff'),/Share a copy/)
  assert.equal(await phone.locator('#download[href]').count(),0)
  console.log('Passed Android PDF shares, multiple Reddit attachments, text posts and Adobe viewers.')
  await link(pin+'?utm_source=private')
  await download(png)
  assert(await phone.locator('#media img').isVisible())
  assert.deepEqual(pinBodies,[{url:pin,galleryMode:'photos',galleryPhotoSelection:[0],galleryPhotosAsZip:false}])
  await link('https://www.pinterest.com/pin/123456790/')
  await phone.click('#pickSource')
  await phone.getByRole('option',{name:'Photo 2'}).click()
  await phone.click('#fetchSource')
  await download(png)
  assert.deepEqual(pinBodies[1].galleryPhotoSelection,[1])
  await link('https://www.pinterest.com/pin/123456791/')
  assert.doesNotMatch(await phone.innerText('.unavailable'),/video/i)
  assert(!requests.includes(sample+'/logo.png'))
  assert.equal(pinBodies.length,2)
  console.log('Passed single and multi-photo Pins and no fallback to a poster or video-only error.')
  for(const [url,data] of [[adobe+'-pdf',scan],[sample+'/scan',scan],[sample+'/source',png],[sample+'/export',raw],[sample+'/binary',raw],
    ['https://www.google.com/url?url='+encodeURIComponent(sample+'/original.png?a=b%2Bc&d=e'),png]]){
    await link(url)
    await download(data)
  }
  assert(requests.includes(sample+'/original.png?a=b%2Bc&d=e'))
  await link(sample+'/readme.md')
  await download(Buffer.from('# KittyKit\n'.repeat(16)))
  for(const key of ['fake.bin','viewer']){
    await link(sample+'/'+key)
    assert.equal(await phone.locator('#download[href]').count(),0)
  }
  await link('https://www.google.com/url?url='+encodeURIComponent('https://www.vecteezy.com/png/12345-art'))
  assert.match(await phone.innerText('.fileHandoff'),/Vecteezy/)
  await phone.evaluate(bytes=>{
    const data=new DataTransfer()
    data.items.add(new File([Uint8Array.from(bytes)],'Pasted.png',{type:'image/png'}))
    data.setData('text/plain','https://example.org/viewer')
    document.body.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data,cancelable:true}))
  },[...png])
  await download(png)
  await phone.click('#done')
  await phone.evaluate(bytes=>{
    const dataTransfer=new DataTransfer()
    dataTransfer.items.add(new File([Uint8Array.from(bytes)],'Archive.7z',{type:'application/x-7z-compressed'}))
    document.body.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}))
  },[...raw])
  await download(raw)
  assert.deepEqual(errors,[])
  console.log('Passed direct files, PDF and image discovery, opaque attachments, false positives, clipboard and drop.')
}finally{await browser.close();app.close()}
