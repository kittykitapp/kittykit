import {metadata} from './publisher-media'
import {socialPost,type SocialPost} from './social'
import type {Report} from './source'

// Resolve just a recognized social short link. These services return
// redirect metadata, never a trusted download URL or an arbitrary new host.
async function redirectCheck(url:string,signal:AbortSignal){
  const data=await metadata(new URL('https://www.redirectcheck.org/api/check'),signal,JSON.stringify({url}))
  if(data?.url!==url || data.error || data.loop?.detected || !Array.isArray(data.redirects))return
  const first=data.redirects[0]
  if(first?.from===url)return first.to
}

async function domainee(url:string,signal:AbortSignal){
  const endpoint=new URL('https://api.domainee.dev/v1/tools/redirect-checker')
  endpoint.searchParams.set('url',url)
  const result=await metadata(endpoint,signal)
  const data=result?.data
  if(result?.ok!==true || data?.startUrl!==url || !Array.isArray(data.hops))return
  const [first,next]=data.hops
  if(first?.url===url && [301,302,303,307,308].includes(first.status))return next?.url
}

export async function expandShare(post:SocialPost,signal:AbortSignal,report:Report){
  if(!post.short)return
  for(const [name,resolve] of [['Redirect Check',redirectCheck],['Domainee',domainee]] as const){
    signal.throwIfAborted()
    report('Checking the short link with '+name+'…')
    try{
      const timeout=AbortSignal.any([signal,AbortSignal.timeout(8000)])
      const target=await resolve(post.url,timeout)
      timeout.throwIfAborted()
      if(typeof target!=='string' || target.length>8192)continue
      const expanded=socialPost(new URL(target))
      if(expanded?.platform===post.platform && !expanded.short)return expanded
    }catch{
      signal.throwIfAborted()
    }
  }
}
