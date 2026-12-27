// Real caption extraction and codec tests, with no model download or live requests.
import assert from 'node:assert/strict'
import {checkReaders} from './check-readers.mjs'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import createCore from '@ffmpeg/core'
import {chromium} from 'playwright'
import sirv from 'sirv'

async function samples(){
  const before=globalThis.self
  globalThis.self={location:{href:import.meta.url}}
  try{
    const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
    const core=await createCore({wasmBinary})
    core.FS.writeFile('text.srt',new TextEncoder().encode(
      '1\n00:00:00,110 --> 00:00:01,240\nKitty and friends.\n\n2\n00:00:02,010 --> 00:00:03,100\nThe second line.\n'))
    core.exec('-v','error','-f','lavfi','-i','testsrc2=s=270x480:r=12','-f','lavfi','-i','anoisesrc=r=44100:a=0.07',
      '-i','text.srt','-t','11','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-c:s','mov_text','movie.mp4')
    assert.equal(core.ret,0)
    const movie=Buffer.from(core.FS.readFile('movie.mp4'))
    core.reset()
    core.exec('-v','error','-i','movie.mp4','-map','0:a:0','-c:a','copy','audio.m4a')
    assert.equal(core.ret,0)
    return {movie,audio:Buffer.from(core.FS.readFile('audio.m4a'))}
  }finally{globalThis.self=before}
}

