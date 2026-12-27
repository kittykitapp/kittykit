import {elapsed, failureReason, track} from '../analytics/analytics'
import {prepareShare} from '../sharing/share-file'
import {sizeLabel} from './files'
import {discard, storageMessage, storeStream} from './scratch'

const compress=document.querySelector<HTMLButtonElement>('#compressFile')!
const save=document.querySelector<HTMLAnchorElement>('#downloadZip')!
const original=document.getElementById('download')!
const status=document.getElementById('converting')!
const zipFormat={output_format:'zip'}

// Write one entry with no path. A remote attachment name is untrusted.
function entryName(filename:string){
  return filename.split(/[\\/]/).pop()!.replace(/[\p{C}<>:"|?*]/gu,'_')
    .trim().replace(/^\.+|[. ]+$/g,'') || 'File'
}

type Item={name:string,blob:Blob}
// Split PDFs and single-file archives share one streaming writer. Do not
// retain a list of generated PDFs or extract the contents of existing ZIPs.
export async function archiveCopy(items:AsyncIterable<Item>|Item[],signal:AbortSignal,progress?:(percent:number)=>void){
  const {BlobReader,ZipWriter}=await import('@zip.js/zip.js')
  signal.throwIfAborted()
  const failure=new AbortController()
  const active=AbortSignal.any([signal,failure.signal])
  const {readable,writable}=new TransformStream<Uint8Array,Uint8Array>()
  const writer=new ZipWriter(writable,{useWebWorkers:false})
  const write=async()=>{
    for await(const {name,blob} of items){
      active.throwIfAborted()
      await writer.add(entryName(name),new BlobReader(blob),{signal:active,onprogress:bytes=>{
        if(!active.aborted && blob.size)progress?.(Math.min(99,Math.floor(100*bytes/blob.size)))
      }})
    }
    active.throwIfAborted()
    await writer.close()
  }
  try{
    const [result]=await Promise.all([storeStream(readable.pipeThrough(new TransformStream(),{signal:active}),active),write()])
    signal.throwIfAborted()
    return result
  }catch(error){
    failure.abort()
    throw error
  }
}

export async function zipCopy(file:File,signal:AbortSignal,progress:(percent:number)=>void){
  const blob=await archiveCopy([{name:file.name,blob:file}],signal,progress)
  return {blob,name:entryName(file.name)+'.zip'}
}

// The original and the reader survive cancellation, failure and a larger ZIP.
export function offerZip(file:File,view:AbortSignal){
  if(!file.size || view.aborted)return
  let task:AbortController|undefined
  let href=''
  function reset(){
    task?.abort()
    task=undefined
    compress.textContent='Compress'
    compress.removeAttribute('aria-label')
  }
  view.addEventListener('abort',()=>{
    if(task && !href)track('export_cancel',{...zipFormat,action_result:'closed'})
    reset()
    if(href)URL.revokeObjectURL(href)
    original.removeAttribute('aria-label')
    save.removeAttribute('href')
    save.removeAttribute('download')
    save.hidden=compress.hidden=true
    save.onclick=compress.onclick=null
  },{once:true})
  compress.hidden=false
  compress.onclick=async()=>{
    if(task){
      reset()
      status.textContent=''
      track('export_cancel',{...zipFormat,action_result:'cancel'})
      return
    }
    const {signal}=task=new AbortController()
    const started=performance.now()
    status.textContent=''
    compress.setAttribute('aria-label','Cancel ZIP compression')
    compress.textContent='Cancel · 0%'
    track('format_select',zipFormat)
    try{
      const {blob:result,name}=await zipCopy(file,signal,percent=>{
        const label='Cancel · '+percent+'%'
        if(compress.textContent!==label)compress.textContent=label
      })
      signal.throwIfAborted()
      const fields={...zipFormat,speed_band:elapsed(started)}
      if(result.size>=file.size){
        discard(result)
        reset()
        compress.hidden=true
        status.textContent='A ZIP wouldn’t save space. The original is ready.'
        track('export_ready',{...fields,action_result:'superseded'})
        return
      }
      if(!original.classList.contains('started'))original.querySelector('span')!.textContent='Original'
      original.setAttribute('aria-label','Download Original')
      save.download=name
      save.href=href=URL.createObjectURL(result)
      save.onclick=()=>track('save_tap',zipFormat)
      const focused=document.activeElement===compress
      compress.hidden=true
      save.hidden=false
      prepareShare(result,save)
      if(focused)save.focus({preventScroll:true})
      const pct=100*(1-result.size/file.size)
      status.textContent='ZIP · '+sizeLabel(result.size)+' · '+(pct<1?'<1':Math.min(99.9,Math.round(pct*10)/10))+'% smaller'
      track('export_ready',fields)
    }catch(error){
      if(signal.aborted)return
      reset()
      status.textContent=error instanceof Error && error.message===storageMessage
        ? storageMessage : 'Couldn’t make a ZIP here. You can still download the original.'
      track('export_error',{...zipFormat,speed_band:elapsed(started),reason:failureReason(status.textContent)})
    }
  }
}
