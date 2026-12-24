// Both the client and the optional redirect reader enforce this small list.
// No URL supplied by a caller is a valid fetch destination for the reader.
import {publicPost, type Post} from './links.ts'

export const sites={
  ig:{platform:'Instagram',label:'OGInstagram',host:'d.oginstagram.com'},
  fix:{platform:'Instagram',label:'InstagramFix',host:'c.instagramfix.com'},
  tt:{platform:'TikTok',label:'fxTikTok',host:'d.tnktok.com'},
  tok:{platform:'TikTok',label:'TikTokFix',host:'d.tiktokfix.com'},
} as const
export type Site=keyof typeof sites

// The two Fix sites declined traffic from the Pages trial. Do not contact
// them there. Local mode is explicit and shares the same allowlist with Node.
export function sources(post:Post,local=false):Site[] {
  if(post.short)return []
  if(post.platform==='Instagram' && /^\/(p|reel)\//.test(new URL(post.url).pathname))return local?['ig','fix']:['ig']
  if(post.platform==='TikTok')return local?['tt','tok']:['tt']
  return []
}

export function inBrowser(post:Post){
  return sources(post,['localhost','127.0.0.1'].includes(location.hostname))
}

// Rebuild the public path without query strings, tracking parameters or fragments.
export function pathFor(post:Post){
  return new URL(post.url).pathname
}
export function parsePath(site:string,path:string,local=false){
  if(!Object.hasOwn(sites,site) || !path.startsWith('/') || path.length>90 || /[?#%\\]/.test(path))return
  const key=site as Site
  const origin=sites[key].platform==='Instagram'?'https://www.instagram.com':'https://www.tiktok.com'
  const post=publicPost(origin+path)
  if(!post || pathFor(post)!==path || !sources(post,local).includes(key))return
  return {site:key,post,entry:new URL('https://'+sites[key].host+path)}
}
export function mediaURL(site:Site,raw:unknown){
  if(typeof raw!=='string'||raw.length>8192)return
  let u:URL
  try{u=new URL(raw)}catch{return}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.pathname==='/')return
  const host=u.hostname
  if(sites[site].platform==='Instagram'){
    if(/^[a-z0-9.-]+\.cdninstagram\.com$/.test(host))return u
  }else if(site==='tok'?host==='cdn.tiktokfix.com':/^[a-z0-9.-]+\.tiktokcdn(?:-us|-eu)?\.com$/.test(host))return u
}
