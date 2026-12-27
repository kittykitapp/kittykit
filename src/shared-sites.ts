// Map only known single-file shares to the publisher's own delivery hosts.
// Never forward a link's query, credentials or fragment to a different site.
export function shareDestination(link:string){
  let current=link
  for(let depth=0;depth<2;depth++){
    try{
      const from=new URL(current)
      if(from.protocol!=='https:' || from.port || from.username || from.password ||
        !/^(?:www\.)?google\.(?:com|ca|de|fr|co\.uk|co\.in|com\.au|ae)$/.test(from.hostname))break
      const params=from.searchParams
      const candidate=from.pathname==='/url'?params.get('url')||params.get('q'):
        from.pathname==='/imgres'?params.get('imgurl')||params.get('imgrefurl'):null
      if(!candidate || /[\s\\<>]/.test(candidate))break
      const url=new URL(candidate)
      if(url.protocol!=='https:' || url.port || url.username || url.password)break
      current=candidate
    }catch{break}
  }
  return current
}

export function stockPage(url:URL){
  return /^(?:www\.)?vecteezy\.com$/.test(url.hostname) && /^\/(?:png|vector-art|photo|video)\/\d+-/.test(url.pathname)
}

export function adobeViewer(url:URL){
  return ['acrobat.adobe.com','documentcloud.adobe.com','adobe.ly','adobescan.app.link'].includes(url.hostname)
}

export function redditHost(host:string){
  return /^(?:(?:www|m|old|new|sh|np|amp|share)\.)?reddit\.com$/.test(host) ||
    /^(?:(?:i|v|packaged-media|preview|external-preview)\.)?redd\.it$/.test(host)
}

export function redditMedia(url:URL):URL|undefined{
  let target=url
  if(/^(?:www\.)?reddit\.com$/.test(url.hostname) && /^\/media\/?$/.test(url.pathname)){
    try{target=new URL(url.searchParams.get('url')||'')}catch{return}
  }
  if(target.protocol!=='https:' || target.username || target.password || target.port)return
  if(['i.redd.it','preview.redd.it'].includes(target.hostname) &&
    /^\/[\w-]{1,180}\.(?:jpe?g|png|gif|webp)$/i.test(target.pathname))return target
  if(target.hostname==='packaged-media.redd.it' && /^\/[\w-]{5,32}\/pb\/m\d+-res_\d{2,4}p\.mp4$/i.test(target.pathname))return target
  if(target.hostname==='v.redd.it' && /^\/[\w-]{5,32}\/(?:(?:DASH|CMAF)_\w+\.mp4|HLSPlaylist\.m3u8)$/i.test(target.pathname))return target
}

export function linkedAsset(url:URL):URL|undefined{
  if(url.protocol!=='https:' || url.username || url.password || url.port)return
  const host=url.hostname.replace(/^www\./,'')
  const path=url.pathname.replace(/\/$/,'')
  if(redditHost(host))return redditMedia(url)
  if(host==='giphy.com'){
    const match=path.match(/^\/(?:gifs|stickers|embed)\/(?:[\w-]+-)?([a-zA-Z0-9]{6,64})$/)
    if(match)return new URL('https://media.giphy.com/media/'+match[1]+'/giphy.gif')
  }
  if(host==='imgur.com' || host==='m.imgur.com'){
    const match=path.match(/^\/([a-zA-Z0-9]{5}|[a-zA-Z0-9]{7})(?:\.(jpg|jpeg|png|webp|gif|mp4|gifv))?$/)
    if(match && !['about','login','terms','rules','privacy','contact','account'].includes(match[1])){
      const ext=match[2]==='gifv'?'mp4':match[2]||'jpg'
      return new URL('https://i.imgur.com/'+match[1]+'.'+ext)
    }
  }
  if(host==='github.com'){
    const match=path.match(/^\/([\w-]+\/[\w.-]+)\/(?:blob|raw)\/([\w.-]+\/.+)$/)
    if(match && !/%(?:2f|5c|00)/i.test(path))return new URL('https://raw.githubusercontent.com/'+match[1]+'/'+match[2])
  }
}

// Only a public repo file with an unambiguous ref can use the Contents API.
// Never include query parameters or the user's account credentials.
export function githubContents(raw:URL){
  if(raw.origin!=='https://raw.githubusercontent.com' || raw.username || raw.password || raw.search || raw.hash)return
  const match=raw.pathname.match(/^\/([\w-]+\/[\w.-]+)\/([\w.-]+)\/(.+)$/)
  if(!match || /%(?:2f|5c|00)/i.test(raw.pathname))return
  const url=new URL('https://api.github.com/repos/'+match[1]+'/contents/'+match[3])
  url.searchParams.set('ref',match[2])
  return url
}
