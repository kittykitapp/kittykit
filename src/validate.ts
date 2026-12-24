import {kindOf} from './files'

export async function validate(file:File,signal:AbortSignal,checkFrame=false){
  const kind=kindOf(file)
  if(!file.size)throw Error('That file is empty.')
  if(!['image','audio','video'].includes(kind))return
  const player=document.createElement(kind==='image'?'img':kind==='audio'?'audio':'video')
  signal.throwIfAborted()
  const url=URL.createObjectURL(file)
  try{
    await new Promise<void>((resolve,reject)=>{
      const fail=()=>{signal.removeEventListener('abort',fail); reject(Error('That file won’t open. Try another link.'))}
      const ready=()=>{ signal.removeEventListener('abort', fail); resolve() }
      signal.addEventListener('abort',fail,{once:true})
      player.onerror=fail
      if(player instanceof HTMLImageElement)player.onload=ready
      else if(checkFrame && player instanceof HTMLVideoElement){
        player.preload='auto'
        player.muted=true
        player.playsInline=true
        player.onloadeddata=()=>player.videoWidth && player.videoHeight?ready():fail()
      }else player.onloadedmetadata=ready
      player.src=url
    })
  }finally{
    player.onerror=null
    player.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}
