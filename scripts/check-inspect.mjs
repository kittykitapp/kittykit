import {strict as assert} from 'node:assert'
import {describe} from './post-options.mjs'
import {readFile} from 'node:fs/promises'

export async function checkInspect(browser,origin,image){
  const post={id:'Abc12345678',platform:'YouTube',url:'https://www.youtube.com/watch?v=Abc12345678'}
  const sample=describe({
    id:post.id,title:'Long film',duration:36158,formats:[
      {format_id:'18',ext:'mp4',protocol:'https',vcodec:'avc1',acodec:'mp4a',format_note:'360p',filesize_approx:2575164679,url:'https://hidden.invalid/?token=secret'},
      {format_id:'140',ext:'m4a',protocol:'https',vcodec:'none',acodec:'mp4a',filesize:585176892},
      {format_id:'blocked',has_drm:true,ext:'mp4',protocol:'https',vcodec:'avc1',acodec:'mp4a',height:1080}
    ],
  },post,256*1024*1024)
  assert(sample.large)
  assert.deepEqual(sample.choices.map(f=>f.label),['MP4 · 360p','M4A · Audio'])
  assert(!JSON.stringify(sample).includes('secret'))
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}})
  const requests=[],errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(9000)
  const paste=async text=>p.locator('form input').evaluate((el,text)=>{
    el.focus()
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',text)
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData,cancelable:true,bubbles:true}))
    return location.hash
  },text)
  await p.route('**/api/local',r=>r.fulfill({json:{local:true}}))
  await p.route('**/api/inspect',r=>{
    requests.push(r.request().postDataJSON().url)
    return r.fulfill({json:sample})
  })
  await p.route('**/api/source',r=>{errors.push('unrequested media');return r.abort()})
  await p.route('**/api/save/*',r=>{
    requests.push(r.request().url())
    return r.fulfill({headers:{'Content-Disposition':'attachment; filename="selected.m4a"'},contentType:'audio/mp4',body:'selected bytes'})
  })
  await p.route('https://**/*',r=>{
    requests.push([r.request().method(),r.request().url()])
    return r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Content-Length':String(image.length)},contentType:'image/png',body:image})
  })
  try{
    await p.goto(origin)
    assert.equal(await paste('not a URL'),'')
    await p.waitForSelector('#feedback.error')
    assert.equal(await paste('https://youtu.be/Abc12345678?si=secret'),'#/download')
    await p.waitForSelector('#openAsset')
    assert.match(await p.innerText('#assetDetails'),/10:02:38/)
    assert.equal(await p.locator('video,audio').count(),0)
    await p.click('#edition')
    await p.locator('#editionOptions [role=option]').last().click()
    assert.deepEqual(requests,[post.url])
    const event=p.waitForEvent('download')
    await p.click('#saveAsset')
    const saved=await event
    assert.equal(saved.suggestedFilename(),'selected.m4a')
    assert.equal(String(await readFile(await saved.path())),'selected bytes')
    assert.equal(requests[1],origin+'/api/save/'+sample.choices[1].key)
    await p.click('#done')
    await p.waitForURL(origin+'/')
    const link='https://files.example/private.png?key=abc!'
    assert.equal(await paste(link),'#/download')
    await p.waitForSelector('#offer:not([hidden])')
    assert.deepEqual(requests.slice(2),[['HEAD',link]])
    await p.click('#openAsset')
    await p.waitForSelector('#media img')
    assert.deepEqual(requests.slice(2),[['HEAD',link],['GET',link]])
    await p.click('#done')
    await p.waitForURL(origin+'/')
    await p.route('**/api/local',r=>r.fulfill({json:{local:false}}))
    await p.route('https://www.youtube.com/oembed?*',r=>{
      const address=new URL(r.request().url())
      requests.push(address.searchParams.get('url'))
      return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{title:'A film',author_name:'Kitty',html:'<iframe src="https://hidden.invalid/"></iframe>',thumbnail_url:'https://hidden.invalid/poster.png'}})
    })
    assert.equal(await paste('A film https://youtu.be/Abc12345678?si=private'),'#/download')
    await p.waitForSelector('#offer:not([hidden])')
    assert.equal(await p.innerText('#assetTitle'),'A film')
    assert.equal(await p.innerText('#assetDetails'),'Kitty')
    assert.equal(await p.isVisible('#saveAsset'),false)
    assert.equal(await p.innerText('#openAsset'),'Play on YouTube')
    assert.deepEqual(requests.slice(4),[post.url])
    assert.deepEqual(errors,[])
    console.log('Passed immediate paste, one metadata check, explicit original save, no eager media and signed URL preservation.')
  }finally{await p.close()}
}
