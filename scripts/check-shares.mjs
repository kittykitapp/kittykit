import {strict as assert} from 'node:assert'

export async function checkShares(browser, origin, image) {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(9000)
  const contact = []
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  const post='https://www.instagram.com/reel/abc123456/'
  const target='https://files.example/get?id=1%2B2&token=test%2Fvalue'
  await page.route('https://**/*',route=>{
    const link = route.request().url()
    if(route.request().method()==='GET')contact.push(link)
    const headers = {'Access-Control-Allow-Origin':'*'}
    if (link===post) return route.fulfill({headers,contentType:'text/html',body:'<a download href="/public.png">Open</a>'})
    if (link===target || link==='https://www.instagram.com/public.png') return route.fulfill({headers,contentType:'image/png',body:image})
    return route.abort('failed')
  })
  const share = async fields => {
    await page.evaluate(fields=>{
      const form=document.createElement('form')
      form.method='post'
      form.action='./receive'
      form.enctype='multipart/form-data'
      for(const [name,value] of Object.entries(fields)) {
        const input=document.createElement('input')
        input.type='hidden'
        input.name=name
        input.value=value
        form.append(input)
      }
      document.body.append(form)
      form.submit()
    },fields)
    await page.waitForURL(origin+'/#/download')
    await page.click('#openAsset')
    await page.waitForSelector('#media img')
    assert.equal(await page.locator('#entry').isVisible(),false)
    assert.equal(await page.evaluate(async()=> (await (await caches.open('kittykat-inbox')).keys()).length),0)
    await page.tap('#done')
    await page.waitForURL(origin+'/')
  }
  try {
    await page.goto(origin)
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
    await page.reload()
    await share({text:'Watch this 🐾 “'+post+'?igsh=private”',title:'Shared Reel'})
    assert.deepEqual(contact,[post,'https://www.instagram.com/public.png'])
    // A dedicated URL takes priority over links in the accompanying text.
    await share({url:target,text:post})
    assert.equal(contact.at(-1),target)
    await share({title:'From Kitty '+encodeURIComponent(target)})
    assert.equal(contact.at(-1),target)
    assert.equal(contact.length,4)
    await page.goto(origin+'/#text='+encodeURIComponent('Not a URL'))
    await page.waitForSelector('#feedback.error')
    assert.equal(page.url(),origin+'/')
    assert.deepEqual(errors,[])
    console.log('Passed simulated share-sheet captions, explicit links, title-only shares, temporary inbox cleanup and private routing.')
  } finally { await page.close() }
}
