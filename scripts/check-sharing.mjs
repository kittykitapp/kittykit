// Exercise the OS handoff without sending a file or opening a real share sheet.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {devices} from 'playwright'
import sirv from 'sirv'

export async function checkSharing(engine,browser,movie){
  const server=createServer(sirv('dist',{dev:true}))
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const origin='http://127.0.0.1:'+server.address().port
  const url='https://video.example.org/clip.mp4'
  const caption='Fetched with KittyKit.app'
  const model=engine.name()==='webkit'?'iPhone 13':engine.name()==='chromium'?'Pixel 7':'Desktop Firefox'
  const page=await browser.newPage({...devices[model],deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(9000)
  try{
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
      Object.defineProperty(window,'EventSource',{value:undefined})
      Object.defineProperty(navigator,'userActivation',{value:{isActive:true}})
      Object.defineProperty(navigator,'canShare',{value:data=>!!data.files?.length && !window.unsupported})
      Object.defineProperty(navigator,'share',{value:async data=>{
        if(window.blocked)throw new DOMException('Tap required','NotAllowedError')
        if(window.cancelled)throw new DOMException('Cancelled','AbortError')
        window.shares.push(data)
      }})
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}}})
      window.shares=[]
    })
    await page.route('https://**/*',r=>r.request().url()===url?r.fulfill({body:movie,contentType:'video/mp4',
      headers:{'Access-Control-Allow-Origin':'*'}}):r.abort())
    const paste=async()=>{
      await page.locator('#entry input').first().evaluate((input,url)=>{
        const event=new Event('paste',{cancelable:true})
        Object.defineProperty(event,'clipboardData',{value:{getData:()=>url}})
        input.dispatchEvent(event)
      },url)
      await page.waitForSelector('#shareFile:not([hidden])')
    }
    const back=async()=>{
      await page.click('#done')
      await page.waitForSelector('#entry')
      assert(await page.isVisible('#menuButton'))
      assert(await page.isHidden('#share'))
      assert(await page.isHidden('#shareFile'))
    }
    const shares=()=>page.evaluate(()=>window.shares.length)
    await page.goto(origin)
    await page.click('#menuButton')
    await page.waitForSelector('#autoShare')
    assert.equal(await page.getAttribute('#autoShare','aria-checked'),'false')
    await page.keyboard.press('Escape')
    assert(await page.isHidden('#siteMenu'))
    for(const width of [320,355,375,390,415,960]){
      await page.setViewportSize({width,height:820})
      assert(await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect()
        return rect('#home').right<=rect('#install').left && rect('#install').right<=rect('#menuButton').left && rect('#menuButton').right<=innerWidth && document.body.scrollWidth<=innerWidth
      }),model+' header at '+width)
    }
    await page.setViewportSize({width:390,height:844})
    if(process.env.SNAP)await page.screenshot({path:'output/launch/'+engine.name()+'-toggle.png'})
    await paste()
    assert.equal(await shares(),0)
    assert(await page.isHidden('#share'))
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:844})
      await page.waitForSelector('.cinema.tall')
      assert(await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect()
        const a=rect('#download'),b=rect('#shareFile'),frame=rect('#frame')
        return a.right<=b.left && b.right<=frame.right && Math.abs(b.top-a.top)<4 && b.width>=44
      }),model+' file controls at '+width)
      if(process.env.SNAP && width===390)await page.screenshot({path:'output/launch/'+engine.name()+'-send.png'})
    }
    await page.click('#shareFile')
    const request=await page.evaluate(async()=>{
      const data=window.shares.at(-1)
      const file=data.files[0]
      return {file:file instanceof File,fields:Object.keys(data).sort(),text:data.text,type:file.type,bytes:Array.from(new Uint8Array(await file.arrayBuffer()))}
    })
    assert.deepEqual(request,{file:true,fields:['files','text'],text:caption,type:'video/mp4',bytes:[...movie]})
    await page.evaluate(()=>window.cancelled=true)
    await page.click('#shareFile')
    assert(await page.isHidden('#fileShareHelp'))
    assert.equal(await shares(),1)
    await page.evaluate(()=>window.cancelled=false)
    await page.click('#menuButton')
    await page.click('#autoShare')
    assert.equal(await shares(),2,'Turning on with a pasted video ready must share immediately')
    assert(await page.isHidden('#siteMenu'))
    await back()
    await page.reload()
    await page.click('#menuButton')
    await page.waitForSelector('#autoShare[aria-checked=true]')
    await page.keyboard.press('Escape')
    await paste()
    await page.waitForFunction(()=>window.shares.length===1)
    assert.equal(await page.evaluate(()=>window.shares[0].text),caption)
    await back()
    await page.evaluate(()=>navigator.userActivation.isActive=false)
    await paste()
    await page.waitForSelector('#shareFile.needsTap')
    assert.equal(await page.innerText('#shareFile'),'Tap to Share')
    assert.equal(await shares(),1)
    await page.click('#shareFile')
    assert.equal(await shares(),2)
    await back()
    await page.evaluate(()=>{navigator.userActivation.isActive=true;window.blocked=true})
    await paste()
    await page.waitForSelector('#shareFile.needsTap')
    assert.equal(await shares(),2)
    assert(await page.isHidden('#fileShareHelp'))
    await back()
    await page.evaluate(()=>window.blocked=false)
    await page.setInputFiles('#picker',{name:'private.mp4',mimeType:'video/mp4',buffer:movie})
    await page.waitForSelector('#shareFile')
    assert.equal(await shares(),2)
    await back()
    await page.goto(origin+'/#text='+encodeURIComponent(url))
    await page.waitForSelector('#shareFile')
    assert.equal(await shares(),2)
    await page.evaluate(()=>window.unsupported=true)
    await page.click('#shareFile')
    await page.waitForSelector('#fileShareHelp[open]')
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#saveCaption')])
    assert.deepEqual(await readFile(await download.path()),movie)
    assert.equal(await page.evaluate(()=>window.copied),caption)
    await page.click('#closeShareHelp')
    await back()
    await page.click('#menuButton')
    await page.click('#autoShare')
    assert.equal(await page.getAttribute('#autoShare','aria-checked'),'false')
    assert.deepEqual(errors,[])
    console.log('Passed file sharing, opt-in video paste, expired gesture, cancellation and save + copy in '+engine.name())
  }finally{
    await page.close()
    server.close()
  }
}
