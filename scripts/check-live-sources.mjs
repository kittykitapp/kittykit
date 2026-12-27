// Opt in explicitly. These samples make real requests to the publishers and
// enabled providers. No logins, private links, analytics, or persistent files.
import {readFile,stat} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium,webkit,devices} from 'playwright'

if(!process.argv.includes('--live'))throw Error('Pass --live to check public samples against live services.')
const routes=JSON.parse(await readFile('src/sources/video-routes.json','utf8'))
const origin='https://kittykit.app'
const samples={
  ...Object.fromEntries(routes.filter(row=>row.samples.length).map(row=>[row.platform,row.samples[0].url])),
  Twitch:'https://clips.twitch.tv/TameBelovedPassionfruitRlyTho-sKqWTb5BYvbobSkk',
  Pinterest:'https://www.pinterest.com/pin/664281013778109217/',
  Dailymotion:'https://www.dailymotion.com/video/xb6j0xm',
  FacebookSecond:routes.find(row=>row.platform==='Facebook').samples[1].url,
  FacebookLegacy:'https://www.facebook.com/video.php?v=637842556329505',
  Vimeo:'https://vimeo.com/56015672',
  GIPHY:'https://giphy.com/gifs/cat-JIX9t2j0ZTN9S',
  Imgur:'https://imgur.com/OB0y6MR',
  GitHub:'https://github.com/mozilla/pdf.js/blob/master/README.md',
  Drive:'https://drive.google.com/file/d/0B9P1L--7Wd2vU3VUVlFnbTgtS2c/view',
  Dropbox:'https://www.dropbox.com/s/1ciqpmciqzdp9hu/test.pdf?dl=1',
  Vecteezy:'https://www.vecteezy.com/png/18930474-reddit-logo-png-reddit-icon-transparent-png',
  Unsplash:'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=800',
  Pexels:'https://images.pexels.com/photos/45201/kitty-cat-kitten-pet-45201.jpeg?w=800',
  OpenLibrary:'https://covers.openlibrary.org/b/id/12547191-M.jpg',
  Adobe:'https://www.adobe.com/support/products/enterprise/knowledgecenter/media/c4611_sample_explain.pdf',
  W3C:'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
  Mozilla:'https://mozilla.github.io/pdf.js/web/compressed.tracemonkey-pldi-09.pdf',
  MDN:'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  CommonsPhoto:'https://commons.wikimedia.org/wiki/File:Example.jpg',
  RedditPhoto:'https://www.reddit.com/r/DubaiPetrolHeads/s/NGeZwE4h9Q',
  XPhoto:'https://x.com/NASAWebb/status/1546621080298835970/photo/1',
  RedditClip:'https://v.redd.it/1wgaln5zyzih1',
}
const filters=process.argv.slice(2).filter(k=>!k.startsWith('--'))
if(process.argv.includes('--pair2jeux')){
  samples.PeerTubeSecond=routes.find(row=>row.platform==='PeerTube').samples[1].url
}
const jobs=Object.entries(samples).filter(([key])=>!filters.length||filters.includes(key))
if(!jobs.length)throw Error('No matching samples')
const ios=process.argv.includes('--webkit')
const production=process.argv.includes('--production')
// Simulate an outage locally without sending a broken request to any service.
const failover=process.argv.includes('--fail-first')
function offline(sample,url){
  const host=url.hostname, path=url.pathname
  if(sample.startsWith('Facebook'))return host==='clipdrop-ten-sage.vercel.app' ||
    (process.argv.includes('--no-webdownloader') && host==='save.brianrianrehan.com') ||
    (process.argv.includes('--no-redes') && host==='redes-download.up.railway.app')
  if(sample.startsWith('PeerTube') && process.argv.includes('--pair2jeux'))return path.startsWith('/api/') && host!=='videos.pair2jeux.tube'
  if(sample==='GitHub')return host==='raw.githubusercontent.com'
  if(sample==='CommonsPhoto')return path==='/w/api.php'
  if(sample==='XPhoto')return host!=='api.vxtwitter.com' && host!=='pbs.twimg.com'
  if(sample==='X')return host!=='api.fxtwitter.com' && host!=='video.twimg.com'
  if(sample==='Bluesky')return path.endsWith('getPostThread') ||
    !/^(public\.api\.bsky\.app|plc\.directory|.+\.host\.bsky\.network|.+\.r2\.cloudflarestorage\.com)$/.test(host)
  if(sample==='TikTok')return host==='save.brianrianrehan.com'
  if(sample==='PeerTube')return host==='peertube.fr' && path.startsWith('/api/')
  if(sample==='Mastodon' && path.startsWith('/api/v1/statuses/'))return true
  return host==='crrvvh33-hteeg.hf.space'
}
const browser=await (ios?webkit:chromium).launch()
const results=[]
async function run(){
  while(jobs.length){
    const [sample,url]=jobs.shift()
    const page=await browser.newPage({...devices[ios?'iPhone 14':'Pixel 7'],deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true})
    const started=Date.now()
    const hosts=new Set()
    const result={sample,domain:new URL(url).hostname,status:'failed'}
    await page.addInitScript(()=>{Object.defineProperty(navigator,'globalPrivacyControl',{value:true});Object.defineProperty(window,'EventSource',{value:undefined})})
    await page.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(u.protocol!=='https:')return route.continue()
      if(u.origin===origin){
        const path=['/','/send'].includes(u.pathname)?'/index.html':u.pathname
        return production?route.continue():route.fulfill({path:resolve(process.env.CHECK_DIST||'dist','.'+path)})
      }
      if(/firebase|google-analytics|googletagmanager|analytics.google|googleapis\.com/.test(u.hostname))return route.abort()
      if(process.argv.includes('--no-ffx') && /^(crrvvh33-hteeg|ffxbot-ffx-video-downloader)\.hf\.space$/.test(u.hostname)){
        result.unexpectedFFX=true
        return route.abort()
      }
      if(failover && offline(sample,u)){
        hosts.add('blocked:'+u.host)
        return route.abort()
      }
      if(u.protocol==='https:')hosts.add(u.host)
      return route.continue()
    })
    try{
      const msg=Buffer.from('Shared with KittyKit 🐾\n'+url+'\n').toString('base64')
      await page.goto(origin+'/send#share64='+msg,{waitUntil:'domcontentloaded'})
      await page.waitForSelector('#download[href],#media .unavailable,.fileHandoff,#choices[open]',{timeout:95000})
      if(await page.locator('#choices[open]').count()){
        await page.click('#fetchSource')
        await page.waitForSelector('#download[href],#media .unavailable,.fileHandoff',{timeout:70000})
      }
      if(await page.locator('#download[href]').count()){
        const data=await page.locator('#download').evaluate(async a=>{
          const blob=await (await fetch(a.href)).blob()
          return {type:blob.type,bytes:blob.size}
        })
        if(data.type.startsWith('video/')){
          await page.waitForFunction(()=>{const v=document.querySelector('#media video');return v?.videoWidth>0 && v.duration>0},null,{timeout:12000})
        }
        const [file]=await Promise.all([page.waitForEvent('download',{timeout:12000}),page.click('#download',{timeout:10000})])
        if(!data.bytes || data.type==='text/html' || (await stat(await file.path())).size!==data.bytes)throw Error('Download mismatch')
        result.status='saved'
        result.type=data.type
        result.bytes=data.bytes
        await file.delete()
      }else{
        result.reason=(await page.innerText('#media')).replace(/https?:\S+/g,'[url]').replace(/\s+/g,' ').trim().slice(0,125)
      }
    }catch(e){result.reason=e.name==='TimeoutError'?'timeout':e.message.split('\n')[0].replace(/https?:\S+/g,'[url]').slice(0,82)}
    finally{
      await page.close()
      if(result.unexpectedFFX)result.status='failed'
      results.push(result)
      console.log(JSON.stringify({...result,seconds:Math.round((Date.now()-started)/100)/10,hosts:[...hosts]}))
    }
  }
}
try{await Promise.all(ios?[run()]:[run(),run()])}finally{await browser.close()}
console.log('Files saved:',results.filter(row=>row.status==='saved').length,'of',results.length,'across',new Set(results.map(row=>row.domain)).size,'hosts')
if(results.some(row=>row.status!=='saved'))process.exitCode=1
