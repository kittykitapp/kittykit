// Browser-private working files have random names and live only for a
// transfer, preview or export. A new tab may clear leftovers from a crash,
// but must never unlink a file another tab is still reading.
import {videoEdition,singleFile} from '../build'

export const diskThreshold=16*1024*1024
export const storageMessage='Your browser ran out of working space. Free up some storage on this device and try again.'
const folder='kittykit-work'
const prefix='kittykit-work-'
const files=new WeakMap<Blob,WorkingFile>()
const available=()=>videoEdition && !singleFile && typeof navigator!=='undefined' &&
  typeof navigator.storage?.getDirectory==='function' && !!navigator.locks && typeof crypto.randomUUID==='function'

export async function clearAbandoned(){
  if(!available())return
  try{
    const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle(folder)
    for await(const [name] of dir.entries()){
      if(!/^[a-f0-9-]{36}$/.test(name))continue
      await navigator.locks.request(prefix+name,{ifAvailable:true},async lock=>{
        if(lock)await dir.removeEntry(name).catch(()=>{})
      })
    }
  }catch{/* First visit, or storage unavailable. */}
}

export async function workingFile(signal:AbortSignal){
  if(!available())return
  try{
    const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle(folder,{create:true})
    const name=crypto.randomUUID()
    signal.throwIfAborted()
    // Acquire before creating the entry so a concurrent cleanup cannot race us.
    return await new Promise<WorkingFile|undefined>((resolve,reject)=>{
      void navigator.locks.request(prefix+name,async()=>{
        signal.throwIfAborted()
        const handle=await dir.getFileHandle(name,{create:true})
        return new Promise<void>(release=>{
          const file=new WorkingFile(dir,handle,release)
          file.follow(signal)
          resolve(file)
        })
      }).catch(reject)
    })
  }catch(error){
    signal.throwIfAborted()
    if(error instanceof DOMException && error.name==='QuotaExceededError')throw Error(storageMessage)
    // Private windows and some older browsers only support native blobs.
    return
  }
}

class WorkingFile{
  private owner?:AbortSignal
  private closed=false
  constructor(private dir:FileSystemDirectoryHandle,readonly handle:FileSystemFileHandle,private unlock:()=>void){}
  follow(signal:AbortSignal){
    this.owner?.removeEventListener('abort',this.remove)
    this.owner=signal
    if(signal.aborted)this.remove()
    else signal.addEventListener('abort',this.remove,{once:true})
  }
  async result(type=''){
    const data=await this.handle.getFile()
    this.owner?.throwIfAborted()
    const blob=type?data.slice(0,data.size,type):data
    files.set(blob,this)
    return blob
  }
  remove=()=>{
    if(this.closed)return
    this.closed=true
    this.owner?.removeEventListener('abort',this.remove)
    void (async()=>{
      // An aborted worker may still be closing its exclusive write handle.
      for(const delay of [0,80,500]){
        if(delay)await new Promise(resolve=>setTimeout(resolve,delay))
        try{await this.dir.removeEntry(this.handle.name);break}catch{}
      }
    })().finally(this.unlock)
  }
}

export function asFile(data:Blob,name:string,type:string){
  const file=new File([data],name,{type})
  const work=files.get(data)
  if(work)files.set(file,work)
  return file
}
export function keepFor<T extends Blob>(data:T,signal:AbortSignal){
  files.get(data)?.follow(signal)
  return data
}
export function discard(data:Blob){files.get(data)?.remove()}

export async function storeStream(stream:ReadableStream<Uint8Array>,signal:AbortSignal){
  const work=await workingFile(signal)
  signal.throwIfAborted()
  if(!work)return new Response(stream).blob()
  try{
    if(typeof work.handle.createWritable!=='function'){
      work.remove()
      return await new Response(stream).blob()
    }
    const sink=await work.handle.createWritable()
    // pipeTo applies backpressure. The tab never assembles a giant byte array.
    await stream.pipeTo(sink,{signal})
    signal.throwIfAborted()
    return await work.result()
  }catch(error){
    work.remove()
    signal.throwIfAborted()
    if(error instanceof DOMException && ['QuotaExceededError','NotAllowedError','UnknownError'].includes(error.name))
      throw Error(storageMessage)
    throw error
  }
}
