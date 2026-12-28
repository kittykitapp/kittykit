import {counterPatch} from '../mcp/dist/counters.js'
// Requires a running Firebase Realtime Database emulator on localhost.
// Only a throwaway namespace is used. No traffic to the public leaderboard.
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'

const port=Number(process.env.KITTY_EMULATOR_PORT||9654)
const db='http://127.0.0.1:'+port
const namespace='demo-kittykit-'+randomUUID().slice(0,8)
const origin='https://fixture.kittykit-direct-trial.pages.dev'
const host='https://kittykit-225c0-default-rtdb.firebaseio.com'
const endpoint=path=>db+path+'.json?ns='+namespace
const setup=await fetch(endpoint('/.settings/rules'),{
  method:'PUT',body:await readFile('database.rules.json'),headers:{Authorization:'Bearer owner'},
})
assert(setup.ok,await setup.text())
// Only the local emulator supports the owner override in this test.
const uid=JSON.parse(await readFile('database.rules.json')).rules.counterGuard['.read'].split("'")[1]
const asWriter=path=>endpoint(path)+'&auth_variable_override='+encodeURIComponent(JSON.stringify({uid}))
const headers={Authorization:'Bearer owner'}
const apply=patch=>fetch(asWriter('/'),{method:'PATCH',headers,body:JSON.stringify(patch)})
for(const path of ['total','domains/example_com','sources/Direct','activity/downloads/manual/png','files/png']){
  const url=endpoint('/leaderboard/'+path)
  for(const method of ['PUT','DELETE'])assert.equal((await fetch(url,{method,body:method==='PUT'?'1':undefined})).status,401)
  const outsider=url+'&auth_variable_override='+encodeURIComponent(JSON.stringify({uid:'not-the-writer'}))
  assert.equal((await fetch(outsider,{headers,method:'PUT',body:'1'})).status,401)
}
const put=(key,value)=>fetch(asWriter('/leaderboard/'+key),{headers,method:'PUT',body:JSON.stringify(value)})
const increment={'.sv':{increment:1}}
const bump=key=>fetch(asWriter('/leaderboard'),{headers,method:'PATCH',body:JSON.stringify({total:increment,[key]:increment})})
const total=async()=>await (await fetch(endpoint('/leaderboard/total'))).json()
const top=async board=>{
  const response=await fetch(endpoint('/leaderboard/'+board)+'&orderBy=%22%24value%22&limitToLast=50')
  assert(response.ok)
  return await response.json()
}

