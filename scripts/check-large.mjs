// A short silent test movie + an ISO BMFF free box. The decoder sees
// real media and the storage and download paths see every byte.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtemp,open,readFile,rm,writeFile,truncate,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sirv from 'sirv'
import {chromium,webkit,firefox,devices} from 'playwright'
import createCore from '@ffmpeg/core'

const dir=await mkdtemp(join(tmpdir(),'kitty-large-'))
const path=join(dir,'large.mp4')
const sound=join(dir,'silence.wav')
const size=300*1024*1024
const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const origin='http://127.0.0.1:'+server.address().port

async function fixture(){
  globalThis.self={location:{href:import.meta.url}}
  const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
  const core=await createCore({wasmBinary})
  core.exec('-v','error','-f','lavfi','-i','color=purple:s=180x320:r=12','-f','lavfi','-i','anullsrc=r=44100:cl=stereo',
    '-t','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','movie.mp4')
  assert.equal(core.ret,0)
  const movie=Buffer.from(core.FS.readFile('movie.mp4'))
  const free=Buffer.alloc(8)
  free.writeUInt32BE(size-movie.length)
  free.write('free',4)
  const prefix=Buffer.concat([movie,free])
  await writeFile(path,prefix)
  await truncate(path,size)
  return prefix
}

// Make an actual >256 MiB output without hours of transcoding. Repeat
// complete frames of silence in a WAV container and extract them as MP3.
async function audioFixture(){
  const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
  const core=await createCore({wasmBinary})
  core.exec('-v','error','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','8','-c:a','libmp3lame','-b:a','320k','silent.wav')
  assert.equal(core.ret,0)
  const data=Buffer.from(core.FS.readFile('silent.wav'))
  const index=data.indexOf('data')
  const length=data.readUInt32LE(index+4)
  const audio=data.subarray(index+8,index+8+length)
  const copies=Math.ceil(265*1024*1024/length)
  const header=data.subarray(0,index+8)
  header.writeUInt32LE(header.length-8+copies*length,4)
  header.writeUInt32LE(copies*length,index+4)
  if(header.includes('fact'))header.writeUInt32LE(copies*length*48000/40000,header.indexOf('fact')+8)
  const f=await open(sound,'w')
  try{
    await f.write(header)
    for(let i=0;i<copies;i++)await f.write(audio)
  }finally{await f.close()}
  return copies*length
}

