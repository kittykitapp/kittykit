import {kittyKitHost} from './hosts'
import {analyticsChoice} from './analytics-choice'
import {intervals} from './periods'
import {kindOf} from '../files/files'
import {formats,inputFormat} from '../files/input-format'
import {activityKey,entries,increment,leaderboardURL} from './link-write'
import {videoEdition,singleFile} from '../build'
import {socialPost} from '../sources/social'
import {driveFile,dropboxFile} from '../sources/drive'
import {platforms,stamps,type Stamp,type Platform} from './activity'
import routes from '../sources/active-routes'
import {lookupFor} from '../sources/discovery'
import {adobeViewer,redditHost,stockPage} from '../sources/shared-sites'

// The only analytics boundary. No arbitrary strings, URLs, DOM text or errors.
const id = import.meta.env.VITE_GA4_ID ?? import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? (videoEdition && !singleFile && kittyKitHost ? 'G-XYGBX42BLY' : '')
const resolvers=[...new Set(routes.flatMap(r=>r.sources)), 'publisher','storage']
function trafficSource(){
  // Classify the referring site in memory. Never forward raw referrers or campaign values.
  const page=new URL(location.href)
  if(page.searchParams.has('share'))return 'share_target'
  if(page.hash.startsWith('#fetch='))return 'prefix'
  if(page.hash.startsWith('#share64=') && page.hash.includes('&format='))return 'mcp'
  if(/^#(url|text|title|share64)=/.test(page.hash))return 'shortcut'
  if(page.pathname==='/setup' && page.hash==='#qr')return 'phone_qr'
  const sources:Record<string,string>={
    'google.com':'google','bing.com':'bing','duckduckgo.com':'duckduckgo','youtube.com':'youtube',
    'instagram.com':'instagram','tiktok.com':'tiktok','reddit.com':'reddit','facebook.com':'facebook',
    'twitter.com':'x','x.com':'x','t.co':'x','linkedin.com':'linkedin','producthunt.com':'producthunt',
    'github.com':'github','chatgpt.com':'chatgpt','whatsapp.com':'whatsapp','bsky.app':'bluesky',
  }
  const campaign=page.searchParams.get('utm_source')?.toLowerCase()
  if(campaign && [...Object.values(sources),'kittykit','newsletter'].includes(campaign))return campaign
  if(document.referrer){
    try{
      const host=new URL(document.referrer).hostname
      const site=Object.keys(sources).find(d=>host===d || host.endsWith('.'+d))
      if(site)return sources[site]
      if(host!==location.hostname)return 'referral'
    }catch{}
  }
  return matchMedia('(display-mode: standalone)').matches?'installed':'direct'
}
const acquisition=trafficSource()
const key = 'kittykit.analytics.v1'
const events = new Set([
  'page_view','app_online','app_offline','link_focus','link_paste','link_submit','link_ready','open_error',
  'file_tap','local_open','file_chosen','share_received','open_cancel','source_select','source_prompt','source_cancel',
  'metadata_ready','preview_tap','preview_open','preview_close','preview_unavailable','another_link','details_open','details_close',
  'captions_open','transcribe_start','captions_ready','captions_error',
  'format_open','format_select','export_ready','export_error','export_cancel','save_tap',
  'player_play','player_pause','player_finish','player_seek','player_mute','player_unmute','player_error',
  'player_fullscreen','player_exit_fullscreen','player_progress','reader_expand','reader_collapse',
  'reader_page','reader_zoom','reader_source','reader_preview','archive_search','share_tap','share_result','file_share_tap','file_share_result','auto_share_change','shortcut_tap','shortcut_prompt',
  'shortcut_result','shortcut_instructions','app_installed','setup_qr_view',
  'menu_open','menu_link','github_star_click','footer_open','dialog_close','cat_pet','cat_high_five','cat_chase','cat_sound_change','counter_view','counter_recorded',
  'shortcut_download','source_attempt','source_result','source_retry','transfer_result','backup_started','audio_retry',
  'directory_open','cover_preview','frame_preview','dashboard_open','dashboard_view','stamp_earned','sample_tap','counter_error','counter_tap','consent_granted','app_error',
  'source_handoff',
])
const allowed = {
  entry_method:entries,
  provider:[...Object.keys(platforms),'device'],
  resolver:resolvers,
  route_type:['primary','backup','direct'],
  stamp_id:Object.keys(stamps),
  input_format:formats,
  audio_mode:['embedded','separate','silent'],
  file_kind:['video','audio','image','pdf','zip','text','file'],
  file_size_band:['under_1mb','1_10mb','10_50mb','50_100mb','100_256mb','over_256mb'],
  share_mode:['auto','manual'],
  share_content:['gif','link'],
  auto_share:['on','off'],
  cat_sound:['on','off'],
  output_format:['original','zip','compress','pdf','print','mp4','m4a','mp3','png','jpeg','webp','srt','txt','vtt'],
  quality_band:['small','sd','hd','full_hd','ultra_hd'],
  orientation:['portrait','landscape','square'],
  action_result:['success','cancel','failed','denied','copied','manual','native','superseded','closed','offline'],
  section:['menu','about','help','setup','privacy','terms','shortcut','share','file_share','choices','notice','counter','domains','sources','files','analytics','stamps','links','views'],
  interval:Object.keys(intervals),
  reason:['empty','invalid','access','network','timeout','size','unsupported','rate_limit','other'],
  direction:['next','previous','jump','in','out'],
  count_band:['zero','one','few','many'],
  speed_band:['under_1s','1_5s','5_15s','15_60s','over_60s'],
  engine:['browser','on_device'],
}
type Fields = Partial<Record<keyof typeof allowed,string>> & {link_total?:number, progress_pct?:number}
type Payload = {event:string,params:Record<string,string|number>}
let frame:HTMLIFrameElement|undefined
export const analyticsEnabled=()=>!!frame
let ready=false
let queue:Payload[]=[]
let context:Fields={}
let started=0
let lastPage=''

export function countBand(n:number) {
  return n===0?'zero':n===1?'one':n<=10?'few':'many'
}
export function qualityBand(n:number) {
  return n<360?'small':n<720?'sd':n<1080?'hd':n<2160?'full_hd':'ultra_hd'
}
export function elapsed(since:number) {
  const ms=performance.now()-since
  return ms<1000?'under_1s':ms<5000?'1_5s':ms<15000?'5_15s':ms<60000?'15_60s':'over_60s'
}
export function providerFor(url:URL):Platform{
  const platform=socialPost(url)?.platform.toLowerCase()
  if(platform==='wikimedia commons')return 'commons'
  if(platform && Object.hasOwn(platforms,platform))return platform as Platform
  if(driveFile(url))return 'drive'
  if(dropboxFile(url))return 'dropbox'
  if(redditHost(url.hostname))return 'reddit'
  if(adobeViewer(url))return 'adobe'
  if(stockPage(url))return 'vecteezy'
  if(/^(?:www\.)?github\.com$|^raw\.githubusercontent\.com$/.test(url.hostname))return 'github'
  if(/^(?:(?:www|i|m)\.)?imgur\.com$/.test(url.hostname))return 'imgur'
  if(/^(?:(?:www|media\d*)\.)?giphy\.com$/.test(url.hostname))return 'giphy'
  return lookupFor(url)?.kind||'web'
}
export function earned(ids:Stamp[]){
  for(const stamp_id of ids)track('stamp_earned',{stamp_id})
}
export function entryChannel(){
  const method=context.entry_method || 'unknown'
  return context.provider==='device' && (method==='drop' || method==='clipboard')?'file_'+method:method
}
export function begin(entry_method:string,link?:string) {
  if(!frame)return
  let provider='device'
  if(link){
    try { provider=providerFor(new URL(link)) }
    catch { provider='web' }
  }
  context={entry_method,provider,engine:'browser'}
  started=performance.now()
}
// Carry the verified winner forward to exports and save taps. Never use a
// hostname or a file label here. track() checks resolver against the allowlist.
export function resolvedBy(resolver:string,route_type:string){
  if(frame)Object.assign(context,{resolver,route_type})
}
export function usingLocalFetcher(){
  if(frame)context.engine='on_device'
}
export function mediaContext(file:File,local=false) {
  if(!frame)return
  const mb=file.size/(1024*1024)
  context.file_kind=kindOf(file)
  context.input_format=inputFormat(file)
  context.engine=local?'on_device':'browser'
  context.file_size_band=mb<1?'under_1mb':mb<10?'1_10mb':mb<50?'10_50mb':mb<100?'50_100mb':mb<=256?'100_256mb':'over_256mb'
}
export function formatFields(value:string):Fields {
  if (/^\d+$/.test(value)) return {output_format:'mp4',quality_band:qualityBand(Number(value))}
  return {output_format:value || 'original'}
}
export function failureReason(message:string) {
  if(/no source|couldn’t find a playable|couldn’t confirm a public|didn’t let this browser/i.test(message))return 'access'
  if(/empty|paste a link first|no link/i.test(message))return 'empty'
  if(/too many|already running|rate.limit|HTTP 429/i.test(message))return 'rate_limit'
  if(/access|forbidden|restricted|refused|signed.out|older/i.test(message))return 'access'
  if(/limit|large|256 MiB/i.test(message))return 'size'
  if(/timeout|too long|timed out/i.test(message))return 'timeout'
  if(/offline|connection|network/i.test(message))return 'network'
  if(/support|format|track|preview|downloadable/i.test(message))return 'unsupported'
  if(/http|link|url/i.test(message))return 'invalid'
  return 'other'
}

export function track(name:string,fields:Fields={}) {
  if(!frame || !events.has(name))return
  const params:Payload['params']={
    screen_name:screenName(),
    display_mode:matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone?'installed':'browser',
    traffic_source:acquisition,
    network_state:navigator.onLine?'online':'offline',
  }
  const input = {...context,...fields}
  for(const field of Object.keys(allowed) as (keyof typeof allowed)[]){
    const value=input[field]
    if(value && allowed[field].includes(value))params[field]=value
  }
  if(name==='player_progress' && [25,50,75].includes(fields.progress_pct!))params.progress_pct=fields.progress_pct!
  if(!videoEdition && name.startsWith('counter_') && Number.isSafeInteger(fields.link_total) && fields.link_total!>=0)params.link_total=fields.link_total!
  if(started && ['link_ready','open_error','open_cancel','cover_preview','frame_preview'].includes(name))params.speed_band=elapsed(started)
  // Count actions independently of opens. Never retry an ambiguous write.
  if(videoEdition && !singleFile && kittyKitHost &&
    (name==='save_tap' || (name==='file_share_result' && params.action_result==='native'))){
    const format=fields.output_format && !['original','compress'].includes(fields.output_format)
      ?fields.output_format:context.input_format || 'other'
    const key=activityKey(name==='save_tap'?'downloads':'shares',entryChannel(),format)
    void fetch(leaderboardURL+'/'+key+'.json?print=silent',{
      method:'PUT',body:JSON.stringify(increment),credentials:'omit',cache:'no-store',
      referrerPolicy:'no-referrer',redirect:'error',keepalive:true,signal:AbortSignal.timeout(7000),
    }).then(response=>{if(!response.ok)throw Error()}).catch(()=>track('counter_error',{section:'analytics',reason:'network'}))
  }
  const packet={event:name,params}
  if(!ready){if(queue.length<64)queue.push(packet);return}
  frame?.contentWindow?.postMessage(packet,location.origin)
}

function screenName(){
  const page=document.body.dataset.page
  if(page==='privacy' || page==='terms' || page==='about' || page==='analytics' || page==='help' || page==='setup')return page
  return document.getElementById('local')!.hidden?'home':'download'
}

let countView:(()=>void)|undefined
export function pageView(){
  if(!frame)return
  const page=screenName()
  if(page===lastPage)return
  lastPage=page
  track('page_view')
  countView?.()
}
export function finish(){
  if(!videoEdition || context.file_kind)track('preview_close')
  context={}
  started=0
}

function watchUI(){
  const clicks:Record<string,string>={
    share:'share_tap',install:'shortcut_tap',file:'file_tap',done:'another_link',starGitHub:'github_star_click',
  }
  const footer:Record<string,string>={'#terms':'terms','#privacy':'privacy','#about':'about'}
  document.addEventListener('click',event=>{
    const el=(event.target as Element)?.closest('button,a')
    if(!el)return
    if(Object.hasOwn(clicks,el.id))track(clicks[el.id])
    if(el.hasAttribute('data-paste-link'))track('another_link')
    if(el.closest('#signedShortcut'))track('shortcut_download')
    if(el instanceof HTMLAnchorElement && el.closest('footer,#siteMenu')){
      const section=el.dataset.page || footer[el.hash]
      if(section)track(el.closest('footer')?'footer_open':'menu_link',{section})
    }
  },true)
  const sections:Record<string,string>={siteMenu:'menu',shortcut:'shortcut',fileShareHelp:'file_share',choices:'choices',privacy:'privacy'}
  document.querySelectorAll('dialog').forEach(el=>el.addEventListener('close',()=>track('dialog_close',{section:sections[el.id]||'notice'})))
  document.querySelector('form input')?.addEventListener('focus',()=>track('link_focus'))
  document.querySelector('form input')?.addEventListener('paste',e=>{if(!(e as ClipboardEvent).clipboardData?.files?.length)track('link_paste')})
  window.addEventListener('appinstalled',()=>track('app_installed'))
  window.addEventListener('online',()=>track('app_online'))
  window.addEventListener('offline',()=>track('app_offline'))
  window.addEventListener('error',()=>track('app_error'))
  window.addEventListener('unhandledrejection',()=>track('app_error'))
}

export function setupAnalytics(onView?:()=>void){
  if(singleFile || import.meta.env.MODE==='design-kit' || !id || !/^G-[A-Z0-9]{6,20}$/.test(id))return
  countView=onView
  const toggle=document.getElementById('consent')!
  document.getElementById('tracking')!.hidden=false
  function initialView(){
    pageView()
    const counter=document.getElementById('total')
    if(counter?.dataset.count!==undefined && !counter.hidden && !document.body.dataset.page)track('counter_view',{link_total:Number(counter.dataset.count)})
  }
  const enable=()=>{
    if(frame)return
    frame=document.createElement('iframe')
    frame.id='kittykit-analytics'
    frame.hidden=true
    frame.referrerPolicy='no-referrer'
    frame.title='Optional analytics'
    frame.src='./measure.html#'+id
    document.body.append(frame)
    toggle.setAttribute('aria-pressed','true')
    toggle.textContent='Turn off analytics'
    initialView()
  }
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||!frame||e.source!==frame.contentWindow||e.data!=='analytics-ready')return
    ready=true
    queue.splice(0).forEach(packet=>frame?.contentWindow?.postMessage(packet,location.origin))
  })
  function change(enabled:boolean,explicit:boolean){
    if(enabled){
      enable()
      if(explicit)track('consent_granted')
      return
    }
    const clearCookies=!!frame||explicit
    frame?.remove()
    frame=undefined
    ready=false
    queue=[]
    lastPage=''
    context={}
    started=0
    toggle.setAttribute('aria-pressed','false')
    toggle.textContent='Allow analytics'
    if(!clearCookies)return
    for(const name of ['_ga','_ga_'+id.slice(2)]){
      document.cookie=name+'=; Max-Age=0; Path=/'
      document.cookie=name+'=; Max-Age=0; Path=/; Domain='+location.hostname
    }
  }
  watchUI()
  if(videoEdition)return analyticsChoice(key,toggle,change)
  toggle.textContent='Allow analytics'
  try{if(localStorage.getItem(key)==='yes')enable()}catch{}
  toggle.onclick=()=>{
    const enabled=!frame
    try{localStorage.setItem(key,enabled?'yes':'no')}catch{}
    change(enabled,true)
  }
}