for(const path of ['/','/leaderboard','/leaderboard/domains','/leaderboard/files','/leaderboard/sources','/leaderboard/traffic','/leaderboard/traffic/views/days']){
  assert.equal((await fetch(endpoint(path))).status,401)
}
for(const [key,value] of [
  ['files/surname',1],['files/pdf',2],['files/pdf',{'.value':1,'.priority':'secret'}],
  ['domains/foo',1],['domains/127_0_0_1',1],['domains/evil_com',{name:'private'}],
  ['domains/evil_com/extra',1],['other/txt',1],
])assert.equal((await put(key,value)).status,401,key)
assert.equal((await put('domains/unpaired_com',increment)).status,401)
assert.equal((await put('total',100)).status,401)
assert.equal((await bump('domains/invalid')).status,401)
assert.equal(await total(),null)
assert.equal(await top('domains'),null)
assert.equal(await top('files'),null)
for(const domain of ['youtu_be','youtube_com','twitter_com','x_com','dai_ly','dailymotion_com',
  'lnkd_in','linkedin_com','pin_it','pinterest_com','redd_it','reddit_com']){
  assert.equal((await fetch(endpoint('/leaderboard/domains/'+domain))).status,200)
}
assert.equal((await fetch(endpoint('/leaderboard/domains/other_com'))).status,401)
assert.equal((await fetch(endpoint('/leaderboard/domains')+'&orderBy=%22%24value%22&limitToLast=57')).status,401)
const now=Date.now(), hour='hours/t'+(now-now%3600000), day='days/t'+(now-now%86400000)
for(const key of ['sources/unverified','sources/FFX','traffic/links/'+hour,'traffic/views/days/t0','traffic/views/hours/t1','traffic/other/'+day]){
  assert.equal((await put(key,increment)).status,401,key)
}
assert.equal((await bump('sources/example_com')).status,401)
assert.equal((await put('traffic/views/'+day,20)).status,401)
const traffic=async (metric,period,limit=14)=>{
  const response=await fetch(endpoint('/leaderboard/traffic/'+metric+'/'+period)+'&orderBy=%22%24key%22&startAt=%22t1%22&limitToLast='+limit)
  assert(response.ok,metric+' '+period+': '+response.status)
  return response.json()
}
assert.equal((await fetch(endpoint('/leaderboard/traffic/views/hours')+'&orderBy=%22%24key%22&startAt=%22t1%22&limitToLast=25')).status,401)
assert.equal(await traffic('views','days'),null)
const writes=[]
const errors=[]
const browser=await chromium.launch()
async function session(optOut=false){
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}})
  p.setDefaultTimeout(8500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(off=>{
    Object.defineProperty(window,'EventSource',{value:undefined})
    Object.defineProperty(navigator,'globalPrivacyControl',{value:off})
    Object.defineProperty(navigator,'doNotTrack',{value:null})
  },optOut)
  await p.route('**/*',async route=>{
    const request=route.request()
    const u=new URL(request.url())
    if(u.origin===origin && u.pathname==='/count'){
      assert(!optOut)
      assert(!request.headers().referer && !request.headers().cookie)
      const event=request.postDataJSON()
      const patch=counterPatch(event,false,Date.now())
      assert(patch)
      if(event.kind==='link'){
        assert.equal(event.domain,'sample.co.uk')
        assert.equal(event.source,'Direct')
        writes.push('/leaderboard.json')
      }
      if(event.kind==='file')writes.push('/leaderboard/files/'+event.format+'.json')
      const resp=await apply(patch)
      assert.equal(resp.status,200)
      return route.fulfill({status:204})
    }
    if(u.origin===origin){
      const file=u.pathname==='/'?'/index.html':u.pathname==='/analytics'?'/analytics.html':u.pathname
      return route.fulfill({path:resolve('dist','.'+file)})
    }
    if(u.origin===host){
      const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,PUT,PATCH,OPTIONS'}
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers})
      assert.equal(request.method(),'GET')
      u.searchParams.set('ns',namespace)
      const result=await fetch(db+u.pathname+u.search,{method:request.method(),body:request.postData()})
      return route.fulfill({status:result.status,headers,body:await result.text()})
    }
    if(u.hostname==='www.gstatic.com')return route.abort()
    if(u.hostname==='user123.images.sample.co.uk')return route.fulfill({
      contentType:'image/png',body:await readFile('public/art/icon-192.png'),headers:{'Access-Control-Allow-Origin':'*'},
    })
    errors.push('Unexpected host '+u.hostname)
    return route.abort()
  })
  await p.goto(origin)
  return p
}
try{
  const p=await session()
  await p.fill('form input','https://user123.images.sample.co.uk/private.png?token=private')
  await p.click('#go')
  await p.waitForSelector('#download[href]')
  await p.click('#done')
  await p.setInputFiles('#picker',{name:'private-id.PNG',mimeType:'image/png',buffer:await readFile('public/art/icon-192.png')})
  await p.waitForSelector('#download[href]')
  await p.click('#format')
  await p.getByRole('option',{name:'JPEG'}).click()
  await p.waitForSelector('#download[download$=".jpeg"],#download[download$=".jpg"]')
  await p.click('#done')
  const id=await p.evaluate(async()=>{
    const token=crypto.randomUUID()
    const cache=await caches.open('kittykat-inbox')
    await cache.put('/inbox/'+token,new Response('work in progress',{headers:{
      'X-KittyKat-File':'secret-project.txt','X-KittyKat-Time':String(Date.now()),'Content-Type':'text/plain',
    }}))
    return token
  })
  await p.goto(origin+'/?share='+id)
  await p.waitForSelector('#download[href]')
  await p.click('#done')
  await p.setInputFiles('#picker',{name:'file.confidential',mimeType:'application/octet-stream',buffer:Buffer.from('secret')})
  await p.waitForSelector('#download[href]')
  await p.click('#done')
  assert.equal(await p.innerText('#total'),'1 link eaten')
  await p.click('#menuButton')
  await p.click('#stats')
  await p.waitForSelector('.ranks')
  await p.click('[data-board=sources]')
  await p.waitForSelector('.bySource .ranks')
  assert.equal(await p.innerText('.ranks b'),'Direct')
  assert.equal(await p.innerText('.ranks .portion'),'100%')
  assert.deepEqual(await top('sources'),{Direct:1})
  assert.deepEqual(await traffic('links','hours'),{[hour.slice(6)]:1})
  assert.deepEqual(await traffic('links','days'),{[day.slice(5)]:1})
  assert((await traffic('views','days'))[day.slice(5)]>0)
  assert.deepEqual(await p.locator('[data-interval]').allTextContents(),['Hourly','Daily','Weekly'])
  assert.equal(await p.getAttribute('[data-interval][aria-pressed=true]','data-interval'),'daily')
  await p.click('[data-metric=links]')
  for(const [interval,size] of Object.entries({hourly:24,daily:14,weekly:12})){
    await p.click('[data-interval='+interval+']')
    await p.waitForSelector('.columns button')
    assert.equal(await p.locator('.columns > *').count(),size)
    assert.equal(await p.innerText('.trafficStat strong'),'1')
  }
  const second=await session(true)
  await second.waitForSelector('#total[data-count="1"]')
  assert.equal(await second.innerText('#total'),'1 link eaten')
  await second.click('#menuButton')
  await second.click('#stats')
  await second.waitForSelector('.ranks')
  assert.equal(await second.innerText('.orbit strong'),'1')
  assert.deepEqual(await second.locator('.ranks b').allTextContents(),['sample.co.uk'])
  assert.doesNotMatch(await second.innerText('article'),/Local files|PNG|TXT/i)
  assert.deepEqual(writes,['/leaderboard.json','/leaderboard/files/png.json','/leaderboard/files/txt.json','/leaderboard/files/other.json'])
  assert.deepEqual(await top('files'),{png:1,txt:1,other:1})
  const key='domains/sample_co_uk'
  await Promise.all(Array.from({length:20},async()=>assert((await bump(key)).ok)))
  for(const value of [null,0,1,23])assert.equal((await put(key,value)).status,401)
  assert.deepEqual(await top('domains'),{sample_co_uk:21})
  assert.equal(await total(),21)
  for(const value of [null,0,1,23])assert.equal((await put('total',value)).status,401)
  await second.reload()
  await second.waitForSelector('.ranks')
  assert.equal(await second.innerText('.ranks strong'),'21')
  await second.click('#menuButton')
  await second.click('#closePrivacy')
  assert.equal(await second.innerText('#total'),'21 links eaten')
  await second.click('#total')
  await second.waitForSelector('.orbit strong')
  assert.equal(await second.innerText('.orbit strong'),'21')
  await Promise.all(Array.from({length:55},async(_,i)=>assert((await bump('domains/site'+i+'_com')).ok)))
  assert.equal(Object.keys(await top('domains')).length,50)
  assert.equal(await total(),76)
  assert.deepEqual(errors,[])
  console.log('Passed Firebase rules, concurrent increments, two browser profiles, URL redaction, file picker, shared file and conversion.')
}finally{await browser.close()}

