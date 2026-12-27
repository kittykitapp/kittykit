import {redditTracks} from './reddit-video'
import {resolveCobalt} from './cobalt'
import {track,elapsed,failureReason} from '../analytics/analytics'
import {choosePhoto,resolveFFX} from './ffx'
import {choose} from '../ui/choices'
import {expandShare} from './expand-share'
import {instagramPermalink,socialPost,type SocialPost} from './social'
import {metadata,publicFile,attachment,twitchClip,bluesky,fxBluesky,slingshot,skyPlaylist,skyRecord,mastodon,peerTube,wikimedia,commonsRest} from './publisher-media'
import routes from './active-routes'
import {asFile,keepFor,storageMessage} from '../files/scratch'
import {HttpError,fileLimit,request,type Report} from './source'
import {hasAudioTrack,verifyResponse,verifyFile} from './verified'
import {encode} from '../files/prepare'

export type VideoReport = ((text:string, options?:{allowRestart:boolean,source?:string})=>void) & Pick<Report,'preview'>
type Offer = {urls:URL[],items?:{url:URL,kind:'video'|'image'}[],cover?:URL,photos?:boolean,mp3?:URL,audioBody?:string,downloadBody?:string,soundtrack?:URL}
type Resolver = (post:SocialPost, signal:AbortSignal)=>Promise<Offer>
type Source = {name:string, resolve:Resolver, fallback?:boolean}

const unavailable='I couldn’t get the file. Check that the post is public and try again.'
const backupDelay=8000

// A duplicate start may be refused without a job ID. Give an existing job
// time to finish and respect a longer Retry-After when the browser exposes it.
class WebDownloaderBusy extends Error {
  readonly retryAt:number
  constructor(after:string|null){
    super('The source isn’t ready to send this file yet. Wait a little before tapping Retry.')
    const now=Date.now()
    const requested=after && /^\d+$/.test(after)?now+Number(after)*1000:Date.parse(after || '')
    this.retryAt=Math.max(now+30000,requested || 0)
  }
}

async function waitForRetry(at:number,signal:AbortSignal,report:VideoReport){
  signal.throwIfAborted()
  if(at<=Date.now())return
  await new Promise<void>(resolve=>{
    const finish=()=>{
      window.clearInterval(timer)
      signal.removeEventListener('abort',finish)
      resolve()
    }
    const update=()=>{
      const seconds=Math.ceil((at-Date.now())/1000)
      if(seconds<=0)return finish()
      report('This source is busy. Retrying in '+seconds+'s…',{allowRestart:false})
    }
    const timer=window.setInterval(update,1000)
    signal.addEventListener('abort',finish,{once:true})
    update()
  })
  signal.throwIfAborted()
}

