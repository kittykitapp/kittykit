// Inspect with yt-dlp's simulation mode. Only short-lived opaque choices reach
// the browser. A later, explicit download streams a single publisher file.
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {spawn} from 'node:child_process'

const lifetime=15*60*1000
const offers=new Map()
const options=post=>[
  '--ignore-config','--no-plugin-dirs','--no-cache-dir','--no-remote-components',
  '--js-runtimes','node:'+process.execPath,'--no-playlist','--playlist-items','1',
  '--use-extractors',post.platform==='YouTube'?'Youtube':post.platform,
  '--match-filters','!is_live','--socket-timeout','15','--retries','1',
  '--extractor-retries','1','--no-progress','--no-check-formats',
]

function start(executable,args,signal){
  signal.throwIfAborted()
  const child=spawn('python3',[executable,...args],{detached:true,stdio:['ignore','pipe','ignore']})
  const kill=()=>{
    if(!child.pid)return
    try { process.kill(-child.pid,'SIGKILL') } catch { child.kill() }
  }
  signal.addEventListener('abort',kill,{once:true})
  const exited=new Promise(resolve=>{
    child.on('error',()=>resolve(false))
    child.once('close',code=>{
      signal.removeEventListener('abort',kill)
      resolve(code===0)
    })
  })
  return {output:child.stdout,exited,kill}
}

const bytes=f=>Math.round(f.filesize||f.filesize_approx||0)
export function describe(info,post,limit){
  if((info.id!==post.id && info.display_id!==post.id)||info.is_live||info.has_drm||!Array.isArray(info.formats))return
  const formats=info.formats.filter(f=>f.protocol==='https' && !f.has_drm &&
    /^[a-zA-Z0-9_.-]{1,80}$/.test(f.format_id) && ['mp4','m4a'].includes(f.ext))
  const video=formats.filter(f=>f.ext==='mp4' && f.vcodec && f.vcodec!=='none')
  const full=video.filter(f=>f.acodec && f.acodec!=='none')
  const sound=formats.filter(f=>f.ext==='m4a' && f.vcodec==='none' && f.acodec && f.acodec!=='none').at(-1)
  const picture=video.filter(f=>f.acodec==='none' && /^avc|^h264/.test(f.vcodec)).at(0)
  const large=!(full.some(f=>bytes(f)<=limit) || (picture && sound && bytes(picture)+bytes(sound)<=limit))
  const choices=[]
  const seen=new Set()
  for(const f of [...full.reverse(),sound]){
    if(!f)continue
    const size=bytes(f)
    const res=/^\d+p$/.test(f.format_note)?f.format_note:f.height?Math.min(f.width||f.height,f.height)+'p':''
    const label=f.ext==='m4a'?'M4A · Audio':'MP4'+(res?' · '+res:'')
    if(seen.has(label))continue
    seen.add(label)
    const key=randomUUID()
    while(offers.size>=128)offers.delete(offers.keys().next().value)
    offers.set(key,{post,id:f.format_id,ext:f.ext,expires:Date.now()+lifetime})
    choices.push({key,label,size,estimated:!f.filesize})
    if(choices.length===8)break
  }
  return {title:String(info.title||post.platform).slice(0,240),duration:Math.round(info.duration||0),choices,large}
}
setInterval(()=>{
  for(const [key,item] of offers)if(item.expires<=Date.now())offers.delete(key)
},60000).unref()

// Opt-in desktop experiment. Return only a matched pair of temporary
// publisher URLs. No downloader key, redirect service or media endpoint.
export function describePair(info,post) {
  if(post.platform!=='YouTube'||info.id!==post.id||info.is_live||info.has_drm||!Array.isArray(info.formats))return
  const direct=info.formats.filter(f=>{
    if(!f||f.has_drm||f.protocol!=='https'||!Number.isSafeInteger(f.filesize)||f.filesize<=0)return false
    const url=URL.parse(f.url)
    return url?.protocol==='https:' && url.hostname.endsWith('.googlevideo.com') && !url.port &&
      !url.username && !url.password && url.pathname==='/videoplayback'
  })
  const audio=direct.find(f=>f.format_id==='140' && f.ext==='m4a' && f.vcodec==='none' && /^mp4a/.test(f.acodec))
  if(!audio)return
  const videos=direct.filter(f=>f.ext==='mp4' && f.acodec==='none' && /^(av01|avc1)/.test(f.vcodec) &&
    Number.isSafeInteger(f.height) && f.height>0 && f.height<=1080 && f.filesize!==audio.filesize && f.filesize+audio.filesize<=768*1024*1024)
  const video=videos.sort((a,b)=>b.height-a.height || a.filesize-b.filesize)[0]
  if(!video)return
  const track=f=>({url:f.url,size:f.filesize})
  return {title:String(info.title||'YouTube').slice(0,240),author:String(info.uploader||'').slice(0,90),
    duration:Math.round(info.duration||0),choices:[],pair:{video:track(video),audio:track(audio),height:video.height}}
}

export async function inspectPost(executable,post,signal,limit,direct=false){
  const job=start(executable,[...options(post),'--simulate','--dump-single-json','--',post.url],signal)
  const chunks=[]
  let total=0
  for await(const part of job.output){
    total+=part.length
    if(total>16*1024*1024){job.kill();return}
    chunks.push(part)
  }
  if(!await job.exited)return
  signal.throwIfAborted()
  const info=JSON.parse(Buffer.concat(chunks).toString())
  return direct ? describePair(info,post) : describe(info,post,limit)
}

export async function savePost(executable,key,response,signal){
  const item=offers.get(key)
  if(!item||item.expires<Date.now())return false
  const {post,id,ext}=item
  const job=start(executable,[...options(post),'--fixup','never','--no-simulate','--quiet',
    '-f',id,'-o','-','--',post.url],signal)
  let received=0
  try{
    for await(const part of job.output){
      signal.throwIfAborted()
      if(!received){
        response.writeHead(200,{
          'Content-Type':ext==='mp4'?'video/mp4':'audio/mp4',
          'Content-Disposition':'attachment; filename="'+post.platform+'-'+post.id+'.'+ext+'"',
        })
      }
      received+=part.length
      if(!response.write(part))await once(response,'drain',{signal})
    }
    if(!await job.exited||!received)throw Error('Incomplete stream')
    response.end()
    return true
  }catch(error){
    job.kill()
    if(response.headersSent)response.destroy()
    throw error
  }
}
