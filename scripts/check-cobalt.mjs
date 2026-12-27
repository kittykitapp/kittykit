// Exercise a deployment with an explicitly configured endpoint. Never contact
// a public Cobalt instance and never put the fixture origin in dist/.
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {readFile} from 'node:fs/promises'

export async function checkCobalt(browser,mp4){
  const host='https://cobalt.example.org'
  const server=await createServer({configFile:false,mode:'videos',logLevel:'error',
    define:{'import.meta.env.VITE_KITTYKIT_COBALT_ORIGIN':JSON.stringify(host)},
    optimizeDeps:{exclude:['@ffmpeg/ffmpeg','@ffmpeg/core']},
    server:{host:'127.0.0.1',port:0,hmr:false}})
  const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'})
  try{
    await server.listen()
    const local='http://127.0.0.1:'+server.httpServer.address().port
    page.setDefaultTimeout(12000)
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'}
    const post='https://www.reddit.com/r/example/comments/abc123/'
    const png=await readFile('public/art/icon-192.png')
    const requests=[],errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true}))
    let mode='video'
    await page.route('https://**/*',r=>{
      const req=r.request(),url=new URL(req.url())
      if(req.method()==='OPTIONS')return r.fulfill({status:204,headers})
      if(url.origin==='https://crrvvh33-hteeg.hf.space')return r.fulfill({headers,json:{ok:false}})
      if(url.origin!==host){errors.push(url.hostname);return r.abort()}
      requests.push(url.pathname)
      if(url.pathname==='/tunnel')return r.fulfill({headers,contentType:mode==='video'?'video/mp4':'image/png',body:mode==='video'?mp4:png})
      assert.equal(req.headers().accept,'application/json')
      assert.equal(req.headers().referer,undefined)
      assert.equal(req.headers().cookie,undefined)
      assert.equal(req.postDataJSON().url,post)
      const link=host+'/tunnel?id=item'
      const json=mode==='video'?{status:'tunnel',filename:'test.mp4',url:link}
        :mode==='picker'?{status:'picker',picker:[{type:'photo',url:link},{type:'video',url:'https://unexpected.example.org/file.mp4'}]}
        :{status:'redirect',url:'https://unexpected.example.org/evil',filename:'test.mp4'}
      return r.fulfill({headers,json})
    })
    for(mode of ['video','picker','invalid']){
      await page.goto(local+'/?test='+mode+'#url='+encodeURIComponent(post+'?share=secret'))
      await page.waitForSelector('.unavailable,#download[href]')
      if(mode==='invalid'){
        assert.equal(await page.locator('#download[href]').count(),0)
        continue
      }
      const data=await page.locator('#download[href]').evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())))
      assert(Buffer.from(data).equals(mode==='video'?mp4:png))
    }
    assert.deepEqual(requests,['/','/tunnel','/','/tunnel','/'])
    assert.deepEqual(errors,[])
    console.log('Passed approved Cobalt fallback with synthetic video, photo, cleaned URLs and rejection of foreign destinations.')
  }finally{await page.close();await server.close()}
}
