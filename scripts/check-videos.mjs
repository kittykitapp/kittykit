import {checkFallbacks} from './check-fallbacks.mjs'
import {checkCobalt} from './check-cobalt.mjs'
// The shipping build, with fixture publishers and a recording-only Firebase SDK.
import {checkSharing} from './check-sharing.mjs'
import {checkPreviews} from './check-previews.mjs'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import createCore from '@ffmpeg/core'
import {chromium,firefox,webkit} from 'playwright'
import {prepareLink} from '../mcp/dist/handoff.js'

async function movie(){
  const before=globalThis.self
  globalThis.self={location:{href:import.meta.url}}
  try{
    const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
    const core=await createCore({wasmBinary})
    core.exec('-v','error','-f','lavfi','-i','color=purple:s=180x320:r=12',
      '-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-t','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','movie.mp4')
    assert.equal(core.ret,0)
    return Buffer.from(core.FS.readFile('movie.mp4'))
  }finally{globalThis.self=before}
}
const mp4=await movie()
const origin='https://fixture.kittykit-direct-trial.pages.dev'
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'content-type'}
const browser=await chromium.launch()
async function fixture(browser,locale,privacy=false){
  const page=await browser.newPage({locale,viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  const calls=[],errors=[],counts={activity:[],domains:{},sources:{},files:{},traffic:{}}
  const writes=[]
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(privacy=>{
    Object.defineProperty(window,'EventSource',{value:undefined})
    Object.defineProperty(navigator,'globalPrivacyControl',{value:privacy==='gpc'})
    Object.defineProperty(navigator,'doNotTrack',{value:privacy==='dnt'?'1':null})
    // Exercise the manual dialog here. check-shortcuts covers native install.
    Object.defineProperty(navigator,'install',{value:undefined})
    Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false})
    Object.defineProperty(navigator,'share',{value:async data=>{
      if(window.cancelNext){window.cancelNext=false;throw new DOMException('Canceled','AbortError')}
      window.shared=data
    }})
  },privacy)
  await page.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url()),path=u.pathname
    if(u.protocol==='blob:'||u.protocol==='data:')return route.continue()
    if(u.origin===origin){
      assert.notEqual(path,'/cdn-cgi/trace')
      if(path.startsWith('/api/'))throw Error('Unexpected app service')
      const file=resolve('dist','.'+(path==='/'?'/index.html':['/about','/privacy','/terms','/analytics','/setup','/help','/send'].includes(path)?path+'.html':path))
      assert(file.startsWith(resolve('dist')+'/'))
      return route.fulfill({path:file})
    }
    if(u.hostname==='kittykit-225c0-default-rtdb.firebaseio.com'){
      const methods={...headers,'Access-Control-Allow-Methods':'GET,PUT,PATCH,OPTIONS'}
      if(r.method()==='OPTIONS')return route.fulfill({status:204,headers:methods})
      if(path==='/leaderboard/total.json'){
        assert.equal(r.method(),'GET')
        return route.fulfill({headers:methods,json:Object.values(counts.domains).reduce((a,b)=>a+b,0)})
      }
      if(path.startsWith('/leaderboard/traffic/')){
        if(r.method()==='PATCH'){
          assert.equal(path,'/leaderboard/traffic/views.json')
          assert(!r.headers().referer && !r.headers().cookie)
          const keys=Object.keys(r.postDataJSON())
          assert.deepEqual(keys.map(k=>k.split('/')[0]).sort(),['days','hours'])
          for(const key of keys){
            assert.match(key,/^(days|hours)\/t\d{13}$/)
            counts.traffic['views/'+key]=(counts.traffic['views/'+key]||0)+1
          }
          return route.fulfill({headers:methods,status:204})
        }
        assert.equal(u.searchParams.get('orderBy'),'"$key"')
        const base=path.slice('/leaderboard/traffic/'.length,-5)+'/'
        const data=Object.entries(counts.traffic).filter(([key])=>key.startsWith(base))
        return route.fulfill({headers:methods,json:Object.fromEntries(data.map(([k,v])=>[k.slice(base.length),v]))})
      }
      if(r.method()==='PATCH'){
        assert.equal(path,'/leaderboard.json')
        assert(!r.headers().referer && !r.headers().cookie)
        const body=r.postDataJSON()
        const key=Object.keys(body).find(k=>k.startsWith('domains/')).slice(8)
        const plusOne={'.sv':{increment:1}}
        const source=Object.keys(body).find(k=>k.startsWith('sources/')).slice(8)
        const buckets=Object.keys(body).filter(k=>k.startsWith('traffic/links/'))
        assert.deepEqual(buckets.map(k=>k.split('/')[2]).sort(),['days','hours'])
        const activity=Object.keys(body).find(k=>k.startsWith('activity/links/'))
        counts.activity.push(activity)
        assert.match(activity,/^activity\/links\/[a-z_]+\/[a-z0-9]+$/)
        assert.deepEqual(body,{[activity]:plusOne,total:plusOne,['domains/'+key]:plusOne,['sources/'+source]:plusOne,
          [buckets[0]]:plusOne,[buckets[1]]:plusOne})
        counts.sources[source]=(counts.sources[source]||0)+1
        for(const k of buckets)counts.traffic[k.slice(8)]=(counts.traffic[k.slice(8)]||0)+1
        counts.domains[key]=(counts.domains[key]||0)+1
        writes.push(['domains',key])
        return route.fulfill({headers:methods,status:204})
      }
      if(r.method()==='PUT' && path.startsWith('/leaderboard/activity/')){
        counts.activity.push(path.slice('/leaderboard/'.length,-5))
        assert.match(path,/^\/leaderboard\/activity\/(downloads|shares)\/[a-z_]+\/[a-z0-9]+\.json$/)
        assert.deepEqual(r.postDataJSON(),{'.sv':{increment:1}})
        return route.fulfill({headers:methods,status:204})
      }
      const [,board,key]=path.match(/^\/leaderboard\/(domains|sources|files)(?:\/([a-z0-9_-]+))?\.json$/)
      if(r.method()==='PUT'){
        assert(!r.headers().referer && !r.headers().cookie)
        assert.deepEqual(JSON.parse(r.postData()),{'.sv':{increment:1}})
        counts[board][key]=(counts[board][key]||0)+1
        writes.push([board,key])
        return route.fulfill({headers:methods,status:204})
      }
      assert(['domains','sources'].includes(board))
      if(key){
        assert.equal(board,'domains')
        return route.fulfill({headers:methods,json:counts.domains[key]??null})
      }
      const limit=board==='domains'?56:50
      assert.equal(u.searchParams.get('limitToLast'),String(limit))
      return route.fulfill({headers:methods,json:Object.fromEntries(Object.entries(counts[board]).sort((a,b)=>b[1]-a[1]).slice(0,limit))})
    }
    calls.push(u.hostname+path)
    if(r.method()==='OPTIONS')return route.fulfill({status:204,headers})
    if(u.hostname==='www.gstatic.com' && path.startsWith('/firebasejs/13.5.1/')){
      return route.fulfill({headers,contentType:'application/javascript',body:path.endsWith('firebase-app.js')?
        'export function initializeApp(config){return config}':
        'export const isSupported=async()=>true; export function initializeAnalytics(app,{config}){window.setup={id:app.measurementId,config};window.events=[];return app} export function logEvent(app,name,fields){window.events.push([name,fields])}'})
    }
    if(u.hostname==='i.ytimg.com'){
      assert.equal(path,'/vi/Abc12345678/mqdefault.jpg')
      assert(!u.search && !r.headers().referer && !r.headers().cookie)
      return route.fulfill({headers,status:404})
    }
    if(u.hostname==='crrvvh33-hteeg.hf.space'){
      if(path==='/s')return route.fulfill({headers,contentType:'text/html',body:'Not a video'})
      return route.fulfill({headers,json:{ok:true,type:'video',links:[{kind:'video',url:u.origin+'/s?t=example&sig=privateSig'}]}})
    }
    if(u.hostname==='save.brianrianrehan.com'){
      assert.equal(r.postDataJSON().url,'https://www.youtube.com/watch?v=Abc12345678')
      if(path==='/api/v1/info'){
        await new Promise(resolve=>setTimeout(resolve,140))
        return route.fulfill({headers,json:{success:true,data:{id:'Abc12345678',formats:[{ext:'mp4',hasVideo:true,hasAudio:true}]}}})
      }
      if(path==='/api/v1/download')return route.fulfill({headers,contentType:'video/mp4',body:mp4})
    }
    if(u.hostname==='api.dailymotion.com')return route.fulfill({headers,json:{private:true,id:'x12345'}})
    if(u.hostname==='video.example.com')return route.fulfill({headers,contentType:'video/mp4',body:mp4})
    errors.push('Unexpected '+u.hostname)
    return route.abort()
  })
  return {page,calls,errors,writes,counts}
}

