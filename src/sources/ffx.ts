import {verificationBuild,videoEdition} from '../build'
import verified from './verified-sources.json'
import {choose} from '../ui/choices'
import type {Report} from './source'
import {metadata,attachment,publicFile,twitchClip} from './publisher-media'
import routes,{ffxEnabled} from './active-routes'
import {instagramPermalink,type SocialPost} from './social'
import {fetchVerified} from './verified'
import {redditMedia} from './shared-sites'

// Pin the reviewed deployment. Never let a remote configuration file
// replace the recipient of users' links.
const origin='https://crrvvh33-hteeg.hf.space'
export const reviewedPosts=new Set(verified.filter(s=>s.via==='FFX').map(s=>s.platform))
if(verificationBuild || videoEdition)for(const item of routes)reviewedPosts.add(item.platform)
const missing='No verified file was available for this post. Try another public post.'

// Only accept the video delivery routes observed for these platforms.
// Skip external pages, ad links, thumbnail URLs and audio redirects.
function delivery(item:unknown,post:SocialPost,kind:'video'|'audio'='video'):URL|undefined{
  if(!item || typeof item!=='object' || !('kind' in item) || !('url' in item))return
  if(typeof item.kind!=='string' || (kind==='audio' ? item.kind!=='audio' : !/^video(?:_no_watermark|_watermark)?$/.test(item.kind)))return
  const {platform}=post
  const url=publicFile(item.url)
  if(!url)return
  if(platform==='Twitch'){
    const clip=twitchClip(url)
    if(kind==='video' && clip && clip.codec!=='hevc')return url
    return
  }
  const {hostname,pathname,searchParams:params}=url
  if(url.origin===origin && pathname==='/s' && params.get('t') && params.get('sig') &&
    (verificationBuild || platform==='YouTube' || platform==='Reddit' || platform==='X'))return url
  if(kind==='audio')return
  if(platform==='Reddit' && ['v.redd.it','packaged-media.redd.it'].includes(hostname) && pathname.endsWith('.mp4') && redditMedia(url))return url
  if(attachment(url,post))return url
  if(platform==='LinkedIn' && hostname==='dms.licdn.com' && pathname.startsWith('/playlist/vid/') && params.get('t'))return url
  if(platform==='Instagram' && hostname==='d.rapidcdn.app' && pathname==='/v2' && params.get('token'))return url
  if((platform==='Instagram' || platform==='X') && hostname==='d.rapidcloud.online' && pathname==='/v1/download' && params.get('token'))return url
}

// FFX can provide both thumbnails and original media. Only the signed
// full-size route or the publisher's own image host is eligible here.
function photo(item: unknown, platform:string): URL|undefined{
  if(!item || typeof item!=='object' || ('video' in item && item.video))return
  if(!('url' in item) || typeof item.url!=='string' || item.url.length>16384)return
  try{
    const address=new URL(item.url)
    if(address.username || address.password || address.protocol!=='https:' || address.port || address.hash)return
    if(platform==='Reddit' && address.hostname==='i.redd.it' && redditMedia(address))return address
    if(platform==='LinkedIn' && address.hostname==='media.licdn.com' && address.pathname.startsWith('/dms/image/') && address.searchParams.get('t'))return address
    if(![origin,'https://ffxbot-ffx-video-downloader.hf.space'].includes(address.origin) || address.pathname!=='/img' || !address.searchParams.get('sig'))return
    const source=new URL(address.searchParams.get('u') || '')
    if(source.protocol!=='https:' || source.port || source.username || source.password)return
    if(platform==='Bluesky' && source.hostname==='cdn.bsky.app' && source.pathname.startsWith('/img/feed_fullsize/'))return address
    if(platform==='Reddit' && source.hostname==='i.redd.it' && redditMedia(source))return address
  }catch{return}
}

async function lookupPost(post:SocialPost, signal:AbortSignal){
  if(!ffxEnabled || !reviewedPosts.has(post.platform))throw Error(missing)
  const lookup=AbortSignal.any([signal,AbortSignal.timeout(30000)])
  return metadata(new URL(origin+'/ffx/'+encodeURIComponent(post.url)),lookup)
}

