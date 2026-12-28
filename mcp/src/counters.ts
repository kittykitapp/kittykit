// The only HTTP input is one typed event. Never accept a database path, count,
// timestamp for a chart, link, file, cookie or client-supplied authorization.
import { z } from 'zod'
import { activityFormats, activityKey, bucketKeys, channels, leaderboardURL, publicDomain, routes } from './local/catalog.js'

export type CounterEnv = { KITTYKIT_COUNTER?: string }
export type Lifetime = { waitUntil(work:Promise<unknown>):void }
const sourceNames=new Set(['Direct','Cobalt',...routes.flatMap(r=>r.sources)])
const common = { id:z.uuidv4(), burst:z.uuidv4(), minute:z.number().int().positive() }
const format=z.string().refine(x=>activityFormats.includes(x))
const via=z.string().refine(x=>channels.includes(x))
const eventSchema=z.discriminatedUnion('kind',[
  z.strictObject({...common,kind:z.literal('view')}),
  z.strictObject({...common,kind:z.literal('file'),format}),
  z.strictObject({...common,kind:z.literal('download'),channel:via,format}),
  z.strictObject({...common,kind:z.literal('share'),channel:via,format}),
  z.strictObject({...common,kind:z.literal('link'),channel:via,format,savedAs:format.optional(),
    domain:z.string().max(253).regex(/^[a-z0-9.-]+$/).refine(x=>!!x && publicDomain(x)===x),
    source:z.string().refine(x=>sourceNames.has(x)).optional()}),
])
const one={'.sv':{increment:1}}
export function counterPatch(input:unknown,local:boolean,now:number) {
  const parsed=eventSchema.safeParse(input)
  if(!parsed.success)return
  const e=parsed.data
  if(Math.abs(e.minute-Math.floor(now/60000))>2)return
  const cli='channel' in e && (e.channel==='local_mcp'||e.channel==='cli')
  if(cli!==local || (local && (e.kind!=='link'||!e.savedAs||!e.source)))return
  const patch:Record<string,unknown>={}
  const bump=(key:string)=>{patch['leaderboard/'+key]=one}
  if(e.kind==='link'||e.kind==='view'){
    const metric=e.kind==='view'?'views':'links'
    const {hour,day}=bucketKeys(now)
    bump('traffic/'+metric+'/'+hour)
    bump('traffic/'+metric+'/'+day)
  }
  if(e.kind==='file')bump('files/'+e.format)
  if(e.kind==='link'){
    if(!local && e.savedAs)return
    bump('total')
    bump('domains/'+e.domain.replaceAll('.','_'))
    if(e.source)bump('sources/'+e.source)
    bump(activityKey('links',e.channel,e.format))
    if(e.savedAs)bump(activityKey('downloads',e.channel,e.savedAs))
  }
  if(e.kind==='share'||e.kind==='download')bump(activityKey(e.kind==='share'?'shares':'downloads',e.channel,e.format))
  // One atomic commit across regions. Replaying an ID or going over the
  // minute allowance rejects the entire patch, including the totals.
  const guard='counterGuard/m'+e.minute+'/'
  patch[guard+'events/'+e.id]=true
  patch[guard+'bursts/'+e.burst]=one
  return patch
}

const base=new URL(leaderboardURL).origin
let cached:{credential:string,token:string,until:number}|undefined
async function getToken(credential:string) {
  if(cached?.credential===credential && cached.until>Date.now())return cached.token
  const {refresh,key,uid}=JSON.parse(credential)
  const response=await fetch('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(key),{
    method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh}),
    redirect:'error',signal:AbortSignal.timeout(2500),
  })
  if(!response.ok)throw Error('Counter identity unavailable')
  const auth=await response.json() as {id_token:string,user_id:string,expires_in:string}
  if(!auth.id_token||!uid||auth.user_id!==uid)throw Error('Unexpected writer')
  cached={credential,token:auth.id_token,until:Date.now()+(Number(auth.expires_in)-180)*1000}
  return auth.id_token
}

async function database(token:string,path:string,method:string,payload?:object) {
  const url=new URL(path,base)
  url.searchParams.set('auth',token)
  if(method!=='GET')url.searchParams.set('print','silent')
  return fetch(url,{method,body:payload?JSON.stringify(payload):undefined,redirect:'error',signal:AbortSignal.timeout(3000)})
}

// Shallow reads retrieve minute labels only. Expire random replay keys on
// subsequent activity. A cleanup failure never changes the event result.
let nextSweep=0
async function sweep(token:string,minute:number) {
  const r=await database(token,'/counterGuard.json?shallow=true','GET')
  if(!r.ok)return
  const keys=Object.keys(await r.json()??{})
  const expired=keys.filter(k=>/^m\d{8}$/.test(k) && Number(k.slice(1))<minute-5)
  for(const key of expired.sort().slice(0,4))await database(token,'/counterGuard/'+key+'.json','DELETE')
}

const oversized=Symbol()
async function body(request:Request){
  const reader=request.body?.getReader()
  if(!reader)return
  const bytes=new Uint8Array(1024)
  let size=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(size+value.length>bytes.length){await reader.cancel();return oversized}
    bytes.set(value,size)
    size+=value.length
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)))
}

export async function countEvent(request:Request,env:CounterEnv,context?:Lifetime) {
  const result=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}})
  const url=new URL(request.url)
  if(request.method!=='POST')return result(405)
  if(url.search||request.headers.has('Authorization')||request.headers.has('cookie'))return result(400)
  const origin=request.headers.get('Origin')
  const site=request.headers.get('Sec-Fetch-Site')
  if((origin!==null && origin!==url.origin) || (site && site!=='same-origin'))return result(403)
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return result(415)
  if(Number(request.headers.get('Content-Length'))>1024)return result(413)
  const now=Date.now()
  const input=await body(request).catch(()=>null)
  if(input===oversized)return result(413)
  const patch=counterPatch(input,!origin && !site,now)
  if(!patch)return result(400)
  if(!env.KITTYKIT_COUNTER)return result(503)
  try{
    const token=await getToken(env.KITTYKIT_COUNTER)
    const response=await database(token,'/.json','PATCH',patch)
    if(!response.ok)return result(response.status===401||response.status===403?409:503)
    const minute=Math.floor(now/60000)
    if(context && minute>=nextSweep){
      nextSweep=minute+1
      context.waitUntil(sweep(token,minute).catch(()=>{}))
    }
    return result(204)
  }catch{return result(503)}
}
