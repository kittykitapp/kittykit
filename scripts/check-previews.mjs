import {makeStream} from './check-sources.mjs'
import {trafficSnapshot} from './traffic.mjs'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {ZipWriter,Uint8ArrayWriter,TextReader} from '@zip.js/zip.js'

async function samples(page){
  const wav=Buffer.alloc(16044)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length-8,4)
  wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20)
  wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(8000,24)
  wav.writeUInt32LE(16000,28)
  wav.writeUInt16LE(2,32)
  wav.writeUInt16LE(16,34)
  wav.write('data',36)
  wav.writeUInt32LE(16000,40)
  const archive=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false,level:0})
  for(let i=1;i<=51;i++)await archive.add('still-'+i+'.txt',new TextReader('fixture'))
  const zip=Buffer.from(await archive.close())
  const pdf=await page.pdf()
  const png=await readFile('public/art/icon-192.png')
  return new Map([
    ['art.png',['image/png',png]],['sound.wav',['audio/wav',wav]],
    ['archive.zip',['application/zip',zip]],['story.pdf',['application/pdf',pdf]],
    ['slides.pptx',['application/octet-stream',zip]],
    ['text.txt',['text/plain','<b>Text stays literal</b>']],
    ['bad.png',['image/png','<html>nope</html>']],
    ['login.txt',['text/plain','<!doctype html><script>throw 1</script>']],
    ['bad.pdf',['application/pdf','%PDF-1.2 no end marker']],
  ])
}

