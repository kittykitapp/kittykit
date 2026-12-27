import {publicPost} from './links'
import {videoEdition} from '../build'
import {redditHost} from './shared-sites'

export type SocialPost = {platform: string; url: string; id: string; short?: boolean; expandFirst?:boolean}

export function linkedInHost(host:string){
  return host==='lnkd.in' || host==='www.lnkd.in' ||
    /^(?:(?:www|m|[a-z]{2})\.)?linkedin\.com$/.test(host)
}

// Some services resolve Reel shortcodes only through post permalinks.
// An Instagram share token is not a shortcode.
export function instagramPermalink(post:SocialPost) {
  if(post.platform!=='Instagram' || post.short)return
  return 'https://www.instagram.com/p/'+post.id+'/'
}

// Only pass recognized post URLs to the resolver. A matching path doesn't
// establish whether the post is public or contains downloadable media.
export function socialPost(input: URL): SocialPost | undefined {
  if (input.protocol !== 'https:' || input.port || input.username || input.password) return
  if(input.hash && /(?:token|password|secret|private|auth)=/i.test(input.hash))return
  for (const key of input.searchParams.keys()) {
    if (/^(?:access_token|auth|authkey|h|password|secret|secret_token|signature|token|private|resourcekey)$/i.test(key)) return
  }
  const known = publicPost(input.href)
  if (known) return known

  const {hostname: host} = input
  const path = input.pathname.replace(/\/$/, '')
  const post = (platform: string, id: string, address: string): SocialPost =>
    ({platform, id, url: 'https://' + address})

  if(videoEdition && /^(?:(?:www|m|mbasic)\.)?facebook\.com$/.test(host)){
    // Only the video ID goes to a provider. Never forward the sharer's
    // profile, tracking parameters, or an opaque group/post permalink.
    const watch=path==='/watch' || path==='/video.php'
    const id=watch && input.searchParams.getAll('v').length===1 ? input.searchParams.get('v')
      : path.match(/^\/(?:reel|(?:[\w.]+\/)?videos)\/(\d+)$/)?.[1]
    if(id && /^\d{8,22}$/.test(id) && !/^\/(?:groups|private|messages)\//i.test(path)){
      return post('Facebook',id,'www.facebook.com/watch/?v='+id)
    }
    const share=path.match(/^\/share\/(?:v|r)\/([\w-]{6,64})$/)
    if(share)return {...post('Facebook',share[1],'www.facebook.com'+path+'/'),short:true,expandFirst:true}
  }
  if(videoEdition && host==='fb.watch' && /^\/[\w-]{5,64}$/.test(path)){
    return {...post('Facebook',path.slice(1),host+path+'/'),short:true,expandFirst:true}
  }

  if (videoEdition && ['twitch.tv','www.twitch.tv','m.twitch.tv','clips.twitch.tv'].includes(host)) {
    // Clip IDs are case-sensitive and can end in a hyphen.
    const clip = host === 'clips.twitch.tv' ? path.match(/^\/([\w-]{8,128})$/)
      : path.match(/^\/\w{1,25}\/clip\/([\w-]{8,128})$/)
    if (clip) return post('Twitch', clip[1], 'clips.twitch.tv/' + clip[1])
  }

  if (videoEdition && /^(?:www\.|m\.|[a-z]{2}\.)?pinterest\.(?:com|ca|co\.uk|com\.au)$/.test(host)) {
    const pin = path.match(/^\/pin\/(?:[^/]{1,512}--)?(\d{6,22})(?:\/sent)?$/)
    if (pin) return post('Pinterest', pin[1], 'www.pinterest.com/pin/' + pin[1] + '/')
  }
  if (videoEdition && host === 'pin.it') {
    const share = path.match(/^\/([a-zA-Z0-9]{5,24})$/)
    if (share) return {...post('Pinterest', share[1], host + path), short:true, expandFirst:true}
  }

  if (videoEdition && ['dailymotion.com','www.dailymotion.com','m.dailymotion.com','dai.ly'].includes(host)) {
    const video = host === 'dai.ly' ? path.match(/^\/(x[a-z0-9]{3,11})$/)
      : path.match(/^\/(?:embed\/)?video\/(x[a-z0-9]{3,11})(?:_[^/]+)?$/)
    if (video) return post('Dailymotion', video[1], 'www.dailymotion.com/video/' + video[1])
  }

  if (videoEdition && /^(?:(?:www|mobile|m)\.)?(?:twitter|x)\.com$/.test(host)) {
    const tweet=path.match(/^\/([\w]{1,15}|i\/web)\/status\/(\d{10,22})(?:\/(?:video|photo)\/[1-4])?$/)
    if(tweet)return post('X',tweet[2],'x.com/'+tweet[1]+'/status/'+tweet[2])
  }

  if (videoEdition && host === 'mastodon.social') {
    const status = path.match(/^\/@[\w.-]{1,64}\/(\d{8,24})$/)
    if (status) return post('Mastodon',status[1],host+path)
  }
  if (videoEdition && host === 'peertube.fr') {
    const video=path.match(/^\/(?:w|videos\/watch)\/([a-zA-Z0-9]{22}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/)
    if(video)return post('PeerTube',video[1],host+path)
  }

  if (videoEdition && host === 'commons.wikimedia.org') {
    let file: string
    try { file = decodeURIComponent(path) } catch { return }
    if (/^\/wiki\/File:[^\/|?#\p{C}]{1,255}\.webm$/iu.test(file)) {
      return post('Wikimedia Commons','video',host+'/wiki/File:'+encodeURIComponent(file.slice(11).replaceAll(' ','_')))
    }
  }

  if (redditHost(host) && (host==='redd.it'||host.endsWith('reddit.com'))) {
    const match = host === 'redd.it' ? path.match(/^\/([a-z0-9]{3,12})$/i)
      : path.match(/^\/(?:(?:r|user|u)\/[\w-]{1,32}\/)?(?:comments|gallery|duplicates)\/([a-z0-9]{3,12})(?:\/[^/]{1,512}(?:\/[a-z0-9]{3,12})?)?$/i)
    if (match) {
      const community = path.match(/^\/r\/\w{2,32}\//)?.[0] || '/'
      return post('Reddit', match[1], 'www.reddit.com' + community + 'comments/' + match[1] + '/')
    }
    if (host !== 'redd.it') {
      const share = path.match(/^\/(?:(?:r|user|u)\/[\w-]{1,32}\/)?s\/([a-zA-Z0-9]{5,40})$/)
      if (share) return {...post('Reddit', share[1], 'www.reddit.com' + path), short:true}
    }
  }

  // Bare lnkd.in codes can point off LinkedIn. Only send the cleaned
  // code to a redirect checker until a public post has been identified.
  if (videoEdition && (host==='lnkd.in' || host==='www.lnkd.in')) {
    let slug:string
    try{slug=decodeURIComponent(path)}catch{return}
    const clean=slug.replace(/[\s\u200b-\u200f\ufeff.,!;:)\]？！。…’”»]+$/gu,'').replace(/\/+$/,'')
    const share=clean.match(/^\/(?:(p|[a-zA-Z]{1,8})\/)?([\w-]{4,64})$/)
    if(share)return {...post('LinkedIn',share[2],'lnkd.in'+clean),short:true,expandFirst:share[1]!=='p'}
    return
  }

  if (['www.linkedin.com', 'linkedin.com', 'm.linkedin.com'].includes(host) ||
      (videoEdition && /^[a-z]{2}\.linkedin\.com$/.test(host))) {
    const feed = path.replace(/%3a/ig, ':').match(/^\/(?:embed\/)?feed\/update\/urn:li:(activity|share|ugcPost):(\d{15,21})$/)
    if (feed) return post('LinkedIn', feed[2], 'www.linkedin.com/feed/update/urn:li:' + feed[1] + ':' + feed[2] + '/')
    let slug: string
    try { slug = decodeURIComponent(path) } catch { return }
    const item = slug.match(/^\/posts\/[^\/\\?#\s\p{C}]{1,512}[-_](?:activity|share|ugcPost)-(\d{15,21})(?:-[\w-]{3,16})?$/u)
    if (item) return post('LinkedIn', item[1], 'www.linkedin.com' + path)
  }

  if (host === 'bsky.app') {
    const item = path.match(/^\/profile\/(?:did:plc:[a-z2-7]{24}|(?:[a-z\d-]{1,63}\.)+[a-z]{2,63})\/post\/([a-z2-7]{13})$/i)
    if (item) return post('Bluesky', item[1], 'bsky.app' + path)
  }
}
