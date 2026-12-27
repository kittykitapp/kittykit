import {cobaltOrigin} from './active-routes'
import {publicFile} from './publisher-media'
import {redditMedia} from './shared-sites'
import {read,request} from './source'
import type {SocialPost} from './social'

type Item={url:URL,kind:'image'|'video'}
function media(post:SocialPost,value:unknown,kind:Item['kind']):Item|undefined{
  const url=publicFile(value)
  if(!url)return
  if(url.origin===cobaltOrigin?.origin && url.pathname==='/tunnel' && url.searchParams.get('id'))return {url,kind}
  // Only a known publisher delivery path qualifies as a direct result.
  // In particular, never follow a link to a second Cobalt instance.
  if(post.platform==='Reddit' && redditMedia(url) &&
    (kind==='image'?url.hostname==='i.redd.it':['v.redd.it','packaged-media.redd.it'].includes(url.hostname) && url.pathname.endsWith('.mp4')))return {url,kind}
}

// Use only anonymous, approved deployments. No client secrets, challenges,
// sign-in flows, cookies, user-specific URLs or server-side redirects.
export async function resolveCobalt(post:SocialPost,signal:AbortSignal){
  if(!cobaltOrigin || post.short)return {urls:[]}
  const body=JSON.stringify({url:post.url,downloadMode:'auto',videoQuality:'720',localProcessing:'disabled'})
  const response=await request(cobaltOrigin,signal,'error',body,'application/json')
  if(response.type!=='application/json'){
    await response.body.cancel()
    return {urls:[]}
  }
  const data=JSON.parse(await (await read(response,signal,256*1024,'Unexpected Cobalt response.')).text())
  const items:Item[]=[]
  if(data?.status==='picker' && Array.isArray(data.picker)){
    for(const candidate of data.picker.slice(0,20)){
      const kind=candidate?.type==='video'?'video':['photo','gif'].includes(candidate?.type)?'image':undefined
      if(!kind)continue
      const item=media(post,candidate.url,kind)
      if(item && !items.some(other=>other.url.href===item.url.href))items.push(item)
    }
  }else if((data?.status==='tunnel'||data?.status==='redirect') && typeof data.filename==='string'){
    const kind=/\.(?:gif|png|jpe?g|webp)$/i.test(data.filename)?'image':'video'
    const item=media(post,data.url,kind)
    if(item)items.push(item)
  }
  return {items,urls:items.map(item=>item.url)}
}
