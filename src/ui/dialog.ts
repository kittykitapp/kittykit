import {track} from '../analytics/analytics'
import {singleFile,videoEdition} from '../build'

const el = (id: string) => document.getElementById(id)!

// iPadOS can request desktop sites and identify as a touch-capable Mac.
// A setup link can open the dialog, but cannot override the device check.
const ua = navigator.userAgent
const hints = (navigator as Navigator & {userAgentData?: {platform?: string}}).userAgentData
const platform = hints?.platform || navigator.platform
const android = /Android/i.test(ua) || platform === 'Android'
const ios = /iPhone|iPad|iPod/i.test(ua) || platform === 'iOS'
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
function setupAppleSharing() {
  // A signed workflow is tied to the hostname it opens.
  const preview=/^[a-z0-9-]+\.kittykit-direct-trial\.pages\.dev$/.test(location.hostname)
  const production=['www.kittykit.app','kittykit-app.pages.dev'].includes(location.hostname)
  const host=preview?'merged.kittykit-direct-trial.pages.dev':production?'kittykit.app':location.hostname
  const signed = el('signedShortcut')
  const download = signed.querySelector('a')!
  const message = el('setupMessage')
  const path = '/shortcuts/' + host + '/Send-to-KittyKit.shortcut'
  download.onclick=()=>{
    message.innerHTML=`<ol role="list">
      <li><span>Open <strong>Downloads</strong> and tap <strong>Send to KittyKit</strong>.</span></li>
      <li><span>In Shortcuts, tap <strong>Add Shortcut</strong>.</span></li>
      <li><span>On a post, tap <strong>Share</strong> and choose <strong>Send to KittyKit</strong>.</span></li>
    </ol>`
    signed.hidden=true
    const next=document.getElementById('setupHeading') || el('finishSetup')
    next.focus({preventScroll:true})
  }
  return async () => {
    // Stable builds already know which signed file shipped. Check other hosts
    // only on demand, so a missing download never leads to an HTML fallback.
    const hosted = location.protocol === 'https:' && !location.port
    const available = hosted && (signed.dataset.host===host || await fetch(path, {
      method: 'HEAD', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    }).then(response => response.ok && response.headers.get('content-type')?.split(';')[0] === 'application/octet-stream')
      .catch(() => false))
    signed.hidden = !available
    if(available)download.href=path
    else message.textContent='Shortcut unavailable. Paste a link instead.'
  }
}

type Prompt=Event & {
  prompt(): Promise<void>
  userChoice:Promise<{outcome:'accepted'|'dismissed'}>
}

