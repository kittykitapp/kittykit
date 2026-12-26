import {track} from './analytics'
import {extension,fileType,kindOf} from './files'
import {videoEdition} from './build'

const button=document.querySelector<HTMLButtonElement>('#shareFile')!
const toggle=document.querySelector<HTMLButtonElement>('#autoShare')!
const dialog=document.querySelector<HTMLDialogElement>('#fileShareHelp')!
const caption=dialog.querySelector('input')!
const save=document.querySelector<HTMLButtonElement>('#saveCaption')!
const step=document.getElementById('shareStep')!
const preference='kittykit.openShare.v1'
type Selection={blob:Blob,link:HTMLAnchorElement}
let current:Selection|undefined

function supports(file:File){
  // Probe files alone. Older implementations may silently ignore a file if
  // they also receive a supported text field.
  try{return typeof navigator.share==='function' && navigator.canShare?.({files:[file]})===true}
  catch{return false}
}
if(videoEdition && supports(new File(['0'],'video.mp4',{type:'video/mp4'}))){
  toggle.hidden=false
  try{toggle.setAttribute('aria-checked',String(localStorage.getItem(preference)==='on'))}catch{}
  toggle.onclick=()=>{
    const enabled=toggle.getAttribute('aria-checked')!=='true'
    toggle.setAttribute('aria-checked',String(enabled))
    try{
      if(enabled)localStorage.setItem(preference,'on')
      else localStorage.removeItem(preference)
    }catch{/* Keep the choice for this visit if storage is unavailable. */}
    track('auto_share_change',{auto_share:enabled?'on':'off'})
  }
}

export function clearShare(){
  current=undefined
  button.disabled=false
  button.hidden=true
  button.classList.remove('needsTap')
  if(dialog.open)dialog.close()
}
export function prepareShare(blob:Blob,link:HTMLAnchorElement){
  clearShare()
  if(!videoEdition)return
  current={blob,link}
  button.hidden=false
  const zip=link.id==='downloadZip'
  button.querySelector('span')!.textContent=zip?'Share ZIP':'Share'
  button.setAttribute('aria-label',zip?'Share ZIP':'Share file')
  button.title='Share with “'+caption.value+'”'
}

function manual(){
  step.textContent='Save the file, then attach it in your app.'
  save.hidden=false
  dialog.showModal()
}
document.getElementById('closeShareHelp')!.onclick=()=>dialog.close()
save.onclick=async()=>{
  const item=current
  if(!item)return
  // Both actions start inside this tap. Never save or copy after cancellation.
  item.link.click()
  save.hidden=true
  try{
    await navigator.clipboard.writeText(caption.value)
    if(current!==item || !dialog.open)return
    step.textContent='Caption copied. Attach the file and paste it.'
    track('file_share_result',{action_result:'copied',share_mode:'manual'})
  }catch{
    if(current!==item || !dialog.open)return
    step.textContent='Copy the caption below and attach your file.'
    caption.select()
  }
}

async function share(mode:'auto'|'manual'){
  const item=current
  if(!item || button.disabled || !item.link.hasAttribute('href'))return
  const {blob,link}=item
  const auto=mode==='auto'
  const fields={share_mode:mode,output_format:extension(link.download) || 'original'}
  if(!auto)track('file_share_tap',fields)
  button.classList.remove('needsTap')
  const fallback=()=>{
    if(auto){
      button.classList.add('needsTap')
      document.getElementById('converting')!.textContent='Tap Share to send this video.'
    }else manual()
    track('file_share_result',{...fields,action_result:auto?'denied':'manual'})
  }
  if(auto && navigator.userActivation?.isActive===false)return fallback()
  try{
    const type=fileType(link.download,blob.type)
    // Keep large files disk-backed. Never read them into an ArrayBuffer or
    // send a blob URL, the source URL, or a caption without the file.
    const file=blob instanceof File && blob.name===link.download && blob.type===type
      ?blob:new File([blob],link.download,{type})
    if(!supports(file))return fallback()
    button.disabled=true
    await navigator.share({files:[file],text:caption.value})
    if(current===item)track('file_share_result',{...fields,action_result:'native'})
  }catch(error){
    if(current!==item)return
    if(error instanceof DOMException && error.name==='AbortError'){
      track('file_share_result',{...fields,action_result:'cancel'})
    }else fallback()
  }finally{
    if(current===item)button.disabled=false
  }
}
button.onclick=()=>{
  if(button.classList.contains('needsTap'))document.getElementById('converting')!.textContent=''
  void share('manual')
}
export function sharePastedVideo(file:File){
  // Only the verified, current result of a paste can open a picker. Never
  // trigger on OS share targets, file imports, retry, export or navigation.
  if(toggle.hidden || toggle.getAttribute('aria-checked')!=='true' || document.hidden ||
      document.querySelector('dialog[open]') || !button.getClientRects().length ||
      current?.blob!==file || kindOf(file)!=='video')return
  void share('auto')
}
