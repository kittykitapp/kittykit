import type {Post} from './links'
import {limit,read,tooLarge,type Report} from './source'
import {mediaURL,pathFor,sites,inBrowser,type Site} from './routes'
import {validate} from '../files/files'

const types:Record<string,string>={'video/mp4':'mp4','image/jpeg':'jpg','image/webp':'webp','image/png':'png'}
const options={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'} as const
class Stop extends Error {}
function check(response:Response){
  if(response.status===429)throw new Stop('Too many requests. Give Kitty a moment and try later.')
  if([401,403,407,451].includes(response.status))throw new Stop('This source requires access. I stopped here.')
  if(response.status!==200)throw Error('Not available')
}

function metadata(response:Response,video:boolean){
  check(response)
  const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||''
  const size=Number(response.headers.get('content-length'))
  if(!Object.hasOwn(types,type)||(video && type!=='video/mp4'))throw Error('Unexpected media type')
  if(!Number.isSafeInteger(size)||size<(type==='video/mp4'?512:64))throw Error('No complete file')
  if(size>limit)throw new Stop(tooLarge)
  return {type,size}
}

async function trySite(post:Post,site:Site,signal:AbortSignal,report:Report){
  const probe=AbortSignal.any([signal,AbortSignal.timeout(12000)])
  const lookup=await fetch('/source',{...options,signal:probe,method:'POST',
    headers:{'X-Source':site,'X-Post':pathFor(post)}})
  check(lookup)
  const url=mediaURL(site,(await lookup.json()).url)
  if(!url)throw Error('Invalid destination')
  // Check browser readability before asking for any media. Never give a
  // temporary address to the generic page parser or follow another redirect.
  const head=await fetch(url,{...options,signal:probe,method:'HEAD'})
  const {type,size}=metadata(head,post.platform==='TikTok'||pathFor(post).startsWith('/reel/'))
  const access=AbortSignal.any([signal,AbortSignal.timeout(120000)])
  report('Opening the file from '+sites[site].label+'…')
  const response=await fetch(url,{...options,signal:access})
  const body=response.body
  if(!body){check(response);throw Error('Missing file')}
  try{
    const actual=metadata(response,type==='video/mp4')
    if(type!==actual.type||size!==actual.size)throw Error('File changed')
  }catch(error){
    await body.cancel().catch(()=>{})
    throw error
  }
  const blob=await read({body,size,type,url,disposition:'',ranges:false},access,size,tooLarge,report)
  if(blob.size!==size)throw Error('Incomplete file')
  const file=new File([blob],post.platform+'-'+post.id+'.'+types[type],{type})
  await validate(file,AbortSignal.any([access,AbortSignal.timeout(10000)]),true)
  signal.throwIfAborted()
  return {file,source:sites[site].label}
}

// Shuffle only the compatible services. No simultaneous requests or
// background retries. Only a positive file validation can end a search early.
export async function routePost(post:Post,signal:AbortSignal,report:Report){
  const candidates=inBrowser(post)
  if(candidates.length>1 && crypto.getRandomValues(new Uint8Array(1))[0]%2)candidates.reverse()
  for(const [i,site] of candidates.entries()){
    signal.throwIfAborted()
    report('Checking '+sites[site].label+' · '+(i+1)+' of '+candidates.length)
    try{return await trySite(post,site,signal,report)}
    catch(error){
      signal.throwIfAborted()
      if(error instanceof Stop)throw error
    }
  }
  throw Error('I couldn’t find a file I could open. Try a direct file link.')
}