// The public /info endpoint has no file side effect. A separate POST to the
// same service creates a job and streams the result only after selection.
const webDownloader:Resolver=async(post,signal)=>{
  const origin='https://save.brianrianrehan.com'
  const reply=await metadata(new URL('/api/v1/info',origin),signal,JSON.stringify({url:post.url}))
  const info=reply?.data
  const endpoint=new URL('/api/v1/download?wait=true&download=true',origin)
  // Pinterest stills come back as a photo gallery with a provider-issued ID.
  // Never treat a poster, preview URL, or a mixed gallery as the photo itself.
  if(post.platform==='Pinterest' && reply?.success===true && info?.downloadEngine==='gallery-dl' &&
     info.uploader==='Pinterest' && (info.id===post.id || /^[a-f0-9]{12}$/.test(info.id)) &&
     Number.isSafeInteger(info.galleryImageCount) && info.galleryImageCount>0 && info.galleryImageCount<=100 &&
     info.galleryFileCount===info.galleryImageCount && info.galleryHasAudio===false &&
     !info.galleryWillCreateVideo && !info.durationSeconds && Array.isArray(info.formats) &&
     info.formats.length===1 && info.formats[0]?.formatId==='gallery-zip' && info.formats[0].ext==='zip'){
    // Each choice has its own URL object, all targeting the same trusted endpoint.
    return {photos:true,urls:Array.from({length:info.galleryImageCount},()=>new URL(endpoint))}
  }
  // The Instagram adapter issues its own item ID. X returns the media ID
  // instead of the status ID, so check the thumbnail and require an audio offer.
  const thumb=post.platform==='X' && publicFile(info?.thumbnail)
  const xMedia=thumb && thumb.hostname==='pbs.twimg.com' && info?.downloadEngine==='yt-dlp' &&
    /^\d{18,20}$/.test(info.id) && thumb.pathname.startsWith('/amplify_video_thumb/'+info.id+'/img/') &&
    Array.isArray(info.formats) && info.formats.some((f:{resolution?:string,abr?:number})=>
      f?.resolution==='audio only' && (f.abr??0)>0)
  const matches=post.platform==='X' ? xMedia : info?.id===post.id || (post.platform==='Instagram' &&
    info?.downloadEngine==='brr-snapsaver' && /^[a-f0-9]{12}$/.test(info.id))
  if(reply?.success!==true || !matches || !Array.isArray(info.formats) ||
     !info.formats.some((f:{hasVideo?:boolean,formatId?:string,ext?:string})=>
       f?.ext==='mp4' && (f.hasVideo===true ||
         // Facebook's progressive sd/hd files may have no stream flags.
         // Require a duration and exact ID, then verify the actual MP4 below.
         (post.platform==='Facebook' && info.durationSeconds>0 && (f.formatId==='sd'||f.formatId==='hd')))) ||
     info.galleryFileCount || info.galleryWillCreateVideo)return {urls:[]}
  const separate=info.formats.some((f:{hasVideo?:boolean,hasAudio?:boolean,resolution?:string,abr?:number})=>
    f?.hasVideo===false && (f.hasAudio===true || (f.resolution==='audio only' && (f.abr??0)>0)))
  return {
    urls:[endpoint],
    ...(separate ? {mp3:endpoint,audioBody:JSON.stringify({url:post.url,format:'audio',outputFormat:'mp3'})} : {}),
    downloadBody:JSON.stringify({url:post.url,format:'video',quality:post.platform==='Facebook'?'best':'720p',outputFormat:'mp4'})
  }
}

function tikTokVideo(value:unknown){
  const url=publicFile(value)
  return url && /^(?:v16m|v19)\.tiktokcdn-us\.com$/.test(url.hostname) &&
    /^\/[a-f0-9]{32}\/[a-f0-9]{8}\/video\/tos\//.test(url.pathname) ? [url] : []
}

const jawad:Resolver=async(post,signal)=>{
  const api=new URL('https://jawad-tech.vercel.app/download/tiktok')
  api.searchParams.set('url',post.url)
  const data=await metadata(api,signal)
  if(data?.status!==true || data.platform!=='tiktok' || data.type!=='video')return {urls:[]}
  return {urls:tikTokVideo(data.result)}
}

const voidTikTok:Resolver=async(post,signal)=>{
  const api=new URL('https://ivoid.web.id/api/tiktok')
  api.searchParams.set('url',post.url)
  const data=await metadata(api,signal)
  if(data?.status!==true || data.platform!=='tiktok' || data.input_url!==post.url ||
     data.result?.type!=='video')return {urls:[]}
  return {urls:tikTokVideo(data.result.media?.video)}
}

const tikwm:Resolver=async(post,signal)=>{
  const api=new URL('https://www.tikwm.com/api/')
  api.searchParams.set('url',post.url)
  const {code,data}=await metadata(api,signal)
  if(code!==0 || !/^\d{10,24}$/.test(data?.id) || (!post.short && data.id!==post.id))return {urls:[]}
  return {urls:tikTokVideo(data.play)}
}

