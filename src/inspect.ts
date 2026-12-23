import {publicPost} from './links'
import {localPost} from './device'
import {filename,fileType} from './files'
import {limit} from './source'
import {lookupFor} from './discovery'

export type Edition={key:string,label:string,size:number,estimated?:boolean}
type SourceTrack={url:string,size:number}
export type Pair={video:SourceTrack,audio:SourceTrack,height:number}
export type Listing={
  publisher:string, title:string, author?:string, duration?:number, choices:Edition[],
  play?:string, external?:string, downloadable:boolean, post?:boolean, pair?:Pair,
}

export async function inspect(link:string,signal:AbortSignal):Promise<Listing>{
  const post=publicPost(link)
  const url=new URL(post?.url || link)
  const publisher=post?.platform || url.hostname.replace(/^www\./,'')
  const helper=post && await localPost(link,signal)
  if(helper){
    const response=await fetch('/api/inspect',{
      method:'POST',signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({url:helper.url,format:'mp4'}),
    })
    if(!response.ok){
      if(response.status===422 && (await response.json().catch(()=>null))?.reason==='no_pair')
        throw Error('No compatible pair here. Try a shorter public YouTube video.')
      throw Error('I couldn’t check this post. Try the original link.')
    }
    const data=await response.json()
    if(data.pair && helper.platform==='YouTube'){
      const {video,audio}=data.pair as Pair
      for(const track of [video,audio]){
        const u=new URL(track.url)
        if(u.protocol!=='https:' || !u.hostname.endsWith('.googlevideo.com') || u.username || u.password ||
          u.port || u.pathname!=='/videoplayback' || !Number.isSafeInteger(track.size) || track.size<1){
          throw Error('I couldn’t verify those track links.')
        }
      }
      return {publisher,title:data.title,author:data.author,duration:data.duration,choices:[],post:true,
        downloadable:false,pair:data.pair}
    }
    const choices:Edition[]=data.choices.filter((f:Edition)=>/^[a-f0-9-]{36}$/.test(f.key))
    return {publisher,title:data.title,duration:data.duration,choices,post:true,
      play:data.large?'Play on '+publisher:'Play',external:data.large?helper.url:undefined,
      downloadable:choices.length>0 || !data.large}
  }
  // YouTube exposes a public description for some videos. Neither its embed
  // HTML nor a thumbnail is a downloadable media file. Use text fields only.
  if(post?.platform==='YouTube'){
    const endpoint=new URL('https://www.youtube.com/oembed')
    endpoint.search=new URLSearchParams({url:post.url,format:'json'}).toString()
    const data=await fetch(endpoint,{
      signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',
    }).then(r=>r.ok?r.json():null).catch(()=>null)
    signal.throwIfAborted()
    return {
      publisher,post:true,choices:[],external:post.url,play:'Play on YouTube',downloadable:false,
      title:typeof data?.title==='string'?data.title.slice(0,240):'Open the original video',
      author:typeof data?.author_name==='string'?data.author_name.slice(0,100):undefined,
    }
  }
  // HEAD is the only publisher request here. Even when it fails, never
  // substitute a GET until the user has chosen to open the file.
  const lookup=lookupFor(url)
  const response=lookup ? undefined : await fetch(url,{
    method:'HEAD',signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
  }).catch(()=>undefined)
  signal.throwIfAborted()
  if(response && [401,403,404,410].includes(response.status))throw Error('The source didn’t share this file. Check the link or try another.')
  if(post && !response?.ok)return {publisher,title:'Open the original post',choices:[],external:post.url,
    play:'Play on '+publisher,downloadable:false,post:true}
  const headers=response?.ok?response.headers:undefined
  const type=headers?.get('content-type')?.split(';')[0].trim().toLowerCase() || ''
  const disposition=headers?.get('content-disposition')||''
  const page=!!lookup || (!disposition && /html|mpegurl/.test(type))
  const size=page?0:Number(headers?.get('content-length'))||0
  const title=page?(post?'Public post':'Check this page for files'):filename(url,type,disposition)
  const mime=fileType(title,type)
  const large=size>limit
  const media=/^(video|audio)\//.test(mime)
  return {publisher,title,choices:[{key:'original',label:'Original',size}],
    play:page?'Find files':media?'Play':'Preview',downloadable:!page,external:large?url.href:undefined}
}
