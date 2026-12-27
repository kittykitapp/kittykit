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
  const fb='https://www.facebook.com/watch/?v=123456789012345'
  const share='https://www.facebook.com/share/v/tEsT1234/'
  const cdn='https://video-test1-1.xx.fbcdn.net/o1/v/t2/f2/m266/example.mp4?oh=sign&oe=expiry'
  const clip='https://clipdrop-ten-sage.vercel.app/api/v1/download'
  const redes='https://redes-download.up.railway.app/api/extract'
  const backup='https://save.brianrianrehan.com/api/v1/'
  let fbCase='direct'
  page.setDefaultTimeout(9000)
  await page.addInitScript(()=>{Object.defineProperty(navigator,'globalPrivacyControl',{value:true});Object.defineProperty(window,'EventSource',{value:undefined})})
  page.on('pageerror',error=>errors.push(error.message))
  try{
    await page.route('**/*',async r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.origin===origin)return r.fulfill({path:resolve('dist','.'+(u.pathname==='/send'?'/index.html':u.pathname))})
      if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{...headers,'Access-Control-Allow-Headers':'content-type'}})
      if(u.hostname==='kittykit-225c0-default-rtdb.firebaseio.com' && u.pathname==='/leaderboard/total.json' && req.method()==='GET')return r.fulfill({headers,json:0})
      if(u.href===redes && fbCase!=='redes')return r.abort()
      calls.push(u.href)
      const send=(contentType,body)=>r.fulfill({headers,contentType,body})
      const json=body=>r.fulfill({headers,json:body})
      if(u.hostname==='www.redirectcheck.org'){
        const {url}=req.postDataJSON()
        assert.equal(url,share)
        const to=fbCase==='offsite'?post:fb+'&mibextid=ignored'
        return json({url,redirects:[{from:url,to}]})
      }
      if(u.href===clip){
        assert.deepEqual(req.postDataJSON(),{url:fb})
        const source_url=fb.replace('www.','')+(['wrong','redes'].includes(fbCase)?'9':'')
        const url=fbCase==='foreign'?cdn.replace('.net/', '.net.example.org/'):cdn
        return json({ok:true,platform_id:'facebook',kind:'video',duration_seconds:1,source_url,
          downloads:[{type:'video',format:'MP4',quality:'MP4',label:'Download file',url}]})
      }
      if(u.href===cdn)return fbCase==='broken'?send('text/html','Expired'):send('video/mp4',mp4)
      if(u.href===redes){
        assert.deepEqual(req.postDataJSON(),{url:fb})
        return json({success:true,platform:'facebook',original_url:fb,duration:1,
          formats:[{format_id:'sd',ext:'mp4',url:cdn,http_headers:{'X-Fixture':'do not copy'}}]})
      }
      if(u.href===backup+'info' && req.postDataJSON().url!==post){
        assert.deepEqual(req.postDataJSON(),{url:fb})
        if(fbCase==='redes')return r.abort()
        return json({success:true,data:{id:fbCase==='wrong'?'987654321098765':'123456789012345',
          durationSeconds:1,formats:[{formatId:'sd',ext:'mp4',hasVideo:false,hasAudio:false}]}})
      }
      if(u.href===backup+'download?wait=true&download=true'){
        assert.deepEqual(req.postDataJSON(),{url:fb,format:'video',quality:'best',outputFormat:'mp4'})
        return send('video/mp4',mp4)
      }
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
      await page.waitForSelector('#download[href],.unavailable,.fileHandoff')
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
    await load('https://m.facebook.com/Page/videos/123456789012345/?tracking=hidden',mp4)
    assert.deepEqual(calls,[clip,cdn])
    await load(share+'?mibextid=hidden',mp4)
    assert.deepEqual(calls.slice(1),[clip,cdn])
    fbCase='foreign'
    await load('https://www.facebook.com/reel/123456789012345/',mp4)
    assert.deepEqual(calls,[clip,backup+'info',backup+'download?wait=true&download=true'])
    fbCase='broken'
    await load(fb+'&tracking=hidden',mp4)
    assert.deepEqual(calls,[clip,cdn,backup+'info',backup+'download?wait=true&download=true'])
    fbCase='redes'
    await load('https://facebook.com/watch%3Fv%3D123456789012345',mp4)
    assert(calls.includes(redes) && calls.includes(cdn))
    fbCase='wrong'
    await load('https://facebook.com/video.php?v=123456789012345')
    assert.deepEqual(calls,[clip,backup+'info'])
    fbCase='offsite'
    await load(share)
    assert(calls.every(u=>['www.redirectcheck.org','api.domainee.dev'].includes(new URL(u).hostname)))
    for(const url of [fb+'&v=9999999999',fb+'&access_token=secret','https://www.facebook.com/groups/123456789/videos/123456789012345/']){
      await load(url)
      assert(!calls.some(u=>u===clip || u.startsWith(backup)))
    }
    console.log('Passed Facebook video, Reel, share, ID checks, file rejection and recovery.')
    assert.deepEqual(errors,[])
    console.log('Passed Reddit quality fallback, protected stream rejection, signed URL preservation, X photo, GitHub and Commons recovery.')
  }finally{await page.close()}
}
