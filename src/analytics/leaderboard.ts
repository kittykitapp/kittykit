import {leaderboardURL as base, increment as plusOne, writeLink} from './link-write'
import {kittyKitHost} from './hosts'
import {singleFile,videoEdition} from '../build'
import {analyticsEnabled,entryChannel,track} from './analytics'
import {inputFormat} from '../files/input-format'
import routes from '../sources/active-routes'
import {bucketKeys,type Metric,type WindowRange} from './periods'

export type Board='domains'|'sources'
// Retain valid historical totals when a provider is turned off.
const sources=new Set([...routes.flatMap(route=>route.sources),'FFX','Direct'])

export type Row={label:string,value:number}
export type DomainStats={rows:Row[],total:number}
const totalUrl=base+'/total.json'
export const boardEnabled=videoEdition && !singleFile && kittyKitHost
const options={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'} as const

// Server increments in one PATCH. Retry only an explicit permission denial,
// never a dropped response (the first write may already have committed).
async function write(section:'domains'|'views'|'files',key:string,source?:string,channel='unknown',format='other'){
  const bucket=bucketKeys(Date.now())
  const path=section==='domains'?base:section==='views'?base+'/traffic/views':base+'/files/'+key
  const send=(body:object)=>fetch(path+'.json?print=silent',{
    ...options,method:section==='files'?'PUT':'PATCH',keepalive:true,signal:AbortSignal.timeout(7000),
    body:JSON.stringify(body),
  })
  try{
    const ok=section==='domains'
      ? await writeLink(key,source && sources.has(source)?source:undefined,{channel,format},send)
      : (await send(section==='files'?plusOne:{[bucket.hour]:plusOne,[bucket.day]:plusOne})).ok
    if(!ok)throw Error('Counter unavailable')
    if(section==='domains' && !stream && !document.hidden && navigator.onLine)void readTotal()
  }catch{track('counter_error',{section,reason:'network'})}
}

export function recordView(){
  if(boardEnabled && analyticsEnabled())void write('views','')
}
export async function recordDomain(url:URL,source:string,file:File){
  if(!boardEnabled || !analyticsEnabled())return
  const channel=entryChannel()
  // The suffix list isn't needed to show the home page or live total.
  const rules=await import('../sources/public-domain').catch(()=>null)
  if(!rules || !analyticsEnabled())return
  const domain=rules.publicDomain(url.hostname.replace(/\.$/,''))
  if(domain)void write('domains',domain.replaceAll('.','_'),source,channel,inputFormat(file))
}
export function recordLocal(file:File){
  if(!analyticsEnabled())return
  const input_format=inputFormat(file)
  track('local_open',{input_format})
  if(boardEnabled)void write('files',input_format)
}

// Keep one connection to a single number. Only an open dashboard reads names.
type Listener=(total:number|undefined,stale:boolean)=>void
const listeners=new Set<Listener>()
let total:number|undefined
let stale=false
let stream:EventSource|undefined
let retry:number|undefined
let read:AbortController|undefined
let election:AbortController|undefined
let channel:BroadcastChannel|undefined
let leading=false
let failures=0

// Visible tabs in the same browser can share one subscription. Only the
// public total crosses tabs. No links, identifiers or preferences are shared.
function broadcast(){
  if(leading && (stale || total!==undefined))channel?.postMessage({total,stale})
}
function publish(value:unknown,failed=false,fromPeer=false){
  const n=value===null?0:value
  if(!failed && (typeof n!=='number'||!Number.isSafeInteger(n)||n<0))throw Error('Invalid total')
  if(typeof n==='number' && (total===undefined || n>=total))total=n
  stale=failed
  for(const listener of listeners)listener(total,stale)
  if(!fromPeer)broadcast()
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
function disconnect(){
  clearTimeout(retry)
  read?.abort()
  stream?.close()
  stream=undefined
}
function stop(){
  leading=false
  election?.abort()
  election=undefined
  channel?.close()
  channel=undefined
  disconnect()
}
function subscribe(){
  disconnect()
  if(!leading || document.hidden || !navigator.onLine)return
  function fallback(){
    disconnect()
    void readTotal()
    // Reconnect gradually after outages. Spread retries across devices.
    const delay=Math.min(120000,15000*2**failures)
    failures=Math.min(3,failures+1)
    retry=window.setTimeout(subscribe,delay*(1+Math.random()*0.2))
  }
  if(!window.EventSource)return fallback()
  let source:EventSource
  try{source=stream=new EventSource(totalUrl)}catch{return fallback()}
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
      failures=0
      watchdog(90000)
    }catch{fallback()}
  })
  source.addEventListener('keep-alive',()=>{if(stream===source)watchdog(90000)})
  for(const type of ['cancel','error','auth_revoked'])source.addEventListener(type,()=>{
    if(stream===source)fallback()
  })
}
function connect(){
  stop()
  if(document.hidden || !boardEnabled || !navigator.onLine || !listeners.size)return
  const {signal}=election=new AbortController()
  function lead(){
    if(signal.aborted)return
    leading=true
    subscribe()
  }
  try{
    if(!window.EventSource || !navigator.locks || !window.BroadcastChannel)return lead()
    const name='kittykit-live-total-v1'
    channel=new BroadcastChannel(name)
    channel.onmessage=({data})=>{
      if(signal.aborted)return
      if(data==='current')return broadcast()
      if(leading || typeof data?.stale!=='boolean')return
      const validCount=Number.isSafeInteger(data.total) && data.total>=0
      if(validCount || (data.stale && data.total===undefined))publish(data.total,data.stale,true)
    }
    channel.postMessage('current')
    void navigator.locks.request(name,{signal},async()=>{
      if(signal.aborted)return
      lead()
      await new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}))
    }).catch(lead)
  }catch{lead()}
}

