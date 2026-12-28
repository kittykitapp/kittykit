// Exercise native browser locks with a synthetic stream. Never contact Firebase.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {chromium,firefox,webkit} from 'playwright'

const origin='https://fixture.kittykit-app.pages.dev'
for(const engine of [chromium,firefox,webkit]){
  const browser=await engine.launch()
  try{
    const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'})
    const errors=[]
    let reads=0
    await context.route('**/*',route=>{
      const request=route.request()
      const url=new URL(request.url())
      if(url.origin===origin){
        return route.fulfill({path:resolve('dist',url.pathname==='/'?'index.html':'.'+url.pathname)})
      }
      if(url.hostname==='kittykit-225c0-default-rtdb.firebaseio.com' &&
        url.pathname==='/leaderboard/total.json' && request.method()==='GET'){
        reads++
        if(reads===1)return route.abort()
        return route.fulfill({json:43,headers:{'Access-Control-Allow-Origin':'*'}})
      }
      errors.push(url.hostname)
      return route.abort()
    })
    await context.addInitScript(()=>{
      Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
      Object.defineProperty(document,'hidden',{get:()=>!!window.testHidden})
      window.streams=[]
      window.EventSource=class extends EventTarget{
        constructor(url){super();this.url=url;window.streams.push(this)}
        close(){this.closed=true}
        put(data){this.dispatchEvent(new MessageEvent('put',{data:JSON.stringify({path:'/',data})}))}
      }
    })
    const open=async()=>{
      const page=await context.newPage()
      page.setDefaultTimeout(8000)
      page.on('pageerror',error=>errors.push(error.message))
      await page.goto(origin)
      return page
    }
    const check=(page,count)=>page.waitForSelector('#total[data-count="'+count+'"]')
    const leader=await open()
    await leader.waitForFunction(()=>window.streams.length===1)
    await leader.evaluate(()=>window.streams[0].dispatchEvent(new Event('error')))
    await leader.waitForFunction(()=>document.querySelector('#total').textContent==='Analytics')
    const peer=await open()
    await peer.waitForFunction(()=>document.querySelector('#total').textContent==='Analytics')
    assert.equal(reads,1)
    await leader.evaluate(()=>window.dispatchEvent(new Event('online')))
    await peer.waitForFunction(()=>window.streams.length===1)
    await peer.evaluate(()=>window.streams[0].put(41))
    await check(leader,41)
    await check(peer,41)
    assert.equal(await leader.evaluate(()=>window.streams.length),1)
    await peer.evaluate(()=>window.streams[0].put(42))
    await check(leader,42)
    await peer.evaluate(()=>{
      window.testHidden=true
      document.dispatchEvent(new Event('visibilitychange'))
    })
    assert(await peer.evaluate(()=>window.streams[0].closed))
    await leader.waitForFunction(()=>window.streams.length===2)
    await leader.evaluate(()=>window.streams[1].dispatchEvent(new Event('error')))
    await check(leader,43)
    assert.equal(reads,2)
    assert(await leader.evaluate(()=>window.streams[1].closed))
    await leader.evaluate(()=>window.dispatchEvent(new Event('online')))
    await leader.waitForFunction(()=>window.streams.length===3)
    await leader.evaluate(()=>window.streams[2].put(44))
    await check(leader,44)
    await leader.evaluate(()=>window.dispatchEvent(new Event('offline')))
    assert(await leader.evaluate(()=>window.streams[2].closed))
    assert.deepEqual(errors,[])
    console.log(engine.name(),'shared one visible counter stream, transferred ownership and recovered after an outage')
  }finally{await browser.close()}
}