// The media URLs in the format list can be bound to the lookup server's IP.
// Ask the same provider for one specific MP4 only if it wins.
const videoDownloaderAPI:Resolver=async(post,signal)=>{
  const origin='https://asdffdgdf-video-downloader-api.hf.space'
  const data=await metadata(new URL('/extract',origin),signal,JSON.stringify({url:post.url}))
  if(!Array.isArray(data?.formats) || !(data.duration>0) || typeof data.title!=='string' || !data.title.trim())return {urls:[]}
  if(post.platform==='X'){
    const thumbnail=publicFile(data.thumbnail)
    if(thumbnail?.hostname!=='pbs.twimg.com' || !/^\/amplify_video_thumb\/\d{15,21}\/img\/[\w-]+\.jpg$/.test(thumbnail.pathname))return {urls:[]}
    const merged=data.formats.some((f:{format_id?:string,ext?:string,has_audio?:boolean,needs_merge?:boolean,url?:string})=>
      f?.format_id==='merged_best' && f.ext==='mp4' && f.url==='backend_merge' && f.needs_merge===true && f.has_audio===true)
    return merged ? {urls:[new URL('/download',origin)],downloadBody:JSON.stringify({url:post.url,format_id:'merged_best'})} : {urls:[]}
  }
  for(const f of data.formats){
    if(f?.ext!=='mp4' || f.has_audio!==true || f.needs_merge!==false ||
       !Number.isSafeInteger(f.filesize) || f.filesize<=0 || f.filesize>fileLimit ||
       typeof f.format_id!=='string' || !/^h264_\d{2,4}p_\d{3,10}-\d{1,2}$/.test(f.format_id))continue
    const stream=publicFile(f.url)
    if(stream?.hostname!=='v16-webapp-prime.us.tiktok.com' || !stream.pathname.startsWith('/video/tos/'))continue
    return {urls:[new URL('/download',origin)],downloadBody:JSON.stringify({url:post.url,format_id:f.format_id})}
  }
  return {urls:[]}
}

function rapidVideo(value:unknown){
  const url=publicFile(value)
  return url && url.hostname==='d.rapidcdn.app' && url.pathname==='/v2' && url.searchParams.get('token') ? [url] : []
}

const btch:Resolver=async(post,signal)=>{
  const api=new URL('https://backend1.tioo.eu.org/api/downloader/igdl')
  api.searchParams.set('url',post.url)
  const rows=await metadata(api,signal)
  if(!Array.isArray(rows) || rows.length!==1 || rows[0]?.status!==true)return {urls:[]}
  return {urls:rapidVideo(rows[0].url)}
}

function instagramVideo(value:unknown){
  const url=publicFile(value)
  return url && /^scontent-[a-z0-9-]+\.cdninstagram\.com$/.test(url.hostname) &&
    /^\/o1\/v\/[\w/-]+\.mp4$/.test(url.pathname) ? [url] : rapidVideo(value)
}

const igLinker:Resolver=async(post,signal)=>{
  const permalink=instagramPermalink(post)
  if(!permalink)return {urls:[]}
  const api=new URL('https://dowdstagram.com/api/embed')
  api.searchParams.set('url',permalink)
  const data=await metadata(api,signal)
  if(data?.success!==true || data.id!==post.id || data.type!=='p' || data.instagramUrl!==permalink ||
     !Array.isArray(data.media) || data.media.length!==1 || data.media[0]?.type!=='video')return {urls:[]}
  return {urls:instagramVideo(data.media[0].url)}
}

