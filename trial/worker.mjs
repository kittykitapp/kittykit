// Isolated proof for one fixed sample. No supplied URL, headers or request body
// are ever forwarded. This Worker cannot fetch media or answer general queries.
import {initSync,Ytdown} from '../node_modules/@4thel00z/ytdown/wasm/ytdown_wasm.js'
import module from '../node_modules/@4thel00z/ytdown/wasm/ytdown_wasm_bg.wasm'
initSync({module})

const sample='rboninyLdiU'
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer'}
const reply=(data,status=200)=>Response.json(data,{status,headers})
function track(f) {
  const url=new URL(f.url)
  if(url.protocol!=='https:'||!url.hostname.endsWith('.googlevideo.com')||url.port||url.username||url.password||
    url.pathname!=='/videoplayback'||!Number.isSafeInteger(f.filesize)||f.filesize<1)throw Error()
  return {url:url.href,size:f.filesize}
}

export default {
  async fetch(request){
    const url=new URL(request.url)
    if(url.pathname!=='/api/inspect'||url.search||request.method!=='POST')return reply({},404)
    if(request.headers.get('origin')!==url.origin || request.headers.get('x-kittykit-demo')!==sample ||
       Number(request.headers.get('content-length')||0)!==0)return reply({},403)
    let calls=0, denied=false
    const timeout=AbortSignal.timeout(13000)
    const client=new Ytdown(async req=>{
      const target=new URL(req.url)
      const allowed=req.method==='GET' && (target.pathname==='/iframe_api'||/^\/s\/player\/[\w.\/-]+\/base\.js$/.test(target.pathname))
        || req.method==='POST' && /^\/youtubei\/v1\/(visitor_id|player)$/.test(target.pathname)
      if(denied||!allowed||target.origin!=='https://www.youtube.com'||target.username||target.password||++calls>6)throw Error()
      const headers=new Headers()
      for(const [k,v] of req.headers||[])if(['content-type','accept','accept-language'].includes(k.toLowerCase()))headers.set(k,v)
      const res=await fetch(target.href,{method:req.method,headers,body:req.method==='POST'?req.body:undefined,
        redirect:'manual',signal:timeout})
      if([401,403,429].includes(res.status))denied=true
      if(!res.ok || Number(res.headers.get('content-length'))>5000000)throw Error()
      const body=new Uint8Array(await res.arrayBuffer())
      if(target.pathname==='/youtubei/v1/player'){
        const access=JSON.parse(new TextDecoder().decode(body)).playabilityStatus?.status
        if(access==='LOGIN_REQUIRED'){denied=true;throw Error()}
      }
      return {status:res.status,headers:[...res.headers],url:res.url,body}
    })
    try {
      const info=await client.resolve('https://www.youtube.com/watch?v='+sample)
      const formats=info.formats||[]
      const audio=formats.find(f=>f.itag===140&&!f.video&&f.audio?.codec.startsWith('mp4a'))
      const video=formats.filter(f=>!f.audio && f.video?.codec.startsWith('avc1') &&
        f.video.height<=1080 && audio && f.filesize+audio.filesize<768*1024*1024)
        .sort((a,b)=>b.video.height-a.video.height)[0]
      if(denied||info.id!==sample||info.is_live||!video||!audio)return reply({reason:denied?'restricted':'no_pair'},422)
      return reply({title:info.title,duration:Math.round(info.duration?.secs??info.duration),author:info.uploader,
        pair:{video:track(video),audio:track(audio),height:video.video.height}})
    }catch{
      return reply({reason:denied?'restricted':'unavailable'},denied?422:502)
    }finally{client.free()}
  },
}
