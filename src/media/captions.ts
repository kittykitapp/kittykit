import {FFmpeg,FFFSType} from '@ffmpeg/ffmpeg'
import coreURL from '@ffmpeg/core?url'
import {converterURL} from './media'
import {track} from '../analytics/analytics'
import type {TranscribeResult} from '@fugood/node-whisper-wasm'

type Cue={start:number,end:number,text:string}
type Report=(text:string)=>void
const options=['-v','error','-protocol_whitelist','file']
const source='/input/source'

function readTime(stamp:string){
  const [hours,minutes,seconds,ms]=stamp.split(/[:,]/).map(Number)
  return ((hours*60+minutes)*60+seconds)*1000+ms
}
function clean(text:string){
  return text.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim()
}
function readSrt(raw:string){
  const cues:Cue[]=[]
  for(const block of raw.trim().split(/\r?\n\r?\n/)){
    const match=block.match(/(\d+:\d\d:\d\d,\d{3}) --> (\d+:\d\d:\d\d,\d{3})[^\n]*\n([\s\S]+)/)
    if(!match)continue
    const start=readTime(match[1]),end=readTime(match[2]),text=clean(match[3])
    if(end>start && text)cues.push({start,end,text})
  }
  return cues
}
function stamp(time:number,separator:string){
  const seconds=Math.floor(time/1000)
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
    .map(n=>String(n).padStart(2,'0')).join(':')+separator+String(time%1000).padStart(3,'0')
}
function render(cues:Cue[],ext:string){
  if(ext==='txt')return cues.map(cue=>cue.text).join('\n')+'\n'
  const vtt=ext==='vtt',sep=vtt?'.':','
  return (vtt?'WEBVTT\n\n':'')+cues.map(({start,end,text},i)=>{
    const label=vtt?'':(i+1)+'\n'
    return label+stamp(start,sep)+' --> '+stamp(end,sep)+'\n'+text.replaceAll('-->','→')+'\n'
  }).join('\n')
}

// WorkerFS reads the source in slices. Never copy a full movie or a full
// decoded soundtrack into memory to find subtitles.
async function readMedia<T>(file:File,signal:AbortSignal,read:(ff:FFmpeg)=>Promise<T>){
  signal.throwIfAborted()
  const url=await converterURL(signal)
  const ff=new FFmpeg()
  signal.addEventListener('abort',ff.terminate,{once:true})
  try{
    signal.throwIfAborted()
    await ff.load({coreURL,wasmURL:url})
    await ff.createDir('/input')
    await ff.mount(FFFSType.WORKERFS,{blobs:[{name:'source',data:file}]},'/input')
    return await read(ff)
  }finally{
    signal.removeEventListener('abort',ff.terminate)
    ff.terminate()
    if(url.startsWith('blob:'))URL.revokeObjectURL(url)
  }
}
async function inspect(file:File,signal:AbortSignal){
  return readMedia(file,signal,async ff=>{
    await ff.ffprobe([...options,'-show_entries','stream=index,codec_type,duration:format=duration','-of','json','-o','streams.json',source])
    const {streams,format}=JSON.parse(String(await ff.readFile('streams.json','utf8'))) as {
      streams:{index:number,codec_type:string,duration?:string}[],format?:{duration?:string}
    }
    const audio=streams.find(t=>t.codec_type==='audio')
    const duration=Number(audio?.duration)||Number(format?.duration)
    for(const t of streams.filter(t=>t.codec_type==='subtitle')){
      const path='track'+t.index+'.srt'
      if(await ff.exec([...options,'-i',source,'-map','0:'+t.index,'-c:s','srt',path])!==0)continue
      const cues=readSrt(String(await ff.readFile(path,'utf8')))
      if(cues.length)return {audio,duration,cues}
    }
    return {audio,duration,cues:[]}
  })
}
async function transcribe(file:File,duration:number,signal:AbortSignal,report:Report){
  const worker=new Worker(new URL('./speech.worker.ts',import.meta.url),{type:'module'})
  function send(pcm:Int16Array<ArrayBuffer>|null){
    signal.throwIfAborted()
    return new Promise<TranscribeResult['segments']>((resolve,reject)=>{
      const stop=()=>finish(signal.reason)
      const timer=setTimeout(()=>finish(Error('This is taking too long. Try again on a faster connection or device.')),180000)
      function finish(error?:Error,result:TranscribeResult['segments']=[]){
        clearTimeout(timer)
        signal.removeEventListener('abort',stop)
        if(error)reject(error)
        else resolve(result)
      }
      signal.addEventListener('abort',stop,{once:true})
      worker.onerror=e=>{e.preventDefault();finish(Error('Couldn’t start the speech model in this browser.'))}
      worker.onmessage=({data})=>finish(data.error?Error(data.error):undefined,data.segments)
      worker.postMessage(pcm,pcm?[pcm.buffer]:[])
    })
  }
  const cues:Cue[]=[]
  try{
    report('Loading the speech model…')
    await send(null)
    await readMedia(file,signal,async ff=>{
      const step=30
      for(let start=0;start<duration;start+=step){
        signal.throwIfAborted()
        report('Transcribing on this device… '+Math.floor(start/duration*100)+'%')
        const status=await ff.exec([...options,'-ss',String(start),'-i',source,'-map','0:a:0',
          '-t',String(step),'-ac','1','-ar','16000','-f','s16le','audio.pcm'])
        if(status!==0)throw Error('Couldn’t read the soundtrack in this file.')
        const bytes=await ff.readFile('audio.pcm')
        await ff.deleteFile('audio.pcm')
        if(typeof bytes==='string' || !(bytes.buffer instanceof ArrayBuffer))throw Error('Couldn’t read this audio.')
        const pcm=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2)
        // Do not ask a speech model to fill silent gaps.
        if(!pcm.some(v=>Math.abs(v)>40))continue
        const limit=Math.round(Math.min(step,duration-start,pcm.length/16000)*1000)
        for(const segment of await send(pcm)){
          const text=clean(segment.text)
          const from=Math.max(0,Math.round(segment.t0)),to=Math.min(limit,Math.round(segment.t1))
          if(!text || !(from<to) || (segment.noSpeechProb??0)>.8)continue
          cues.push({text,start:start*1000+from,end:start*1000+to})
        }
      }
    })
    if(!cues.length)throw Error('Kitty couldn’t hear clear speech in this file.')
    return cues
  }finally{worker.terminate()}
}

