import {chromium,firefox,webkit} from 'playwright'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const file=pathToFileURL('output/KittyKit.html').href
const engines={chromium,firefox,webkit}
const requested=process.argv.slice(2)
for(const name of requested.length?requested:['chromium']){
  const browser=await engines[name].launch()
  try{
    const page=await browser.newPage({reducedMotion:'reduce',offline:true})
    const errors=[],outside=[]
    const save=async (format,suffix)=>{
      await page.click('#format')
      await page.click('[data-value="'+format+'"]')
      await page.waitForFunction(end=>document.querySelector('#download').download.endsWith(end)
        || document.querySelector('#converting').textContent.length>0,suffix,{timeout:30000})
      assert.equal(await page.innerText('#converting'),'')
      const event=page.waitForEvent('download')
      await page.click('#download')
      const bytes=await readFile(await (await event).path())
      assert(bytes.length>200)
      await page.click('#done')
      await page.waitForURL(file)
      return bytes
    }
    page.on('pageerror',e=>errors.push(e.message.slice(0,160)))
    page.on('request',r=>{if(!r.url().startsWith('blob:')&&!r.url().startsWith('data:')&&r.url()!==file)outside.push(r.url().slice(0,120))})
    await page.goto(file)
    await page.waitForSelector('#total:not([hidden])',{timeout:6000})
    assert(await page.locator('.fur').evaluate(i=>i.naturalWidth>0))
    await page.setInputFiles('#picker','public/art/icon-192.png')
    await page.waitForSelector('#media img')
    const jpeg=await save('jpeg','.jpeg')
    assert.equal(jpeg.readUInt16BE(0),0xffd8)
    // Generate a short silent PCM file without any third-party media.
    const wav=Buffer.alloc(44+16000)
    wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
    wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32)
    wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40)
    await page.setInputFiles('#picker',{name:'test.wav',mimeType:'audio/wav',buffer:wav})
    const mp3=await save('mp3','.mp3')
    assert.equal(mp3.toString('ascii',0,3),'ID3')
    // Record a small test pattern locally, then verify an actual MP4 export.
    const clip=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=180
      canvas.height=320
      const ctx=canvas.getContext('2d')
      const stream=canvas.captureStream(15)
      const mimeType=MediaRecorder.isTypeSupported('video/webm')?'video/webm':'video/mp4'
      const recorder=new MediaRecorder(stream,{mimeType})
      const chunks=[]
      const done=new Promise(resolve=>recorder.onstop=resolve)
      recorder.ondataavailable=e=>chunks.push(e.data)
      recorder.start()
      for(let i=0;i<10;i++){
        ctx.fillStyle=i%2?'#bbff00':'#ff32bd'
        ctx.fillRect(i*18,0,18,320)
        await new Promise(resolve=>setTimeout(resolve,70))
      }
      recorder.stop()
      await done
      stream.getTracks().forEach(t=>t.stop())
      return {mimeType,bytes:Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))}
    })
    await page.setInputFiles('#picker',{name:'pattern.'+clip.mimeType.split('/')[1],mimeType:clip.mimeType,buffer:Buffer.from(clip.bytes)})
    await page.waitForSelector('#media video')
    const mp4=await save('144','144p.mp4')
    assert.equal(mp4.toString('ascii',4,8),'ftyp')
    assert(mp4.includes('avc1')&&mp4.includes('mdat'))
    assert.deepEqual(outside,[])
    assert.deepEqual(errors,[])
    console.log(name,'passed standalone file, offline JPEG, MP3 and 144p MP4 saves with no external requests.')
  }finally{await browser.close()}
}
