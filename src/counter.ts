import {adFreeEdition, singleFile, videoEdition} from './build'
import {record,type Platform} from './activity'
import {track,earned} from './analytics'
import {boardEnabled,watchTotal} from './leaderboard'
// The counter has no access to the source link, media bytes or file names.
const study = import.meta.env.MODE === 'trial' || import.meta.env.MODE === 'design-kit' || singleFile || adFreeEdition
const total = document.getElementById('total')!
const localKey = 'kittykit.linksEaten'
function localCount(){
  try {
    const n=Number(localStorage.getItem(localKey))
    if(Number.isSafeInteger(n) && n>=0)return n
  }catch{/* Private windows may only allow a count in memory. */}
  return 0
}
let live: EventSource | undefined
let latest = -1
let personal=0
function report(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value===latest || (!boardEnabled && value < latest)) return
  if (latest<0)track('counter_view',{link_total:value})
  total.dataset.count=String(value)
  latest = value
  total.textContent = value.toLocaleString() + (value === 1 ? ' link eaten' : ' links eaten')
  total.hidden = false
}
function stop() {
  live?.close()
  live = undefined
}
function listen() {
  if (document.hidden || !navigator.onLine) return stop()
  if (live || !('EventSource' in window)) return
  live = new EventSource('/api/count')
  live.onmessage = event => report(Number(event.data))
  live.onerror = () => {
    if (live?.readyState === EventSource.CLOSED) stop()
  }
}
if(videoEdition){
  personal=localCount()
  if(boardEnabled){
    watchTotal((value,stale)=>{
      if(value!==undefined)report(value)
      else{
        total.textContent=stale?'Kitty Stamps':'… links eaten'
        total.hidden=false
      }
    })
  }else{
    report(personal)
    window.addEventListener('storage',event=>{if(event.key===localKey)report(localCount())})
  }
} else if (study) {
  total.title = 'Links opened in this tab'
  report(0)
} else {
  window.addEventListener('online',listen)
  window.addEventListener('offline',stop)
  window.addEventListener('pagehide',stop)
  window.addEventListener('pageshow',listen)
  document.addEventListener('visibilitychange',listen)
  listen()
}

export function countLink(site?:Platform) {
  if(videoEdition){
    personal=Math.max(personal,localCount())+1
    if(!boardEnabled)report(personal)
    track('counter_recorded')
    earned(record('open',site,personal))
    try{localStorage.setItem(localKey,String(personal))}catch{/* Keep the in-memory total. */}
    return
  }
  if (study) return report(latest + 1)
  void fetch('/api/count',{
    method:'POST', headers:{'X-KittyKit':'ready'}, credentials:'omit',
    cache:'no-store', referrerPolicy:'no-referrer', keepalive:true,
  }).then(async response=>{
    if (!response.ok) return track('counter_error',{reason:response.status===429?'rate_limit':'network'})
    const count=await response.json()
    report(count)
    track('counter_recorded',{link_total:count})
  }).catch(()=>track('counter_error',{reason:'network'}))
}
