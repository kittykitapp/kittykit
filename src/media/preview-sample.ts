import type {Source} from '../sources/source'
import type {FrameSample} from './first-frame'

const KiB=1024
const maxHead=4096*KiB
const maxIndex=2048*KiB

// Some MP4s start with one long mdat, then put the sample index at the very
// end. Only ask the original file host, and never replay a POST or follow a
// redirect. A host that ignores Range must not send us a second whole movie.
async function movieIndex(source:Source,offset:number,signal:AbortSignal){
  const length=source.size?source.size-offset:maxIndex
  if(!source.ranges || length<8 || length>maxIndex || offset<maxHead || !Number.isSafeInteger(offset+length))return
  const response=await fetch(source.url,{
    headers:{Range:'bytes='+offset+'-'+(offset+length-1)},signal,
    credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
  })
  const range=response.headers.get('Content-Range')
  if(!response.body || response.status!==206 || (range && !range.startsWith('bytes '+offset+'-')) ||
      Number(response.headers.get('Content-Length'))>length){
    await response.body?.cancel()
    return
  }
  const reader=response.body.getReader()
  const bytes=new Uint8Array(length)
  let n=0
  try{
    while(n<length){
      const {value,done}=await reader.read()
      if(done)break
      if(value.length>length-n)return
      bytes.set(value,n)
      n+=value.length
      if(n>=8){
        const view=new DataView(bytes.buffer)
        const size=view.getUint32(0)
        if(view.getUint32(4)!==0x6d6f6f76 || size<8 || size>length)return
        if(n>=size)return bytes.subarray(0,size)
      }
    }
  }finally{void reader.cancel().catch(()=>{})}
}

// Observe a bounded prefix of the existing transfer. All preview work is
// optional and cancellable. It never blocks the writer or changes its bytes.
export function previewSample(source:Source,signal:AbortSignal,show:(value:FrameSample)=>void){
  const job=new AbortController()
  const active=AbortSignal.any([signal,job.signal])
  let head=new Uint8Array(128*KiB)
  let used=0,offset=0,start=0,end=0
  let indexed=false,webm=false,probed=false,clipping=false
  let tail:Uint8Array<ArrayBuffer>|undefined
  function stop(){
    job.abort()
    head=new Uint8Array(0)
    tail=undefined
  }
  async function clip(){
    clipping=true
    try{
      const {makePreview}=await import('./preview-clip')
      if(active.aborted)return
      const movie=await makePreview(head.subarray(0,used),end,tail,active)
      if(movie && !active.aborted)show({clip:movie})
    }catch{/* A still is enough if this format can't be remuxed. */}
    finally{stop()}
  }
  function sample(){
    if(active.aborted || !indexed || clipping)return
    if(!probed && used>=Math.min(end,start+128*KiB)){
      probed=true
      // Give native decoders a self-contained sample without changing any
      // chunk offsets. Only this throwaway blob gets a shorter mdat header.
      const bytes=head.slice(0,used)
      if(!webm && used<end){
        const view=new DataView(bytes.buffer)
        if(view.getUint32(offset)===1)view.setBigUint64(offset+8,BigInt(used-offset))
        else view.setUint32(offset,used-offset)
      }
      show(new Blob(tail?[bytes,tail]:[bytes],{type:webm?'video/webm':'video/mp4'}))
    }
    if(used<Math.min(start+1024*KiB,maxHead,end))return
    if(!webm && end>maxHead)void clip()
    else{
      if(webm)show(new Blob([head.subarray(0,used)],{type:'video/webm'}))
      stop()
    }
  }
  function inspect(){
    if(used<12)return
    const view=new DataView(head.buffer,0,used)
    if(view.getUint32(0)===0x1a45dfa3){
      webm=indexed=true
      end=maxHead
      return
    }
    if(view.getUint32(4)!==0x66747970)return stop()
    while(offset+16<=used){
      const type=view.getUint32(offset+4)
      const length=view.getUint32(offset)
      const header=length===1?16:8
      const size=length===1?Number(view.getBigUint64(offset+8)):length || source.size-offset
      if(size<header || !Number.isSafeInteger(offset+size))return stop()
      if(type===0x6d646174){
        start=offset+header
        end=offset+size
        if(indexed)return
        if(end<maxHead){
          // A small movie may already contain its entire trailing index.
          if(used>=end+8 && view.getUint32(end+4)===0x6d6f6f76 && end+view.getUint32(end)<=used)indexed=true
          else start=0
          return
        }
        const timeout=AbortSignal.any([active,AbortSignal.timeout(6000)])
        void movieIndex(source,end,timeout).then(bytes=>{
          if(active.aborted)return
          if(!bytes)return stop()
          tail=bytes
          indexed=true
          sample()
        }).catch(stop)
        return
      }
      if(offset+size>used)return
      if(type===0x6d6f6f76)indexed=true
      offset+=size
    }
  }
  function push(chunk:Uint8Array){
    if(active.aborted || used===maxHead || clipping)return
    const count=Math.min(maxHead-used,chunk.length)
    if(used+count>head.length){
      const next=new Uint8Array(Math.min(maxHead,Math.max(used+count,head.length*2)))
      next.set(head)
      head=next
    }
    head.set(chunk.subarray(0,count),used)
    used+=count
    if(!start && !webm)inspect()
    if(start || webm)sample()
    if(used===maxHead && !start && !webm)stop()
  }
  return {
    push(chunk:Uint8Array){
      // A decoder or browser resource error must never break the transfer.
      try{push(chunk)}catch{stop()}
    },
    stop,
  }
}
