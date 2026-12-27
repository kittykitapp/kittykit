import type {SocialPost} from './social'
import {lookupFor,fromLookup} from './discovery'
import {request,read,fileLimit,HttpError,UnreadableLink} from './source'

const missing='No usable media details were returned.'
export async function metadata(url: URL,signal: AbortSignal,payload?:string) {
  const source=await request(url,signal,'error',payload)
  if(!['application/json','application/did+ld+json'].includes(source.type)){
    await source.body.cancel()
    throw Error(missing)
  }
  const body=await read(source,signal,512*1024,missing)
  return JSON.parse(await body.text())
}

export function publicFile(value:unknown){
  if(typeof value!=='string'||value.length>16384)return
  try{
    const url=new URL(value)
    if(url.protocol==='https:' && !url.port && !url.username && !url.password && !url.hash)return url
  }catch{ /* Ignore malformed links. */ }
}

// Only accept the signed MP4 layout seen on Twitch's clip distribution.
// Other CloudFront hosts can belong to unrelated publishers.
export function twitchClip(url:URL){
  if(url.origin!=='https://d1ndex63qxojbr.cloudfront.net' ||
     !url.searchParams.get('sig') || !url.searchParams.get('token'))return
  const match=url.pathname.match(/^\/nauth\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/(landscape|portrait)\/(h264|avc|hevc)\/(source|\d{3,4})\/index\.mp4$/)
  if(match)return {asset:match[1],orientation:match[2],codec:match[3],quality:match[4]}
}

export function attachment(url:URL,post:SocialPost){
  if(post.platform==='Wikimedia Commons'){
    if(url.hostname!=='upload.wikimedia.org' || !/^\/wikipedia\/commons\/[a-f0-9]\/[a-f0-9]{2}\/[^/]+\.webm$/i.test(url.pathname))return false
    try {
      return decodeURIComponent(url.pathname.split('/').pop()!)===decodeURIComponent(new URL(post.url).pathname.slice(11))
    }catch{return false}
  }
  if(post.platform==='Mastodon'){
    return url.hostname==='files.mastodon.social' &&
      /^\/media_attachments\/files\/(?:[0-9]{3}\/){6}original\/[a-z0-9]+\.mp4$/i.test(url.pathname)
  }
  if(post.platform==='Bluesky'){
    const did=url.searchParams.get('did')
    const actor=new URL(post.url).pathname.split('/')[2]
    return url.hostname.endsWith('.host.bsky.network') && url.pathname==='/xrpc/com.atproto.sync.getBlob' &&
      /^did:plc:[a-z2-7]{24}$/.test(did||'') && (!actor.startsWith('did:') || actor===did) &&
      /^b[a-z2-7]{30,128}$/.test(url.searchParams.get('cid')||'')
  }
  return false
}

export async function wikimedia(post:SocialPost,signal:AbortSignal) {
  const lookup=lookupFor(new URL(post.url))
  if(lookup?.kind!=='commons')throw Error(missing)
  const data=await metadata(lookup.url,signal)
  const urls=fromLookup(lookup,JSON.stringify(data)).map(c=>c.url).filter(url=>attachment(url,post))
  return {urls}
}

export async function commonsRest(post:SocialPost,signal:AbortSignal){
  const name=decodeURIComponent(new URL(post.url).pathname.slice(11))
  const data=await metadata(new URL('https://commons.wikimedia.org/w/rest.php/v1/file/'+encodeURIComponent(name)),signal)
  const file=publicFile(data?.original?.url)
  if(!file || !attachment(file,post))throw Error(missing)
  file.search=''
  return {urls:[file]}
}

export async function mastodon(post:SocialPost,signal:AbortSignal,batch=false) {
  const url=new URL('/api/v1/statuses'+(batch?'?id%5B%5D=':'/')+post.id,'https://mastodon.social')
  const data=await metadata(url,signal)
  const status=batch ? data?.[0] : data
  if(status?.id!==post.id || status.visibility!=='public' || status.url!==post.url || !Array.isArray(status.media_attachments))throw Error(missing)
  const items:{url:URL,kind:'image'|'video'}[]=[]
  for(const item of status.media_attachments.slice(0,8)){
    const file=publicFile(item?.url)
    if(!file)continue
    if(['video','gifv'].includes(item.type) && attachment(file,post))items.push({url:file,kind:'video'})
    if(item.type==='image' && file.hostname==='files.mastodon.social' &&
      /^\/media_attachments\/files\/(?:[0-9]{3}\/){6}original\/[a-z0-9]+\.(?:jpe?g|webp|png|gif)$/i.test(file.pathname))
      items.push({url:file,kind:'image'})
  }
  if(items.length)return {items,urls:items.map(item=>item.url)}
  throw Error(missing)
}

