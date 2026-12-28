// Website, local MCP and CLI use the same atomic increment contract.
import {bucketKeys} from './periods'
import {formats} from '../files/input-format'

export const leaderboardURL='https://kittykit-225c0-default-rtdb.firebaseio.com/leaderboard'
export const increment={'.sv':{increment:1}}
export const entries=['manual','paste','clipboard','drop','sample','picker','shared_file','shared_url','shared_text','shared_title','shortcut','query','prefix','mcp']
export const channels=[...entries,'file_drop','file_clipboard','local_mcp','cli','unknown']
export const activityFormats=[...formats,'srt','vtt']
type Activity={channel:string,format:string, savedAs?:string}
type Send=(body:object)=>Promise<Response>

export function activityKey(action:'links'|'downloads'|'shares',channel:string,format:string){
  const via=channels.includes(channel)?channel:'unknown'
  const ext=format.toLowerCase()==='jpeg'?'jpg':format.toLowerCase()
  return 'activity/'+action+'/'+via+'/'+(activityFormats.includes(ext)?ext:'other')
}

export async function writeLink(key:string, source:string|undefined, activity:Activity, send:Send){
  const bucket=bucketKeys(Date.now())
  const basic={total:increment,['domains/'+key]:increment}
  const timed={...basic,['traffic/links/'+bucket.hour]:increment,['traffic/links/'+bucket.day]:increment}
  const full=source?{...timed,['sources/'+source]:increment}:timed
  const detail:Record<string,typeof increment>={[activityKey('links',activity.channel,activity.format)]:increment}
  if(activity.savedAs)detail[activityKey('downloads',activity.channel,activity.savedAs)]=increment
  const denied=(res:Response)=>res.status===401 || res.status===403
  // Only an explicit denial is safe to retry. A lost response may have committed.
  let response=await send({...full,...detail})
  if(denied(response) && source && ['Pair 2 Jeux','Cobalt'].includes(source)){
    response=await send({...timed,...detail})
  }
  if(denied(response))response=await send({...basic,...detail})
  return response.ok
}
