import {publicDomain,sendCounter} from './catalog.js'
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
  return sendCounter({kind:'link',domain,source,channel,format:originalFormat||suffix,savedAs:suffix},send)
}
