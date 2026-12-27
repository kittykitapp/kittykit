// Only stamp progress is kept. No link history or visitor ID.
export const platforms = {
  youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',dailymotion:'Dailymotion',twitch:'Twitch',
  pinterest:'Pinterest',reddit:'Reddit',x:'X',peertube:'PeerTube',bluesky:'Bluesky',linkedin:'LinkedIn',facebook:'Facebook',
  mastodon:'Mastodon',commons:'Wikimedia Commons',dropbox:'Dropbox',drive:'Google Drive',web:'Other sites',
  imgur:'Imgur',github:'GitHub',giphy:'GIPHY',adobe:'Adobe',vecteezy:'Vecteezy',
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
type Activity={earned:Stamp[],sites:Platform[]}
const key='kittykit.activity.v1'
let memory:Activity={earned:[],sites:[]}
let storageAvailable=true
export function activity():Activity{
  if(!storageAvailable)return memory
  try{
    const data=JSON.parse(localStorage.getItem(key) || 'null')
    memory={
      earned:(Object.keys(stamps) as Stamp[]).filter(id=>Array.isArray(data?.earned)&&data.earned.includes(id)),
      sites:(Object.keys(platforms) as Platform[]).filter(id=>Array.isArray(data?.sites)&&data.sites.includes(id))}
    if(data?.days)localStorage.setItem(key,JSON.stringify(memory))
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
  else if(action==='open'){
    if(!a.earned.includes('multi')&&!a.sites.includes(site))a.sites.push(site)
    unlock('first')
    if(a.sites.length>=3){unlock('multi');a.sites=[]}
    if(total>=9)unlock('nine')
  }else unlock('save')
  try{localStorage.setItem(key,JSON.stringify(a))}catch{storageAvailable=false}
  return earned
}
