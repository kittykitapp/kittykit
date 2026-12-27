import {track} from '../analytics/analytics'

// Share the app only. Never include the current address, input or preview.
const line='Let Kitty fetch it'
const message={title:'KittyKit',text:line+' 🐾',url:'https://kittykit.app/'}
const caption=message.text+'\n'+message.url

function supports(file:File){
  try{return navigator.canShare?.({files:[file]})===true}
  catch{return false}
}

export function setupAppShare(closeMenu?:()=>void){
  const button=document.querySelector<HTMLButtonElement>('#share')!
  const label=button.querySelector('span')!
  const menu=button.closest('dialog')
  const thumb=closeMenu?new Image(32,32):undefined
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const still=document.querySelector<HTMLImageElement>('header .mini')!.src
  let gif:File|undefined,animation:string|undefined,loading:Promise<void>|undefined
  function showArt(){
    if(thumb)thumb.src=animation && !motion.matches?animation:still
  }
  if(thumb){
    label.textContent='Share KittyKit'
    thumb.alt=''
    button.append(thumb)
    showArt()
    motion.addEventListener('change',showArt)
  }else{
    button.addEventListener('pointerenter',prepareInvite)
    button.addEventListener('focus',prepareInvite)
  }

  // The menu thumbnail and the attachment share one fetch.
  function prepareInvite(){
    if(gif || loading || (!thumb && typeof navigator.share!=='function'))return
    loading=fetch(button.dataset.art!,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)})
      .then(async response=>{
        if(!response.ok)return
        const bytes=await response.arrayBuffer()
        if(new TextDecoder().decode(bytes.slice(0,6))!=='GIF89a')return
        gif=new File([bytes],'KittyKit.gif',{type:'image/gif'})
        if(thumb){
          animation=URL.createObjectURL(gif)
          showArt()
        }
      }).catch(()=>{/* The link still works if the artwork is offline. */})
      .finally(()=>{loading=undefined})
  }

  const title=label.textContent
  let timer:number|undefined
  function reset(){
    clearTimeout(timer)
    label.textContent=title
    button.classList.remove('copied','manual','sharingArt')
  }
  menu?.addEventListener('close',reset)
  button.onclick=async()=>{
    if(typeof navigator.share==='function'){
      prepareInvite()
      if(loading && typeof navigator.canShare==='function'){
        // Don't silently drop the GIF on a slow connection, or launch a sheet
        // after the menu has closed and the original tap is no longer valid.
        label.textContent='Getting Kitty…'
        button.disabled=true
        await loading
        button.disabled=false
        reset()
        if(menu && !menu.open)return
        if(navigator.userActivation?.isActive===false){
          label.textContent='Tap to Share'
          return
        }
      }
      // As with a downloaded file, keep the URL in the caption. A separate
      // URL may take priority over the attachment in Apple's share preview.
      const payload:ShareData=gif && supports(gif)?{files:[gif],text:caption}:message
      try{
        // iPhone can use a generic file icon. Keep the actual attachment in
        // view above the native sheet without delaying or replacing the tap.
        if(menu && thumb && payload.files && /iPhone/i.test(navigator.userAgent)){
          const site=document.createElement('small')
          site.textContent=new URL(message.url).hostname
          const paw=document.createElement('i')
          paw.textContent='🐾'
          label.replaceChildren(line+' ',paw,site)
          button.classList.add('sharingArt')
          menu.scrollTop=0
        }
        await navigator.share(payload)
        closeMenu?.()
        track('share_result',{action_result:'native',share_content:payload.files?'gif':'link'})
        return
      }catch(error){
        if(error instanceof Error && error.name==='AbortError'){
          closeMenu?.()
          return track('share_result',{action_result:'cancel'})
        }
      }finally{
        if(button.classList.contains('sharingArt'))reset()
      }
    }
    reset()
    try{
      await navigator.clipboard.writeText(caption)
      label.textContent='Copied!'
      button.classList.add('copied')
      timer=window.setTimeout(reset,2000)
      track('share_result',{action_result:'copied'})
    }catch{
      // Keep the address selectable in the same row if clipboard access is blocked.
      label.textContent=message.url
      button.classList.add('manual')
      window.getSelection()?.selectAllChildren(label)
      track('share_result',{action_result:'manual'})
    }
  }
  return prepareInvite
}