async function exercise(engine,prefix){
  const browser=await engine.launch()
  const errors=[]
  const p=await browser.newPage({...(engine===chromium?devices['Pixel 7']:engine===webkit?devices['iPhone 14']:{viewport:{width:390,height:844}}),
    reducedMotion:'reduce',serviceWorkers:engine===chromium?'allow':'block'})
  p.setDefaultTimeout(25000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
    Object.defineProperty(navigator,'doNotTrack',{value:'1'})
  })
  await p.route('https://**',r=>{errors.push('Unexpected external request');return r.abort()})
  try{
    await p.goto(origin)
    await p.waitForSelector('#file')
    if(engine===chromium){
      await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
      await p.context().setOffline(true)
    }
    assert.equal(await p.locator('#paste').count(),0)
    const choice=p.waitForEvent('filechooser')
    await p.click('#file')
    await (await choice).setFiles(path)
    await p.waitForSelector('#download[href]')
    await p.waitForFunction(()=>document.querySelector('video')?.videoHeight===320)
    assert.equal(await p.getAttribute('#download','download'),'large.mp4')
    await p.click('.playback')
    await p.waitForFunction(()=>document.querySelector('video').currentTime>.15)
    await p.locator('video').evaluate(video=>video.pause())
    const save=async()=>{
      const got=p.waitForEvent('download')
      await p.click('#download')
      const item=await got
      const result=(await stat(await item.path())).size
      await item.delete()
      return result
    }
    assert.equal(await save(),size)
    console.log(engine.name(),'picked, previewed and saved 300 MiB')
    await p.click('#format')
    await p.getByRole('option',{name:'Compress'}).click()
    await p.waitForSelector('#download[href]')
    assert.match(await p.innerText('#converting'),/% smaller/)
    assert.match(await p.getAttribute('#download','download'),/126p\.mp4$/)
    const small=await save()
    assert(small>1000 && small<1024*1024)
    await p.click('#done')
    console.log(engine.name(),'video compression',small)
    // Simulate a chunked public file without allocating a 300 MiB JS buffer.
    await p.evaluate(({prefix,size})=>{
      const original=window.fetch
      window.fetch=async(...args)=>{
        const url=String(args[0])
        if(!url.startsWith('https://file.example.org/'))return original(...args)
        let bytes=0
        const stream=new ReadableStream({
          async pull(controller){
            if(!bytes){controller.enqueue(new Uint8Array(prefix));bytes=prefix.length;return}
            const block=new Uint8Array(Math.min(size-bytes,512*1024))
            bytes+=block.length
            controller.enqueue(block)
            if(bytes===size)controller.close()
          }
        })
        const response=new Response(stream,{headers:{'content-type':'video/mp4'}})
        Object.defineProperty(response,'url',{value:url})
        return response
      }
    },{prefix:[...prefix],size})
    await p.fill('form input','https://file.example.org/remote.mp4')
    await p.click('#go')
    await p.waitForSelector('#download[href],.unavailable',{timeout:90000})
    assert.equal(await p.locator('.unavailable').count(),0,await p.innerText('#frame'))
    assert.equal(await save(),size)
    const entries=async()=>{
      try{
        const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('kittykit-work')
        const names=[]
        for await(const key of dir.keys())names.push(key)
        return names.length
      }catch{return -1}
    }
    const count=await p.evaluate(entries)
    if(engine!==webkit)assert.equal(count,1)
    console.log(engine.name(),'chunked 300 MiB transfer, private working files',count)
    await p.click('#done')
    if(count>0)await p.waitForFunction(async()=>{
      const folder=await (await navigator.storage.getDirectory()).getDirectoryHandle('kittykit-work')
      for await(const key of folder.keys())return false
      return true
    })
    if(engine===chromium){
      const expected=await audioFixture()
      await p.setInputFiles('#picker',sound)
      await p.click('#format')
      await p.getByRole('option',{name:'MP3'}).click()
      await p.waitForSelector('#download[href]',{timeout:120000})
      assert.equal(await p.getAttribute('#download','download'),'silence.mp3')
      const bytes=await save()
      assert(bytes>=expected && bytes<=expected+4096)
      await p.click('#done')
      console.log('Offline MP3 export saved',bytes,'bytes')

      // The app forbids HTML form submissions. Simulate the OS share POST,
      // then navigate using the one-time token from the device inbox.
      const id=await p.evaluate(async()=>{
        const data=new FormData()
        data.set('media',new File(['Quick test'],'draft.txt',{type:'text/plain'}))
        await fetch('/receive',{method:'POST',body:data,redirect:'manual'})
        const inbox=await (await caches.open('kittykat-inbox')).keys()
        return inbox[0]?.url.split('/').pop()
      })
      assert.match(id,/^[a-f0-9-]{36}$/)
      await p.goto(origin+'/?share='+id)
      await p.waitForSelector('#download[href]')
      assert.equal(await p.getAttribute('#download','download'),'draft.txt')
      assert.equal(await p.evaluate(async()=>(await (await caches.open('kittykat-inbox')).keys()).length),0)
      console.log('Passed offline picker, conversion and incoming file share')
    }
    assert.deepEqual(errors,[])
  }catch(error){
    console.log(engine.name(),errors,(await p.innerText('#frame')).slice(0,275))
    throw error
  }finally{await browser.close()}
}

try{
  const prefix=await fixture()
  for(const engine of [chromium,firefox,webkit]){
    if(!process.argv[2] || process.argv[2]===engine.name())await exercise(engine,prefix)
  }
}finally{server.close();await rm(dir,{force:true,recursive:true})}
