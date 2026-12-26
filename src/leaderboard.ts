import {parse} from 'tldts'
import {singleFile,videoEdition} from './build'
import {analyticsEnabled,track} from './analytics'
import {formats,inputFormat} from './input-format'

export type Board='domains'|'files'
export type Row={label:string,value:number}
// Keep local development, republished copies and standalone builds out of public totals.
const hosted=/^(?:(?:www\.)?kittykit\.app|(?:[a-z0-9-]+\.)?kittykit-direct-trial\.pages\.dev)$/.test(location.hostname)
const database=hosted?'https://kittykit-225c0-default-rtdb.firebaseio.com':''
export const boardEnabled=!!(videoEdition && !singleFile && database)
const options={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'} as const
const pending=new Map<Board,Promise<void>>()

// Resolve the pasted hostname, never a resolver/CDN or an arbitrary last two
// labels. Private hosting platforms roll up to their public parent domain.
function publicDomain(host:string){
  const {domain,isIcann}=parse(host,{extractHostname:false,allowPrivateDomains:false})
  return isIcann && domain && domain.length<=253 && /^[a-z0-9.-]+$/.test(domain)?domain:''
}

function increment(board:Board,key:string){
  // An increment is not idempotent. Never retry an ambiguous response.
  const request=fetch(`${database}/leaderboard/${board}/${key}.json?print=silent`,{
    ...options,method:'PUT',body:JSON.stringify({'.sv':{increment:1}}),
    keepalive:true,signal:AbortSignal.timeout(7000),
  }).then(response=>{
    if(!response.ok)throw Error('Counter unavailable')
  }).catch(()=>track('counter_error',{section:board,reason:'network'}))
  pending.set(board,request)
  void request.finally(()=>{
    if(pending.get(board)===request)pending.delete(board)
    if(board==='domains')void refreshDomains()
  })
}
export function recordDomain(url:URL){
  if(!boardEnabled || !analyticsEnabled())return
  const domain=publicDomain(url.hostname.replace(/\.$/,''))
  if(domain)increment('domains',domain.replaceAll('.','_'))
}
export function recordLocal(file:File){
  if(!analyticsEnabled())return
  const input_format=inputFormat(file)
  track('local_open',{input_format})
  if(boardEnabled)increment('files',input_format)
}

async function readBoard(board:Board,signal:AbortSignal):Promise<Row[]>{
  await pending.get(board)
  signal.throwIfAborted()
  const query=new URLSearchParams({orderBy:'"$value"',limitToLast:'50'})
  const response=await fetch(`${database}/leaderboard/${board}.json?${query}`,{
    ...options,signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
  })
  if(!response.ok)throw Error('Leaderboard unavailable')
  const data:unknown=await response.json()
  if(data===null)return []
  if(typeof data!=='object' || Array.isArray(data))throw Error('Invalid ranking')
  const rows:Row[]=[]
  for(const [key,value] of Object.entries(data)){
    if(!Number.isSafeInteger(value) || value<1)continue
    if(board==='domains'){
      const label=key.replaceAll('_','.')
      if(label && publicDomain(label)===label)rows.push({label,value})
    }else if(formats.includes(key)){
      rows.push({label:key==='other'?'Other':key.toUpperCase(),value})
    }
  }
  return rows.sort((a,b)=>b.value-a.value || a.label.localeCompare(b.label))
}

// One visible-tab poll feeds both the paw button and the leaderboard. Never
// estimate this total from personal stamp progress or an unconfirmed write.
export type DomainStats={rows:Row[],total:number}
type Listener=(stats:DomainStats|undefined,stale:boolean)=>void
const listeners=new Set<Listener>()
let stats:DomainStats|undefined
let stale=false
let request:AbortController|undefined
let timer:number|undefined

export async function refreshDomains(){
  request?.abort()
  window.clearTimeout(timer)
  if(!boardEnabled || document.hidden)return
  const job=request=new AbortController()
  try{
    const rows=await readBoard('domains',job.signal)
    if(job.signal.aborted)return
    stats={rows,total:rows.reduce((sum,row)=>sum+row.value,0)}
    stale=false
  }catch{
    if(job.signal.aborted)return
    stale=true
  }
  timer=window.setTimeout(refreshDomains,30000)
  for(const listener of listeners)listener(stats,stale)
}

export function watchDomains(listener:Listener,signal?:AbortSignal){
  if(!boardEnabled || signal?.aborted)return
  if(!listeners.size){
    document.addEventListener('visibilitychange',refreshDomains)
    window.addEventListener('online',refreshDomains)
    void refreshDomains()
  }
  listeners.add(listener)
  signal?.addEventListener('abort',()=>listeners.delete(listener),{once:true})
  listener(stats,stale)
}
