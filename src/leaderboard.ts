import {singleFile,videoEdition} from './build'
import {analyticsEnabled,track} from './analytics'
import {inputFormat} from './input-format'
import routes from './active-routes'
import {bucketKeys,type Metric,type WindowRange} from './periods'

export type Board='domains'|'sources'
// Retain valid historical totals when a provider is turned off.
const sources=new Set([...routes.flatMap(route=>route.sources),'FFX','Direct'])

export type Row={label:string,value:number}
export type DomainStats={rows:Row[],total:number}
// Keep local development, republished copies and standalone builds out of public totals.
const hosted=/^(?:(?:www\.)?kittykit\.app|(?:[a-z0-9-]+\.)?(?:kittykit-direct-trial|kittykit-app)\.pages\.dev)$/.test(location.hostname)
const base='https://kittykit-225c0-default-rtdb.firebaseio.com/leaderboard'
const totalUrl=base+'/total.json'
export const boardEnabled=videoEdition && !singleFile && hosted
const options={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'} as const
const plusOne={'.sv':{increment:1}}

// Server increments in one PATCH. Retry only an explicit permission denial,
// never a dropped response (the first write may already have committed).
async function write(section:'domains'|'views'|'files',key:string,source?:string){
  const bucket=bucketKeys(Date.now())
  const basic={total:plusOne,['domains/'+key]:plusOne}
  const path=section==='domains'?base:section==='views'?base+'/traffic/views':base+'/files/'+key
  const values=section==='files'?plusOne:section==='views'?
    {[bucket.hour]:plusOne,[bucket.day]:plusOne}:
    {...basic,...(source && sources.has(source)?{['sources/'+source]:plusOne}:{}),
      ['traffic/links/'+bucket.hour]:plusOne,['traffic/links/'+bucket.day]:plusOne}
  const send=(body:object)=>fetch(path+'.json?print=silent',{
    ...options,method:section==='files'?'PUT':'PATCH',keepalive:true,signal:AbortSignal.timeout(7000),
    body:JSON.stringify(body),
  })
  try{
    let response=await send(values)
    // During a rollout the database can still have the previous source list.
    // Keep totals and traffic together without attributing a win to another host.
    if(section==='domains' && source && [401,403].includes(response.status) && ['Pair 2 Jeux','Cobalt'].includes(source)){
      response=await send(Object.fromEntries(Object.entries(values).filter(([key])=>!key.startsWith('sources/'))))
    }
    // A device clock outside the server's current buckets should still count.
    if(section==='domains' && [401,403].includes(response.status))response=await send(basic)
    if(!response.ok)throw Error('Counter unavailable')
    if(section==='domains' && !stream && !document.hidden)void readTotal()
  }catch{track('counter_error',{section,reason:'network'})}
}

export function recordView(){
  if(boardEnabled && analyticsEnabled())void write('views','')
}
export async function recordDomain(url:URL,source:string){
  if(!boardEnabled || !analyticsEnabled())return
  // The suffix list isn't needed to show the home page or live total.
  const rules=await import('./public-domain').catch(()=>null)
  if(!rules || !analyticsEnabled())return
  const domain=rules.publicDomain(url.hostname.replace(/\.$/,''))
  if(domain)void write('domains',domain.replaceAll('.','_'),source)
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

async function readRows(board:Board,signal:AbortSignal):Promise<Row[]>{
  const rules=board==='domains'?await import('./public-domain'):undefined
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
