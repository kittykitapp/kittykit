import {limit,tooLarge} from '../../src/sources/source'
import {validate} from '../../src/files/files'

// This URL is pinned at build time. Pasted links can never select a receiver.
const partner = new URL(import.meta.env.VITE_HANDOFF_FRAME)
const demo = import.meta.env.VITE_HANDOFF_MODE==='demo'
export const provider = demo?'KittyKit demo':partner.host

export async function receive(link:string,signal:AbortSignal,progress:(text:string)=>void){
  signal.throwIfAborted()
  if(partner.origin===location.origin || (partner.protocol!=='https:' && partner.hostname!=='127.0.0.1'))throw Error('Invalid partner.')
  const frame=document.createElement('iframe')
  frame.title=provider
  frame.sandbox.add('allow-scripts','allow-same-origin')
  frame.referrerPolicy='no-referrer'
  frame.hidden=true
  frame.src=partner.href
  const id=crypto.randomUUID()
  const channel='kittykit/1'
  const unsupported=provider+' didn’t respond. Your link stayed in this tab.'
  const blob=await new Promise<Blob>((resolve,reject)=>{
    let state:'load'|'hello'|'file'|'closed'='load'
    let timer=window.setTimeout(()=>fail(unsupported),15000)
    const dispose=()=>{
      state='closed'
      clearTimeout(timer)
      window.removeEventListener('message',reply)
      signal.removeEventListener('abort',cancel)
      frame.remove()
    }
    function fail(reason:string){dispose();reject(Error(reason))}
    function cancel(){dispose();reject(signal.reason)}
    function reply(event:MessageEvent){
      if(event.origin!==partner.origin||event.source!==frame.contentWindow)return
      const data=event.data
      if(!data||data.channel!==channel||data.id!==id)return
      if(state==='hello'&&data.type==='ready'){
        state='file'
        clearTimeout(timer)
        timer=window.setTimeout(()=>fail('The file took too long to arrive.'),120000)
        progress('Waiting for the video…')
        frame.contentWindow!.postMessage({channel,id,type:'open',link},partner.origin)
      }else if(state==='file'){
        if(data.type==='error')return fail('This source couldn’t share a video.')
        if(data.type!=='file')return
        dispose()
        resolve(data.file)
      }
    }
    window.addEventListener('message',reply)
    signal.addEventListener('abort',cancel,{once:true})
    frame.onload=()=>{
      if(state!=='load')return fail('The partner page changed. Try again.')
      state='hello'
      clearTimeout(timer)
      timer=window.setTimeout(()=>fail(unsupported),5500)
      frame.contentWindow!.postMessage({channel,id,type:'hello'},partner.origin)
    }
    frame.onerror=()=>fail(unsupported)
    document.body.append(frame)
  })
  signal.throwIfAborted()
  if(!(blob instanceof Blob)||blob.type!=='video/mp4'||blob.size<512)throw Error('That wasn’t an MP4.')
  if(blob.size>limit)throw Error(tooLarge)
  const file=new File([blob],demo?'KittyKit-hop.mp4':'KittyKit.mp4',{type:'video/mp4'})
  progress('Checking the video…')
  await validate(file,AbortSignal.any([signal,AbortSignal.timeout(10000)]),true)
  signal.throwIfAborted()
  return file
}
