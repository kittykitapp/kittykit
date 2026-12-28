// Browser-level handoff tests. No Apple ID, installation or external requests.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {chromium,devices} from 'playwright'
import sirv from 'sirv'
import sharp from 'sharp'
import jsQR from 'jsqr'
import {prefixPage} from '../mcp/dist/prefix.js'
import {prepareLink} from '../mcp/dist/handoff.js'

const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const local='http://127.0.0.1:'+server.address().port
const preview='https://fixture.kittykit-direct-trial.pages.dev'
const browser=await chromium.launch()
const photo=await readFile('public/art/icon-192.png')
const target='https://assets.example.org/Shot(2).png?token=a%2Bb&sig=c+d!'
const publicPhoto='https://assets.example.org/Shot(2).png?part=1&color=a%2Bb+c#crop'
const errors=[]
async function open(options={},settings={},address=local){
  const p=await browser.newPage({reducedMotion:'reduce',...options})
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(({platform,touches,standalone,install})=>{
    Object.defineProperty(window,'EventSource',{value:undefined})
    Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
    Object.defineProperty(navigator,'standalone',{value:!!standalone})
    Object.defineProperty(navigator,'userAgentData',{value:undefined})
    if(platform)Object.defineProperty(navigator,'platform',{value:platform})
    if(touches)Object.defineProperty(navigator,'maxTouchPoints',{value:touches})
    Object.defineProperty(navigator,'install',{value:install?async()=>{
      window.installCalled=true
      if(install==='fail')throw new TypeError()
    }:undefined})
  },settings)
  await p.route('https://**/*',async route=>{
    const u=new URL(route.request().url())
    if(u.hostname==='kittykit-225c0-default-rtdb.firebaseio.com'){
      assert.equal(route.request().method(),'GET')
      assert.equal(u.pathname,'/leaderboard/total.json')
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:3})
    }
    if(u.origin===preview){
      if(u.pathname.startsWith('/https:')){
        const doc=prefixPage('GET')
        return route.fulfill({body:await doc.text(),headers:Object.fromEntries(doc.headers)})
      }
      if(u.pathname.startsWith('/shortcuts/')){
        assert.equal(u.pathname,'/shortcuts/merged.kittykit-direct-trial.pages.dev/Send-to-KittyKit.shortcut')
        return route.fulfill({contentType:'application/octet-stream',body:'fixture'})
      }
      return route.fulfill({response:await route.fetch({url:local+u.pathname})})
    }
    if(u.href===publicPhoto.split('#')[0] || u.href===target || u.href==='https://assets.example.org/Shot(2).png')return route.fulfill({
      contentType:'image/png',body:photo,headers:{'Access-Control-Allow-Origin':'*'},
    })
    errors.push('Unexpected request to '+u.hostname)
    return route.abort()
  })
  await p.goto(address)
  await p.waitForSelector('.videoMode')
  assert.equal(await p.locator('footer .privacy-note').count(),0)
  return p
}

