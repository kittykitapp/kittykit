import {begin,track} from '../analytics/analytics'
import {openLocalFile} from './preview'

export function openInputFile(file:File,method:'clipboard'|'drop'|'picker'){
  begin(method)
  track('file_chosen')
  openLocalFile(file)
}

// When a browser offers both the image and a URL, use the actual file.
export function setupFileInput(){
  const available=()=>!document.querySelector('dialog[open]') &&
    !!document.querySelector('.study:not([hidden]) :is(#entry:not([hidden]),.fileHandoff,.unavailable)')
  document.addEventListener('paste',event=>{
    const file=event.clipboardData?.files?.[0]
    if(!file?.size || !available())return
    event.preventDefault()
    event.stopPropagation()
    openInputFile(file,'clipboard')
  },true)
  document.addEventListener('dragover',event=>{
    if(event.dataTransfer?.types.includes('Files') && available())event.preventDefault()
  })
  document.addEventListener('drop',event=>{
    const file=event.dataTransfer?.files[0]
    if(!file || !available())return
    event.preventDefault()
    if(file.size)openInputFile(file,'drop')
  })
}
