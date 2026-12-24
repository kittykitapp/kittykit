import './ui.js'
import {incoming, shortcutInput} from './platform'
import {begin,setupAnalytics,track} from './analytics'
import {encode} from './prepare'
import {validate} from './validate'
import {publicPost} from './links'
import {inBrowser} from './routes'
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
  if(import.meta.env.VITE_SOURCE_ROUTER==='enabled'){
    document.querySelector('#privacy p')!.append(' Find & Preview sends the public post path to KittyKit on Cloudflare and up to two named sites. Your browser requests the file from the media host. These services may log requests. Only use public posts you have permission to save.')
    const footer=document.querySelector('.privacy-note')!
    footer.lastChild!.textContent='Local File Processing'
  }
  if(import.meta.env.VITE_SAMPLE_RESOLVER==='enabled'){
    document.querySelector('#privacy p')!.append(' The Airrack test checks one fixed video through Cloudflare.')
  }
  if(import.meta.env.VITE_HANDOFF_MODE){
    document.querySelector('.privacy-note')!.lastChild!.textContent='Local File Processing'
    document.querySelector('#privacy p')!.append(' The file handoff test contacts the named site only after you choose to connect. That site can see your IP address. A compatible site also receives the public link you approved.')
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

if(import.meta.env.MODE==='trial' && import.meta.env.VITE_HANDOFF_MODE==='demo'){
  const readDemo=()=>{
    if(location.hash!=='#handoff')return
    history.replaceState(null,'',location.pathname)
    void openLink(new URL('/watch/kitty',import.meta.env.VITE_HANDOFF_FRAME).href)
  }
  readDemo()
  window.addEventListener('hashchange',readDemo)
}

// Source trial links can reach the consent screen, never a fetch or a save.
if(import.meta.env.MODE==='trial' && import.meta.env.VITE_SOURCE_ROUTER==='enabled'){
  function readPostFragment(){
    if(!location.hash.startsWith('#url='))return
    const raw=new URLSearchParams(location.hash.slice(1)).get('url')
    history.replaceState(null,'',location.pathname)
    const post=raw && publicPost(raw)
    if(post && inBrowser(post).length)void openLink(post.url)
    else window.kittyWarn('Try a full public post link.')
  }
  readPostFragment()
  window.addEventListener('hashchange',readPostFragment)
}
