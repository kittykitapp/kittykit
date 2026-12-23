import './ui.js'
import {incoming, shortcutInput} from './platform'
import {begin,setupAnalytics,track} from './analytics'
import {encode} from './prepare'
import {kindOf} from './files'
import {openLink,showFile} from './preview'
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
if(import.meta.env.MODE==='trial'){
  document.querySelector('#privacy p')!.append(' The preview counter lasts for this tab.')
  if(import.meta.env.VITE_SAMPLE_RESOLVER==='enabled'){
    document.querySelector('#privacy p')!.append(' The Airrack test checks one fixed video through Cloudflare.')
  }
}else setupAnalytics()
const portable = import.meta.env.MODE==='trial' || import.meta.env.MODE === 'standalone' || import.meta.env.MODE === 'design-kit'
const localPreview = ['localhost','127.0.0.1'].includes(location.hostname) && location.pathname.startsWith('/preview/')
if(import.meta.env.PROD && !localPreview && !portable && 'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').catch(()=>window.kittyWarn('Sharing isn’t available. Reopen KittyKit online.'))
}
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
    track('link_submit')
    await openLink(data.link)
  }catch(error){window.kittyWarn((error as Error).message)}
}
if (!portable) {
  void readShare()
  window.addEventListener('hashchange',readShare)
}
