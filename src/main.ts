import './ui.js'
import {publicPost, social} from './links'
import {incoming, extractLink, shortcutInput} from './platform'
import {setupAnalytics, track} from './analytics'
import type {Output} from './media'
import type {prepare} from './prepare'

declare global {
  interface Window {
    openKittyAsset:(link:string,signal:AbortSignal,status:(s:string)=>void)=>Promise<File|void>
    openKittyFile:(file:File)=>void
    kittyReady:()=>void
    kittyWarn:(message:string)=>void
    kittyEvent:(name:string)=>void
  }
}
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const panel=el<HTMLDialogElement>('local')
const media=el('media'), saves=el('saves'), status=el('converting')
const picker=el<HTMLInputElement>('picker')
const urls:string[]=[]
let job=new AbortController()

function reset(){
  job.abort()
  job=new AbortController()
  media.querySelector('video,audio')?.removeAttribute('src')
  media.replaceChildren()
  saves.replaceChildren()
  for(const u of urls.splice(0)) URL.revokeObjectURL(u)
  picker.value=''
  status.textContent=''
}
panel.onclose=reset
el('done').onclick=()=>panel.close()
window.addEventListener('pagehide',()=>{panel.close();reset()})
function addSave(blob:Blob,name:string,label:string){
  const a=document.createElement('a')
  a.download=name
  a.href=URL.createObjectURL(blob)
  urls.push(a.href)
  a.textContent='Save '+label+' · '+(blob.size/1048576).toFixed(2)+' MB'
  a.onclick=()=>track('save_tap')
  saves.append(a)
  return a.href
}
function display(src:string,type:string,name:string){
  const kind=type.startsWith('image/')?'img':type.startsWith('audio/')?'audio':'video'
  const player=document.createElement(kind)
  if(player instanceof HTMLMediaElement){
    player.controls=true
    if(player instanceof HTMLVideoElement)player.playsInline=true
  }else player.alt=name
  player.onerror=()=>{if(media.contains(player))status.textContent='Your browser can’t preview this format. Try a converted copy.'}
  player.src=src
  media.replaceChildren(player)
  el('name').textContent=name
  if(!panel.open)panel.showModal()
  track('preview_open')
  return player
}
function saveOutput(file:Output){
  return addSave(file.blob,file.name,file.format.toUpperCase()+(file.resolution?' '+file.resolution+'p':''))
}
function imageOptions(img:HTMLImageElement,file:File,signal:AbortSignal){
  for(const format of ['png','jpeg','webp']){
    if(file.type==='image/'+format)continue
    const button=document.createElement('button')
    button.textContent='Make '+format.toUpperCase()
    saves.append(button)
    button.onclick=async()=>{
      button.disabled=true
      try{
        await img.decode()
        signal.throwIfAborted()
        const canvas=document.createElement('canvas')
        if(img.naturalWidth*img.naturalHeight>32000000) throw Error('Too large')
        canvas.width=img.naturalWidth
        canvas.height=img.naturalHeight
        const ctx=canvas.getContext('2d')!
        if(format==='jpeg'){
          ctx.fillStyle='white'
          ctx.fillRect(0,0,canvas.width,canvas.height)
        }
        ctx.drawImage(img,0,0)
        const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/'+format,.93))
        signal.throwIfAborted()
        if(!blob||blob.type!=='image/'+format)throw Error('Unsupported')
        addSave(blob,file.name.replace(/\.[^.]+$/,'')+'.'+format,format.toUpperCase())
        button.remove()
        track('export_ready')
      }catch{
        if(!signal.aborted){
          status.textContent='This image couldn’t be converted here. Try a smaller file or another format.'
          button.disabled=false
          track('export_error')
        }
      }
    }
  }
}
async function prepareMedia(source:File,signal:AbortSignal,onFirst:(out:Output)=>void,progress:(text:string)=>void){
  const api=await import('./prepare')
  const rows=new Map<string|number,HTMLElement>()
  const view:Parameters<typeof prepare>[2]={
    progress:(pct,label)=>{if(!signal.aborted)progress(label+(pct>0?' '+pct+'%':''))},
    preview(first,others){
      onFirst(first)
      status.textContent=''
      for(const key of others){
        const row=document.createElement('span')
        rows.set(key,row)
        saves.append(row)
      }
    },
    preparing(key,label){rows.get(key)!.textContent=(key==='mp3'?'MP3':key+'p')+' · '+label},
    complete(key,file){rows.get(key)?.remove();saveOutput(file);track('export_ready')},
    failed(key,message){rows.get(key)!.textContent=message;track('export_error')}
  }
  await api.prepare(source,signal,view)
}
window.openKittyFile=file=>{
  reset()
  const {signal}=job
  const src=addSave(file,file.name,'original')
  const player=display(src,file.type,file.name)
  if(player instanceof HTMLImageElement)return imageOptions(player,file,signal)
  prepareMedia(file,signal,out=>{
    const converted=saveOutput(out)
    if(player.error)display(converted,out.blob.type,out.name)
    track('export_ready')
    if(out.format==='mp4' && out.resolution)sizeOptions(file,out.resolution,signal)
  },text=>status.textContent=text).catch(error=>{
    if(!signal.aborted){status.textContent=error.message;track('export_error')}
  })
}
function sizeOptions(file:File,original:number,signal:AbortSignal){
  for(const resolution of [1080,720,480,360,240,144].filter(size=>size<original)){
    const button=document.createElement('button')
    button.textContent='Make '+resolution+'p'
    button.className='resize'
    saves.append(button)
    button.onclick=async()=>{
      const controls=saves.querySelectorAll<HTMLButtonElement>('.resize')
      controls.forEach(control=>control.disabled=true)
      let wasm=''
      try{
        const {convert,converterURL}=await import('./media')
        wasm=await converterURL(signal)
        const result=await convert({file,resolution},'mp4',wasm,signal,(pct,label)=>{
          if(!signal.aborted)status.textContent=label+(pct>0?' '+pct+'%':'')
        })
        signal.throwIfAborted()
        saveOutput(result)
        button.remove()
        track('export_ready')
        status.textContent=''
      }catch{
        if(!signal.aborted){
          status.textContent='I couldn’t make that size on this device.'
          track('export_error')
        }
      }finally{
        if(wasm.startsWith('blob:'))URL.revokeObjectURL(wasm)
        controls.forEach(control=>control.disabled=false)
      }
    }
  }
}
async function validate(file:File,signal:AbortSignal){
  const kind=file.type.split('/')[0]
  if(!file.size||!['image','audio','video'].includes(kind)||file.type==='image/svg+xml')throw Error('I need a direct link to a photo, song or clip.')
  const player=document.createElement(kind==='image'?'img':kind==='audio'?'audio':'video')
  const url=URL.createObjectURL(file)
  try{
    await new Promise<void>((resolve,reject)=>{
      const fail=()=>reject(Error('That file won’t open. Try another link.'))
      signal.addEventListener('abort',fail,{once:true})
      player.onerror=fail
      if(player instanceof HTMLImageElement)player.onload=()=>resolve()
      else player.onloadedmetadata=()=>resolve()
      player.src=url
    })
  }finally{player.removeAttribute('src');URL.revokeObjectURL(url)}
}
window.openKittyAsset=async(link,signal,progress)=>{
  if(social(new URL(link).hostname))throw Error('This is a post page. The site doesn’t provide a browser-readable file here.')
  const {download}=await import('./media')
  const timeout=AbortSignal.timeout(90000)
  const request=AbortSignal.any([signal,timeout])
  try{
    const {file}=await download(link,request,(pct,text)=>{if(pct>=0)progress(text+'…')})
    try{
      await validate(file,request)
    }catch(error){
      request.throwIfAborted()
      if(!file.size||!(/^(audio|video)\//.test(file.type)||file.type==='application/octet-stream'))throw error
      // Let FFmpeg inspect containers the browser cannot play natively.
      const {converterURL,convert}=await import('./media')
      progress('Checking the media tracks…')
      const wasm=await converterURL(request)
      try{
        const out=await convert({file},'preview',wasm,request,(pct,label)=>progress(label))
        request.throwIfAborted()
        reset()
        addSave(file,file.name,'original')
        display(saveOutput(out),out.blob.type,out.name)
        window.kittyReady()
        if(out.format==='mp4'&&out.resolution)sizeOptions(file,out.resolution,job.signal)
        if(out.format==='mp4'&&out.hasAudio){
          const current=job.signal
          const button=document.createElement('button')
          button.textContent='Make MP3'
          saves.append(button)
          button.onclick=async()=>{
            button.disabled=true
            let core=''
            try{
              core=await converterURL(current)
              const audio=await convert({file},'mp3',core,current,(_n,text)=>status.textContent=text)
              current.throwIfAborted()
              saveOutput(audio)
              button.remove()
              status.textContent=''
              track('export_ready')
            }catch{
              if(!current.aborted){button.disabled=false;status.textContent='Audio export failed.'}
            }finally{if(core.startsWith('blob:'))URL.revokeObjectURL(core)}
          }
        }
        return
      }finally{if(wasm.startsWith('blob:'))URL.revokeObjectURL(wasm)}
    }
    request.throwIfAborted()
    window.kittyReady()
    return file
  }catch(error){
    if(timeout.aborted)throw Error('That source took too long. Try again.')
    throw error
  }
}
window.kittyEvent=track
setupAnalytics()
if(import.meta.env.PROD && 'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').catch(()=>window.kittyWarn('Sharing isn’t available. Reopen KittyKit online.'))
}
const input=document.querySelector<HTMLInputElement>('form input')!
// Normalize shared captions and preserve automatic post handling after paste.
input.addEventListener('paste',event=>{
  const text=event.clipboardData?.getData('text/plain')
  if(!text)return
  const link=extractLink(text)
  if(!link || !publicPost(link))return
  event.preventDefault()
  input.value=link
  input.dispatchEvent(new Event('input'))
  input.form?.requestSubmit()
})
async function readShare(){
  try{
    const data=shortcutInput() ?? await incoming()
    if(data instanceof File)return window.openKittyFile(data)
    if(typeof data==='string'){
      input.value=extractLink(data)
      input.focus()
      if(!input.value)window.kittyWarn('Share a file or a direct link.')
      else if(publicPost(input.value)||/^https:\/\/[^\s]+\.(mp4|mov|m4v|webm|mkv|mp3|m4a|ogg|wav|aac|flac|png|jpe?g|webp)(?:[?#]|$)/i.test(input.value))input.form?.requestSubmit()
    }
  }catch(error){window.kittyWarn((error as Error).message)}
}
void readShare()
window.addEventListener('hashchange',readShare)
window.addEventListener('pagehide',()=>{input.value=''})
