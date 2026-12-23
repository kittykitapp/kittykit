import './ui.js'
import {publicPost} from './links'
import {lookupFor} from './discovery'
import {incoming, extractLink, shortcutInput} from './platform'
import {setupAnalytics, track} from './analytics'
import {encode} from './prepare'
import {showFile} from './preview'

declare global {
  interface Window {
    openKittyAsset:(link:string,signal:AbortSignal,status:(s:string)=>void)=>Promise<File|void>
    openKittyFile:(file:File)=>void
    kittyReady:()=>void
    kittyWarn:(message:string)=>void
    kittyEvent:(name:string)=>void
  }
}
window.openKittyFile=file=>showFile(file)
async function validate(file:File,signal:AbortSignal){
  const kind=file.type.split('/')[0]
  if(!file.size||!['image','audio','video'].includes(kind)||file.type==='image/svg+xml')throw Error('I need a direct link to a photo, song or clip.')
  const player=document.createElement(kind==='image'?'img':kind==='audio'?'audio':'video')
  signal.throwIfAborted()
  const url=URL.createObjectURL(file)
  try{
    await new Promise<void>((resolve,reject)=>{
      const fail=()=>reject(Error('That file won’t open. Try another link.'))
      const ready=()=>{ signal.removeEventListener('abort', fail); resolve() }
      signal.addEventListener('abort',fail,{once:true})
      player.onerror=()=>{signal.removeEventListener('abort',fail);fail()}
      if(player instanceof HTMLImageElement)player.onload=ready
      else player.onloadedmetadata=ready
      player.src=url
    })
  }finally{player.removeAttribute('src');URL.revokeObjectURL(url)}
}
window.openKittyAsset=async(link,signal,progress)=>{
  const {download}=await import('./retrieve')
  const timeout=AbortSignal.timeout(180000)
  const request=AbortSignal.any([signal,timeout])
  try{
    const file=await download(link,request,progress)
    try{
      await validate(file,request)
    }catch(error){
      request.throwIfAborted()
      if(!file.size||!(/^(audio|video)\//.test(file.type)||file.type==='application/octet-stream'))throw error
      // Let FFmpeg inspect containers the browser cannot play natively.
      progress('Checking the media tracks…')
      const out=await encode(file,'preview',request,progress)
      request.throwIfAborted()
      showFile(file,out)
      window.kittyReady()
      return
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
function isPost(link:string){
  try {
    const url=new URL(link)
    return !url.username && !url.password && (publicPost(link) || lookupFor(url))
  } catch { return false }
}
// Normalize shared captions and preserve automatic post handling after paste.
input.addEventListener('paste',event=>{
  const text=event.clipboardData?.getData('text/plain')
  if(!text)return
  const link=extractLink(text)
  if(!link || !isPost(link))return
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
      else if(isPost(input.value)||/^https:\/\/[^\s]+\.(m3u8|mp4|mov|m4v|webm|mkv|mp3|m4a|ogg|wav|aac|flac|png|jpe?g|webp)(?:[?#]|$)/i.test(input.value))input.form?.requestSubmit()
    }
  }catch(error){window.kittyWarn((error as Error).message)}
}
void readShare()
window.addEventListener('hashchange',readShare)
window.addEventListener('pagehide',()=>{input.value=''})
