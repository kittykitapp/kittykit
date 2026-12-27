import {parse} from 'tldts'

// Resolve the pasted hostname, never a resolver/CDN or an arbitrary last two
// labels. Private hosting platforms roll up to their public parent domain.
export function publicDomain(host:string){
  const {domain,isIcann}=parse(host,{extractHostname:false,allowPrivateDomains:false})
  return isIcann && domain && domain.length<=253 && /^[a-z0-9.-]+$/.test(domain)?domain:''
}

// Only combine exact, known aliases. Keep raw domain totals for reporting.
export const aliases=new Map([
  ['youtu.be','youtube.com'],['twitter.com','x.com'],['dai.ly','dailymotion.com'],
  ['lnkd.in','linkedin.com'],['pin.it','pinterest.com'],['redd.it','reddit.com'],
])
const brands=new Map([
  ['youtube.com','YouTube'],['instagram.com','Instagram'],['tiktok.com','TikTok'],
  ['facebook.com','Facebook'],
  ['x.com','X'],['dailymotion.com','Dailymotion'],['linkedin.com','LinkedIn'],
  ['pinterest.com','Pinterest'],['reddit.com','Reddit'],['twitch.tv','Twitch'],
  ['bsky.app','Bluesky'],['mastodon.social','Mastodon'],
  ['github.com','GitHub'],['imgur.com','Imgur'],['giphy.com','GIPHY'],['adobe.com','Adobe'],
])
export function domainLabel(domain:string){
  return brands.get(aliases.get(domain)??domain)??domain
}