async function cachesAvailable(){
  try{
    if(!await caches.has('kittykit-speech-v1'))return false
    return (await (await caches.open('kittykit-speech-v1')).keys()).length>0
  }catch{return false}
}

export function captionButton(file:File,player:HTMLMediaElement,view:AbortSignal){
  if(view.aborted)return
  const open=document.createElement('button')
  open.id='captions'
  open.innerHTML='<span aria-hidden="true">CC</span> Subtitles &amp; Transcript'
  open.setAttribute('aria-haspopup','dialog')
  document.getElementById('converting')!.after(open)
  const dialog=document.createElement('dialog')
  dialog.id='captionPanel'
  dialog.setAttribute('aria-labelledby','captionTitle')
  dialog.innerHTML=`<h3 id="captionTitle" tabindex="-1" autofocus>Subtitles &amp; Transcript</h3>
    <button class="dismiss" aria-label="Close">×</button>
    <p role="status"></p><div class="words" tabindex="0" dir="auto" hidden></div>
    <div class="downloads"></div><button class="generate" hidden>Transcribe</button>`
  document.body.append(dialog)
  const message=dialog.querySelector('p')!
  const words=dialog.querySelector<HTMLElement>('.words')!
  const downloads=dialog.querySelector<HTMLElement>('.downloads')!
  const generate=dialog.querySelector<HTMLButtonElement>('.generate')!
  const urls:string[]=[]
  let duration=0
  let job:AbortController|undefined
  function show(cues:Cue[],generated:boolean){
    generate.hidden=true
    message.textContent=generated?'Transcribed on this device. Check the words and timing before publishing.':'Found subtitles in your file.'
    words.textContent=render(cues,'txt')
    words.hidden=false
    for(const [ext,label] of [['txt','Transcript · TXT'],['srt','SRT'],['vtt','VTT']]){
      const a=document.createElement('a')
      a.download=file.name.replace(/\.[^.]+$/,'')+'.'+ext
      a.href=URL.createObjectURL(new Blob([render(cues,ext)],{type:ext==='vtt'?'text/vtt;charset=utf-8':'text/plain;charset=utf-8'}))
      urls.push(a.href)
      a.textContent=label
      a.setAttribute('aria-label','Download '+(ext==='txt'?'transcript':'subtitles')+' as '+ext.toUpperCase())
      a.onclick=()=>track('save_tap',{output_format:ext})
      downloads.append(a)
    }
    track('captions_ready',{engine:generated?'on_device':'browser'})
  }
  async function run(speech:boolean){
    job?.abort()
    job=new AbortController()
    const {signal}=job
    generate.hidden=true
    try{
      if(speech){
        track('transcribe_start')
        const cues=await transcribe(file,duration,signal,text=>message.textContent=text)
        signal.throwIfAborted()
        show(cues,true)
      }else{
        message.textContent='Looking for subtitles in your file…'
        const {audio,cues,duration:seconds}=await inspect(file,signal)
        duration=seconds || player.duration
        signal.throwIfAborted()
        if(cues.length)return show(cues,false)
        if(!audio || !Number.isFinite(duration) || duration<=0){
          message.textContent=audio?'Wait for the audio to load, then reopen this panel.':'This file has no readable subtitles or audio.'
          return
        }
        const cached=await cachesAvailable()
        signal.throwIfAborted()
        message.textContent='Create subtitles and a transcript on this device. '+(cached?'':'The first run downloads a 32 MB speech model. ')+'Your audio stays here.'
        generate.hidden=false
      }
    }catch(error){
      if(signal.aborted)return
      track('captions_error')
      message.textContent=speech && error instanceof Error?error.message:'Couldn’t read the tracks in this file. You can still save the original.'
      generate.hidden=!speech
    }
  }
  open.onclick=()=>{
    player.pause()
    dialog.showModal()
    track('captions_open')
    if(!urls.length)void run(false)
  }
  generate.onclick=()=>void run(true)
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  dialog.onclose=()=>job?.abort()
  view.addEventListener('abort',()=>{
    job?.abort()
    dialog.close()
    dialog.remove()
    open.remove()
    urls.forEach(url=>URL.revokeObjectURL(url))
  },{once:true})
}
