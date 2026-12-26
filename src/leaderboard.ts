import {parse} from 'tldts'
import {singleFile,videoEdition} from './build'
import {analyticsEnabled,track} from './analytics'
import {inputFormat} from './input-format'

export type Row={label:string,value:number}
export type DomainStats={rows:Row[],total:number}
// Keep local development, republished copies and standalone builds out of public totals.
const hosted=/^(?:(?:www\.)?kittykit\.app|(?:[a-z0-9-]+\.)?(?:kittykit-direct-trial|kittykit-app)\.pages\.dev)$/.test(location.hostname)
const base='https://kittykit-225c0-default-rtdb.firebaseio.com/leaderboard'
const totalUrl=base+'/total.json'
export const boardEnabled=videoEdition && !singleFile && hosted
const options={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'} as const
const plusOne={'.sv':{increment:1}}

// Resolve the pasted hostname, never a resolver/CDN or an arbitrary last two
// labels. Private hosting platforms roll up to their public parent domain.
function publicDomain(host:string){
  const {domain,isIcann}=parse(host,{extractHostname:false,allowPrivateDomains:false})
  return isIcann && domain && domain.length<=253 && /^[a-z0-9.-]+$/.test(domain)?domain:''
}

async function increment(section:'domains'|'files',key:string){
  // The two increments commit together even if this domain isn't in the top 50.
  // Never replay a write whose response was lost.
  const domain=section==='domains'
  const path=domain?base:base+'/files/'+key
  try{
    const response=await fetch(path+'.json?print=silent',{
      ...options,method:domain?'PATCH':'PUT',keepalive:true,signal:AbortSignal.timeout(7000),
      body:JSON.stringify(domain?{total:plusOne,['domains/'+key]:plusOne}:plusOne),
    })
    if(!response.ok)throw Error('Counter unavailable')
    if(domain && !stream && !document.hidden)void readTotal()
  }catch{track('counter_error',{section,reason:'network'})}
}
export function recordDomain(url:URL){
  if(!boardEnabled || !analyticsEnabled())return
  const domain=publicDomain(url.hostname.replace(/\.$/,''))
  if(domain)void increment('domains',domain.replaceAll('.','_'))
}
export function recordLocal(file:File){
  if(!analyticsEnabled())return
  const input_format=inputFormat(file)
  track('local_open',{input_format})
  if(boardEnabled)void increment('files',input_format)
}

// Keep one connection to a single number. Only an open dashboard reads names.
type Listener=(total:number|undefined,stale:boolean)=>void
const listeners=new Set<Listener>()
let total:number|undefined
let stale=false
let stream:EventSource|undefined
let retry:number|undefined
let read:AbortController|undefined

function publish(value:unknown,failed=false){
  const n=value===null?0:value
  if(!failed && (typeof n!=='number'||!Number.isSafeInteger(n)||n<0))throw Error('Invalid total')
  if(typeof n==='number' && (total===undefined || n>=total))total=n
  stale=failed
  for(const listener of listeners)listener(total,stale)
}
async function readTotal(){
  read?.abort()
  const job=read=new AbortController()
  try{
    const response=await fetch(totalUrl,{...options,signal:AbortSignal.any([job.signal,AbortSignal.timeout(6000)])})
    if(!response.ok)throw Error('Total unavailable')
    const n=await response.json()
    if(!job.signal.aborted)publish(n)
  }catch{if(!job.signal.aborted)publish(undefined,true)}
}
function stop(){
  clearTimeout(retry)
  read?.abort()
  stream?.close()
  stream=undefined
}
function connect(){
  stop()
  if(document.hidden || !boardEnabled)return
  function fallback(){
    stop()
    void readTotal()
    retry=window.setTimeout(connect,15000)
  }
  if(!window.EventSource)return fallback()
  const source=stream=new EventSource(totalUrl)
  // A proxy can leave the stream open without forwarding events.
  function watchdog(ms:number){
    clearTimeout(retry)
    retry=window.setTimeout(fallback,ms)
  }
  watchdog(8000)
  source.addEventListener('put',event=>{
    if(stream!==source)return
    try{
      const message=JSON.parse(event.data)
      if(message.path!=='/')return fallback()
      publish(message.data)
      watchdog(90000)
    }catch{fallback()}
  })
  source.addEventListener('keep-alive',()=>{if(stream===source)watchdog(90000)})
  for(const type of ['cancel','error','auth_revoked'])source.addEventListener(type,()=>{
    if(stream===source)fallback()
  })
}
export function watchTotal(listener:Listener){
  if(!boardEnabled)return
  if(!listeners.size){
    document.addEventListener('visibilitychange',connect)
    window.addEventListener('online',connect)
    window.addEventListener('pagehide',stop)
    window.addEventListener('pageshow',e=>{if(e.persisted)connect()})
    connect()
  }
  listeners.add(listener)
  listener(total,stale)
  return ()=>listeners.delete(listener)
}

async function readRows(signal:AbortSignal):Promise<Row[]>{
  const query=new URLSearchParams({orderBy:'"$value"',limitToLast:'50'})
  const response=await fetch(base+'/domains.json?'+query,{
    ...options,signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
  })
  if(!response.ok)throw Error('Leaderboard unavailable')
  const data:unknown=await response.json()
  if(data===null)return []
  if(typeof data!=='object' || Array.isArray(data))throw Error('Invalid ranking')
  const rows:Row[]=[]
  for(const [key,value] of Object.entries(data)){
    if(!Number.isSafeInteger(value) || value<1)continue
    const label=key.replaceAll('_','.')
    if(label && publicDomain(label)===label)rows.push({label,value})
  }
  return rows.sort((a,b)=>b.value-a.value || a.label.localeCompare(b.label)).slice(0,50)
}

export function watchDomains(listener:(stats:DomainStats|undefined,stale:boolean)=>void,signal:AbortSignal){
  let rows:Row[]|undefined
  let failed=false
  let timer:number|undefined
  let busy=false
  let seen:number|undefined
  function render(){
    listener(rows && total!==undefined?{rows,total}:undefined,stale||failed)
  }
  async function load(){
    clearTimeout(timer)
    timer=undefined
    if(busy || signal.aborted || document.hidden)return
    busy=true
    seen=total
    try{
      rows=await readRows(signal)
      failed=false
    }catch{failed=true}
    busy=false
    if(signal.aborted)return
    render()
    if(failed || seen!==total)schedule(failed?15000:2000)
  }
  function schedule(ms:number){
    if(!busy && timer===undefined)timer=window.setTimeout(load,ms)
  }
  const unsubscribe=watchTotal(n=>{
    render()
    if(seen!==n)schedule(2000)
  })
  signal.addEventListener('abort',()=>{clearTimeout(timer);unsubscribe?.()},{once:true})
  document.addEventListener('visibilitychange',load,{signal})
  void load()
  return ()=>{connect();void load()}
}