type PeerFile = {fileUrl:string,hasVideo:boolean,hasAudio:boolean,size:number,width:number}
export async function peerTube(post:SocialPost,signal:AbortSignal,host='peertube.fr'){
  const data=await metadata(new URL('https://'+host+'/api/v1/videos/'+post.id),signal)
  if((data?.uuid!==post.id && data?.shortUUID!==post.id) || data.isLocal!==(host==='peertube.fr') ||
     data.privacy?.id!==1 || data.state?.id!==1 || data.isLive!==false || data.downloadEnabled!==true)throw Error(missing)
  if(host!=='peertube.fr' && (data.channel?.host!=='peertube.fr' ||
    !/^[a-f0-9-]{36}$/.test(data.uuid) || data.url!=='https://peertube.fr/videos/watch/'+data.uuid))throw Error(missing)
  const files:PeerFile[]=[...data.files,...data.streamingPlaylists.flatMap((p:{files:PeerFile[]})=>p.files)]
  const audio=files.some(item=>item.hasAudio)
  for(const item of files.sort((a,b)=>b.width-a.width)){
    if(!item.hasVideo || (audio && !item.hasAudio) || !(Number.isSafeInteger(item.size) && item.size>0 && item.size<=fileLimit))continue
    const url=publicFile(item.fileUrl)
    if(url?.origin==='https://peertube.fr' && url.pathname.endsWith('.mp4') &&
       (url.pathname.startsWith('/static/web-videos/') || url.pathname.startsWith('/static/streaming-playlists/hls/'+data.uuid+'/')))return {urls:[url]}
  }
  throw Error(missing)
}

// Resolve the public record and its identity document before requesting any bytes
// from the author's storage server. Only the reviewed Bluesky host family qualifies.
export async function bluesky(post:SocialPost,signal:AbortSignal) {
  const actor=new URL(post.url).pathname.split('/')[2]
  const path='/app.bsky.feed.post/'+post.id
  const url=new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread')
  url.search=new URLSearchParams({uri:'at://'+actor+path,depth:'0',parentHeight:'0'}).toString()
  let record
  try{record=(await metadata(url,signal))?.thread?.post}
  catch(error){
    signal.throwIfAborted()
    if(!(error instanceof UnreadableLink || (error instanceof HttpError && error.status>=500)))throw error
    // The thread endpoint may be unavailable even when public individual
    // records still work. Resolve the handle, then verify the full record URI.
    const identity=new URL('https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle')
    identity.searchParams.set('handle',actor)
    const repo=actor.startsWith('did:')?actor:(await metadata(identity,signal))?.did
    if(!/^did:plc:[a-z2-7]{24}$/.test(repo))throw Error(missing)
    const single=new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts')
    single.searchParams.set('uris','at://'+repo+path)
    record=(await metadata(single,signal))?.posts?.[0]
    if(record?.author?.did!==repo)throw Error(missing)
  }
  const did=record?.author?.did
  if(!/^did:plc:[a-z2-7]{24}$/.test(did) || record?.uri!=='at://'+did+path ||
    (actor!==did && actor.toLowerCase()!==record.author.handle?.toLowerCase()))throw Error(missing)
  return skyMedia(post,signal,did,record?.record?.embed)
}

// The lookup services can identify the same author. Share one identity
// document per DID within a race and discard it with the race's signal.
const identities=new WeakMap<AbortSignal,Map<string,ReturnType<typeof metadata>>>()
async function storageOrigin(post:SocialPost,signal:AbortSignal,did:string,pds?:unknown){
  if(typeof did!=='string' || !/^did:plc:[a-z2-7]{24}$/.test(did))throw Error(missing)
  if(pds===undefined){
    const docs=identities.get(signal) ?? new Map<string,ReturnType<typeof metadata>>()
    identities.set(signal,docs)
    if(!docs.has(did))docs.set(did,metadata(new URL('https://plc.directory/'+did),signal))
    const identity=await docs.get(did)
    const actor=new URL(post.url).pathname.split('/')[2].toLowerCase()
    if(identity?.id!==did || !Array.isArray(identity.service) ||
       (actor!==did && (!Array.isArray(identity.alsoKnownAs) || !identity.alsoKnownAs.includes('at://'+actor))))throw Error(missing)
    const service=identity.service.find((s:{id:string,type:string})=>s?.id==='#atproto_pds' && s.type==='AtprotoPersonalDataServer')
    pds=service?.serviceEndpoint
  }
  const origin=publicFile(pds)
  if(!origin || !origin.hostname.endsWith('.host.bsky.network'))throw Error(missing)
  return origin
}

