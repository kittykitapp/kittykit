import {track} from './analytics'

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
  const template = el('appleSetup') as HTMLTemplateElement
  template.replaceWith(template.content)
  const prefix = el('shortcutPrefix') as HTMLInputElement
  const copy = el('copyPrefix')
  const manual = el('manualShortcut') as HTMLDetailsElement
  // Only copy the app address, excluding any incoming share.
  const preview=/^[a-z0-9-]+\.kittykit-direct-trial\.pages\.dev$/.test(location.hostname)
  const production=['www.kittykit.app','kittykit-app.pages.dev'].includes(location.hostname)
  const host=preview?'merged.kittykit-direct-trial.pages.dev':production?'kittykit.app':location.hostname
  prefix.value=(preview||production?'https://'+host+'/':new URL('./', document.baseURI).href)+'#url='
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(prefix.value)
      copy.textContent = 'Copied'
    } catch {
      prefix.focus()
      prefix.select()
      copy.textContent = 'Select and copy the address'
    }
  }

  const signed = el('signedShortcut')
  const download = signed.querySelector('a')!
  return async () => {
    // A signed workflow points to one HTTPS site. Never offer a copy for a retired tunnel.
    const hosted = location.protocol === 'https:' && !location.port
    const path = '/shortcuts/' + host + '/Send-to-KittyKit.shortcut'
    const available = hosted && await fetch(path, {
      method: 'HEAD', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    }).then(response => response.ok && response.headers.get('content-type')?.split(';')[0] === 'application/octet-stream')
      .catch(() => false)
    if(available)download.href=path
    else download.removeAttribute('href')
    el('shortcutCheck').hidden = true
    signed.hidden = !available
    if(!available)manual.open=true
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
  const mac=/Mac/i.test(platform) || /Macintosh/.test(ua)
  const safari=mac && /Version\/(1[7-9]|[2-9]\d)\..*Safari\//.test(ua) && !/Chrome|Edg|OPR/.test(ua)
  const appleSetup=apple?setupAppleSharing():null
  if(!apple)el('appleSetup').remove()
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
  let useInstallAPI=!localFile && !apple && typeof nav.install==='function'
  const nativeReady=()=>!!prompt || useInstallAPI
  function refresh(){
    button.hidden=!apple && (installed || standalone.matches || !!nav.standalone)
    const mode=apple || phone || nativeReady()?'shortcut':safari && !localFile?'dock':'bookmark'
    label.textContent=mode==='shortcut'?'Add Shortcut':mode==='dock'?'Add to Dock':'Bookmark'
    icon.innerHTML=mode==='bookmark'?'<path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4Z"/>':plus
    button.dataset.mode=mode
    button.draggable=mode==='bookmark'
    button.title=button.draggable?'Drag to your bookmarks toolbar or click for the keyboard shortcut':''
    native.hidden=!nativeReady() || button.hidden
  }
  function help(title:string,message:string,bookmarkHelp=false){
    el('setupTitle').textContent=title
    el('setupMessage').textContent=message
    el('bookmarkHelp').hidden=!bookmarkHelp
    track('shortcut_instructions')
    if(!dialog.open)dialog.showModal()
  }
  function showSetup(){
    if(apple){
      help('Share to KittyKit','Choose Share → Send to KittyKit in another app. Kitty finds the link in the shared text and starts checking it right away.')
      void appleSetup?.()
    }else if(phone){
      help('Share to KittyKit','In Chrome, tap ⋮ → Add to Home screen → Install. Open KittyKit once, then choose Share → KittyKit from another app. A simple bookmark won’t appear in Share.')
    }else if(button.dataset.mode==='dock'){
      help('Add to Dock','In Safari, choose File → Add to Dock, then click Add. You can also bookmark this page with ⌘D.')
    }else{
      help('Bookmark KittyKit','Press these keys together, then choose the bookmarks toolbar as the folder.',true)
    }
  }
  function added(){
    if(installed)return
    installed=true
    prompt=undefined
    refresh()
    if(phone && !location.hash && !document.body.dataset.page && !document.querySelector('dialog[open]:not(#shortcut)')){
      help('Share to KittyKit','Open KittyKit once after installation. Then choose Share → KittyKit in a supported app. Kitty picks the link out of the message and starts checking it.')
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
          return
        }
      }else await nav.install!()
      track('shortcut_result',{action_result:'success'})
      added()
    }catch(e){
      const cancelled=e instanceof DOMException && e.name==='AbortError'
      track('shortcut_result',{action_result:cancelled?'cancel':'failed'})
      if(!cancelled && !installed){
        useInstallAPI=false
        refresh()
        showSetup()
      }
    }finally{
      button.disabled=native.disabled=false
      refresh()
    }
  }
  if(!apple && !localFile){
    window.addEventListener('appinstalled',added)
    standalone.addEventListener('change',refresh)
    window.addEventListener('beforeinstallprompt',event=>{
      if(button.hidden)return
      event.preventDefault()
      prompt=event as Prompt
      refresh()
    })
  }
  refresh()
  button.onclick=native.onclick=install
  el('finishSetup').onclick=()=>dialog.close()
  const incoming=page.hash || ['share','url','text','title'].some(key=>page.searchParams.has(key))
  if(setupLink && !button.hidden && !incoming)showSetup()
}