// A new provider can only add one win to a paired domain increment.
const pair='sources/Pair 2 Jeux'
assert.equal((await put(pair,increment)).status,401)
const paired=await fetch(asWriter('/leaderboard'),{headers,method:'PATCH',body:JSON.stringify({
  total:increment,'domains/peertube_fr':increment,[pair]:increment,
})})
assert.equal(paired.status,200)
assert.equal((await top('sources'))['Pair 2 Jeux'],1)
console.log('Passed Pair 2 Jeux aggregate source rule.')

// The new report is visible only to project admins. The app can increment
// fixed categories, never store names, identifiers or raw links.
const activity=path=>'activity/'+path
for(const bad of ['links/paste/png','downloads/local_mcp/mp4','shares/unlisted/jpg','downloads/shortcut/private','views/mcp/mp4']){
  assert.equal((await put(activity(bad),increment)).status,401,bad)
}
const report=async()=> (await fetch(endpoint('/leaderboard/activity'),{headers:{Authorization:'Bearer owner'}})).json()
assert.deepEqual(await report(),{links:{manual:{png:1}}})
const before=await total()
for(const channel of ['local_mcp','cli']){
  const result=await fetch(asWriter('/leaderboard'),{headers,method:'PATCH',body:JSON.stringify({
    total:increment,'domains/example_com':increment,'sources/Direct':increment,
    [activity('links/'+channel+'/mp4')]:increment,[activity('downloads/'+channel+'/mp3')]:increment,
  })})
  assert.equal(result.status,200)
}
for(const action of ['downloads','shares']){
  const key=activity(action+'/shortcut/jpg')
  assert((await put(key,increment)).ok)
  assert.equal((await put(key,3)).status,401)
  assert.equal((await fetch(endpoint('/leaderboard/'+key))).status,401)
}
assert.equal(await total(),before+2)
assert.equal((await fetch(endpoint('/leaderboard/activity'))).status,401)
assert.deepEqual(await report(),{
  links:{manual:{png:1},local_mcp:{mp4:1},cli:{mp4:1}},
  downloads:{shortcut:{jpg:1},local_mcp:{mp3:1},cli:{mp3:1}},
  shares:{shortcut:{jpg:1}},
})
console.log('Passed private link, download and share attribution rules.')

const event={kind:'download',format:'mp4',channel:'paste',minute:Math.floor(Date.now()/60000),id:randomUUID(),burst:randomUUID()}
const make=e=>counterPatch(e,false,Date.now())
const replay=make(event)
const results=await Promise.all(Array.from({length:6},()=>apply(replay)))
assert.equal(results.filter(r=>r.ok).length,1)
assert.equal(results.filter(r=>r.status===401).length,5)
for(let i=1;i<120;i++)assert((await apply(make({...event,id:randomUUID()}))).ok)
assert.equal((await apply(make({...event,id:randomUUID()}))).status,401)
assert((await apply(make({...event,id:randomUUID(),burst:randomUUID()}))).ok)
assert.equal((await report()).downloads.paste.mp4,121)
assert.equal((await fetch(endpoint('/counterGuard'))).status,401)
const buckets=await fetch(asWriter('/counterGuard')+'&shallow=true',{headers})
assert(buckets.ok)
for(const name of Object.keys(await buckets.json())){
  const path='/counterGuard/'+name
  assert.equal((await fetch(endpoint(path),{method:'DELETE'})).status,401)
  assert((await fetch(asWriter(path),{headers,method:'DELETE'})).ok)
}
console.log('Passed anonymous denial, writer isolation, replay protection and independent 120-event bursts.')
