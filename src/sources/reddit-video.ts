import {read,request} from './source'

// A public v.redd.it asset ID is distinct from a Reddit post ID. Only read
// single-file renditions listed by Reddit for that exact asset.
export function redditClip(url:URL){
  if(url.origin!=='https://v.redd.it' || url.username || url.password || url.search)return
  return url.pathname.match(/^\/([\w-]{5,32})(?:\/DASHPlaylist\.mpd|\/)?$/)?.[1]
}

export async function redditTracks(id:string,signal:AbortSignal){
  const base=new URL('https://v.redd.it/'+id+'/')
  const response=await request(new URL('DASHPlaylist.mpd',base),signal,'error')
  const missing='Reddit didn’t offer a playable clip.'
  if(!['application/dash+xml','application/xml','text/xml'].includes(response.type)){
    await response.body.cancel()
    throw Error(missing)
  }
  const xml=await (await read(response,signal,256*1024,missing)).text()
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error(missing)
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.documentElement.localName!=='MPD' || doc.documentElement.getAttribute('type')==='dynamic' ||
    doc.getElementsByTagNameNS('*','Period').length!==1 ||
    ['ContentProtection','SegmentTemplate','SegmentList','parsererror'].some(tag=>doc.getElementsByTagNameNS('*',tag).length))throw Error(missing)
  const videos=new Map<number,URL>()
  let soundtrack:URL|undefined
  for(const item of doc.getElementsByTagNameNS('*','Representation')){
    const name=item.getElementsByTagNameNS('*','BaseURL')[0]?.textContent?.trim()||''
    const mime=item.getAttribute('mimeType')||item.parentElement?.getAttribute('mimeType')
    if(mime==='video/mp4' && /^(?:CMAF|DASH)_\d{2,4}\.mp4$/.test(name)){
      videos.set(Number(name.split('_')[1].split('.')[0]),new URL(name,base))
    }
    if(mime==='audio/mp4' && /^(?:CMAF|DASH)_(?:audio(?:_\d{1,4})?|AUDIO_\d{1,4})\.mp4$/i.test(name)){
      soundtrack=new URL(name,base)
    }
  }
  if(!videos.size || (!soundtrack && doc.querySelector('[contentType="audio"],[mimeType="audio/mp4"]')))throw Error(missing)
  return {urls:[...videos.entries()].sort(([a],[b])=>b-a).map(([,url])=>url).slice(0,3),soundtrack}
}
