// No live sites. Exercise the built UI against absent, broken and healthy hosts.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

export async function checkFallbacks(browser,mp4){
  const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'})
  const origin='https://kittykit.app'
  const headers={'Access-Control-Allow-Origin':'*'}
  const calls=[],errors=[]
  const png=await readFile('public/art/icon-192.png')
  const readme=Buffer.from('# That other cat\n')
  const packaged='https://packaged-media.redd.it/example12/pb/m2-res_720p.mp4?m=DASHPlaylist.mpd&var=ABC%2B1'
  const demo='https://v.redd.it/example12/'
  const post='https://x.com/example/status/1234567890123456789'
  const photo='https://pbs.twimg.com/media/publicPic.png'
  const github='https://github.com/example/project/blob/main/README.md'
  page.setDefaultTimeout(9000)
  await page.addInitScript(()=>{Object.defineProperty(navigator,'globalPrivacyControl',{value:true});Object.defineProperty(window,'EventSource',{value:undefined})})
  page.on('pageerror',error=>errors.push(error.message))
  try{
    await page.route('**/*',async r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.origin===origin)return r.fulfill({path:resolve('dist','.'+(u.pathname==='/send'?'/index.html':u.pathname))})
      if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{...headers,'Access-Control-Allow-Headers':'content-type'}})
      if(u.hostname==='kittykit-225c0-default-rtdb.firebaseio.com' && u.pathname==='/leaderboard/total.json' && req.method()==='GET')return r.fulfill({headers,json:0})
      calls.push(u.href)
      const send=(contentType,body)=>r.fulfill({headers,contentType,body})
      if(u.href===demo+'DASHPlaylist.mpd')return send('application/dash+xml',`<MPD><Period><AdaptationSet>
        <Representation mimeType="video/mp4"><BaseURL>https://external.example.org/private.mp4</BaseURL></Representation>
        <Representation mimeType="video/mp4"><BaseURL>CMAF_480.mp4</BaseURL></Representation>
        <Representation mimeType="video/mp4"><BaseURL>CMAF_720.mp4</BaseURL></Representation>
      </AdaptationSet></Period></MPD>`)
      if(u.href===demo+'CMAF_720.mp4')return send('text/html','<html>Expired link</html>')
      if(u.href===demo+'CMAF_480.mp4'||u.href===packaged)return send('video/mp4',mp4)
      if(u.hostname==='v.redd.it')return send('application/dash+xml','<MPD><Period><ContentProtection/><Representation mimeType="video/mp4"><BaseURL>DASH_720.mp4</BaseURL></Representation></Period></MPD>')
      if(u.hostname==='api.vxtwitter.com')return r.fulfill({headers,json:{tweetID:'1234567890123456789',media_extended:[
        {type:'image',url:'https://foreign.example.org/media/tracker.jpg'},
        {type:'image',url:photo}]}})
      if(u.href===photo+'?name=orig')return send('image/png',png)
      if(u.hostname==='api.github.com'){
        assert.equal(req.headers().accept,'application/vnd.github.raw+json')
        assert.equal(u.href,'https://api.github.com/repos/example/project/contents/README.md?ref=main')
        return send('application/vnd.github.raw+json',readme)
      }
      if(u.href==='https://commons.wikimedia.org/w/rest.php/v1/file/Photo.png')
        return r.fulfill({headers,json:{original:{url:'https://upload.wikimedia.org/wikipedia/commons/1/1a/Photo.png?utm_source=fixture'}}})
      if(u.href==='https://upload.wikimedia.org/wikipedia/commons/1/1a/Photo.png')return send('image/png',png)
      return r.abort()
    })
    async function load(url,expected){
      calls.length=0
      await page.goto(origin+'/send#url='+encodeURIComponent(url))
      await page.waitForSelector('#download[href],.unavailable')
      if(!expected){assert.equal(await page.locator('#download[href]').count(),0);return}
      const a=page.locator('#download[href]')
      assert.equal(await a.count(),1,JSON.stringify(calls))
      const bytes=await a.evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())))
      assert(Buffer.from(bytes).equals(expected),url)
    }
    await load(demo,mp4)
    assert.deepEqual(calls,[demo+'DASHPlaylist.mpd',demo+'CMAF_720.mp4',demo+'CMAF_480.mp4'])
    await load('https://v.redd.it/protected')
    assert.deepEqual(calls,['https://v.redd.it/protected/DASHPlaylist.mpd'])
    await load(packaged,mp4)
    assert.deepEqual(calls,[packaged])
    await load(post+'/photo/1',png)
    assert(!calls.some(url=>url.includes('foreign.example.org')))
    await load(github+'?utm_source=nope',readme)
    assert.equal(calls.length,2)
    assert(!calls.some(url=>url.includes('nope')))
    await load('https://commons.wikimedia.org/wiki/File:Photo.png',png)
    assert.equal(calls.length,3)
    assert.deepEqual(errors,[])
    console.log('Passed Reddit quality fallback, protected stream rejection, signed URL preservation, X photo, GitHub and Commons recovery.')
  }finally{await page.close()}
}