export function setupShortcut(){
  const page=new URL(location.href)
  const setupLink=['auto','ios','android','desktop'].includes(page.searchParams.get('setup')||'')
  if(setupLink){
    page.searchParams.delete('setup')
    history.replaceState(null,'',page)
  }
  const button=el('install') as HTMLButtonElement
  const label=button.querySelector('span')!
  const icon=button.querySelector('svg')!
  const plus=icon.innerHTML
  const dialog=el('shortcut') as HTMLDialogElement
  const native=el('nativeInstall') as HTMLButtonElement
  const nav=navigator as Navigator & {standalone?:boolean,install?:()=>Promise<object>}
  const standalone=matchMedia('(display-mode: standalone)')
  const localFile=location.protocol==='file:'
  const apple=ios && !localFile
  const phone=android && !localFile
  const qr=videoEdition && !singleFile && !apple && !phone && !localFile
  const content=el('setupContent')
  const onSetupPage=()=>content.parentElement!==dialog
  el('phoneCode').hidden=!qr
  const ipad=/iPad/i.test(ua) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
  const mac=/Mac/i.test(platform) || /Macintosh/.test(ua)
  const safari=mac && /Version\/(1[7-9]|[2-9]\d)\..*Safari\//.test(ua) && !/Chrome|Edg|OPR/.test(ua)
  const appleSetup=apple?setupAppleSharing():null
  const home=new URL(localFile?location.pathname:'./',location.href)
  const bookmark=el('bookmarkHome') as HTMLAnchorElement
  bookmark.href=home.href
  // A toolbar drop must never carry an incoming share, preview route or query.
  button.ondragstart=event=>{
    const data=event.dataTransfer
    if(button.dataset.mode!=='bookmark' || !data)return event.preventDefault()
    data.effectAllowed='copyLink'
    data.setData('text/uri-list',home.href)
    data.setData('text/plain',home.href)
    if(/Firefox\//.test(ua))data.setData('text/x-moz-url',home.href+'\nKittyKit')
  }
  el('bookmarkKeys').innerHTML='<kbd>'+(mac?'⌘':'Ctrl')+'</kbd> + <kbd>D</kbd>'
  let installed=false
  let prompt:Prompt|undefined
  let useInstallAPI=!qr && !localFile && !apple && typeof nav.install==='function'
  const nativeReady=()=>!!prompt || useInstallAPI
  const alreadyAdded=()=>installed || standalone.matches || !!nav.standalone
  function refresh(){
    button.hidden=onSetupPage() || (!qr && !apple && alreadyAdded())
    const mode=qr?'phone':apple || phone?'shortcut':'bookmark'
    label.textContent=qr?'Set Up on Phone':apple?(ipad?'Set Up on iPad':'Set Up on iPhone'):phone?'Install on Android':'Bookmark'
    icon.innerHTML=qr?'<rect x="5.2" y="1.8" width="13.6" height="20.4" rx="3.1"/><path d="M10.5 18.6h3"/>'
      :mode==='bookmark'?'<path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4Z"/>':plus
    button.dataset.mode=mode
    if(phone)native.textContent='Install on Android'
    button.draggable=mode==='bookmark'
    button.title=button.draggable?'Drag to your bookmarks toolbar or click for the keyboard shortcut':''
    native.hidden=!nativeReady() || alreadyAdded()
    if(phone && (dialog.open || onSetupPage()) && !alreadyAdded() && prompt)el('setupMessage').textContent='Install to share links with KittyKit.'
  }
  function help(title:string,message:string,bookmarkHelp=false){
    el('setupTitle').textContent=title
    if(onSetupPage())el('setupHeading').textContent=title
    el('setupMessage').textContent=message
    el('bookmarkHelp').hidden=!bookmarkHelp
    bookmark.parentElement!.hidden=!!message
    track('shortcut_instructions')
    if(!onSetupPage() && !dialog.open)dialog.showModal()
  }
  function showSetup(retry=false){
    if(qr){
      el('phoneCode').querySelector('img')!.loading='eager'
      help('Set Up on Phone','Scan with your iPhone or Android camera.')
      track('setup_qr_view')
    }else if(apple){
      help('Send to KittyKit','Add KittyKit to your Share menu.')
      void appleSetup?.()
    }else if(phone && alreadyAdded()){
      help('You’re all set','Open a post, tap Share and choose KittyKit.')
    }else if(phone){
      help('Share to KittyKit',retry?'In Chrome, tap ⋮ → Add to Home screen → Install. Allow a scan if prompted.'
        :nativeReady()?'Install to share links with KittyKit.':'In Chrome, open the ⋮ menu and tap Add to Home screen, then Install.')
    }else{
      help('Bookmark KittyKit',safari && !localFile
        ?'For a Dock icon, use File → Add to Dock.'
        :'',true)
    }
  }
  function added(){
    if(installed)return
    installed=true
    prompt=undefined
    refresh()
    if(phone && (onSetupPage() || (!location.hash && !document.body.dataset.page)) && !document.querySelector('dialog[open]:not(#shortcut)')){
      help('Share to KittyKit','Open a post, tap Share and choose KittyKit.')
    }else dialog.close()
  }
  async function install(){
    const event=prompt
    if(!event && !useInstallAPI)return showSetup()
    prompt=undefined
    button.disabled=native.disabled=true
    try{
      track('shortcut_prompt')
      if(event){
        await event.prompt()
        if((await event.userChoice).outcome!=='accepted'){
          track('shortcut_result',{action_result:'cancel'})
          if(phone)showSetup(true)
          return
        }
      }else await nav.install!()
      track('shortcut_result',{action_result:'success'})
      added()
    }catch(e){
      const cancelled=e instanceof DOMException && e.name==='AbortError'
      track('shortcut_result',{action_result:cancelled?'cancel':'failed'})
      if(!installed){
        useInstallAPI=false
        refresh()
        showSetup(phone)
      }
    }finally{
      button.disabled=native.disabled=false
      refresh()
    }
  }
  // Desktop browsers keep their own install affordance. Only intercept a
  // prompt that we can offer from a real Install button in this document.
  if(!qr && !apple && !localFile){
    window.addEventListener('appinstalled',added)
    standalone.addEventListener('change',refresh)
    window.addEventListener('beforeinstallprompt',event=>{
      if(alreadyAdded())return
      event.preventDefault()
      prompt=event as Prompt
      refresh()
    })
  }
  refresh()
  button.onclick=()=>phone && nativeReady() ? install() : showSetup()
  native.onclick=install
  el('finishSetup').onclick=()=>dialog.close()
  const incoming=page.hash || ['share','url','text','title'].some(key=>page.searchParams.has(key))
  if(setupLink && !button.hidden && !incoming && !/\/setup(?:\.html)?$/.test(page.pathname))showSetup()
  // The scan lands directly on the same actions as the header. Preserve
  // the deferred Android prompt and signed shortcut across in-app navigation.
  return (slot:HTMLElement|null)=>{
    if(slot){
      dialog.close()
      slot.replaceChildren(content)
      refresh()
      showSetup()
    }else if(onSetupPage()){
      dialog.insertBefore(content,el('finishSetup'))
      refresh()
    }
  }
}