async function checkSharedCounter(){
  const {page,counts,writes,errors}=await fixture(browser,'en-US','gpc')
  await page.addInitScript(()=>localStorage.setItem('kittykit.linksEaten','1'))
  counts.domains={example_org:2,example_com:1}
  const board='https://kittykit-225c0-default-rtdb.firebaseio.com/leaderboard/total.json*'
  await page.route(board,r=>r.abort(),{times:1})
  await page.goto(origin)
  await page.getByRole('button',{name:'Analytics',exact:true}).click()
  await page.click('.stale button')
  await page.waitForSelector('.orbit strong')
  assert.equal(await page.innerText('.orbit strong'),'3')
  await page.click('#menuButton')
  await page.click('#closePrivacy')
  assert.equal(await page.innerText('#total'),'3 links eaten')

  // Subsequent reads update both views, even for a visitor who opted out.
  counts.domains.example_org=12
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForSelector('#total[data-count="13"]')
  await page.click('#menuButton')
  await page.click('#stats')
  assert.equal(await page.innerText('.orbit strong'),'13')
  await page.route(board,r=>r.abort(),{times:1})
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForSelector('.stale')
  assert.equal(await page.innerText('.orbit strong'),'13')
  await page.click('#menuButton')
  await page.click('#closePrivacy')
  assert.equal(await page.innerText('#total'),'13 links eaten')
  for(let i=0;i<60;i++)counts.domains['site'+i+'_com']=1
  // youtu.be is outside the initial query and must still count toward YouTube.
  counts.domains.youtube_com=2010
  counts.domains.youtu_be=1
  counts.domains.twitter_com=1010
  counts.domains.x_com=1001
  counts.domains.example_org=2600000
  counts.domains.example_com=2300
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForSelector('#total[data-count="2606382"]')
  await page.click('#menuButton')
  await page.click('#stats')
  await page.waitForSelector('.orbit strong')
  assert.equal(await page.innerText('.orbit strong'),'2,606,382')
  assert.equal(await page.locator('.ranks li').count(),50)
  for(const brand of ['YouTube','X']){
    const row=page.locator('.ranks li').filter({has:page.getByText(brand,{exact:true})})
    assert.equal(await row.count(),1)
    assert.equal(await row.locator('strong').getAttribute('title'),'2,011')
    assert.equal(await row.locator('.emblem svg').count(),1)
  }
  assert.deepEqual((await page.locator('.ranks strong').allTextContents()).slice(0,2),['2.6M','2.3K'])
  assert.equal(await page.locator('.ranks strong').first().getAttribute('title'),'2,600,000')
  await page.click('#menuButton')
  await page.click('#closePrivacy')
  await page.click('#total')
  await page.waitForSelector('.ranks')
  assert.equal(page.url(),origin+'/analytics')
  assert.equal(await page.locator('dialog[open]').count(),0)
  assert.deepEqual(writes,[])
  assert.deepEqual(errors,[])
  await page.close()
  console.log('Passed shared paw count, recovery, opt-out and counter navigation.')
}

