import routes from './video-routes.json'
import {videoEdition} from '../build'

// Deployment configuration only. Never accept an instance from a shared link,
// a redirect, remote directory or local storage. Public builds have no default.
function configuredOrigin(value:unknown){
  if(!videoEdition || typeof value!=='string' || !value)return
  try{
    const url=new URL(value)
    if(url.protocol==='https:' && !url.port && !url.username && !url.password &&
       /^[a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname) && url.href===url.origin+'/')return url
  }catch{ /* Omit incomplete configuration. */ }
}
export const cobaltOrigin=configuredOrigin(import.meta.env.VITE_KITTYKIT_COBALT_ORIGIN)
const supported=new Set(['Reddit','Instagram','X','YouTube'])
// Only the operator can disable FFX. No remotely supplied URLs or switches.
export const ffxEnabled=!videoEdition || import.meta.env.VITE_KITTYKIT_DISABLE_FFX!=='1'
const active=ffxEnabled?routes:routes.map(row=>({
  ...row,sources:row.sources.filter(name=>name!=='FFX'),backups:row.backups?.filter(name=>name!=='FFX'),
}))
export default active.map(row=>cobaltOrigin && supported.has(row.platform)?
  {...row,sources:[...row.sources,'Cobalt'],backups:[...(row.backups||[]),'Cobalt']} : row)
