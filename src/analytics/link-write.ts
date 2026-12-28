// Only reads use the public Firebase endpoint. The Worker owns all mutations.
import {formats} from '../files/input-format'

export const leaderboardURL='https://kittykit-225c0-default-rtdb.firebaseio.com/leaderboard'
export const entries=['manual','paste','clipboard','drop','sample','picker','shared_file','shared_url','shared_text','shared_title','shortcut','query','prefix','mcp']
export const channels=[...entries,'file_drop','file_clipboard','local_mcp','cli','unknown']
export const activityFormats=[...formats,'srt','vtt']
export function activityKey(action:'links'|'downloads'|'shares',channel:string,format:string){
  const via=channels.includes(channel)?channel:'unknown'
  const ext=format.toLowerCase()==='jpeg'?'jpg':format.toLowerCase()
  return 'activity/'+action+'/'+via+'/'+(activityFormats.includes(ext)?ext:'other')
}

type CounterEvent =
  | {kind:'view'}
  | {kind:'file',format:string}
  | {kind:'link',domain:string,source?:string,channel:string,format:string,savedAs?:string}
  | {kind:'download'|'share',format:string,channel:string}

// Short-lived random keys, never a device identifier. Each intentional tap
// gets a new ID. One tab or local process shares a burst key for one minute.
let burst='', minute=-1
export async function sendCounter(event:CounterEvent,send:typeof fetch=fetch){
  try{
    const current=Math.floor(Date.now()/60000)
    if(current!==minute){
      burst=crypto.randomUUID()
      minute=current
    }
    const local=event.kind==='link' && (event.channel==='cli'||event.channel==='local_mcp')
    const response=await send(local?'https://kittykit.app/count':'/count',{
      method:'POST',headers:{'Content-Type':'application/json'},
      redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
      keepalive:!local,signal:AbortSignal.timeout(local?3500:7000),
      body:JSON.stringify({...event,minute,burst,id:crypto.randomUUID()}),
    })
    return response.status===204
  }catch{return false}
}