// Bright controls retain their ink color as the pointer and keyboard move.
async function checkButton(page,selector){
  const button=page.locator(selector)
  const color=()=>button.evaluate(el=>getComputedStyle(el).color)
  await page.mouse.move(1,1)
  const normal=await color()
  assert(normal.match(/\d+/g).every(channel=>Number(channel)<80),selector+' needs dark text')
  await button.focus()
  assert.equal(await color(),normal,selector+' focus')
  await button.hover()
  assert.equal(await color(),normal,selector+' hover')
  await page.mouse.down()
  assert.equal(await color(),normal,selector+' pressed')
  await page.mouse.move(1,1)
  await page.mouse.up()
}

try{
  await checkSharedCounter()
  const direct=await fixture(browser,'en-US')
  await direct.page.goto(origin+'/#url='+encodeURIComponent('https://video.example.com/clip.mp4'))
  await direct.page.waitForSelector('#download[href]')
  await direct.page.waitForFunction(()=>document.querySelector('#kittykit-analytics')?.contentWindow.events?.some(([name])=>name==='link_ready'))
  await direct.page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>true}))
  await direct.page.click('#shareFile')
  await direct.page.waitForFunction(()=>document.querySelector('#kittykit-analytics').contentWindow.events.some(([name])=>name==='file_share_result'))
  const directEvents=await direct.page.evaluate(()=>document.querySelector('#kittykit-analytics').contentWindow.events)
  for(const event of ['source_attempt','source_result','link_ready']){
    const metrics=directEvents.filter(([name])=>name===event)
    assert.equal(metrics.length,1)
    assert.equal(metrics[0][1].resolver,'publisher')
    assert.equal(metrics[0][1].route_type,'direct')
  }
  assert(!JSON.stringify(directEvents).includes('video.example.com'))
  assert(directEvents.some(([name,data])=>name==='file_share_result' && data.share_mode==='manual' && data.action_result==='native'))
  assert(!directEvents.some(([name])=>name==='save_tap'))
  assert(!JSON.stringify(directEvents).includes('Fetched with'))
  await direct.page.close()
  const privatePreview=await fixture(browser,'en-US','gpc')
  await checkPreviews(privatePreview,origin,mp4)
  await checkCobalt(browser,mp4)
  await checkFallbacks(browser,mp4)
  assert.deepEqual(privatePreview.writes,[])
  const {page:p,calls,errors,writes,counts}=await fixture(browser,'fr-FR')
  await p.goto(origin+'/?utm_source=producthunt&unknown=privateQuery')
  await p.waitForSelector('#menuButton')
  assert.equal(await p.locator('#paste,#entry .handoff,#siteList').count(),0)
  assert.equal(await p.locator('#file,#picker').count(),2)
  assert.equal(await p.locator('#analyticsChoice,footer nav,#entry #autoShare').count(),0)
  assert.equal(await p.locator('footer a:visible').count(),1)
  assert.equal(await p.locator('footer .copyright:visible').count(),0)
  assert.equal(await p.locator('.pawTrail svg').count(),3)
  assert.equal(await p.getByRole('link',{name:'two humans'}).count(),1)
  assert.equal(await p.getAttribute('footer a:visible','data-page'),'about')
  assert(await p.isHidden('#siteMenu'))
  assert.equal(await p.getAttribute('#cookieSwitch','aria-checked'),'true')
  const tracker=p.frameLocator('#kittykit-analytics')
  const events=()=>tracker.locator('html').evaluate(()=>window.events)
  await p.waitForFunction(()=>document.querySelector('#kittykit-analytics')?.contentWindow.events?.length)
  const beforeChoice=await events()
  assert(beforeChoice.some(([name])=>name==='page_view'))
  assert(!beforeChoice.some(([name])=>name==='consent_granted'))
  await checkButton(p,'#menuButton')
  await p.click('#menuButton')
  const star=p.locator('#siteMenu #starGitHub')
  assert.equal(await star.getAttribute('href'),'https://github.com/kittykitapp/kittykit')
  assert.equal(await star.getAttribute('target'),'_blank')
  assert.match(await star.getAttribute('rel'),/noopener/)
  assert.equal(await star.getAttribute('aria-current'),null)
  await star.evaluate(a=>a.addEventListener('click',event=>event.preventDefault(),{once:true}))
  await star.click()
  await p.waitForFunction(()=>document.querySelector('#kittykit-analytics').contentWindow.events.some(([name])=>name==='github_star_click'))
  assert(await p.isHidden('#siteMenu'))
  await p.click('#menuButton')
  for(const link of await p.locator('#siteMenu nav :is(a,button)').all()){
    const color=await link.evaluate(el=>getComputedStyle(el).color)
    assert(color.match(/\d+/g).every(n=>Number(n)>180),'Readable menu labels')
  }
  await p.click('#siteMenu [data-page=privacy]')
  await p.click('#menuButton')
  await p.click('#closePrivacy')
  await p.waitForSelector('#entry')
  await p.click('#install')
  await checkButton(p,'#finishSetup')
  await p.click('#finishSetup')
  await checkButton(p,'#go')
  await checkButton(p,'#total')
  await p.click('#menuButton')
  await p.click('#share')
  await p.waitForFunction(()=>window.shared)
  assert(await p.isHidden('#siteMenu'))
  assert.deepEqual(await p.evaluate(()=>window.shared),{title:'KittyKit',text:'Let Kitty fetch it 🐾',url:'https://kittykit.app/'})
  await p.click('.perch')
  const progress=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('kittykit.activity.v1')).earned.length)
  assert.equal(await progress(),1)
  await p.locator('#entry form input').evaluate(input=>{
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain','Look! https://youtu.be/Abc12345678?si=privateParam')
    input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}))
  })
  await p.waitForSelector('#download[href]')
  await checkButton(p,'#download')
  await checkButton(p,'#done')
  assert.equal(await p.locator('#sourceCredit').count(),0)
  await p.click('#fileInfo')
  assert.match(await p.innerText('#fileDetails'),/WebDownloader/)
  await p.keyboard.press('Escape')
  assert.equal(await p.innerText('#total'),'1 link eaten')
  assert(calls.includes('crrvvh33-hteeg.hf.space/s'))
  assert.equal(calls.filter(s=>s.endsWith('/download')).length,1)
  async function save(){
    const result=p.waitForEvent('download')
    await p.click('#download')
    const item=await result
    const bytes=await readFile(await item.path())
    await item.delete()
    return bytes
  }
  assert.deepEqual(await save(),mp4)
  await p.click('#format')
  await p.getByRole('option',{name:'MP3'}).click()
  await p.waitForSelector('#download[download$=".mp3"][href]',{timeout:30000})
  assert((await save()).length>500)
  await p.click('#done')
  await p.click('#total')
  assert.equal(p.url(),origin+'/analytics')
  assert.doesNotMatch(await p.innerText('article'),/My activity|Kitty Stamps|coverage|connections/i)
  await p.waitForSelector('.ranks')
  assert.deepEqual(await p.locator('.ranks b').allTextContents(),['YouTube'])
  assert.deepEqual(await p.locator('.ranks strong').allTextContents(),['1'])
  assert.equal(await p.innerText('.boardTitle h2'),'Global Leaderboard')
  assert.match(await p.innerText('.orbit'),/Links Opened/)
  await p.click('[data-board=sources]')
  await p.waitForSelector('.bySource .ranks')
  assert.deepEqual(await p.locator('.ranks b').allTextContents(),['WebDownloader'])
  assert.equal(await p.innerText('.ranks .portion'),'100%')
  await p.click('[data-metric=links]')
  await p.waitForSelector('.columns button')
  assert.equal(await p.innerText('.trafficStat strong'),'1')
  assert(await p.evaluate(()=>{
    const footer=document.querySelector('.storyWrap footer')
    return getComputedStyle(footer).position==='relative' &&
      footer.getBoundingClientRect().top>=document.querySelector('.reportPanel').getBoundingClientRect().bottom
  }),'The makers footer must follow the full report')
  await p.click('[data-interval=hourly]')
  await p.waitForSelector('.columns button')
  assert.equal(await p.locator('.columns > *').count(),24)
  assert.equal(await p.innerText('.trafficStat strong'),'1')
  await p.keyboard.press('Escape')
  assert.equal(await progress(),4)
  const count=calls.length
  await p.fill('form input','https://www.dailymotion.com/video/x12345')
  await p.click('#go')
  await p.waitForSelector('.unavailable')
  await checkButton(p,'.unavailable button:not(.secondary)')
  assert.deepEqual(calls.slice(count),['api.dailymotion.com/video/x12345'])
  assert.equal(await p.innerText('#total'),'1 link eaten')
  await p.click('#done')
  const choose=p.waitForEvent('filechooser')
  await p.click('#file')
  await (await choose).setFiles({name:'private-file.txt',mimeType:'text/plain',buffer:Buffer.from('private contents')})
  await p.waitForSelector('#download[href]')
  await p.click('#fileInfo')
  assert.match(await p.innerText('#fileDetails'),/This device/)
  await p.keyboard.press('Escape')
  await p.click('#done')
  assert.equal(await p.innerText('#total'),'1 link eaten')
  assert.deepEqual(calls.slice(count),['api.dailymotion.com/video/x12345'])
  await p.click('#menuButton')
  await p.click('#siteMenu [data-page=privacy]')
  await p.waitForFunction(()=>document.querySelector('#kittykit-analytics')?.contentWindow.events.at(-1)?.[1].screen_name==='privacy')
  const data=await events()
  const setup=await tracker.locator('html').evaluate(()=>window.setup)
  assert.equal(setup.id,'G-XYGBX42BLY')
  assert.equal(setup.config.send_page_view,false)
  const match=name=>data.filter(([n])=>n===name).map(([,f])=>f)
  for(const name of ['menu_link','menu_open','file_tap','file_chosen','share_tap','link_paste','link_submit','source_result','link_ready','preview_open',
    'counter_recorded','open_error','format_open','format_select','export_ready','dashboard_view'])assert(match(name).length>0,name)
  assert.equal(match('consent_granted').length,0)
  assert.equal(match('stamp_earned').length,4)
  assert.equal(match('counter_tap').length,1)
  assert.deepEqual(writes,[['domains','youtu_be'],['files','txt']])
  assert.deepEqual(match('local_open').map(f=>f.input_format),['txt'])
  assert.deepEqual(match('dashboard_view').map(f=>f.section),['domains','sources','links','links'])
  assert.equal(match('link_ready').length,1)
  assert.equal(match('link_ready')[0].provider,'youtube')
  assert.equal(match('link_ready')[0].entry_method,'paste')
  assert.equal(match('link_ready')[0].resolver,'WebDownloader')
  assert.equal(match('link_ready')[0].route_type,'primary')
  assert(match('source_attempt').some(e=>e.provider==='youtube' && e.resolver==='FFX'))
  assert(match('save_tap').every(e=>e.resolver==='WebDownloader'))
  assert.deepEqual(match('transfer_result').map(e=>e.action_result),['failed','success'])
  assert.deepEqual(match('save_tap').map(e=>e.output_format),['mp4','mp3'])
  assert.deepEqual(counts.activity,['activity/links/paste/mp4','activity/downloads/paste/mp4','activity/downloads/paste/mp3'])
  assert.deepEqual(match('page_view').map(e=>e.screen_name),['home','privacy','home','download','home','analytics','home','download','home','download','home','privacy'])
  for(const [name,fields] of data){
    assert.equal(fields.traffic_source,'producthunt')
    assert(name.length<=40 && Object.keys(fields).length<=25)
    assert(Object.values(fields).every(v=>String(v).length<=100))
  }
  assert(!/private|Abc12345678|x12345|youtu\.be|blob:|https:\/\/www\./.test(JSON.stringify(data)))
  assert(!/private|Abc12345678|x12345|https:/.test(await p.evaluate(()=>JSON.stringify(localStorage))))
  await p.click('#consent')
  assert.equal(await p.locator('iframe').count(),0)
  const requests=calls.length
  await p.reload()
  await p.click('#menuButton')
  await p.click('#closePrivacy')
  await p.setInputFiles('#picker',{name:'secret-suffix.zzprivate',mimeType:'application/octet-stream',buffer:Buffer.from('private')})
  await p.waitForSelector('#download[href]')
  await p.click('#done')
  await p.click('#menuButton')
  await p.click('#stats')
  await p.waitForSelector('.ranks')
  assert.deepEqual(await p.locator('.ranks b').allTextContents(),['YouTube'])
  assert.doesNotMatch(await p.innerText('article'),/local files|TXT/i)
  assert.deepEqual(writes,[['domains','youtu_be'],['files','txt']])
  await p.keyboard.press('Escape')
  assert.equal(await progress(),4)
  assert.equal(calls.length,requests)
  assert.deepEqual(errors,[])
  await p.close()
  console.log('Passed fallback, preview, MP4/MP3 downloads, nonpublic post rejection, stamps, stats, control contrast, event fields, redaction and opt-out.')
  for(const [locale,signal] of [['en-US',false],['de-DE',false],['hi-IN',false],['en-GB','gpc'],['fr-FR','dnt']]){
    const {page,calls,errors}=await fixture(browser,locale,signal)
    await page.goto(origin)
    await page.click('#menuButton')
    if(!signal){
      await page.waitForSelector('#kittykit-analytics',{state:'attached'})
      await page.click('#cookieSwitch')
      assert.equal(await page.getAttribute('#cookieSwitch','aria-checked'),'false')
      assert.equal(await page.locator('iframe').count(),0)
      await page.reload()
      await page.click('#menuButton')
      assert.equal(await page.getAttribute('#cookieSwitch','aria-checked'),'false')
      await page.click('#cookieSwitch')
      await page.waitForFunction(()=>document.querySelector('#kittykit-analytics')?.contentWindow.events?.some(e=>e[0]==='consent_granted'))
      await page.click('#siteMenu [data-page=privacy]')
      assert.equal(await page.getAttribute('#consent','aria-pressed'),'true')
      await page.click('#consent')
      assert.equal(await page.getAttribute('#cookieSwitch','aria-checked'),'false')
    }else{
      assert.deepEqual(calls,[])
      assert(await page.isDisabled('#cookieSwitch'))
      assert.equal(await page.getAttribute('#cookieSwitch','aria-checked'),'false')
    }
    assert.equal(await page.locator('iframe').count(),0)
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('Passed region-independent default, persistent opt-out, Global Privacy Control and Do Not Track.')
}finally{await browser.close()}


