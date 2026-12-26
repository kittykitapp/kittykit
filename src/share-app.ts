import {track} from './analytics'
import {videoEdition} from './build'

// This invitation never reads the input, current address, or the file in the player.
const box=document.querySelector<HTMLDialogElement>('#shareBox')!
const save=box.querySelector<HTMLAnchorElement>('#saveKitty')!
const sticker=box.querySelector<HTMLImageElement>('#shareSticker')!
const button=document.querySelector<HTMLButtonElement>('#share')!
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const still=sticker.src
let gif:File|undefined,loading:Promise<void>|undefined

function showArt(){
  const src=gif && !motion.matches?save.href:still
  sticker.src=src
  const thumb=button.querySelector('img')
  if(thumb)thumb.src=src
}

// Start when the menu opens so the share tap can go straight to the OS.
export function prepareInvite(){
  if(gif || loading)return
  loading=fetch(save.dataset.art!,{referrerPolicy:'no-referrer'}).then(async response=>{
    if(!response.ok)return
    const bytes=await response.arrayBuffer()
    if(new TextDecoder().decode(bytes.slice(0,6))!=='GIF89a')return
    gif=new File([bytes],save.download,{type:'image/gif'})
    save.href=URL.createObjectURL(gif)
    save.hidden=false
    showArt()
  }).catch(()=>{/* The invitation still works without the sticker. */})
    .finally(()=>{loading=undefined})
}

export function setupAppShare(){
  const copy=box.querySelector<HTMLButtonElement>('#copyKitty')!
  const invite=box.querySelector<HTMLElement>('#invite')!
  const text=invite.querySelector('span')!.textContent!
  const url=invite.querySelector('strong')!.textContent!
  const message={title:'KittyKit',text,url}
  const caption=text+'\n'+url
  if(videoEdition){
    button.querySelector('span')!.textContent='Share KittyKit'
    const thumb=new Image(32,32)
    thumb.alt=''
    button.append(thumb)
    showArt()
  }else{
    button.addEventListener('pointerenter',prepareInvite)
    button.addEventListener('focus',prepareInvite)
  }
  motion.addEventListener('change',showArt)
  box.querySelector<HTMLButtonElement>('#closeKitty')!.onclick=()=>box.close()
  save.onclick=()=>track('share_gif_save')
  let timer:number|undefined
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(caption)
      track('share_result',{action_result:'copied'})
      clearTimeout(timer)
      copy.textContent='Copied!'
      timer=window.setTimeout(()=>copy.textContent='Copy Message',2000)
    }catch{
      window.getSelection()?.selectAllChildren(invite)
      copy.textContent='Text selected'
    }
  }
  button.onclick=async()=>{
    prepareInvite()
    if(typeof navigator.share==='function'){
      // Bound a cold fetch to retain transient user activation on mobile.
      if(loading && typeof navigator.canShare==='function')await Promise.race([loading,new Promise(resolve=>setTimeout(resolve,350))])
      let payload:ShareData=message
      if(gif){
        const files=[gif]
        try{
          if(navigator.canShare?.({files})){
            if(navigator.canShare({...message,files}))payload={...message,files}
            else if(navigator.canShare({files,text:caption}))payload={files,text:caption}
          }
        }catch{/* Some browsers accept only links. */}
      }
      try{
        await navigator.share(payload)
        track('share_result',{action_result:'native',share_content:payload.files?'gif':'link'})
        return
      }catch(error){
        if(error instanceof Error && error.name==='AbortError')return track('share_result',{action_result:'cancel'})
      }
    }
    track('share_result',{action_result:'manual'})
    clearTimeout(timer)
    copy.textContent='Copy Message'
    box.showModal()
  }
}
