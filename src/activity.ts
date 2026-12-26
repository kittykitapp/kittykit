// Only daily tallies and milestone flags are kept. No link history or visitor ID.
export const platforms = {
  youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',dailymotion:'Dailymotion',twitch:'Twitch',
  pinterest:'Pinterest',reddit:'Reddit',x:'X',peertube:'PeerTube',bluesky:'Bluesky',linkedin:'LinkedIn',
  mastodon:'Mastodon',commons:'Wikimedia Commons',dropbox:'Dropbox',drive:'Google Drive',web:'Other sites',
}
export type Platform = keyof typeof platforms
export const stamps = {
  first:['First Bite','Preview a link'],
  paw:['Purrfect','Pet Kitty'],
  save:['Keeper','Tap Download'],
  sound:['Mixtape','Make an MP3'],
  multi:['Explorer','Try 3 platforms'],
  nine:['Nine Lives','Open 9 links'],
} as const
export type Stamp = keyof typeof stamps
type Day={date:string,opened:Partial<Record<Platform,number>>,mp4:number,mp3:number,other:number}
type Activity={days:Day[],earned:Stamp[],sites:Platform[]}
const key='kittykit.activity.v1'
let memory:Activity={days:[],earned:[],sites:[]}
export function dayKey(offset=0){
  const d=new Date()
  d.setDate(d.getDate()+offset)
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
const count=(n:unknown)=>typeof n==='number' && Number.isSafeInteger(n) && n>0?n:0
let storageAvailable=true
export function activity():Activity{
  if(!storageAvailable)return memory
  try{
    const data=JSON.parse(localStorage.getItem(key) || 'null')
    const days:Day[]=[]
    const earliest=dayKey(-29),today=dayKey()
    for(const row of Array.isArray(data?.days)?data.days.slice(-30):[]){
      if(typeof row?.date!=='string' || row.date<earliest || row.date>today)continue
      const opened:Day['opened']={}
      for(const site of Object.keys(platforms) as Platform[]){
        const n=count(row.opened?.[site])
        if(n)opened[site]=n
      }
      days.push({date:row.date,opened,mp4:count(row.mp4),mp3:count(row.mp3),other:count(row.other)})
    }
    memory={days,
      earned:(Object.keys(stamps) as Stamp[]).filter(id=>Array.isArray(data?.earned)&&data.earned.includes(id)),
      sites:(Object.keys(platforms) as Platform[]).filter(id=>Array.isArray(data?.sites)&&data.sites.includes(id))}
  }catch{/* Local storage may be unavailable. */}
  return memory
}
export function record(action:'open'|'mp4'|'mp3'|'other'|'sound'|'paw',site:Platform='web',total=0){
  const a=activity()
  const earned:Stamp[]=[]
  function unlock(id:Stamp){
    if(!a.earned.includes(id)){a.earned.push(id);earned.push(id)}
  }
  if(action==='sound'||action==='paw'){
    if(a.earned.includes(action))return earned
    unlock(action)
  }
  else{
    const date=dayKey()
    let today=a.days.find(day=>day.date===date)
    if(!today){
      today={date,opened:{},mp4:0,mp3:0,other:0}
      a.days.push(today)
    }
    if(action==='open'){
      today.opened[site]=(today.opened[site]||0)+1
      if(!a.earned.includes('multi')&&!a.sites.includes(site))a.sites.push(site)
      unlock('first')
      if(a.sites.length>=3){unlock('multi');a.sites=[]}
      if(total>=9)unlock('nine')
    }else{
      today[action]++
      unlock('save')
    }
  }
  try{localStorage.setItem(key,JSON.stringify(a))}catch{storageAvailable=false}
  return earned
}