// Feed captions through the real routing and playback checks. Only the public
// post URL can leave the page. Simulate an unavailable provider on both sites.
async function checkPostShares(engine,b){
  const {page,errors,writes}=await fixture(b,'en-US','gpc')
  const requests=[]
  if(engine===webkit)await page.addInitScript(()=>Object.defineProperty(AbortSignal,'any',{value:undefined,writable:true}))
  await page.route(/^https:\/\/(?:save\.brianrianrehan\.com|backend1\.tioo\.eu\.org|apiku\.irengcloud\.com|clipdrop-ten-sage\.vercel\.app)\//,route=>route.abort())
  await page.route('https://crrvvh33-hteeg.hf.space/**',route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/s')return route.fulfill({headers,contentType:'video/mp4',body:mp4})
    const post=decodeURIComponent(url.pathname.slice('/ffx/'.length))
    requests.push(post)
    if(post.includes('instagram.com'))return route.abort()
    return route.fulfill({headers,json:{ok:true,type:'video',links:[{kind:'video',url:url.origin+'/s?t=sample&sig=sample'}]}})
  })
  const permalink='https://www.instagram.com/p/Abc12345678/'
  const cdn='https://scontent-iad6-1.cdninstagram.com/o1/v/preview.mp4'
  await page.route('https://dowdstagram.com/api/embed**',route=>{
    requests.push(new URL(route.request().url()).searchParams.get('url'))
    return route.fulfill({headers,json:{success:true,id:'Abc12345678',type:'p',instagramUrl:permalink,media:[{type:'video',url:cdn}]}})
  })
  await page.route(cdn,route=>route.fulfill({headers,contentType:'video/mp4',body:mp4}))
  const reel='https://www.instagram.com/reel/Abc12345678/?igsh=private'
  const short='https://youtu.be/Abc12345678?si=private'
  const full='https://www.youtube.com/watch?list=abc&v=Abc12345678&si=a+b%2Bc%3D&t=90#chapter'
  const watch='https://www.youtube.com/watch?v=Abc12345678'
  const encoded=message=>'/send#share64='+Buffer.from(message,'utf8').toString('base64')
  const instagram='https://www.instagram.com/reel/Abc12345678/?igsh=AB%2Fc+def%3D%3D&src=mobile'
  for(const [caption,link,expected,path] of [
    ['',full,watch,encoded('🐈 Watch https://example.org here! “'+full+'” 😸\n\nhttps://www.youtube.com/watch')],
    ['',instagram,permalink,encoded('Look at this reel! 😸\n'+instagram+' more text\n\n'+permalink)],
    ['',full,watch,encoded('A title without a link\n\n'+full)],
    ['',full,watch,'/#url='+encodeURIComponent(encodeURIComponent(full))],
    ['',full,watch,'/#url='+full],
    ['',full,watch,'/#url=https://example.org%0A'+full],
    ['',full,watch,'/#url='+encodeURIComponent(full).replace('%2B','+')],
    ['',watch,watch,'/#url=https://www.youtube.com/watch%3Fv%3DAbc12345678'],
    ['Watch this! https://example.org\n🎞️ (“'+reel+'”).\u200b #creator',reel,permalink],
    ['I found this 📺\n'+short+'\nvia https://example.org',short,'https://www.youtube.com/watch?v=Abc12345678'],
  ]){
    requests.length=0
    await page.goto(origin+(path || '/#url='+encodeURIComponent(caption)))
    await page.waitForSelector('#download[href],.unavailable')
    assert.equal(await page.inputValue('#entry form input'),link)
    assert.equal(await page.locator('.unavailable').count(),0,await page.innerText('#media'))
    assert(requests.length && requests.every(url=>url===expected),JSON.stringify(requests))
    assert.equal(page.url(),origin+'/#/download')
    const bytes=await page.locator('#download').evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())))
    assert.deepEqual(Buffer.from(bytes),mp4)
    await page.click('#done')
    await page.waitForURL(origin+'/')
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(writes,[])
  await page.close()
  console.log('Passed Instagram and YouTube caption selection, provider fallback and MP4 bytes in '+engine.name())
}

