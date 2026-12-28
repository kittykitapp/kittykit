import './abort'
import {adFreeEdition, singleFile, videoEdition} from './build'
import './ui/ui.js'
import {clearAbandoned} from './files/scratch'
import {setupPages,currentPage} from './ui/pages'
import {setupShortcut} from './ui/dialog'
import {setupProviders} from './sources/providers'
import {recordView} from './analytics/leaderboard'
import {incoming, shortcutInput} from './sharing/platform'
import {begin,setupAnalytics,track} from './analytics/analytics'
import {encode} from './files/prepare'
import {validate} from './files/files'
import {publicPost} from './sources/links'
import {inBrowser} from './sources/routes'
import {openLink,openLocalFile,showEntry,showFile} from './files/preview'
import type {Output} from './media/media'
import {onDevice,type Variants} from './sources/device'

declare global {
  interface Window {
    openKittyAsset:(link:string,signal:AbortSignal,status:(s:string)=>void)=>Promise<{file:File, preview?:Output, variants?:Variants}>
    openKittyFile:(file:File,preview?:Output,variants?:Variants)=>AbortSignal|void
    kittyWarn:(message:string)=>void
  }
}
window.openKittyFile=showFile
async function openAsset(link:string,signal:AbortSignal,progress:(s:string)=>void){
  const {download}=await import('./sources/retrieve')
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
const placeSetup=setupShortcut()
const renderPage=videoEdition?setupPages(placeSetup):undefined
if(videoEdition)void clearAbandoned()
document.addEventListener('click',event=>{
  const link=(event.target as Element).closest<HTMLAnchorElement>('#home,.storyHead .brand,[data-paste-link]')
  if(!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return
  event.preventDefault()
  const home=document.getElementById('entry')!
  const editing=!home.hidden && !currentPage()
  if(!editing){
    history.replaceState(null,'',singleFile?location.pathname:link.href)
    showEntry()
    renderPage?.()
  }
  window.scrollTo(0,0)
  // Keep focus in the user gesture so mobile browsers can open the keyboard.
  if(editing || link.hasAttribute('data-paste-link')){
    const input=home.querySelector('input')!
    input.focus({preventScroll:true})
    if(input.value)input.select()
  }else home.querySelector('form')!.focus({preventScroll:true})
})
const trial = import.meta.env.MODE === 'trial'
if(videoEdition && !singleFile)setupAnalytics(recordView)
if (!adFreeEdition) {
  window.openKittyAsset=openAsset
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
}
const portable = trial || singleFile || import.meta.env.MODE === 'design-kit'
const localHost = ['localhost','127.0.0.1'].includes(location.hostname)
const localPreview = localHost && location.pathname.startsWith('/preview/')
if(import.meta.env.PROD && !localPreview && !portable && 'serviceWorker' in navigator){
  // Offline converters and readers are large. Keep the install off the first paint path.
  const register=()=>navigator.serviceWorker.register('./sw.js').then(registration=>{
    if(videoEdition)watchBuild(registration)
  }).catch(()=>window.kittyWarn('Sharing isn’t available. Reopen KittyKit online.'))
  if(document.readyState==='complete')void register()
  else window.addEventListener('load',register,{once:true})
}

// A release replaces the worker, but an open tab keeps
// running its old link parser. Never interrupt a share, preview or export.
function watchBuild(registration:ServiceWorkerRegistration){
  const entry=document.getElementById('entry')!
  const input=entry.querySelector('input')!
  let controller=navigator.serviceWorker.controller
  let changed=false
  const refreshIfIdle=()=>{
    if(document.hidden || currentPage() || entry.hidden || input.value || location.hash || location.search ||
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
  if(location.hash==='#/download' || (videoEdition && currentPage()))return
  try{
    const data=shortcutInput() ?? (singleFile ? undefined : await incoming())
    if(!data || location.hash==='#/download')return
    if(data instanceof File){
      begin('shared_file')
      track('share_received')
      openLocalFile(data)
      return
    }
    begin(data.method,data.link)
    track('share_received')
    track('link_submit')
    await openLink(data.link,undefined,false,data.format)
  }catch(error){window.kittyWarn((error as Error).message)}
}
if (!portable || adFreeEdition) {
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