const {movie,audio}=await samples()
const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch()
try{
  await checkReaders(browser,origin)
  const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(15000)
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
    Object.defineProperty(navigator,'storage',{value:undefined})
    Object.defineProperty(navigator,'canShare',{value:({files})=>!!files?.length})
    Object.defineProperty(navigator,'share',{value:async data=>{window.handoff=data}})
  })
  await p.route('https://**/*',route=>{
    errors.push('Unexpected remote request to '+new URL(route.request().url()).hostname)
    return route.abort()
  })
  async function checkExportShare(type){
    await p.click('#shareFile')
    const selection=await p.evaluate(async()=>{
      const {files:[file],text}=window.handoff
      const link=document.querySelector('#download')
      const saved=new Uint8Array(await (await fetch(link.href)).arrayBuffer())
      const sent=new Uint8Array(await file.arrayBuffer())
      return [file.name===link.download,file.type,text,saved.length===sent.length && saved.every((v,i)=>v===sent[i])]
    })
    assert.deepEqual(selection,[true,type,'Fetched with KittyKit.app',true])
  }
  await p.goto(origin)
  await p.setInputFiles('#picker',{name:'short.mp4',mimeType:'video/mp4',buffer:movie})
  await p.waitForSelector('.cinema.tall')
  async function checkQuietVideo(){
    await p.waitForFunction(()=>!document.querySelector('.soundViz.playing') &&
      getComputedStyle(document.querySelector('#screen>.soundViz')).opacity==='0')
    assert.equal(await p.locator('.soundViz.sampled').count(),0)
    assert(await p.locator('.soundViz canvas').evaluateAll(list=>list.length===2 && list.every(c=>
      !c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3 && v>0))))
  }
  await p.waitForFunction(()=>document.querySelector('video').readyState>=2)
  assert(await p.locator('video').evaluate(el=>el.paused))
  await checkQuietVideo()
  await p.click('.playback')
  await p.waitForFunction(()=>getComputedStyle(document.querySelector('#screen>.soundViz')).opacity==='1')
  await p.waitForFunction(()=>[...document.querySelectorAll('.soundViz canvas')].every(c=>
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3 && v>0)))
  await p.click('.playback')
  await checkQuietVideo()
  await p.click('.playback')
  await p.waitForSelector('.soundViz.playing')
  await p.locator('#media video').evaluate(video=>video.muted=true)
  await checkQuietVideo()
  await p.locator('#media video').evaluate(video=>video.muted=false)
  await p.waitForSelector('.soundViz.playing')
  await p.locator('#media video').evaluate(video=>video.currentTime=video.duration-.35)
  await p.waitForFunction(()=>document.querySelector('video').ended)
  await checkQuietVideo()
  await p.click('.playback')
  await p.waitForSelector('.soundViz.playing')
  for(const width of [320,390,1080]){
    await p.setViewportSize({width,height:844})
    const cancel=p.getByRole('button',{name:'Cancel',exact:true})
    assert(await cancel.locator('svg').isVisible())
    assert.equal(await cancel.textContent(),'Cancel')
    const close=await cancel.boundingBox(),player=await p.locator('#frame').boundingBox()
    assert.equal(close.x,player.x,`Cancel must align with the preview’s left edge at ${width}px`)
    assert(close.width>=44 && close.height>=44 && close.y+close.height<=player.y)
    const geometry=await p.evaluate(()=>{
      const rect=selector=>document.querySelector(selector).getBoundingClientRect()
      const [a,b]=Array.from(document.querySelectorAll('.soundViz canvas'),c=>c.getBoundingClientRect())
      const frame=rect('#frame'),cat=rect('.perch')
      return {fits:a.x>=0 && b.right<=innerWidth && a.right<=frame.left && b.x>=frame.right,
        anchored:cat.top+cat.height*.87>=frame.top,scroll:document.documentElement.scrollWidth}
    })
    assert.deepEqual(geometry,{fits:true,anchored:true,scroll:width})
  }
  await p.click('#captions')
  await p.waitForSelector('#captionPanel .downloads a')
  assert.equal(await p.locator('.soundViz.playing').count(),0)
  for(const [ext,pattern] of [['srt',/^1\n00:00:00,110 --> 00:00:01,240/],['vtt',/^WEBVTT\n\n00:00:00\.110 -->/],['txt',/^Kitty and friends\.\nThe second line\./]]){
    const waiting=p.waitForEvent('download')
    await p.click('#captionPanel [download$=".'+ext+'"]')
    const file=await waiting
    assert.equal(file.suggestedFilename(),'short.'+ext)
    assert.match(await readFile(await file.path(),'utf8'),pattern)
    await file.delete()
  }
  await p.keyboard.press('Escape')
  // Inspect the actual busy state synchronously, before the encoder can finish.
  // Player width also depends on the aspect ratio, independent of the viewport.
  const clipped=await p.evaluate(()=>{
    const tool=document.querySelector('#local').closest('.tool')
    const select=key=>document.querySelector('#formatOptions [data-value="'+key+'"]').click()
    const rect=selector=>document.querySelector(selector).getBoundingClientRect()
    const failures=[]
    for(const key of ['mp3','compress']){
      select(key)
      const label=document.querySelector('#making span')
      const percent=document.querySelector('#making strong')
      const states=[[label.textContent,''],['Creating 1080p MP4','100%']]
      for(const width of [244,320,470,471,520,600,620,621,780]){
        tool.style.width=width+'px'
        for(const [text,value] of states){
          label.textContent=text
          percent.textContent=value
          const bar=rect('#saves'),menu=rect('#format'),status=rect('#making')
          const inside=(box,parent)=>box.width>0 && box.left>=parent.left && box.right<=parent.right &&
            box.top>=parent.top && box.bottom<=parent.bottom
          if(!inside(menu,bar) || !inside(status,bar) || !inside(rect('#making span'),status) ||
            (value && !inside(rect('#making strong'),status)) ||
            (menu.right>status.left && menu.bottom>status.top)) failures.push({key,width,text})
        }
      }
      select('mp4')
    }
    tool.style.removeProperty('width')
    return failures
  })
  assert.deepEqual(clipped,[],'The format, status and percentage must fit inside the toolbar')
  await p.click('#format')
  await p.getByRole('option',{name:'Compress'}).click()
  await p.waitForSelector('#download[href]')
  assert.match(await p.innerText('#converting'),/% smaller/)
  const video=await p.evaluate(async()=>{
    const v=document.createElement('video')
    v.src=document.querySelector('#download').href
    await new Promise((ok,fail)=>{v.onloadeddata=ok;v.onerror=fail})
    return {width:v.videoWidth,duration:v.duration}
  })
  await checkExportShare('video/mp4')
  assert(video.width<=190 && Math.abs(video.duration-11)<.25)
  await p.click('#done')
  assert.equal(await p.locator('#captionPanel,.soundViz,.grooving').count(),0)
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.setInputFiles('#picker',{name:'sample.m4a',mimeType:'audio/mp4',buffer:audio})
  await p.waitForFunction(()=>document.querySelector('audio')?.duration>0)
  await p.waitForSelector('.audioDeck .soundViz.sampled')
  assert(await p.locator('audio').evaluate(el=>el.paused))
  assert(await p.locator('.audioDeck .soundViz canvas').evaluateAll(list=>list.length===2 && list.every(c=>
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3 && v>0))))
  await p.click('.playback')
  await p.waitForFunction(()=>document.querySelector('audio').currentTime>.15)
  assert.equal(await p.locator('.soundViz.playing,.grooving').count(),0)
  await p.emulateMedia({reducedMotion:'no-preference'})
  await p.waitForSelector('.audioDeck .soundViz.playing')
  await p.click('.playback')
  await p.waitForSelector('.soundViz.sampled:not(.playing)')
  await p.click('#captions')
  await p.waitForSelector('#captionPanel .generate')
  assert.match(await p.innerText('#captionPanel p'),/32 MB/)
  await p.keyboard.press('Escape')
  await p.click('#done')
  const pcm=Buffer.alloc(44100*4+44)
  pcm.write('RIFF');pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);pcm.writeUInt32LE(16,16)
  pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(44100,24);pcm.writeUInt32LE(88200,28)
  pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(pcm.length-44,40)
  await p.setInputFiles('#picker',{name:'sample.wav',mimeType:'audio/wav',buffer:pcm})
  await p.waitForFunction(()=>document.querySelector('audio')?.duration>0)
  await p.click('#format')
  await p.getByRole('option',{name:'Compress'}).click()
  await p.waitForSelector('#download[download$="-compressed.mp3"]')
  await checkExportShare('audio/mpeg')
  assert.match(await p.innerText('#converting'),/^MP3 .*% smaller/)
  await p.click('#done')
  assert.deepEqual(errors,[])
  console.log('Passed responsive playback, subtitle downloads, compressed MP4 and MP3 share bytes, transcript opt-in and cleanup.')
}finally{await browser.close();server.close()}