try{
  const shareCaption='Let Kitty fetch it 🐾'
  const invite={title:'KittyKit',text:shareCaption,url:'https://kittykit.app/'}
  const sticker=await readFile('public/art/kittykit.gif')
  const native=await open(devices['Pixel 7'],{},local+'/?utm_source=ignored')
  await native.evaluate(()=>{
    Object.defineProperty(navigator,'canShare',{value:({files})=>files?.[0]?.type==='image/gif'})
    Object.defineProperty(navigator,'share',{value:async data=>window.shared=data})
  })
  // A cold GIF used to downgrade to a link after 350 ms, losing the preview.
  await native.route('**/art/kittykit.gif',async route=>{
    await new Promise(resolve=>setTimeout(resolve,650))
    await route.fulfill({body:sticker,contentType:'image/gif'})
  })
  await native.fill('#entry form input','private draft')
  await native.click('#menuButton')
  await native.click('#share')
  await native.waitForFunction(()=>window.shared)
  assert.deepEqual(await native.evaluate(async()=>{
    const {files:[file],...data}=window.shared
    return [data,file.name,file.type,file.size,await file.slice(0,6).text()]
  }),[{text:shareCaption+'\n'+invite.url},'KittyKit.gif','image/gif',sticker.length,'GIF89a'])
  await native.evaluate(()=>{window.shared=null})
  await native.click('#menuButton')
  await native.click('#share')
  assert.deepEqual(await native.evaluate(()=>[window.shared.files[0].size,window.shared.text]),[sticker.length,shareCaption+'\n'+invite.url])
  await native.close()
  // Hold the native promise open and inspect only KittyKit's part of the UI.
  for(const device of ['iPhone 13','Pixel 7']){
    const phone=await open({...devices[device],reducedMotion:'no-preference'})
    await phone.evaluate(()=>{
      Object.defineProperty(navigator,'canShare',{value:({files})=>files?.[0]?.type==='image/gif'})
      Object.defineProperty(navigator,'share',{value:data=>new Promise((resolve,reject)=>{
        window.shared=data
        window.cancelShare=()=>reject(new DOMException('Closed','AbortError'))
      })})
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{window.copied=true}}})
    })
    await phone.click('#menuButton')
    await phone.click('#share')
    await phone.waitForFunction(()=>window.shared)
    assert.deepEqual(await phone.evaluate(()=>[window.shared.files[0].size,window.shared.text]),
      [sticker.length,shareCaption+'\n'+invite.url])
    if(device==='iPhone 13'){
      await phone.locator('#share.sharingArt img').evaluate(img=>img.decode())
      const rect=await phone.locator('#share img').boundingBox()
      assert(rect.width>=60 && Math.abs(rect.width-rect.height)<1 && rect.y+rect.height<270)
      assert.equal(await phone.innerText('#share small'),'kittykit.app')
      assert.equal(await phone.locator('dialog[open]').count(),1)
    }else{
      assert.equal(await phone.innerText('#share'),'Share KittyKit')
      assert.equal(await phone.locator('#share.sharingArt').count(),0)
    }
    await phone.evaluate(()=>window.cancelShare())
    await phone.waitForSelector('#siteMenu',{state:'hidden'})
    await phone.click('#menuButton')
    assert.equal(await phone.innerText('#share'),'Share KittyKit')
    assert.equal(await phone.evaluate(()=>window.copied),undefined)
    await phone.close()
  }
  console.log('Passed iPhone attachment preview, Android parity and canceled share cleanup.')
  const sharing=await open({}, {}, local+'/?utm_source=ignored')
  await sharing.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:undefined})
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
  })
  await sharing.reload()
  await sharing.setViewportSize({width:320,height:640})
  await sharing.click('#menuButton')
  assert.equal(await sharing.innerText('#share'),'Share KittyKit')
  assert((await sharing.locator('#share span').boundingBox()).width>40)
  await sharing.click('#share')
  await sharing.waitForFunction(()=>document.querySelector('#share span').textContent==='Copied!')
  assert.equal(await sharing.evaluate(()=>window.copied),shareCaption+'\n'+invite.url)
  assert.equal(await sharing.locator('dialog[open]:not(#siteMenu)').count(),0)
  await sharing.waitForFunction(()=>document.querySelector('#share span').textContent==='Share KittyKit')
  await sharing.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new DOMException('Denied','NotAllowedError')}})
  await sharing.click('#share')
  await sharing.waitForSelector('#share.manual')
  assert.equal(await sharing.evaluate(()=>getSelection().toString()),invite.url)
  assert.equal(await sharing.locator('dialog[open]:not(#siteMenu)').count(),0)
  await sharing.close()
  const cancelled=await open()
  await cancelled.addInitScript(()=>{
    Object.defineProperty(navigator,'canShare',{value:()=>false})
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{window.copied=true}}})
    Object.defineProperty(navigator,'share',{value:async data=>{
      window.shared=data
      throw new DOMException('Closed','AbortError')
    }})
  })
  await cancelled.reload()
  await cancelled.click('#menuButton')
  assert.equal(await cancelled.innerText('#share'),'Share KittyKit')
  await cancelled.click('#share')
  await cancelled.waitForFunction(()=>window.shared)
  assert.deepEqual(await cancelled.evaluate(()=>window.shared),invite)
  assert.equal(await cancelled.evaluate(()=>window.copied),undefined)
  assert.equal(await cancelled.locator('dialog[open]').count(),0)
  await cancelled.close()
  console.log('Passed native GIF invitation, clean link, cancellation, direct copy and clipboard denial.')

  const ios=await open(devices['iPhone 13'],{},preview)
  assert.equal(await ios.innerText('#install'),'Set Up on iPhone')
  await ios.click('#install')
  await ios.waitForSelector('#signedShortcut a[href]')
  assert.equal(await ios.locator('#shortcut details').count(),0)
  assert.equal(await ios.innerText('#setupMessage'),'Add KittyKit to your Share menu.')
  const [shortcut]=await Promise.all([ios.waitForEvent('download'),ios.click('#signedShortcut a')])
  assert.equal(shortcut.suggestedFilename(),'Send to KittyKit.shortcut')
  const steps=await ios.locator('#shortcut #setupMessage ol li').allTextContents()
  assert.equal(steps.length,3)
  assert.match(steps[0],/Downloads.*Send to KittyKit/)
  assert.match(steps[1],/Add Shortcut/)
  assert.match(steps[2],/Share.*Send to KittyKit/)
  await ios.click('#finishSetup')
  const plain=target.split('?')[0]
  // Use the actual MCP handoff with the shipping receiver and a fixture image.
  const handoff=new URL(prepareLink(plain).link)
  await ios.goto(preview+handoff.pathname+handoff.hash)
  await ios.waitForSelector('#download[href]')
  assert.equal(await ios.inputValue('#entry form input'),plain)
  assert.equal(ios.url(),preview+'/#/download')
  await ios.click('#done')
  await ios.waitForURL(preview+'/')
  console.log('Passed MCP link through /send to the file preview.')
  for (const path of [publicPhoto, publicPhoto.replace('https://','https:/')]){
    await ios.goto(preview+'/'+path)
    await ios.waitForSelector('#download[href]')
    assert.equal(await ios.inputValue('#entry form input'),publicPhoto)
    assert.equal(ios.url(),preview+'/#/download')
    await ios.click('#done')
    await ios.waitForURL(preview+'/')
  }
  const converted=prepareLink(plain,'webp')
  await ios.goto(preview+'/send'+new URL(converted.link).hash)
  await ios.waitForSelector('#download[download$=".webp"][href]')
  assert.equal(await ios.inputValue('#entry form input'),plain)
  assert.equal(ios.url(),preview+'/#/download')
  await ios.click('#done')
  await ios.waitForURL(preview+'/')
  console.log('Passed address-bar link, collapsed slash, raw parameters and MCP WebP selection.')
  const caption='📌 Go to https://example.org or watch this\n「'+plain+'」。 Amazing!'
  for(const [hash,expected] of [
    ['#share64='+Buffer.from(target+'\n\n'+plain).toString('base64'),target],
    ['#share64='+Buffer.from(caption).toString('base64'),plain],
    ['#url='+encodeURIComponent(target),target],
    ['#url='+target,target],
    ['#text='+encodeURIComponent('Look at ('+target+').'),target],
    ['#url='+encodeURIComponent(encodeURIComponent('Look '+plain)),plain],
    ['#url='+encodeURIComponent(caption),plain],
    ['#text='+encodeURIComponent('See https://example.org and ('+plain+').'),plain],
    ['#title='+encodeURIComponent('See ['+plain+']('+plain+')'),plain],
    ['#url='+encodeURIComponent('https://example.org')+'&text='+encodeURIComponent(caption),plain],
  ]){
    await ios.goto(preview+'/?setup=ios'+hash)
    await ios.waitForSelector('#download[href]')
    assert.equal(ios.url(),preview+'/#/download')
    assert.equal(await ios.inputValue('#entry form input'),expected)
    assert.equal(await ios.locator('dialog[open]').count(),0)
    await ios.click('#done')
    await ios.waitForURL(preview+'/')
  }
  await ios.goto(preview+'/#text='+encodeURIComponent('Nothing here except a caption 😺'))
  await ios.waitForSelector('#feedback.error')
  assert.equal(await ios.inputValue('#entry form input'),'')
  assert.equal(ios.url(),preview+'/')
  const ipad=await open(devices['Desktop Safari'],{platform:'MacIntel',touches:5,standalone:true},local+'/?setup=auto')
  await ipad.waitForSelector('#shortcut[open]')
  assert.equal(await ipad.innerText('#install'),'Set Up on iPad')
  assert.match(await ipad.innerText('#setupMessage'),/Paste a link/)
  assert(await ipad.isHidden('#signedShortcut'))
  await ipad.close()
  await ios.close()
  console.log('Passed iOS shortcut download, unsigned iPad fallback, raw and encoded signed links, and mixed captions.')

  const android=await open(devices['Pixel 7'])
  assert.equal(await android.innerText('#install'),'Install on Android')
  // Keep both gesture and three-button areas free of controls.
  const inspector=await android.context().newCDPSession(android)
  for(const bottom of [24,48,0]){
    await inspector.send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom,top:0,left:0,right:0}})
    const gap=await android.evaluate(()=>innerHeight-document.querySelector('footer .signature a').getBoundingClientRect().bottom)
    assert(gap>=bottom,'Navigation overlaps the footer')
  }
  await inspector.detach()
  assert(await android.evaluate(()=>document.querySelector('.fur').naturalWidth>0 && !document.querySelector('#kitten')))
  assert((await readFile('dist/art/peek.webp')).length<128*1024,'Keep the first cat image lightweight')
  await android.click('#install')
  assert.match(await android.innerText('#shortcut'),/Chrome.*Install/)
  await android.click('#finishSetup')
  await android.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await android.reload()
  await android.waitForFunction(()=>!!navigator.serviceWorker.controller)
  const fields=[{text:caption}, {url:'https://example.org',text:caption}, {text:'See this (https://assets.example.org/Shot(2).png).'}, {url:target,text:'https://example.org'}, {title:encodeURIComponent('Look https://assets.example.org/Shot(2).png')}]
  for(const share of fields){
    const id=await android.evaluate(async share=>{
      const data=new FormData()
      for(const [k,v] of Object.entries(share))data.append(k,v)
      await fetch('/receive',{method:'POST',body:data,redirect:'manual'})
      const saved=await (await caches.open('kittykat-inbox')).keys()
      return saved[0].url.split('/').pop()
    },share)
    await android.goto(local+'/?share='+id)
    await android.waitForSelector('#download[href]')
    assert.equal(android.url(),local+'/#/download')
    assert.equal(await android.inputValue('#entry form input'),share.url===target?target:plain)
    assert.equal(await android.evaluate(async()=>(await (await caches.open('kittykat-inbox')).keys()).length),0)
    await android.click('#done')
    await android.waitForURL(local+'/')
  }
  await android.evaluate(()=>{
    const event=new Event('beforeinstallprompt',{cancelable:true})
    event.prompt=()=>{}
    event.userChoice=Promise.resolve({outcome:'dismissed'})
    window.dispatchEvent(event)
  })
  await android.click('#install')
  await android.waitForSelector('#shortcut[open]')
  assert.match(await android.innerText('#setupMessage'),/Allow a scan/)
  await android.click('#finishSetup')
  await android.evaluate(()=>{
    const event=new Event('beforeinstallprompt',{cancelable:true})
    event.prompt=()=>{window.didPrompt=true}
    event.userChoice=Promise.resolve({outcome:'accepted'})
    window.dispatchEvent(event)
  })
  await android.click('#install')
  await android.waitForSelector('#shortcut[open]')
  assert(await android.evaluate(()=>window.didPrompt))
  assert.match(await android.innerText('#setupMessage'),/Share and choose KittyKit/)
  assert.equal(await android.isHidden('#install'),true)
  await android.close()
  console.log('Passed Android setup, native prompt, share target, automatic preview and one-time inbox cleanup.')

  for(const platform of ['MacIntel','Win32','Linux x86_64']){
    const p=await open(devices['Desktop Firefox'],{platform},local+'/?utm_source=private')
    assert.equal(await p.innerText('#install'),'Set Up on Phone')
    assert.equal(await p.locator('#install').evaluate(button=>button.draggable),false)
    await p.fill('#entry form input','private draft')
    for(const width of [320,390,768,910,1280]){
      await p.setViewportSize({width,height:800})
      const centered=await p.evaluate(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect()
        const {x,width,bottom,top,right}=rect('total')
        return Math.abs(x+width/2-innerWidth/2)<1 && rect('install').right<=innerWidth &&
          (top>=rect('share').bottom || (right<rect('share').left && x>rect('home').right)) && bottom<innerHeight
      })
      assert(centered,'Counter alignment at '+width)
    }
    await p.click('#install')
    assert(await p.isHidden('#bookmarkHelp'))
    assert(await p.isHidden('#nativeInstall'))
    assert.equal(await p.getAttribute('#phoneCode a','href'),'https://kittykit.app/setup')
    const image=p.locator('#phoneCode img')
    await image.evaluate(img=>img.decode())
    const {data,info}=await sharp(await image.screenshot()).ensureAlpha().raw().toBuffer({resolveWithObject:true})
    const decoded=jsQR(new Uint8ClampedArray(data),info.width,info.height)
    assert.equal(decoded?.data,'https://kittykit.app/setup#qr')
    await p.keyboard.press('Escape')
    assert.equal(await p.inputValue('#entry form input'),'private draft')
    await p.close()
  }
  const desktop=await open()
  for(const method of ['manual','paste','insertFromPaste','uri-list']){
    await desktop.locator('#entry form input').evaluate((input,{method,caption,plain})=>{
      if(method==='manual'){
        input.value='Here is a link ('+plain+'). Enjoy!'
        input.form.requestSubmit()
      }else if(method==='insertFromPaste'){
        input.value=caption
        input.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste',data:caption}))
      }else{
        const clipboardData=new DataTransfer()
        if(method==='uri-list')clipboardData.setData('text/uri-list','# https://example.org\r\n'+plain)
        else clipboardData.setData('text/plain',caption)
        input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,cancelable:true}))
      }
    },{method,caption,plain})
    await desktop.waitForSelector('#download[href]')
    assert.equal(await desktop.inputValue('#entry form input'),plain)
    await desktop.click('#done')
    await desktop.waitForURL(local+'/')
    assert.equal(await desktop.inputValue('#entry form input'),'')
  }
  await desktop.close()
  console.log('Passed desktop captions, keyboard paste, URI lists and input cleanup.')
  const safari=await open(devices['Desktop Safari'],{platform:'MacIntel',install:'available'})
  await safari.click('#install')
  assert(await safari.isVisible('#phoneCode img'))
  assert.equal(await safari.evaluate(()=>window.installCalled),undefined)
  await safari.close()
  const scan=await open(devices['iPhone 13'],{},preview+'/setup#qr')
  assert(await scan.isHidden('#install'))
  assert(await scan.isHidden('#phoneCode'))
  assert.equal(await scan.locator('dialog[open]').count(),0)
  assert.doesNotMatch(await scan.innerText('#setupSlot'),/Android/)
  const [fromScan]=await Promise.all([scan.waitForEvent('download'),scan.click('#setupSlot #signedShortcut a')])
  assert.equal(fromScan.suggestedFilename(),'Send to KittyKit.shortcut')
  assert.deepEqual(await scan.locator('#setupSlot ol li').allTextContents(),steps)
  await scan.click('.storyHead .brand')
  await scan.click('#install')
  await scan.waitForSelector('#shortcut #signedShortcut a[href]')
  assert.equal(await scan.locator('#setupMessage li').count(),0)
  await scan.close()

  const robot=await open(devices['Pixel 7'],{},local+'/setup#qr')
  assert.match(await robot.innerText('#setupSlot'),/Chrome.*Home screen.*Install/)
  assert(await robot.isHidden('#phoneCode'))
  assert(await robot.isHidden('#signedShortcut'))
  await robot.evaluate(()=>{
    const event=new Event('beforeinstallprompt',{cancelable:true})
    event.prompt=()=>{window.didPrompt=true}
    event.userChoice=Promise.resolve({outcome:'accepted'})
    window.dispatchEvent(event)
  })
  assert.equal(await robot.evaluate(()=>window.didPrompt),undefined)
  await robot.click('#setupSlot #nativeInstall')
  assert(await robot.evaluate(()=>window.didPrompt))
  assert.match(await robot.innerText('#setupSlot'),/Share and choose KittyKit/)
  assert(await robot.isHidden('#nativeInstall'))
  await robot.close()
  for(const install of ['available','fail']){
    const api=await open(devices['Pixel 7'],{install},local+'/setup#qr')
    await api.click('#nativeInstall')
    assert(await api.evaluate(()=>window.installCalled))
    assert.match(await api.innerText('#setupSlot'),install==='fail'?/Chrome.*Install/:/Share and choose KittyKit/)
    await api.close()
  }
  console.log('Decoded the desktop QR across Mac, Windows and Linux. Passed iPhone, delayed Android prompt and install API checks.')
  const pinned=await open(devices['Pixel 7'],{standalone:true})
  assert(await pinned.isHidden('#install'))
  const cdp=await pinned.context().newCDPSession(pinned)
  for(const bottom of [24,48,0]){
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom,bottomMax:bottom}})
    await pinned.waitForFunction(inset=>{
      const footer=document.querySelector('.study>footer')
      return Math.abs(innerHeight-footer.getBoundingClientRect().bottom-inset)<1 &&
        parseFloat(getComputedStyle(footer,'::after').bottom)===-inset
    },bottom)
  }
  await pinned.getByRole('link',{name:'two humans'}).click()
  await pinned.evaluate(()=>scrollTo(0,200))
  assert(await pinned.locator('.storyWrap footer').evaluate(e=>Math.abs(e.getBoundingClientRect().bottom-innerHeight)<1))
  assert.deepEqual(errors,[])
  console.log('Passed installed launch and safe-area checks.')
}finally{
  await browser.close()
  server.close()
}