function photosFor(post:SocialPost,data:{ok?:boolean,type?:string,slides?:unknown[]}){
  const photos:URL[]=[]
  if(data?.ok===true && data.type==='photos' && Array.isArray(data.slides) &&
      verified.some(s=>s.via==='FFX' && s.platform===post.platform)){
    for(const slide of data.slides.slice(0,20)){
      const url=photo(slide,post.platform)
      if(url)photos.push(url)
    }
  }
  return photos
}

// A Reddit gallery can mix stills and clips. A cover, caption, external
// article or thumbnail is never an attachment. Keep the publisher's order.
function redditItems(post:SocialPost,data:{slides?:unknown[],links?:unknown[]}){
  const files=new Map<string,{url:URL,kind:'image'|'video'}>()
  if(Array.isArray(data.slides))for(const slide of data.slides.slice(0,20)){
    if(!slide || typeof slide!=='object')continue
    const clip='video' in slide && slide.video===true
    const url=clip?delivery({...slide,kind:'video'},post):photo(slide,post.platform)
    if(url)files.set(url.href,{url,kind:clip?'video':'image'})
  }
  if(![...files.values()].some(item=>item.kind==='video') && Array.isArray(data.links)){
    for(const item of data.links.slice(0,16)){
      const url=delivery(item,post)
      if(url){files.set(url.href,{url,kind:'video'});break}
    }
  }
  return [...files.values()]
}

export async function resolveFFX(post:SocialPost, signal:AbortSignal) {
  if(!verificationBuild && (!videoEdition || !routes.some(item=>item.platform===post.platform && item.sources.includes('FFX'))))throw Error(missing)
  const url=post.platform==='Instagram' ? instagramPermalink(post) : post.url
  if(!url)throw Error(missing)
  const data=await lookupPost({...post,url},signal)
  if(videoEdition && post.platform==='Reddit' && data?.ok===true && Array.isArray(data.slides) && data.slides.length){
    const items=redditItems(post,data)
    if(items.length)return {items,urls:items.map(item=>item.url)}
  }
  const photos=photosFor(post,data)
  if(videoEdition && photos.length)return {urls:photos,photos:true}
  if(data?.ok!==true || data.type!=='video' || !Array.isArray(data.links))throw Error(missing)
  let video:URL|undefined
  let mp3:URL|undefined
  for(const item of data.links.slice(0,16)){
    if(!mp3 && item?.kind==='audio' && /\bmp3\b/i.test(item.label)){
      // Only accept the same signed stream endpoint as the selected video.
      mp3=delivery(item,post,'audio')
    }
    const candidate=delivery(item,post)
    if(!candidate)continue
    if(post.platform==='Twitch' && video){
      // FFX may give every rendition the same label. Use the asset path.
      const clip=twitchClip(candidate)!
      if(clip.asset!==twitchClip(video)?.asset)throw Error(missing)
      if(clip.quality==='720')video=candidate
    }
    video??=candidate
  }
  const thumb=post.platform==='Instagram'?publicFile(data.cover):undefined
  const cover=thumb?.origin==='https://d.rapidcdn.app' && thumb.pathname==='/thumb' &&
    thumb.searchParams.get('token') && video?.origin===thumb.origin?thumb:undefined
  return {urls:video?[video]:[],mp3,cover}
}

export async function fetchPost(post:SocialPost, signal:AbortSignal, report:Report){
  report('Checking this public post with FFX…')
  const data=await lookupPost(post,signal)
  const photos=photosFor(post,data)
  if(photos.length){
    const url=await choosePhoto(photos,post,signal)
    return fetchVerified(url,post.platform+'-'+post.id,signal,report,'image')
  }
  if(data?.type==='video')throw Error('Only photo posts have passed our checks here. Choose a video from your device to convert it.')
  throw Error(missing)
}

export function choosePhoto(photos:URL[],post:SocialPost,signal:AbortSignal){
  if(photos.length===1)return photos[0]
  return choose(photos.map((url,index)=>({url,label:'Photo '+(index+1)})),new URL(post.url),signal)
}