export function watchTotal(listener:Listener){
  if(!boardEnabled)return
  listeners.add(listener)
  if(listeners.size===1){
    document.addEventListener('visibilitychange',connect)
    window.addEventListener('online',connect)
    window.addEventListener('offline',stop)
    window.addEventListener('pagehide',stop)
    window.addEventListener('pageshow',onRestore)
    connect()
  }
  listener(total,stale)
  return ()=>{
    listeners.delete(listener)
    if(listeners.size)return
    document.removeEventListener('visibilitychange',connect)
    window.removeEventListener('online',connect)
    window.removeEventListener('offline',stop)
    window.removeEventListener('pagehide',stop)
    window.removeEventListener('pageshow',onRestore)
    stop()
  }
}
function onRestore(event:PageTransitionEvent){
  if(event.persisted)connect()
}

async function readRows(board:Board,signal:AbortSignal):Promise<Row[]>{
  const rules=board==='domains'?await import('../sources/public-domain'):undefined
  // Leave a place for every possible duplicate before taking the top 50.
  const limit=50+(rules?.aliases.size??0)
  const query=new URLSearchParams({orderBy:'"$value"',limitToLast:String(limit)})
  const response=await fetch(base+'/'+board+'.json?'+query,{
    ...options,signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
  })
  if(!response.ok)throw Error('Leaderboard unavailable')
  const data:unknown=await response.json()
  if(data===null)return []
  if(typeof data!=='object' || Array.isArray(data))throw Error('Invalid ranking')
  if(rules && Object.keys(data).length===limit){
    // A short domain below the cutoff may still change its brand's rank.
    // Only these known public aggregate keys allow individual reads.
    const pairs=Array.from(rules.aliases).flat()
    await Promise.all(pairs.map(async domain=>{
      const key=domain.replaceAll('.','_')
      if(Object.hasOwn(data,key))return
      const item=await fetch(base+'/domains/'+key+'.json',{
        ...options,signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
      })
      if(!item.ok)throw Error('Domain total unavailable')
      Object.assign(data,{[key]:await item.json()})
    }))
  }
  const grouped=new Map<string,number>()
  for(const [key,value] of Object.entries(data)){
    if(!Number.isSafeInteger(value) || value<1)continue
    const domain=key.replaceAll('_','.')
    if(rules?rules.publicDomain(domain)!==domain:!sources.has(key))continue
    const label=rules?rules.domainLabel(domain):key
    grouped.set(label,(grouped.get(label)??0)+value)
  }
  const rows=Array.from(grouped,([label,value])=>({label,value}))
  return rows.sort((a,b)=>b.value-a.value || a.label.localeCompare(b.label)).slice(0,50)
}

export function watchBoard(board:Board,listener:(stats:DomainStats|undefined,stale:boolean)=>void,signal:AbortSignal){
  let rows:Row[]|undefined
  let failed=false
  let timer:number|undefined
  let busy=false
  let seen:number|undefined
  function render(){
    const count=board==='domains'?total:rows?.reduce((n,row)=>n+row.value,0)
    listener(rows && count!==undefined?{rows,total:count}:undefined,(board==='domains' && stale)||failed)
  }
  async function load(){
    clearTimeout(timer)
    timer=undefined
    if(busy || signal.aborted || document.hidden)return
    busy=true
    seen=total
    try{
      rows=await readRows(board,signal)
      failed=false
    }catch{failed=true}
    busy=false
    if(signal.aborted)return
    render()
    if(failed || seen!==total)schedule(failed?30000:12000)
  }
  function schedule(ms:number){
    if(!busy && timer===undefined)timer=window.setTimeout(load,ms)
  }
  const unsubscribe=watchTotal(n=>{
    render()
    if(seen!==n)schedule(12000)
  })
  signal.addEventListener('abort',()=>{clearTimeout(timer);unsubscribe?.()},{once:true})
  document.addEventListener('visibilitychange',load,{signal})
  void load()
  return ()=>{connect();void load()}
}

export async function readTraffic(metric:Metric,range:WindowRange,signal:AbortSignal){
  const query=new URLSearchParams({orderBy:'"$key"',startAt:JSON.stringify('t'+range.start),limitToLast:String(range.limit)})
  const response=await fetch(base+'/traffic/'+metric+'/'+range.unit+'.json?'+query,{
    ...options,signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
  })
  if(!response.ok)throw Error('Traffic unavailable')
  const data:unknown=await response.json()
  if(data!==null && (typeof data!=='object'||Array.isArray(data)))throw Error('Invalid traffic')
  const counts=new Map<number,number>()
  for(const [key,value] of Object.entries(data||{})){
    if(/^t[0-9]{13}$/.test(key) && Number.isSafeInteger(value) && value>0)counts.set(Number(key.slice(1)),value)
  }
  return counts
}
