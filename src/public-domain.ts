import {parse} from 'tldts'

// Resolve the pasted hostname, never a resolver/CDN or an arbitrary last two
// labels. Private hosting platforms roll up to their public parent domain.
export function publicDomain(host:string){
  const {domain,isIcann}=parse(host,{extractHostname:false,allowPrivateDomains:false})
  return isIcann && domain && domain.length<=253 && /^[a-z0-9.-]+$/.test(domain)?domain:''
}
