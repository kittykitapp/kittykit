import {strict as assert} from 'node:assert'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import createCore from '@ffmpeg/core'

// Use the installed WASM core to make real, tiny two-part streams without network access.
export async function makeStream(files, kind) {
  const previous = globalThis.self
  globalThis.self = {location: {href: import.meta.url}}
  try {
    const wasmBinary = await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
    const ff = await createCore({wasmBinary})
    ff.exec('-v','error','-f','lavfi','-i','color=blue:s=160x120:r=10',
      '-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','2',
      '-c:v','libx264','-g','10','-c:a','aac','-hls_time','1','-hls_segment_type',kind,'-f','hls',kind+'.m3u8')
    assert.equal(ff.ret,0)
    for (const name of ff.FS.readdir('/').filter(name=>/\.(mp4|ts|m4s|m3u8)$/.test(name))) {
      files.set('/'+name,[name.endsWith('m3u8')?'application/vnd.apple.mpegurl':'application/octet-stream',ff.FS.readFile(name)])
    }
  } finally {globalThis.self = previous}
}

export async function checkSources(browser,origin,image) {
  const files = new Map([
    ['/page',['text/html',`<base href="/files/"><script>window.bad=true</script><img src="/track">
      <iframe src="/track"></iframe><meta property="og:image" content="/track">
      <a download href="one.png?x=1&amp;y=2#fragment">Save</a><a download href="javascript:alert(1)">bad</a>
      <a download href="https://secret:pwd@host.invalid/foo">bad</a>
      <a download href="https://127.0.0.1/private">bad</a>`]],
    ['/files/one.png?x=1&y=2',['image/png',image]],
    ['/blocked.png',['image/png',image]],
    ['/denied',['text/html','<a download href="/blocked.png">file</a>']],
    ['/two',['text/html','<a download href="/other">one</a><a download href="/two.png">two</a>']],
    ['/two.png',['image/png',image]],
    ['/plain',['text/html','<a href="/clip.mp4">Clip</a>']],
    ['/og',['text/html','<meta property="og:video" content="/clip.mp4"><meta property="og:video:url" content="/clip.mp4">']],
    ['/ld',['text/html','<script type="application/ld+json">{"@graph":[{"@type":"VideoObject","contentUrl":"/clip.mp4","thumbnailUrl":"/track"}]}</script>']],
    ['/native',['text/html','<video poster="/track"><source src="/clip.mp4"></video>']],
    ['/preview-only',['text/html','<meta property="og:image" content="/track"><img src="/track">']],
    ['/too-big',['text/html','x'.repeat(2*1024*1024+1)]],
    ['/encrypted.m3u8',['application/x-mpegurl','#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key"\n#EXTINF:2,\nsegment.ts\n#EXT-X-ENDLIST']],
    ['/live.m3u8',['application/x-mpegurl','#EXTM3U\n#EXTINF:2,\nsegment.ts']],
    ['/bad.m3u8',['application/x-mpegurl','#EXTM3U\n#EXTINF:2,\nfiles/one.png?x=1&y=2\n#EXT-X-ENDLIST']],
    ['/master.m3u8',['application/x-mpegurl','#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100000,RESOLUTION=160x120\nmpegts.m3u8']],
  ])
  await makeStream(files,'mpegts')
  await makeStream(files,'fmp4')
  const requests=[]
  const fixture=createServer((req,res)=>{
    requests.push([req.url,req.headers.cookie,req.headers.referer])
    const entry=files.get(req.url)
    if(!entry){res.writeHead(404);res.end();return}
    if(req.url!=='/blocked.png')res.setHeader('Access-Control-Allow-Origin','*')
    res.setHeader('Content-Type',entry[0])
    res.end(entry[1])
  })
  await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve))
  const root='http://127.0.0.1:'+fixture.address().port
  const page=await browser.newPage({viewport:{width:360,height:760},reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const open=async path=>{
    await page.fill('form input',path.startsWith('/')?root+path:path)
    await page.press('form input','Enter')
    await page.click('#openAsset')
  }
  const close=async()=>{
    await page.click('#done')
    await page.waitForSelector('#media:empty',{state:'attached'})
  }
  try {
    await page.goto(origin)
    await page.waitForSelector('#total:not([hidden])')
    await page.context().addCookies([{url:root,name:'private',value:'never-send'}])
    // Viewing the picture and reading its bytes are separate capabilities.
    assert.deepEqual(await page.evaluate(async url=>{
      const img = new Image()
      img.src = url
      await img.decode()
      const opaque = await fetch(url,{mode:'no-cors',credentials:'omit'})
      return [img.naturalWidth,opaque.type,(await opaque.blob()).size]
    },root+'/blocked.png'),[192,'opaque',0])
    // Compare the same public fixture with a standalone on-device JS process.
    // No media relay is running. Only our test publisher serves these bytes.
    const direct = await fetch(root+'/blocked.png',{credentials:'omit'})
    assert.deepEqual(Buffer.from(await direct.arrayBuffer()),image)
    console.log('Same public test file, browser opaque response 0 readable bytes, local Node process '+image.length+' bytes.')
    requests.length=0
    for(const path of ['/denied','/preview-only','/too-big','/encrypted.m3u8','/live.m3u8','/bad.m3u8']) {
      await open(path)
      await page.waitForSelector('.shared.unavailable')
      await close()
      assert.equal(await page.innerText('#total'),'1 link eaten')
    }
    await open('/page')
    await page.waitForSelector('#media img')
    assert.equal(await page.innerText('#name'),'one.png')
    assert.equal(await page.evaluate(()=>window.bad),undefined)
    assert.equal(await page.innerText('#total'),'2 links eaten')
    await close()
    await open('/two')
    await page.click('#skip')
    await page.waitForSelector('form:not([aria-busy])')
    assert.equal(await page.innerText('#total'),'2 links eaten')
    assert.equal(await page.innerText('#feedback'),'')
    await open('/two')
    await page.click('#pickSource')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.click('#fetchSource')
    await page.waitForSelector('#media img')
    assert.equal(await page.innerText('#name'),'two.png')
    await close()
    for(const path of ['/master.m3u8','/fmp4.m3u8']){
      await open(path)
      await page.waitForSelector('#media video')
      await page.waitForFunction(()=>document.querySelector('video')?.duration > 1.8)
      await page.click('#format')
      await page.click('#formatOptions [data-value="mp4"]')
      await page.waitForSelector('#download[href][download$=".mp4"]')
      const bytes = await page.evaluate(async()=>Array.from(new Uint8Array(await (await fetch(document.getElementById('download').href)).arrayBuffer())))
      assert.equal(Buffer.from(bytes).subarray(4,8).toString(),'ftyp')
      files.set('/clip.mp4',['video/mp4',Buffer.from(bytes)])
      await close()
    }
    for(const path of ['/og','/ld','/native','/plain']){
      await open(path)
      await page.waitForSelector('#media video')
      await close()
    }
    assert.equal(await page.innerText('#total'),'9 links eaten')
    assert(requests.every(([url,cookie,referrer])=>!cookie&&!referrer&&!['/key','/track','/other','/segment.ts'].includes(url)))
    const external=[]
    await page.route('https://**/*',route=>{
      const url=route.request().url()
      if(route.request().method()!=='HEAD')external.push(url)
      const headers={'Access-Control-Allow-Origin':'*'}
      if(url==='https://social.example/api/v1/statuses/123456789')return route.fulfill({headers,json:{id:'123456789',visibility:'public',media_attachments:[{type:'image',url:'https://cdn.example/file.png',preview_url:'https://cdn.example/thumb.png'}]}})
      if(url.startsWith('https://commons.wikimedia.org/w/api.php?'))return route.fulfill({headers,json:{query:{pages:[{imageinfo:[{url:'https://upload.wikimedia.org/one.png'}]}]}}})
      if(url==='https://www.instagram.com/reel/abcdefghi/')return route.fulfill({headers,contentType:'text/html',body:'<a download href="/attachment.png">Download</a>'})
      return route.fulfill({headers,contentType:'image/png',body:image})
    })
    for(const url of ['https://social.example/@person/123456789?tracking=secret','https://commons.wikimedia.org/wiki/File:Example.jpg','https://www.instagram.com/reel/abcdefghi/?tracking=secret']){
      await open(url)
      if(url.includes('social.example')){
        await page.waitForSelector('#choices[open]')
        assert.equal(external.length%2,1)
        await page.click('#fetchSource')
      }
      await page.waitForSelector('#media img')
      await close()
    }
    assert.equal(external.length,6)
    assert(external.every(url=>!url.includes('secret')&&!url.includes('thumb.png')))
    assert.deepEqual(errors,[])
    console.log('Passed page discovery, anonymous requests, attachment choice, public API fixtures, rejected metadata and two-part TS/fMP4 stream tests.')
  } finally {
    await page.close()
    fixture.close()
  }
}
