import {publicPost,type Post} from './links'
import {limit, tooLarge, type Report} from './source'
import {encode} from '../files/prepare'
import {usingLocalFetcher} from '../analytics/analytics'
import type {Output} from '../media/media'

export type Variants = {
  current: number
  choices: number[]
  hasAudio: boolean
  get: (height:number, signal: AbortSignal, report:Report)=>Promise<Output>
}

// Only the same origin as an explicitly started loopback app can serve tracks.
// A published PWA never scans for, or contacts, a helper on another origin.
export async function localPost(link:string,signal:AbortSignal) {
  if (import.meta.env.MODE === 'design-kit' || location.protocol !== 'http:' ||
      !['127.0.0.1','localhost'].includes(location.hostname)) return
  const post = publicPost(link)
  if (!post) return
  const local = await fetch('/api/local',{signal,cache:'no-store',credentials:'omit',redirect:'error'}).then(async response=>
    response.ok && response.headers.get('content-type')?.includes('application/json') && (await response.json()).local === true
  ).catch(()=>false)
  signal.throwIfAborted()
  if (!local) return
  usingLocalFetcher()
  return post
}

export async function onDevice(link:string, signal:AbortSignal, report:Report) {
  const post=await localPost(link,signal)
  if(!post)return
  const first = await receive(post,signal,report)
  const preview = await encode(first.file,'preview',signal,report,undefined,first.audio)
  const file = new File([preview.blob],preview.name,{type:preview.blob.type})
  const current = preview.resolution || 0
  const variants:Variants = {
    current, choices:first.choices.filter(q=>q!==current), hasAudio:preview.hasAudio,
    async get(height,job,progress) {
      const next = await receive(post,job,progress,height,first.audio)
      const out = await encode(next.file,'mp4',job,progress,undefined,next.audio)
      if (out.resolution !== height) throw Error('That quality isn’t available. Choose a different size.')
      return out
    },
  }
  return {file,variants}
}

async function receive(post:Post,signal:AbortSignal,report:Report,height?:number,sound?:File) {
  report('Getting the tracks on this computer…')
  const selection = height === undefined ? {preview:true,quality:720} : {exact:true,quality:height,videoOnly:!!sound}
  const response = await fetch('/api/source',{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',
    redirect:'error',referrerPolicy:'no-referrer',signal,
    body:JSON.stringify({url:post.url,format:'mp4',...selection}),
  }).catch(()=>{
    signal.throwIfAborted()
    throw Error('I lost the connection to KittyKit on this computer. Reopen it and try again.')
  })
  if(!response.ok){
    const result = await response.json().catch(()=>null)
    throw Error(result?.message || 'Couldn’t open that post on this computer.')
  }
  report('Bringing the tracks together…')
  const data = await response.formData().catch(()=>{
    signal.throwIfAborted()
    throw Error('I only got part of the file. Give that link another try.')
  })
  const file = data.get('source')
  const audio = data.get('audio') ?? sound
  if (!(file instanceof File) || !file.size || (audio !== undefined && (!(audio instanceof File) || !audio.size))) {
    throw Error('I didn’t receive both tracks. Try another link.')
  }
  if (file.size + (audio?.size ?? 0) > limit) throw Error(tooLarge)
  const list = JSON.parse(String(data.get('qualities') || '[]'))
  const choices: number[] = Array.isArray(list) ? list.filter(q=>Number.isInteger(q) && q>=144 && q<=4320) : []
  return {file:new File([file],post.platform + '-' + post.id), audio, choices}
}