export async function checkPreviews({page:p,errors},origin,movie){
  const files=await samples(p)
  for(const kind of ['fmp4','mpegts']){
    const parts=new Map()
    await makeStream(parts,kind)
    for(const [path,[type,bytes]] of parts)files.set(path.slice(1),[type,Buffer.from(bytes)])
  }
  const headers={'Access-Control-Allow-Origin':'*'}
  await p.route('https://files.example.org/**',route=>{
    const key=new URL(route.request().url()).pathname.slice(1)
    const [contentType,body]=files.get(key)
    return route.fulfill({headers,contentType,body})
  })
  await assert.rejects(trafficSnapshot('',''),/GA4_PROPERTY_ID/)
  const snapshot=await trafficSnapshot('123','test-private',async(url,{body,headers})=>{
    const report=JSON.parse(body)
    assert.match(url,/properties\/123:runReport$/)
    assert.equal(headers.Authorization,'Bearer test-private')
    assert(body.includes('kittykit.app'))
    const values=report.dimensions.length?[['CA',16],['XX',2],['<script>',55]]:[[null,report.metrics[0].name==='activeUsers'?20:43]]
    return Response.json({rows:values.map(([value,count])=>({dimensionValues:[{value}],metricValues:[{value:String(count)}]}))})
  })
  assert.deepEqual(snapshot.countries,[{code:'CA',value:16}])
  assert(!JSON.stringify(snapshot).includes('test-private'))
  await p.route(origin+'/about',async route=>{
    const html=await readFile('dist/about.html','utf8')
    await route.fulfill({contentType:'text/html',body:html.replace(/<body[^>]*>/,`$&<script id="publicTotals" type="application/json">${JSON.stringify(snapshot)}</script>`)})
  })
  await p.goto(origin+'/about')
  assert.equal(await p.innerText('article h1').then(s=>s.replace(/\s+/g,' ')),'Save the spark.')
  assert.match(await p.innerText('article'),/permission to download/)
  assert.equal(await p.locator('.setupGuide summary').count(),0)
  await p.click('[aria-controls=androidSteps]')
  assert(await p.isHidden('#appleSteps'))
  assert.equal(await p.locator('#androidSteps li').count(),3)
  await p.click('[aria-controls=appleSteps]')
  assert(await p.isHidden('#androidSteps'))
  assert.equal(await p.locator('#appleSteps li').count(),3)
  const makers=await p.locator('.makers a').evaluateAll(items=>items.map(a=>[a.textContent,a.href,a.target,a.rel]))
  assert.deepEqual(makers,[
    ['Ameya Kulkarni','https://www.linkedin.com/in/ameya-kulkarni-/','_blank','noopener noreferrer'],
    ['Nirbhay Pherwani','https://www.linkedin.com/in/nirbhaypherwani/','_blank','noopener noreferrer'],
  ])
  await p.click('#menuButton')
  await p.click('#closePrivacy')
  await p.click('#menuButton')
  await p.click('#stats')
  await p.waitForSelector('.noLeaders')
  assert.equal(await p.innerText('.noLeaders'),'Paste a Link')
  assert.match(await p.innerText('.orbit'),/Links Opened/)
  assert.match(await p.innerText('.statsContent'),/20 active visitors[\s\S]+Canada/)
  await p.keyboard.press('Escape')
  await p.getByRole('link',{name:'two humans'}).click()
  assert.equal(p.url(),origin+'/about#makers')
  assert(await p.locator('#makers').evaluate(e=>e===document.activeElement))
  assert(await p.locator('.makers').evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('.storyWrap footer').getBoundingClientRect().top))
  await p.reload()
  await p.waitForSelector('#makers')
  assert(await p.locator('#makers').evaluate(e=>e.getBoundingClientRect().top<innerHeight))
  await p.click('#menuButton')
  await p.click('#siteMenu [data-page=about]')
  assert.equal(p.url(),origin+'/about')
  assert.equal(await p.evaluate(()=>scrollY),0)
  await p.click('#menuButton')
  await p.click('.storyPage nav [data-page=terms]')
  await p.reload()
  assert.match(await p.innerText('article'),/own risk/)
  await p.click('#menuButton')
  await p.click('.storyPage nav [data-page=privacy]')
  const rows=JSON.parse(await readFile('src/sources/video-routes.json','utf8'))
  for(const {platform,sources} of rows){
    const group=p.locator('.directory details').filter({has:p.getByText(platform,{exact:true}).and(p.locator('summary'))})
    const links=await group.locator('a').evaluateAll(items=>items.map(a=>[a.textContent,a.href,a.rel]))
    assert(links.length>sources.length,platform)
    for(const source of sources)assert(links.some(([name,url])=>name===source && url.startsWith('https://')),source)
    for(const [,url,rel] of links){
      assert(!url.includes('undefined'))
      assert.match(rel,/noreferrer/)
    }
  }
  for(const [name,width] of [['privacy',320],['terms',375],['about',420],['analytics',900]]){
    await p.setViewportSize({width,height:800})
    await p.goto(origin+'/'+name)
    await p.waitForSelector('.storyHead #menuButton')
    const legal=name==='terms'||name==='privacy'
    const footer=p.locator('footer:visible')
    assert.equal((await footer.textContent()).replace(/\s+\./,".").trim(),legal?'© 2026 KittyKit. All rights reserved.':'Built by two humans. Managed by a cat.')
    assert.equal(await footer.locator('a').getAttribute('href'),legal?'./about':'./about#makers')
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name)
    if(width<=700)assert(await p.evaluate(()=>{
      const page=document.querySelector('.storyPage')
      return getComputedStyle(page,'::before').content==='none' &&
        getComputedStyle(page.querySelector('.storyHead'),'::before').backgroundImage!=='none'
    }),'Mobile articles need an opaque header before scrolling and no full-page filtered clouds')
    await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight))
    const top=await p.locator('.storyHead').evaluate(e=>e.getBoundingClientRect().top)
    assert(Math.abs(top)<1 || await p.evaluate(()=>window.scrollY===0),name+' header '+top)
    await p.click('#menuButton')
    assert(await p.locator('#siteMenu').evaluate(menu=>{
      const box=menu.getBoundingClientRect(),bar=document.querySelector('.storyHead')
      return menu.matches(':modal') && getComputedStyle(bar,'::before').boxShadow==='none'
        && getComputedStyle(bar,'::after').height==='1px'
        && (innerWidth<=700 ? Math.abs(box.top)<1 && Math.abs(box.height-innerHeight)<1 : box.top>=bar.getBoundingClientRect().bottom)
    }),name+' menu')
    await p.click('#siteMenu [data-paste-link]')
    assert.equal(p.url(),origin+'/')
    assert(await p.locator('#entry form input').evaluate(e=>e===document.activeElement))
  }
  await p.setViewportSize({width:390,height:844})
  async function open(key){
    await p.fill('form input','https://files.example.org/'+key)
    await p.click('#go')
    await p.waitForSelector('#download[href],.unavailable')
  }
  for(const stream of ['fmp4','mpegts']){
    await open(stream+'.m3u8')
    assert.equal(await p.locator('.unavailable').count(),0,await p.innerText('#media'))
    await p.waitForFunction(()=>document.querySelector('#media video')?.videoHeight===120)
    await p.click('#done')
  }
  for(const [file,selector] of [
    ['art.png','img'],['sound.wav','.audioDeck .playback'],['archive.zip','.document[data-entries="51"]'],
    ['story.pdf','canvas[aria-label]'],['text.txt','pre'],['slides.pptx','.details'],
  ]){
    await open(file)
    assert.equal(await p.locator('.unavailable').count(),0,file+' '+await p.innerText('#media'))
    await p.waitForSelector('#media '+selector)
    const url=await p.getAttribute('#download','href')
    assert(url.startsWith('blob:'))
    assert.equal(await p.getAttribute('#download','download'),file)
    if(file==='text.txt')assert.equal(await p.innerText('#media pre'),'<b>Text stays literal</b>')
    if(file==='archive.zip'){
      assert.equal(await p.locator('#media li').count(),40)
      await p.fill('.document [type=search]','still-49')
      assert.equal(await p.locator('#media li').count(),1)
    }
    if(file==='art.png'){
      assert.equal((await p.locator("footer:visible").textContent()).replace(/\s+\./,".").trim(),'Built by two humans. Managed by a cat.')
      await p.click('footer [data-page=about]:visible')
      await p.goBack()
      assert.equal(await p.getAttribute('#download','href'),url)
      await p.click('#format')
      await p.getByRole('option',{name:'JPEG'}).click()
      await p.waitForSelector('#download[download$=".jpeg"],#download[download$=".jpg"]')
    }
    await p.click('#done')
  }
  for(const file of ['bad.png','bad.pdf','login.txt']){
    await open(file)
    assert.equal(await p.locator('#download[href]').count(),0)
    await p.click('.unavailable .secondary')
    await p.waitForSelector('form input')
    assert.match(await p.inputValue('form input'),/files\.example\.org/)
  }

  await p.route('https://crrvvh33-hteeg.hf.space/**',route=>{
    if(new URL(route.request().url()).pathname==='/img'){
      return route.fulfill({headers,contentType:'image/png',body:files.get('art.png')[1]})
    }
    return route.fulfill({headers,json:{ok:true,type:'photos',slides:[{
      url:'https://crrvvh33-hteeg.hf.space/img?sig=photo&u=https%3A%2F%2Fi.redd.it%2Fart.png',
    }]}})
  })
  await p.fill('form input','https://www.reddit.com/r/astrophotography/comments/1fj0z12/')
  await p.click('#go')
  await p.waitForSelector('#media img')
  await p.click('#fileInfo')
  assert.match(await p.innerText('#fileDetails'),/FFX/)
  await p.keyboard.press('Escape')
  await p.click('#done')

  // A valid movie followed by a large free box lets us hold the response
  // open while checking the first frame, progress and disabled download.
  await p.evaluate(raw=>{
    const fetch=window.fetch
    window.fetch=async (...args)=>{
      if(String(args[0])!=='https://files.example.org/slow.mp4')return fetch(...args)
      const bytes=new Uint8Array(1024*1024)
      bytes.set(raw)
      new DataView(bytes.buffer).setUint32(raw.length,bytes.length-raw.length)
      bytes.set([102,114,101,101],raw.length+4)
      const response=new Response(new ReadableStream({
        start(controller){
          controller.enqueue(bytes.subarray(0,768*1024))
          window.finishMovie=()=>{controller.enqueue(bytes.subarray(768*1024));controller.close()}
        }
      }),{headers:{'Content-Type':'video/mp4','Content-Length':bytes.length}})
      Object.defineProperty(response,'url',{value:String(args[0])})
      return response
    }
  },[...movie])
  await p.fill('form input','https://files.example.org/slow.mp4')
  await p.click('#go')
  await p.waitForSelector('.adFreeFile canvas')
  assert.equal(await p.locator('progress').evaluate(m=>m.value),75)
  assert.equal(await p.locator('#download[href]').count(),0)
  await p.click('.transferInfo summary')
  assert.match(await p.innerText('.transferInfo'),/files.example.org/)
  await p.evaluate(()=>window.finishMovie())
  await p.waitForSelector('#download[href]')
  await p.click('#format')
  assert.equal(await p.locator('.cinema .still').count(),1)
  await p.getByRole('option',{name:'Compress'}).click()
  await p.waitForSelector('#download[href]',{timeout:30000})
  assert.match(await p.getAttribute('#download','download'),/-126p\.mp4$/)
  assert.deepEqual(errors,[])
  await p.close()
  console.log('Passed independent pages, source directory, preview history, images, audio, PDF, ZIP, text, Office fallback, rejection, 75% frame and video compression.')
}
