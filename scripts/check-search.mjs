import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {chromium} from 'playwright'
import sirv from 'sirv'

const site='https://kittykit.app'
const routes=['/','/about','/privacy','/terms','/analytics','/setup','/help']
const file=name=>readFile('dist/'+name,'utf8')
const xml=await file('sitemap.xml')
assert.deepEqual([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]).sort(),routes.map(p=>site+p).sort())
assert((await file('robots.txt')).includes('Sitemap: '+site+'/sitemap.xml'))
assert(!(await file('llms.txt')).includes('/send'))
const server=createServer(sirv('dist',{dev:true}))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const local='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch()
const errors=[]
try{
  const plain=await browser.newPage({javaScriptEnabled:false})
  const titles=new Set()
  const descriptions=new Set()
  const check=async(p,path)=>{
    const content=selector=>p.locator('meta['+selector+']').getAttribute('content')
    const title=await p.title()
    const desc=await content('name=description')
    assert(title.includes('KittyKit') && desc.length>60)
    assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),site+path)
    assert.equal(await content('property="og:url"'),site+path)
    for(const attr of ['property="og:','name="twitter:']){
      assert.equal(await content(attr+'title"'),title)
      assert.equal(await content(attr+'description"'),desc)
    }
    assert.match(await content('name=robots'),/^index, follow/)
    const schema=JSON.parse(await p.locator('script[type="application/ld+json"]').textContent())
    const record=schema['@graph'][1]
    assert.equal(record.url,site+path)
    assert.equal(record.name,title)
    assert.equal(record.description,desc)
    if(path==='/')assert.equal(record.mainEntity['@type'],'WebApplication')
    if(path==='/help'){
      assert.equal(record['@type'],'FAQPage')
      assert.deepEqual(await p.locator('.questions summary').allTextContents(),record.mainEntity.map(q=>q.name))
      assert.deepEqual(await p.locator('.questions p').allTextContents(),record.mainEntity.map(q=>q.acceptedAnswer.text))
    }
    assert(!(await p.locator('head').innerHTML()).includes('privateToken'))
    titles.add(title)
    descriptions.add(desc)
  }
  for(const route of routes){
    await plain.goto(local+route)
    await check(plain,route)
    if(route!=='/'){
      assert.equal(await plain.locator('#staticPage h1:visible').count(),1)
      assert((await plain.locator('#staticPage article').innerText()).length>60)
    }
  }
  assert.equal(titles.size,routes.length)
  assert.equal(descriptions.size,routes.length)
  for(const path of ['/send','/measure']){
    await plain.goto(local+path)
    assert.match(await plain.locator('meta[name=robots]').getAttribute('content'),/noindex/)
    assert.equal(await plain.locator('script[type="application/ld+json"]').count(),0)
  }
  const p=await browser.newPage({reducedMotion:'reduce'})
  p.setDefaultTimeout(7000)
  p.on('pageerror',e=>errors.push(e.message))
  // A contributor's checkout must never count toward the production property.
  const thirdParty=[]
  await p.route('https://**/*', route=>{
    thirdParty.push(new URL(route.request().url()).hostname)
    return route.abort()
  })
  await p.goto(local+'/?utm_source=privateToken')
  await p.waitForSelector('#menuButton')
  await check(p,'/')
  await p.click('#menuButton')
  await p.click('#siteMenu [data-page=help]')
  await check(p,'/help')
  await p.click('.helpLinks [data-page=setup]')
  await check(p,'/setup')
  await p.click('.storyHead .brand')
  await check(p,'/')
  await p.setInputFiles('#picker',{name:'privateToken.png',mimeType:'image/png',buffer:await readFile('public/art/icon-192.png')})
  await p.waitForSelector('#download[href]')
  assert.match(await p.locator('meta[name=robots]').getAttribute('content'),/noindex/)
  assert.equal(await p.locator('script[type="application/ld+json"]').count(),0)
  assert(!(await p.locator('head').innerHTML()).includes('privateToken'))
  await p.click('#done')
  await p.waitForURL(local+'/')
  await check(p,'/')
  assert.equal(await p.locator('#kittykit-analytics').count(),0)
  assert.deepEqual(thirdParty,[])
  assert.deepEqual(errors,[])
  console.log('Passed all seven public pages without JavaScript, sitemap, FAQ parity, share cards, private routes and in-app metadata changes.')
}finally{
  await browser.close()
  server.close()
}
