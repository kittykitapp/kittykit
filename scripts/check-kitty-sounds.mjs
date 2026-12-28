// Sample real decoded audio in each browser without accessing a microphone.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {chromium,firefox,webkit,devices} from 'playwright'
import sirv from 'sirv'

const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const origin=process.argv[2] || 'http://127.0.0.1:'+server.address().port

async function check(engine,options){
  // A virtual display gives WebKitGTK a focused, visible window and a
  // normal audio session, just as on the phone or desktop under test.
  const browser=await engine.launch({headless:process.env.KITTY_TEST_DISPLAY!=='1'})
  let page
  try{
    page=await browser.newPage({...options,serviceWorkers:'block',reducedMotion:'reduce'})
    page.setDefaultTimeout(process.env.CI ? 15000 : 5500)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
      Object.defineProperty(window,'EventSource',{value:undefined})
      window.notes=[]
      window.soundEvents=[]
      for(const type of ['pointerdown','pointerup','click','blur','visibilitychange']){
        addEventListener(type,event=>window.soundEvents.push([
          type,event.target?.className?.toString(),document.visibilityState
        ]),true)
      }
      const decode=AudioContext.prototype.decodeAudioData
      AudioContext.prototype.decodeAudioData=function(...args){
        const began=performance.now()
        const result=decode.apply(this,args)
        result.then(()=>window.soundEvents.push(['decoded',Math.round(performance.now()-began)]),
          err=>window.soundEvents.push(['failed',err.name]))
        return result
      }
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        const note={loop:this.loop,ended:false,heard:false}
        window.notes.push(note)
        // Check decoded samples and the real Web Audio playhead. Polling
        // AnalyserNode for a very short meow can miss the whole sound when
        // CI suspends the renderer between two timer callbacks.
        const buffer=this.buffer
        const sample=buffer.getChannelData(0).findIndex(value=>Math.abs(value)>.02)
        const began=this.context.currentTime
        const audibleAt=began+(sample+1)/buffer.sampleRate/this.playbackRate.value
        const samplePlayback=()=>{
          note.played=this.context.currentTime-began
          note.state=this.context.state
          if(sample>=0 && this.context.currentTime>=audibleAt)note.heard=true
        }
        const probe=setInterval(samplePlayback,25)
        this.addEventListener('ended',()=>{
          samplePlayback()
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
    await page.bringToFront()
    await page.waitForFunction(()=>!document.hidden && !!document.querySelector('.perch')?.onclick)
    const cat=page.getByRole('button',{name:'Pet Kitty'})
    // The animated target never settles on some Linux WebKit runners.
    // Hit-test a real touch at its visible centre, including in the preview.
    const tap=async()=>{
      await cat.waitFor({state:'visible'})
      await cat.evaluate(el=>el.scrollIntoView({block:'nearest',behavior:'instant'}))
      const point=await cat.evaluate(el=>{
        const r=el.getBoundingClientRect()
        const x=r.x+r.width/2, y=r.y+r.height/2
        return el.contains(document.elementFromPoint(x,y))?{x,y}:null
      })
      assert.ok(point,'Kitty must be visible and receive touches')
      if(options.hasTouch)await page.touchscreen.tap(point.x,point.y)
      else await page.mouse.click(point.x,point.y)
    }
    await page.waitForSelector('#menuButton')
    // Kitty deliberately discards a tap if decoding takes longer than 1.2 s.
    // On a cold WebKitGTK decoder, verify the tap reached Kitty, then use a
    // fresh gesture with the now-decoded clip. Still require real playback.
    const firstSound=async gesture=>{
      await gesture()
      await page.waitForFunction(()=>window.notes.length || window.soundEvents.some(
        ([type,ms])=>type==='decoded' && ms>=1200))
      if(!await page.evaluate(()=>window.notes.length)){
        assert.ok(await page.evaluate(()=>window.soundEvents.some(
          ([type,target])=>type==='click' && target?.includes('perch'))))
        console.log(engine.name(),'discarded a slow first decode, testing the cached clip')
        await gesture()
      }
      await page.waitForFunction(()=>window.notes[0]?.heard)
    }
    const count=()=>page.evaluate(()=>window.notes.length)
    assert.equal(await count(),0)
    await cat.evaluate(el=>{window.duplicateTarget=el})
    await firstSound(tap)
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
    await firstSound(()=>cat.press('Enter'))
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
    console.error(engine.name(),options.hasTouch?'touch':'pointer',
      await page?.evaluate(()=>({events:window.soundEvents,notes:window.notes,reaction:document.querySelector('.reaction')?.textContent})).catch(()=>null))
    throw error
  }finally{await browser.close()}
}
// Linux browser processes sometimes stall while connecting to the CI audio
// sink. Retry a timeout once in a fresh process. Assertions always fail fast.
async function verify(engine,options){
  try{await check(engine,options)}
  catch(error){
    if(!process.env.CI || error.name!=='TimeoutError')throw error
    console.warn(engine.name(),'timed out on the CI audio device. Retrying the entire scenario.',error.message)
    await check(engine,options)
  }
}
try{
  // Avoid starving WebKit's audio decoder on a shared runner.
  await verify(chromium,devices['Pixel 7'])
  await verify(webkit,devices['iPhone 13'])
  await verify(webkit,{viewport:{width:1280,height:840}})
  await verify(firefox,{viewport:{width:1280,height:840}})
}finally{server.close()}
