// Sample real decoded audio in each browser without accessing a microphone.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {chromium,firefox,webkit,devices} from 'playwright'
import sirv from 'sirv'

const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const origin=process.argv[2] || 'http://127.0.0.1:'+server.address().port

async function check(engine,options){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage({...options,serviceWorkers:'block',reducedMotion:'reduce'})
    page.setDefaultTimeout(process.env.CI ? 15000 : 5500)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
      Object.defineProperty(window,'EventSource',{value:undefined})
      window.notes=[]
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        const note={loop:this.loop,ended:false,heard:false}
        window.notes.push(note)
        const meter=this.context.createAnalyser()
        this.connect(meter)
        const samples=new Uint8Array(meter.fftSize)
        const probe=setInterval(()=>{
          meter.getByteTimeDomainData(samples)
          if(samples.some(x=>Math.abs(x-128)>2))note.heard=true
        },25)
        this.addEventListener('ended',()=>{
          note.ended=true
          clearInterval(probe)
        })
        start.apply(this,args)
        // Schedule the duplicate in the same browser turn, before the audio
        // can end or its safety timer can fire on a busy CI runner.
        if(window.duplicateTarget){
          const target=window.duplicateTarget
          window.duplicateTarget=null
          queueMicrotask(()=>{
            target.click()
            note.duplicateDuringPlayback=!note.ended
          })
        }
      }
    })
    await page.goto(origin)
    const cat=page.getByRole('button',{name:'Pet Kitty'})
    // The animated target never settles on some Linux WebKit runners.
    // Hit-test a real touch at its visible centre, including in the preview.
    const tap=async()=>{
      if(!options.hasTouch)return cat.click()
      await cat.waitFor({state:'visible'})
      await cat.evaluate(el=>el.scrollIntoView({block:'nearest',behavior:'instant'}))
      const point=await cat.evaluate(el=>{
        const r=el.getBoundingClientRect()
        const x=r.x+r.width/2, y=r.y+r.height/2
        return el.contains(document.elementFromPoint(x,y))?{x,y}:null
      })
      assert.ok(point,'Kitty must be visible and receive touches')
      await page.touchscreen.tap(point.x,point.y)
    }
    await page.waitForSelector('#menuButton')
    const count=()=>page.evaluate(()=>window.notes.length)
    assert.equal(await count(),0)
    await cat.evaluate(el=>{window.duplicateTarget=el})
    await tap()
    await page.waitForFunction(()=>window.notes[0]?.heard)
    assert.equal(await page.evaluate(()=>window.notes[0].loop),false)
    assert.equal(await page.evaluate(()=>window.notes[0].duplicateDuringPlayback),true)
    await page.waitForFunction(()=>window.notes[0].ended)
    assert.equal(await count(),1)
    // WebKitGTK emulating a touchscreen drops subsequent mouse-down events.
    // Use a separate pointer-equipped context for drag and long-press coverage.
    if (engine===webkit && options.hasTouch) {
      assert.deepEqual(errors,[])
      console.log(engine.name(),'passed touchscreen tap, playback and duplicate suppression')
      return
    }
    const {x,y,width,height}=await cat.boundingBox()
    const mid=x+width/2
    await page.mouse.move(mid,y+height/2)
    await page.mouse.down()
    await page.waitForFunction(()=>window.notes[1]?.loop && window.notes[1].heard)
    await page.mouse.up()
    await page.waitForFunction(()=>window.notes[1].ended)
    assert.equal(await count(),2)
    await page.mouse.down()
    await page.mouse.move(mid+24,y+height/2)
    await page.waitForFunction(()=>window.notes[2]?.loop && window.notes[2].heard)
    await page.mouse.up()
    await page.click('#menuButton')
    const toggle=page.getByRole('switch',{name:'Kitty sounds'})
    assert.equal(await toggle.getAttribute('aria-checked'),'true')
    await toggle.click()
    await page.waitForFunction(()=>window.notes[2].ended)
    assert.equal(await toggle.getAttribute('aria-checked'),'false')
    await page.reload()
    await page.waitForSelector('#menuButton')
    await tap()
    await page.waitForSelector('.reaction:not(:empty)')
    await page.click('#menuButton')
    assert.equal(await toggle.getAttribute('aria-checked'),'false')
    assert.equal(await count(),0)
    await toggle.click()
    if(options.hasTouch)await page.click('#menuClose')
    else await page.keyboard.press('Escape')
    await cat.press('Enter')
    await page.waitForFunction(()=>window.notes[0]?.heard)
    await page.setInputFiles('#picker','src/sounds/Kitty-Purr.mp3')
    // This short fixture can finish while WebKit waits for the animated
    // pet target. Keep it playing until we deliberately pause the player.
    const audio=page.locator('#media audio')
    await audio.evaluate(el=>{el.loop=true})
    await page.click('.playback')
    await page.waitForFunction(()=>document.querySelector('#media audio').currentTime>0 && window.notes[0].ended)
    await tap()
    assert.equal(await audio.evaluate(el=>el.paused),false)
    assert.equal(await count(),1)
    await page.getByRole('button',{name:'Pause',exact:true}).click()
    await page.waitForFunction(()=>document.querySelector('#media audio').paused)
    await tap()
    await page.waitForFunction(()=>window.notes[1]?.heard)
    assert.deepEqual(errors,[])
    console.log(engine.name(),'passed tap, hold, stroke, mute, keyboard and media playback')
  }catch(error){
    console.error(engine.name(),options.hasTouch?'touch':'pointer',error)
    throw error
  }finally{await browser.close()}
}
try{
  // Avoid starving WebKit's audio decoder on a shared runner.
  await check(chromium,devices['Pixel 7'])
  await check(webkit,devices['iPhone 13'])
  await check(webkit,{viewport:{width:1280,height:840}})
  await check(firefox,{viewport:{width:1280,height:840}})
}finally{server.close()}
