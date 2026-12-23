import './ui.js'
import {publicPost} from './links'
import {lookupFor} from './discovery'
import {incoming, extractLink, shortcutInput} from './platform'
import {begin,setupAnalytics,track} from './analytics'
import {encode} from './prepare'
import {kindOf} from './files'
import {openSharedLink,showFile} from './preview'
import type {Output} from './media'
import {onDevice,type Variants} from './device'

declare global {
  interface Window {
    openKittyAsset:(link:string,signal:AbortSignal,status:(s:string)=>void)=>Promise<{file:File, preview?:Output, variants?:Variants}>
    openKittyFile:(file:File,preview?:Output,variants?:Variants)=>void
    kittyWarn:(message:string)=>void
  }
}
window.openKittyFile=showFile
async function validate(file:File,signal:AbortSignal){
  const kind=kindOf(file)
  if(!file.size)throw Error('That file is empty.')
  if(!['image','audio','video'].includes(kind))return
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
    const local=await onDevice(link,request,progress)
    if(local)return local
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
      return {file,preview:out}
    }
    request.throwIfAborted()
    return {file}
  }catch(error){
    if(timeout.aborted)throw Error('That source took too long. Try again.')
    throw error
  }
}
setupAnalytics()
if (['127.0.0.1','localhost'].includes(location.hostname)) document.getElementById('localPrivacy')!.hidden=false
const localPreview = ['localhost','127.0.0.1'].includes(location.hostname) && location.pathname.startsWith('/preview/')
if(import.meta.env.PROD && !localPreview && import.meta.env.MODE !== 'design-kit' && 'serviceWorker' in navigator){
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
  input.dataset.entry='paste'
  input.form?.requestSubmit()
})
async function readShare(){
  if(location.hash==='#/download')return
  try{
    const data=shortcutInput() ?? await incoming()
    if(!data)return
    if(data instanceof File){
      begin('shared_file')
      track('share_received')
      return window.openKittyFile(data)
    }
    begin(data.method,data.link)
    track('share_received')
    await openSharedLink(data.link)
  }catch(error){window.kittyWarn((error as Error).message)}
}
if (import.meta.env.MODE !== 'design-kit') {
  void readShare()
  window.addEventListener('hashchange',readShare)
}
window.addEventListener('pagehide',()=>{input.value=''})
