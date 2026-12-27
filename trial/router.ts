import {mediaURL,parsePath,sites} from '../src/sources/routes.ts'

// Public direct-media links only. A source can point at its own next step or
// a known media CDN. The reader never connects to that CDN or relays a file.
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}
function reply(status:number,reason:string,url?:string){
  return Response.json({reason,url},{status,headers})
}
function step(site:string,id:string,location:URL){
  if(location.search||location.hash||location.username||location.password)return false
  if(site==='fix')return ['/videos/','/images/'].some(dir=>location.pathname===dir+id+'/1')
  return site==='tt' && /^\/generate\/video\/[A-Za-z0-9_=-]{8,4096}$/.test(location.pathname)
}

// A small per-isolate burst guard for the test site. No IPs, URLs or user
// identifiers are retained. This is not a substitute for an account-wide cap.
let count=0,epoch=0
export async function locate(request:Request,send:typeof fetch=fetch,local=false){
  const url=new URL(request.url)
  if(request.method!=='POST'||url.pathname!=='/source'||url.search)return reply(404,'missing')
  const h=request.headers
  if(h.get('origin')!==url.origin || (h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin') ||
      h.has('transfer-encoding') || Number(h.get('content-length')||0)!==0)return reply(403,'restricted')
  const route=parsePath(h.get('x-source')??'',h.get('x-post')??'',local)
  if(!route)return reply(400,'invalid')
  const now=Math.floor(Date.now()/60000)
  if(now!==epoch){count=0;epoch=now}
  if(++count>30)return reply(429,'busy')
  const {entry,post,site}=route
  const timeout=AbortSignal.timeout(6500)
  let next=entry
  try{
    for(let i=0;i<2;i++){
      if(request.signal.aborted)break
      const res=await send(next.href,{method:'GET',redirect:'manual',credentials:'omit',signal:timeout,
        headers:{Accept:'*/*'}})
      const location=res.headers.get('location')
      await res.body?.cancel()
      if([401,403,407,429,451].includes(res.status))return reply(res.status===429?429:403,'restricted')
      if(![301,302,303,307,308].includes(res.status)||!location||location.length>8192)break
      const dest=new URL(location,next)
      if(/\/(login|accounts|signin|challenge|captcha)(\/|$)/i.test(dest.pathname))return reply(403,'restricted')
      if(mediaURL(site,dest.href))return reply(200,'found',dest.href)
      if(i!==0||dest.origin!=='https://'+sites[site].host||!step(site,post.id,dest))break
      next=dest
    }
  }catch{/* Never echo upstream errors, which can include temporary URLs. */}
  return reply(422,'unavailable')
}

export default {fetch(request:Request){return locate(request)}}
