import type { Page } from 'playwright'
import { open } from './download.js'

export const fileLimit=1024**3
type Input={url:string,method:string,follow:boolean,body?:string,accept?:string,range?:string}
type Reply={url:string,status:number,headers:Record<string,string>,data:AsyncIterable<Uint8Array>}
export type Transport=(input:Input,signal:AbortSignal)=>Promise<Reply>

// Only the trusted, bundled app can request provider data. Avoid cookies,
// agent credentials and browser redirects. Check DNS again at every hop.
export const transfer:Transport=async(input,signal)=>{
  const headers:Record<string,string>={}
  if(input.accept)headers.Accept=input.accept
  if(input.range && /^bytes=\d+-\d+$/.test(input.range))headers.Range=input.range
  if(input.method==='POST'){
    if(!input.body || input.body.length>32768)throw Error()
    headers['Content-Type']='application/json'
  }else if(input.method!=='GET' || input.body!==undefined)throw Error()
  let url=new URL(input.url)
  for(let hop=0;hop<=4;hop++){
    const res=await open(url,signal,headers,input.body)
    const status=res.statusCode||0
    if([301,302,303,307,308].includes(status)){
      res.destroy()
      if(!input.follow || input.method!=='GET' || !res.headers.location)throw Error()
      url=new URL(res.headers.location,url)
      continue
    }
    const encoding=res.headers['content-encoding']
    if(status<200 || status>=300 || (encoding && encoding!=='identity') ||
        Number(res.headers['content-length'])>fileLimit){
      res.destroy()
      if(status>=400){
        const retry=res.headers['retry-after']
        const fields:Record<string,string>=retry?{'retry-after':retry}:{}
        return {url:url.href,status,headers:fields,data:(async function*(){})()}
      }
      throw Error()
    }
    const fields:Record<string,string>={}
    for(const name of ['content-type','content-length','content-disposition','content-range','accept-ranges','retry-after']){
      const value=res.headers[name]
      if(typeof value==='string')fields[name]=value
    }
    return {url:url.href,status,headers:fields,data:res}
  }
  throw Error()
}

// Pull bounded chunks on demand so a large file never needs a second,
// file-sized buffer in the Playwright protocol. Cancellation closes losing
// requests immediately. No listener, proxy service or browser profile is used.
export async function attachTransport(page:Page, signal:AbortSignal, send:Transport){
  const active=new Map<number,{stop:AbortController,reader?:AsyncIterator<Uint8Array>,bytes:number}>()
  const cancel=(id:number)=>{
    const job=active.get(id)
    active.delete(id)
    job?.stop.abort()
    void job?.reader?.return?.().catch(()=>{})
  }
  const close=()=>{ for(const id of active.keys())cancel(id) }
  signal.addEventListener('abort',close,{once:true})
  page.once('close',()=>{close();signal.removeEventListener('abort',close)})
  let remaining=fileLimit*2,requests=0
  await page.exposeBinding('__kittyRequest',async({frame},id:number,action:string,input?:Input)=>{
    if(frame!==page.mainFrame() || new URL(frame.url()).origin!=='http://localhost')throw Error()
    if(action==='cancel')return cancel(id)
    try{
      signal.throwIfAborted()
      if(action==='open' && input){
        if(++requests>128 || active.size>=24 || active.has(id))throw Error()
        const stop=new AbortController()
        active.set(id,{stop,bytes:0})
        const {data,...meta}=await send(input,AbortSignal.any([signal,stop.signal]))
        const job=active.get(id)
        if(!job)throw Error()
        job.reader=data[Symbol.asyncIterator]()
        return meta
      }
      const job=active.get(id)
      if(!job?.reader)throw Error()
      const next=await job.reader.next()
      if(next.done){active.delete(id);return null}
      const chunk=Buffer.from(next.value)
      job.bytes+=chunk.length
      remaining-=chunk.length
      if(job.bytes>fileLimit || remaining<0)throw Error()
      return chunk.toString('base64')
    }catch{cancel(id);throw Error('Source request unavailable')}
  })
  await page.addInitScript(()=>{
    const local=window.fetch.bind(window)
    type Bridge={
      (id:number,action:'open',input:Input):Promise<Omit<Reply,'data'>>
      (id:number,action:'cancel'):Promise<void>
      (id:number,action:'read'):Promise<string|null>
    }
    const send=(window as unknown as {__kittyRequest:Bridge}).__kittyRequest
    let seq=0
    window.fetch=async(resource,options)=>{
      const request=new Request(resource,options)
      if(new URL(request.url).protocol!=='https:')return local(resource,options)
      const id=++seq
      const cancel=()=>{void send(id,'cancel').catch(()=>{})}
      const signal=request.signal
      signal.throwIfAborted()
      signal.addEventListener('abort',cancel,{once:true})
      const input:Input={url:request.url,method:request.method,follow:request.redirect==='follow',
        accept:request.headers.get('accept')||undefined,range:request.headers.get('range')||undefined,
        body:request.method==='POST'?await request.text():undefined}
      signal.throwIfAborted()
      const meta=await send(id,'open',input)
      const stream=new ReadableStream<Uint8Array>({
        async pull(controller){
          signal.throwIfAborted()
          const part=await send(id,'read')
          if(part===null){
            signal.removeEventListener('abort',cancel)
            controller.close()
          }else controller.enqueue(Uint8Array.from(atob(part),c=>c.charCodeAt(0)))
        },cancel,
      })
      const response=new Response(stream,{status:meta.status,headers:meta.headers})
      return Object.defineProperty(response,'url',{value:meta.url})
    }
  })
}