const irengCloud:Resolver=async(post,signal)=>{
  if(post.platform==='TikTok'){
    const api=new URL('https://apiku.irengcloud.com/api/v1/tiktok')
    api.searchParams.set('url',post.url)
    const data=await metadata(api,signal)
    const file=publicFile(data?.videoUrl)
    if(data?.success!==true || data.url!==post.url || file?.hostname!=='v16-notes.tiktokcdn-us.com' ||
       !/^\/[a-f0-9]{32}\/[a-f0-9]{8}\/video\/tos\//.test(file.pathname))return {urls:[]}
    return {urls:[file]}
  }
  const api=new URL('https://apiku.irengcloud.com/api/v1/instagram')
  api.searchParams.set('url',post.url)
  const data=await metadata(api,signal)
  if(data?.success!==true || data.shortcode!==post.id || data.type!=='video' || data.count!==1 ||
     !Array.isArray(data.media) || data.media.length!==1 || data.media[0]?.type!=='video')return {urls:[]}
  return {urls:instagramVideo(data.media[0].url)}
}

function linkedInVideo(file:URL){
  return file.hostname==='dms.licdn.com' && !!file.searchParams.get('t') &&
    /^\/playlist\/vid\/v2\/[\w-]+\/mp4-[\w-]+\/[\w-]+\/\d+\/\d+$/.test(file.pathname)
}

function facebookVideo(value:unknown){
  const file=publicFile(value)
  if(file && /^video-[a-z0-9-]+\.xx\.fbcdn\.net$/.test(file.hostname) &&
     /^\/o1\/v\/t2\/f2\/m\d+\/[\w-]+\.mp4$/.test(file.pathname) &&
     file.searchParams.get('oh') && file.searchParams.get('oe'))return file
}

const clipDrop:Resolver=async(post,signal)=>{
  const endpoint=new URL('https://clipdrop-ten-sage.vercel.app/api/v1/download')
  const data=await metadata(endpoint,signal,JSON.stringify({url:post.url}))
  if(data?.ok!==true || data.kind!=='video' || data.platform_id!==post.platform.toLowerCase() ||
     data.source_url!==post.url.replace('https://www.','https://') || !Array.isArray(data.downloads))return {urls:[]}
  if(post.platform==='Facebook'){
    // Only use signed progressive MP4s. Separate tracks need the merge job.
    if(!(data.duration_seconds>0))return {urls:[]}
    for(const entry of data.downloads){
      if(entry?.type!=='video' || entry.format!=='MP4' || entry.quality!=='MP4' || entry.label!=='Download file')continue
      const file=facebookVideo(entry.url)
      if(file)return {urls:[file]}
    }
    return {urls:[]}
  }
  const item=data.downloads.find((entry:{type:string,format:string})=>entry?.type==='video' && entry.format==='MP4')
  const file=publicFile(item?.url)
  if(!file)return {urls:[]}
  if(post.platform==='Twitch'){
    const clip=twitchClip(file)
    const thumb=publicFile(data.thumbnail)
    if(!clip || thumb?.hostname!=='static-cdn.jtvnw.net' ||
      !thumb.pathname.includes('/'+clip.asset+'/'+clip.orientation+'/thumb/'))return {urls:[]}
    return {urls:[file]}
  }
  if(post.platform==='Mastodon' && attachment(file,post))return {urls:[file]}
  if(post.platform==='Bluesky')return skyPlaylist(post,signal,file)
  if(post.platform==='Instagram'){
    const audio=data.downloads.find((entry:{type:string,format:string})=>entry?.type==='audio' && entry.format==='M4A')
    const soundtrack=instagramVideo(audio?.url)[0]
    if(!instagramVideo(file.href).length || !soundtrack || soundtrack.href===file.href ||
       !soundtrack.hostname.endsWith('.cdninstagram.com'))return {urls:[]}
    return {urls:[file],soundtrack}
  }
  if(post.platform==='LinkedIn' && linkedInVideo(file))return {urls:[file]}
  return {urls:[]}
}

function xVideo(value:unknown,id?:string){
  const url=publicFile(value)
  if(!url || url.hostname!=='video.twimg.com')return []
  const match=url.pathname.match(/^\/(?:amplify_video|ext_tw_video)\/(\d+)\/vid\/(?:avc1\/)?\d+x\d+\/[\w-]+\.mp4$/)
  return match && (id===undefined || match[1]===id)?[url]:[]
}

// Only use the public metadata operation. File requests go straight to
// the publisher. Ignore job targets, thumbnails, documents and galleries.
const videoRedes:Resolver=async(post,signal)=>{
  const url=post.platform==='LinkedIn' && !post.short && !post.url.endsWith('/')?post.url+'/':post.url
  const result=await metadata(new URL('https://redes-download.up.railway.app/api/extract'),signal,JSON.stringify({url}))
  if(post.platform==='Facebook'){
    // This provider returns Facebook metadata at the top level. Never use
    // its suggested request headers or fetch unrecognized fallback URLs.
    if(result?.success!==true || result.platform!=='facebook' || result.original_url!==post.url ||
       !(result.duration>0) || !Array.isArray(result.formats))return {urls:[]}
    for(const quality of ['hd','sd']){
      const item=result.formats.find((f:{format_id?:string,ext?:string})=>f?.format_id===quality && f.ext==='mp4')
      const file=facebookVideo(item?.url)
      if(file)return {urls:[file]}
    }
    return {urls:[]}
  }
  const data=result?.data
  const original=publicFile(data?.original_url)
  const resolved=original && socialPost(original)
  if(result?.success!==true || result.platform!==post.platform.toLowerCase() ||
    resolved?.platform!==post.platform || resolved.short || (!post.short && resolved.id!==post.id))return {urls:[]}
  if(post.platform==='X' && data.duration>0)return {urls:xVideo(data.videoUrl)}
  const file=publicFile(data.videoUrl)
  if(post.platform==='LinkedIn' && data.type==='video' && file && linkedInVideo(file))return {urls:[file]}
  return {urls:[]}
}

// Never treat the card, avatar or preview image as an attachment. Keep
// each post's order and fetch only the item selected in the gallery.
function xAttachments(entries:unknown,vx:boolean):Offer{
  const items:NonNullable<Offer['items']>=[]
  if(!Array.isArray(entries) || entries.length>4)return {urls:[]}
  for(const item of entries){
    if(item?.type==='photo' || item?.type==='image'){
      const file=publicFile(item.url)
      if(file?.origin!=='https://pbs.twimg.com' || !/^\/media\/[\w-]+\.(?:jpeg|jpg|png|webp)$/i.test(file.pathname))continue
      file.search='?name=orig'
      items.push({url:file,kind:'image'})
    }else if(item?.type==='video' && (vx?typeof item.id_str==='string':item.format==='video/mp4')){
      const url=xVideo(item.url,vx?item.id_str:undefined)[0]
      if(url)items.push({url,kind:'video'})
    }
  }
  return {items,urls:items.map(item=>item.url)}
}

const fxTwitter:Resolver=async(post,signal)=>{
  const data=await metadata(new URL('https://api.fxtwitter.com/status/'+post.id),signal)
  if(data?.code!==200 || data.tweet?.id!==post.id)return {urls:[]}
  const media=data.tweet.media
  return xAttachments(media?.all??media?.videos??media?.photos,false)
}

const vxTwitter:Resolver=async(post,signal)=>{
  const api=new URL('https://api.vxtwitter.com')
  api.pathname=new URL(post.url).pathname
  const data=await metadata(api,signal)
  if(data?.tweetID!==post.id)return {urls:[]}
  return xAttachments(data.media_extended,true)
}

// This is the executable registry. Only the reviewed platform/source pairs
// in active-routes.ts may receive a share. No remote provider configuration.
const sources:Source[]=[
  {name:'FFX',resolve:resolveFFX},
  {name:'Cobalt',resolve:resolveCobalt},
  {name:'WebDownloader',resolve:webDownloader},
  {name:'TikWM',resolve:tikwm},
  {name:'Video Downloader API',resolve:videoDownloaderAPI},
  {name:'Jawad Tech',resolve:jawad},
  {name:'BTCH',resolve:btch},
  {name:'IrengCloud',resolve:irengCloud},
  {name:'IG Linker',resolve:igLinker},
  {name:'FxTwitter',resolve:fxTwitter},
  {name:'VXTwitter',resolve:vxTwitter},
  {name:'Bluesky',resolve:bluesky},
  {name:'FxBluesky',resolve:fxBluesky},
  {name:'Slingshot',resolve:slingshot},
  {name:'ClipDrop',resolve:clipDrop},
  {name:'Mastodon',resolve:mastodon},
  {name:'PeerTube',resolve:peerTube},
  {name:'Wikimedia',resolve:wikimedia},
  {name:'Video Redes',resolve:videoRedes},
  {name:'Void',resolve:voidTikTok},
  {name:'MakerTube',resolve:(post,signal)=>peerTube(post,signal,'makertube.net')},
  {name:'InfoSec Video',resolve:(post,signal)=>peerTube(post,signal,'video.infosec.exchange')},
  {name:'Pair 2 Jeux',resolve:(post,signal)=>peerTube(post,signal,'videos.pair2jeux.tube')},
  {name:'Commons REST',resolve:commonsRest},
  {name:'Mastodon batch',resolve:(post,signal)=>mastodon(post,signal,true)},
  {name:'Bluesky PDS',resolve:skyRecord},
]

export function sourcesFor(platform:string){
  const row=routes.find(route=>route.platform===platform)
  return sources.filter(source=>row?.sources.includes(source.name))
    .map(source=>({...source,fallback:row?.backups?.includes(source.name)}))
}

// Canceled competitors are still candidates if the winner's file fails.
// Completed failures stay out of the next round for the same post URL.
async function selectSource(post:SocialPost,signal:AbortSignal,eligible:Source[],tried:Set<string>,report:Report,recovering:boolean){
  signal.throwIfAborted()
  const stop=new AbortController()
  const lookup=(group:Source[])=>{
    // Start the deadline when this group actually joins the race.
    const deadline=AbortSignal.any([signal,stop.signal,AbortSignal.timeout(post.short?15000:45000)])
    return Promise.any(group.map(async source=>{
      const started=performance.now()
      const route={resolver:source.name,route_type:source.fallback?'backup':'primary'}
      track('source_attempt',route)
      try{
        const offer=await source.resolve(post,deadline)
        deadline.throwIfAborted()
        if(!offer.urls.length)throw Error(unavailable)
        track('source_result',{...route,action_result:'success',speed_band:elapsed(started)})
        return {source,offer}
      }catch(error){
        if(!stop.signal.aborted && !signal.aborted){
          tried.add(source.name)
          track('source_result',{...route,action_result:'failed',speed_band:elapsed(started),
            reason:deadline.aborted?'timeout':failureReason(error instanceof Error?error.message:'')})
        }
        throw error
      }
    }))
  }
  const primary=eligible.filter(s=>!s.fallback)
  const standby=eligible.filter(s=>s.fallback)
  let timer=0
  try{
    if(recovering || !primary.length || !standby.length){
      report(recovering?'Trying another source…':'Checking available sources…')
      return await lookup(eligible)
    }
    report('Checking available sources…')
    // A slow primary can still win. Only send this link to the community
    // backup after the initial lookups fail or spend eight seconds waiting.
    const first=lookup(primary)
    const quick=await Promise.race([
      first.catch(()=>undefined),
      new Promise<undefined>(resolve=>{timer=window.setTimeout(()=>resolve(undefined),backupDelay)}),
    ])
    if(quick)return quick
    signal.throwIfAborted()
    track('backup_started')
    report('Trying another source…')
    return await Promise.any([first,lookup(standby)])
  }catch{
    signal.throwIfAborted()
    return
  }finally{
    window.clearTimeout(timer)
    stop.abort()
  }
}

export async function raceVideo(post:SocialPost,signal:AbortSignal,report:VideoReport,tried:Set<string>){
  // Dailymotion also has private and password-protected shares. Confirm the
  // canonical ID with the publisher before sending a public URL to a source.
  if(post.platform==='Dailymotion'){
    report('Checking whether this Dailymotion video is public…')
    const url=new URL('https://api.dailymotion.com/video/'+post.id+'?fields=id,private,published,password_protected,media_type,duration')
    const video=await metadata(url,AbortSignal.any([signal,AbortSignal.timeout(15000)])).catch(()=>undefined)
    signal.throwIfAborted()
    if(video?.id!==post.id || video.private!==false || video.published!==true ||
      video.password_protected!==false || video.media_type!=='video' || !(video.duration>0)){
      throw Error('Dailymotion couldn’t confirm a public recording. Check the link or try a direct video file.')
    }
  }
  if(post.expandFirst){
    const expanded=await expandShare(post,signal,report)
    signal.throwIfAborted()
    if(!expanded)throw Error(post.platform==='Pinterest'
      ?'I couldn’t open this short link. Copy the full Pin link from Pinterest.'
      :post.platform==='Facebook'?'Open the video on Facebook and copy its full video or Reel link.'
      :'This short link didn’t lead to a public LinkedIn post. Copy the full post link from LinkedIn.')
    post=expanded
  }
  const sources=sourcesFor(post.platform)
  const canExpand=tried.size===0 && post.short
  const transfers=new Set<string>()
  let failure:Error|undefined
  let deferred:{at:number,post:SocialPost,offer:Offer}|undefined
  while(true){
    signal.throwIfAborted()
    const eligible=sources.filter(source=>!tried.has(source.name))
    const winner=eligible.length && await selectSource(post,signal,eligible,tried,report,!!failure)
    signal.throwIfAborted()
    if(!winner){
      // A short share may be unsupported by otherwise healthy services.
      // Retry once with a verified full post. Never repeat a file transfer
      // or restart the source list during a manual search for audio.
      if(canExpand && post.short && transfers.size<sources.length){
        const expanded=await expandShare(post,signal,report)
        signal.throwIfAborted()
        if(!expanded)throw failure ?? Error('Couldn’t expand this share. Open the post and copy its full '+post.platform+' link.')
        post=expanded
        tried.clear()
        for(const name of transfers)tried.add(name)
        continue
      }
      break
    }
    const label=winner.source.name
    tried.add(label)
    transfers.add(label)
    const started=performance.now()
    const route={resolver:label,route_type:winner.source.fallback?'backup':'primary'}
    try{
      const backupReady=sources.some(source=>source.fallback && !tried.has(source.name))
      const file=await transferVideo(post,label,winner.offer,signal,report,backupReady)
      track('transfer_result',{...route,action_result:'success',speed_band:elapsed(started)})
      return {file,label,post}
    }catch(error){
      signal.throwIfAborted()
      if(error instanceof DOMException && error.name==='AbortError')throw error
      track('transfer_result',{...route,action_result:'failed',speed_band:elapsed(started),
        reason:failureReason(error instanceof Error?error.message:'')})
      if(error instanceof Error && error.message===storageMessage)throw error
      if(error instanceof WebDownloaderBusy && error.retryAt-Date.now()<=60000){
        deferred={at:error.retryAt,post,offer:winner.offer}
      }
      failure=error instanceof Error?error:Error(unavailable)
    }
  }
  // Other eligible sources get the first chance. Replay a refused start
  // only once, outside the race, so a second conflict can't create a loop.
  if(deferred){
    track('source_retry',{resolver:'WebDownloader'})
    await waitForRetry(deferred.at,signal,report)
    const label='WebDownloader'
    const route={resolver:label,route_type:sources.find(s=>s.name===label)?.fallback?'backup':'primary'}
    const started=performance.now()
    try{
      const file=await transferVideo(deferred.post,label,deferred.offer,signal,report,false)
      track('transfer_result',{...route,action_result:'success',speed_band:elapsed(started)})
      return {file,label,post:deferred.post}
    }catch(error){
      if(!signal.aborted && !(error instanceof DOMException && error.name==='AbortError')){
        track('transfer_result',{...route,action_result:'failed',speed_band:elapsed(started),
          reason:failureReason(error instanceof Error?error.message:'')})
      }
      throw error
    }
  }
  if(!failure && post.platform==='Pinterest')throw Error('I couldn’t get the file from this Pin. Try a public Pin or paste the file itself.')
  if(!failure && post.platform==='Twitch')throw Error('No source could open this Twitch clip. Check that the clip is still public.')
  throw failure ?? Error(unavailable)
}

// A direct Reddit clip never goes to a post resolver. If a rendition is
// missing or fails playback, try the next declared size on the same host.
export async function directReddit(id:string,signal:AbortSignal,report:VideoReport){
  const post={platform:'Reddit',id,url:'https://v.redd.it/'+id}
  report('Checking Reddit for the video…')
  const {urls,soundtrack}=await redditTracks(id,AbortSignal.any([signal,AbortSignal.timeout(12000)]))
  for(const [index,url] of urls.entries()){
    try{
      return await transferVideo(post,'v.redd.it',{urls:[url],soundtrack},signal,report,false)
    }catch(error){
      signal.throwIfAborted()
      if(index===urls.length-1 || !(error instanceof Error) || error.message===storageMessage ||
        /HTTP 429|without access/.test(error.message))throw error
      report('Trying another size…')
    }
  }
  throw Error('No video available.')
}

async function transferVideo(post:SocialPost,label:string,offer:Offer,signal:AbortSignal,report:VideoReport,backupReady:boolean){
  signal.throwIfAborted()
  const url=offer.items && offer.items.length>1
    ?await choose(offer.items.map(({url,kind},index)=>({url,label:(kind==='image'?'Photo ':'Video ')+(index+1)})),new URL(post.url),signal)
    :offer.photos ? await choosePhoto(offer.urls,post,signal) : offer.urls[0]
  const image=offer.photos || offer.items?.find(item=>item.url===url)?.kind==='image'
  const stalled=new AbortController()
  const transfer=AbortSignal.any([signal,stalled.signal])
  let timer=0
  const progress=(text:string,timeout=45000)=>{
    window.clearTimeout(timer)
    timer=window.setTimeout(()=>stalled.abort(),timeout)
    report(text,{allowRestart:label!=='WebDownloader',source:label})
  }
  progress.preview=report.preview
  if(offer.cover)report.preview?.(offer.cover)
  // A quick lookup can still lead to a stalled file host. For direct
  // transfers the first chunk resets this shorter timer to the usual
  // progress watchdog. Server-side merge jobs need their preparation time.
  if(image)progress('Opening photo…',label==='WebDownloader'?90000:45000)
  else if(label==='WebDownloader')progress('Preparing video… This can take up to 80 seconds.',90000)
  else if(offer.downloadBody)progress('Preparing video…',90000)
  else progress('Getting video…',backupReady?backupDelay:45000)
  try{
    // Bluesky's public getBlob endpoint may redirect a GET to its R2 bucket.
    // Accept only that account, the matching server and exactly the same blob.
    const sky=post.platform==='Bluesky'
    const body=label==='WebDownloader' && offer.photos
      ?JSON.stringify({url:post.url,galleryMode:'photos',galleryPhotoSelection:[offer.urls.indexOf(url)],galleryPhotosAsZip:false})
      :offer.downloadBody
    const response=await request(url,transfer,sky?'follow':'error',body)
    // Twitch labels its MP4 files as generic binary data. Require the usual
    // file signature, track, size and playback checks before showing Save.
    if(post.platform==='Twitch' && response.type==='binary/octet-stream')response.type='application/octet-stream'
    if(sky && response.url.href!==url.href){
      const host=url.hostname.replaceAll('.','-')+'-public.8443bac20f1f475b04c034a0d98c7ed9.r2.cloudflarestorage.com'
      const path='/blocks/'+encodeURIComponent(url.searchParams.get('did')!)+'/'+url.searchParams.get('cid')
      if(response.url.origin!=='https://'+host || response.url.pathname!==path){
        await response.body.cancel()
        throw Error('Unexpected Bluesky delivery address.')
      }
    }
    const file=await verifyResponse(response,post.platform+'-'+post.id,transfer,progress,image?'image':'video')
    transfer.throwIfAborted()
    if(image)return keepFor(file,signal)
    // Dailymotion often lists the sound and picture as separate tracks.
    // Its combined job must actually return audio before it can win.
    if(post.platform==='Dailymotion' && !hasAudioTrack(file))throw Error('This copy is missing its audio.')
    if(offer.soundtrack && !hasAudioTrack(file)){
      progress('Getting the audio track…')
      const audio=await request(offer.soundtrack,transfer,'error')
      // Instagram serves some audio-only MP4 containers as video/mp4.
      // The track check below rejects a mislabeled video or missing audio.
      if(audio.type==='video/mp4')audio.type='audio/mp4'
      const track=await verifyResponse(audio,post.platform+'-audio',transfer,progress,'audio')
      const out=await encode(file,'mp4',transfer,text=>progress(text),undefined,track)
      const combined=await verifyFile(asFile(out.blob,file.name,'video/mp4'),transfer,progress)
      if(!hasAudioTrack(combined))throw Error('Couldn’t combine the audio and video.')
      return keepFor(combined,signal)
    }
    if(offer.mp3)audioOffers.set(file,{url:offer.mp3,body:offer.audioBody})
    return keepFor(file,signal)
  }catch(error){
    report.preview?.(null)
    signal.throwIfAborted()
    if(label==='WebDownloader' && error instanceof HttpError){
      if(error.status===409)throw new WebDownloaderBusy(error.retryAfter)
      if(error.status===425)throw Error('The source is still preparing this file. Give it a minute before trying again.')
    }
    const reason=stalled.signal.aborted ? 'The transfer stalled.'
      : error instanceof Error && error.name==='Error' ? error.message : 'Couldn’t verify the file.'
    if(reason===storageMessage)throw Error(reason)
    throw Error(label+' · '+reason)
  }finally{
    window.clearTimeout(timer)
    stalled.abort()
  }
}

// Prefer extracting embedded sound locally. A separate track from the winner
// is useful when the MP4 contains only pictures. Fetch it only on MP3 selection.
const audioOffers=new WeakMap<File,{url:URL,body?:string,file?:File}>()
export const canExportMP3=(video:File)=>hasAudioTrack(video) || audioOffers.has(video)
export async function winningMP3(video:File,signal:AbortSignal,view:AbortSignal){
  const offer=audioOffers.get(video)
  if(!offer)return
  if(offer.file)return offer.file
  if(!navigator.onLine)return
  const idle=new AbortController()
  const transfer=AbortSignal.any([signal,idle.signal])
  let timer=0
  const heartbeat=()=>{
    clearTimeout(timer)
    timer=window.setTimeout(()=>idle.abort(),90000)
  }
  try{
    heartbeat()
    const response=await request(offer.url,transfer,'error',offer.body)
    const file=await verifyResponse(response,video.name.replace(/\.mp4$/i,''),transfer,heartbeat,'audio')
    if(file.type==='audio/mpeg')return offer.file=keepFor(file,view)
  }catch(error){
    signal.throwIfAborted()
    if(error instanceof Error && error.message===storageMessage)throw error
  }finally{
    clearTimeout(timer)
    idle.abort()
  }
}
