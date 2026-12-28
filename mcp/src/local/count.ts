import {leaderboardURL,publicDomain,writeLink} from './catalog.js'
import {knownSources,type Delivery} from './media.js'

export function analyticsAllowed(env:NodeJS.ProcessEnv=process.env){
  return env.DO_NOT_TRACK!=='1' && env.KITTYKIT_TEST_FIXTURES!=='1' &&
    !/^(0|false|no|off)$/i.test(env.KITTYKIT_ANALYTICS??'')
}

// One call after committing the file. Never send the post, path, title,
// filename, query string, account, or any per-device identifier.
export async function countSaved({host,source,suffix,originalFormat}:Delivery,send:typeof fetch=fetch,channel:'local_mcp'|'cli'='local_mcp'){
  const domain=publicDomain(host.replace(/\.$/,''))
  if(!domain || !knownSources.has(source))return false
  const signal=AbortSignal.timeout(3500)
  try{
    return await writeLink(domain.replaceAll('.','_'),source,{channel,format:originalFormat||suffix,savedAs:suffix},body=>send(leaderboardURL+'.json?print=silent',{
      method:'PATCH',redirect:'error',credentials:'omit',signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    }))
  }catch{return false}
}
