import {adFreeEdition, singleFile, videoEdition} from './build'
import './ui.js'
import {setupProviders} from './providers'
import {incoming, shortcutInput} from './platform'
import {begin,setupAnalytics,track} from './analytics'
import {encode} from './prepare'
import {validate} from './files'
import {openLink,showFile} from './preview'
import type {Output} from './media'
import {onDevice,type Variants} from './device'

declare global {
  interface Window {
    openKittyAsset:(link:string,signal:AbortSignal,status:(s:string)=>void)=>Promise<{file:File, preview?:Output, variants?:Variants}>
    openKittyFile:(file:File,preview?:Output,variants?:Variants)=>AbortSignal|void
    kittyWarn:(message:string)=>void
  }
}
window.openKittyFile=showFile
async function openAsset(link:string,signal:AbortSignal,progress:(s:string)=>void){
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
setupProviders()
const trial = import.meta.env.MODE === 'trial'
if (!adFreeEdition) {
  window.openKittyAsset=openAsset
  if(trial){
    document.querySelector('#privacy p')!.append(' The preview counter lasts for this tab.')
    if(import.meta.env.VITE_SAMPLE_RESOLVER==='enabled'){
      document.querySelector('#privacy p')!.append(' The Airrack test checks one fixed video through Cloudflare.')
    }
  }else setupAnalytics()
}
const portable = trial || singleFile || import.meta.env.MODE === 'design-kit'
const localHost = ['localhost','127.0.0.1'].includes(location.hostname)
const localPreview = localHost && location.pathname.startsWith('/preview/')
if(import.meta.env.PROD && !localPreview && !portable && 'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').then(registration=>{
    if(videoEdition && localHost)watchLocalBuild(registration)
  }).catch(()=>window.kittyWarn('Sharing isn’t available. Reopen KittyKit online.'))
}

// Rebuilding the local PWA replaces the worker, but an open tab keeps
// running its old link parser. Never interrupt a share, preview or export.
function watchLocalBuild(registration:ServiceWorkerRegistration){
  const entry=document.getElementById('entry')!
  const input=entry.querySelector('input')!
  let controller=navigator.serviceWorker.controller
  let changed=false
  const refreshIfIdle=()=>{
    if(document.hidden || entry.hidden || input.value || location.hash || location.search ||
       document.querySelector('dialog[open]') || document.getElementById('feedback')?.textContent)return
    if(changed)location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(controller)changed=true
    controller=navigator.serviceWorker.controller
    refreshIfIdle()
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)return
    if(changed)refreshIfIdle()
    else void registration.update().catch(()=>{ /* Keep the offline build. */ })
  })
}
async function readShare(){
  if(location.hash==='#/download')return
  try{
    const data=shortcutInput() ?? (singleFile ? undefined : await incoming())
    if(!data || location.hash==='#/download')return
    if(data instanceof File){
      if(videoEdition)return window.kittyWarn('Share a video link to convert it.')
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
if (!portable || adFreeEdition) {
  void readShare()
  window.addEventListener('hashchange',readShare)
}