async function checkMcpCounter(b){
  // A generated handoff has no effect until the browser resolves the media.
  const {page,writes,errors,counts}=await fixture(b,'en-US')
  const url='https://youtu.be/Abc12345678'
  const shortcut='/send#share64='+Buffer.from(url).toString('base64')
  for(const [path,method] of [[shortcut,'shortcut'],[prepareLink(url).link,'mcp'],[prepareLink(url,'mp4').link,'mcp']]){
    const target=new URL(path,origin)
    const expected=writes.length+1
    await page.goto(origin+target.pathname+target.hash)
    await page.waitForSelector('#download[href]')
    await page.waitForSelector(`#total[data-count="${expected}"]`,{state:'attached'})
    await page.waitForFunction(()=>document.querySelector('#kittykit-analytics')?.contentWindow.events?.some(([name])=>name==='link_ready'))
    const fields=await page.frameLocator('#kittykit-analytics').locator('html').evaluate(
      ()=>window.events.find(([name])=>name==='link_ready')[1])
    assert.equal(fields.entry_method,method)
    assert.equal(fields.traffic_source,method)
    assert.equal(fields.input_format,'mp4')
    assert.equal(counts.activity.at(-1),'activity/links/'+method+'/mp4')
    assert.equal(fields.provider,'youtube')
    // A dismissed share sheet contributes nothing. A successful handoff
    // gets its own category and never increases the links counter.
    await page.evaluate(()=>{
      window.cancelNext=true
      Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true})
    })
    await page.click('#shareFile')
    assert.equal(counts.activity.at(-1),'activity/links/'+method+'/mp4')
    const handedOff=page.waitForResponse(r=>r.url().includes('/activity/shares/'+method+'/mp4.json') && r.request().method()==='PUT')
    await page.click('#shareFile')
    await handedOff
    assert.equal(counts.activity.at(-1),'activity/shares/'+method+'/mp4')
    assert.equal(counts.activity.length,expected*2)
    assert.deepEqual(writes.at(-1),['domains','youtu_be'])
    assert.equal(writes.length,expected)
  }
  assert.deepEqual(errors,[])
  await page.close()
}

for(const engine of [chromium,firefox,webkit]){
  const b=await engine.launch()
  try{
    const {page,errors}=await fixture(b,'en-GB')
    await page.goto(origin+'/#text='+encodeURIComponent('Watch https://video.example.com/clip.mp4'))
    await page.waitForSelector('#download[href]')
    assert.equal(new URL(page.url()).hash,'#/download')
    await page.waitForSelector('#total[data-count="1"]',{state:'attached'})
    assert.equal(await page.innerText('#total'),'1 link eaten')
    assert.deepEqual(errors,[])
    console.log('Passed shared video preview in '+engine.name())
    await checkMcpCounter(b)
    await checkPostShares(engine,b)
    await checkSharing(engine,b,mp4)
  }finally{await b.close()}
}