export async function skyRecord(post:SocialPost,signal:AbortSignal){
  const actor=new URL(post.url).pathname.split('/')[2]
  const identity=new URL('https://bsky.social/xrpc/com.atproto.identity.resolveHandle')
  identity.searchParams.set('handle',actor)
  const did=actor.startsWith('did:')?actor:(await metadata(identity,signal))?.did
  const origin=await storageOrigin(post,signal,did)
  const url=new URL('/xrpc/com.atproto.repo.getRecord',origin)
  url.search=new URLSearchParams({repo:did,collection:'app.bsky.feed.post',rkey:post.id}).toString()
  const record=await metadata(url,signal)
  const embed=record?.value?.embed
  if(record?.uri!=='at://'+did+'/app.bsky.feed.post/'+post.id)throw Error(missing)
  return skyMedia(post,signal,did,embed,origin.origin)
}

type SkyEmbed={$type?:string,video?:{mimeType:string,ref?:{$link:string}},images?:{image?:{mimeType:string,ref?:{$link:string}}}[],media?:SkyEmbed}
async function skyMedia(post:SocialPost,signal:AbortSignal,did:string,record?:SkyEmbed,pds?:string){
  const embed=record?.$type==='app.bsky.embed.recordWithMedia'?record.media:record
  if(embed?.$type==='app.bsky.embed.images' && Array.isArray(embed.images)){
    const urls:URL[]=[]
    for(const entry of embed.images.slice(0,4)){
      const image=entry?.image
      if(!image?.ref?.$link || !/^image\/(jpeg|png|webp|gif)$/.test(image.mimeType))continue
      urls.push(...(await skyBlob(post,signal,did,image.ref.$link,pds)).urls)
    }
    return {urls,photos:true}
  }
  if(embed?.video?.mimeType!=='video/mp4' || !embed.video.ref?.$link)throw Error(missing)
  return skyBlob(post,signal,did,embed.video.ref.$link,pds)
}

async function skyBlob(post:SocialPost,signal:AbortSignal,did:string,cid:string,pds?:unknown){
  if(typeof cid!=='string' || !/^b[a-z2-7]{30,128}$/.test(cid))throw Error(missing)
  const origin=await storageOrigin(post,signal,did,pds)
  const file=new URL('/xrpc/com.atproto.sync.getBlob',origin)
  file.search=new URLSearchParams({did,cid}).toString()
  return {urls:attachment(file,post)?[file]:[]}
}

export async function slingshot(post:SocialPost,signal:AbortSignal){
  const actor=new URL(post.url).pathname.split('/')[2].toLowerCase()
  const base='https://slingshot.microcosm.blue/xrpc/'
  const recordURL=new URL(base+'com.atproto.repo.getRecord')
  recordURL.search=new URLSearchParams({repo:actor,collection:'app.bsky.feed.post',rkey:post.id}).toString()
  const idURL=new URL(base+'blue.microcosm.identity.resolveMiniDoc')
  idURL.searchParams.set('identifier',actor)
  const [record,identity]=await Promise.all([metadata(recordURL,signal),metadata(idURL,signal)])
  const embed=record?.value?.embed
  if((actor!==identity?.did && actor!==identity?.handle) || !identity?.pds ||
     record?.uri!=='at://'+identity.did+'/app.bsky.feed.post/'+post.id)throw Error(missing)
  return skyMedia(post,signal,identity.did,embed,identity.pds)
}

export async function fxBluesky(post:SocialPost,signal:AbortSignal){
  const actor=new URL(post.url).pathname.split('/')[2]
  const data=await metadata(new URL('https://api.fxbsky.app/2/status/'+actor+'/'+post.id),signal)
  const status=data?.status
  const videos=status?.media?.videos
  if(data?.code!==200 || status?.id!==post.id || status.url!==post.url ||
     !Array.isArray(videos) || videos.length!==1 || videos[0]?.type!=='video' || videos[0].format!=='video/mp4')throw Error(missing)
  const cache=publicFile(videos[0].url)
  const parts=cache?.pathname.match(/^\/(did:plc:[a-z2-7]{24})\/(b[a-z2-7]{30,128})$/)
  if(cache?.origin!=='https://pds-cache.fxbsky.app' || !parts ||
     status.at_uri!=='at://'+parts[1]+'/app.bsky.feed.post/'+post.id)throw Error(missing)
  return skyBlob(post,signal,parts[1],parts[2])
}

// ClipDrop returns rendition playlists. Use the content ID in the publisher's
// playlist address to fetch the original video once this source wins.
export function skyPlaylist(post:SocialPost,signal:AbortSignal,url:URL){
  const parts=url.pathname.match(/^\/watch\/(did%3Aplc%3A[a-z2-7]{24})\/(b[a-z2-7]{30,128})\/\d+p\/video\.m3u8$/)
  if(url.origin!=='https://video.bsky.app' || !parts)throw Error(missing)
  return skyBlob(post,signal,decodeURIComponent(parts[1]),parts[2])
}
