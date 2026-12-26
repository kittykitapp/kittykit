import {metadata} from './publisher-media'
import {socialPost,type SocialPost} from './social'
import type {Report} from './source'

// Resolve just a recognized social short link. These services return
// redirect metadata, never a trusted download URL or an arbitrary new host.
function shareTarget(url:string,first:unknown,second:unknown){
  const pin=url.match(/^https:\/\/pin\.it\/([a-zA-Z0-9]{5,24})$/)
  if(pin && first==='https://api.pinterest.com/url_shortener/'+pin[1]+'/redirect/')return second
  return first
}

async function redirectCheck(url:string,signal:AbortSignal){
  const data=await metadata(new URL('https://www.redirectcheck.org/api/check'),signal,JSON.stringify({url}))
  if(data?.url!==url || data.error || data.loop?.detected || !Array.isArray(data.redirects))return
  const [first,next]=data.redirects
  if(first?.from===url)return shareTarget(url,first.to,next?.from===first.to?next?.to:undefined)
}

async function domainee(url:string,signal:AbortSignal){
  const endpoint=new URL('https://api.domainee.dev/v1/tools/redirect-checker')
  endpoint.searchParams.set('url',url)
  const result=await metadata(endpoint,signal)
  const data=result?.data
  if(result?.ok!==true || data?.startUrl!==url || !Array.isArray(data.hops))return
  const [first,next,last]=data.hops
  const redirects=[301,302,303,307,308]
  if(first?.url===url && redirects.includes(first.status)){
    return shareTarget(url,next?.url,redirects.includes(next?.status)?last?.url:undefined)
  }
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
