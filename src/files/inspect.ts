import {publicPost,type Post} from '../sources/links'
import {localPost} from '../sources/device'
import {filename,fileType} from './files'
import {limit} from '../sources/source'
import {lookupFor} from '../sources/discovery'

export type Edition={key:string,label:string,size:number,estimated?:boolean}
type SourceTrack={url:string,size:number}
export type Pair={video:SourceTrack,audio:SourceTrack,height:number}
export type Listing={
  publisher:string, title:string, author?:string, duration?:number, choices:Edition[],
  play?:string, external?:string, downloadable:boolean, post?:boolean, pair?:Pair, source?:Post, note?:string,
}

export async function inspect(link:string,signal:AbortSignal):Promise<Listing>{
  const post=publicPost(link)
  const url=new URL(post?.url || link)
  const publisher=post?.platform || url.hostname.replace(/^www\./,'')
  const trial=import.meta.env.MODE==='trial' && import.meta.env.VITE_SAMPLE_RESOLVER==='enabled'
    && post?.platform==='YouTube' && post.id==='rboninyLdiU'
  const helper=trial ? post : post && await localPost(link,signal)
  if(helper){
    const response=await fetch('/api/inspect',{
      method:'POST',signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      ...(trial ? {headers:{'X-KittyKit-Demo':helper.id}} :
        {headers:{'Content-Type':'application/json'},body:JSON.stringify({url:helper.url,format:'mp4'})}),
    }).catch(error=>{if(!trial || signal.aborted)throw error})
    const data=await response?.json().catch(()=>null)
    if(!response?.ok || !data || (trial && !data.pair)){
      if(!trial){
        if(data?.reason==='no_pair')throw Error('No compatible pair here. Try a shorter public YouTube video.')
        throw Error('I couldn’t check this post. Try the original link.')
      }
      throw Error(data?.reason==='restricted' ? 'YouTube requires sign-in for this request. Paste a direct file link instead.'
        : 'I couldn’t get both tracks. Try a direct video file link.')
    }else if(data.official){
      const source=publicPost(data.external)
      if(!source || source.platform!==helper.platform || source.short)throw Error('Try the original post link.')
      return official(source)
    }else if(data.pair && helper.platform==='YouTube'){
      const {video,audio}=data.pair as Pair
      for(const track of [video,audio]){
        const u=new URL(track.url)
        if(u.protocol!=='https:' || !u.hostname.endsWith('.googlevideo.com') || u.username || u.password ||
          u.port || u.pathname!=='/videoplayback' || !Number.isSafeInteger(track.size) || track.size<1){
          throw Error('I couldn’t verify those track links.')
        }
      }
      return {publisher,title:data.title,author:data.author,duration:data.duration,choices:[],post:true,
        downloadable:false,pair:data.pair,source:helper}
    }else{
      const choices:Edition[]=data.choices.filter((f:Edition)=>/^[a-f0-9-]{36}$/.test(f.key))
      return {publisher,title:data.title,duration:data.duration,choices,post:true,
        play:data.large?'Play on '+publisher:'Play',external:data.large?helper.url:undefined,
        downloadable:choices.length>0 || !data.large}
    }
  }
  if(import.meta.env.MODE==='trial' && post){
    throw Error('This preview needs a direct file link. You can also open a saved file with +.')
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
  if(post && !response?.ok)return official(post)
  if(response && [401,403,404,410].includes(response.status))throw Error('The source didn’t share this file. Check the link or try another.')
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

function official(source:Post):Listing{
  const publisher=source.platform
  return {publisher,post:true,title:'No downloadable file available',
    choices:[],external:source.url,play:'Open on '+publisher,downloadable:false}
}
