import {kindOf} from './files'
import {publicPost} from './links'
import {lookupFor} from './discovery'

// The only analytics boundary. No arbitrary strings, URLs, DOM text or errors.
const id = import.meta.env.VITE_GA4_ID || import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
const key = 'kittykit.analytics.v1'
const events = new Set([
  'page_view','app_online','app_offline','link_focus','link_paste','link_submit','link_ready','open_error',
  'file_tap','file_chosen','share_received','open_cancel','source_select','source_prompt','source_cancel',
  'metadata_ready','preview_tap','preview_open','preview_close','preview_unavailable','another_link','details_open','details_close',
  'format_open','format_select','export_ready','export_error','export_cancel','save_tap',
  'player_play','player_pause','player_finish','player_seek','player_mute','player_unmute','player_error',
  'player_fullscreen','player_exit_fullscreen','player_progress','reader_expand','reader_collapse',
  'reader_page','reader_zoom','archive_search','share_tap','share_result','shortcut_tap','shortcut_prompt',
  'shortcut_result','shortcut_instructions','shortcut_setup','shortcut_copy','app_installed',
  'footer_open','dialog_close','cat_pet','cat_high_five','cat_chase','counter_view','counter_recorded',
  'counter_error','counter_tap','consent_granted','app_error',
])
const allowed = {
  entry_method:['manual','paste','picker','shared_file','shared_url','shared_text','shared_title','shortcut','query'],
  provider:['instagram','tiktok','youtube','mastodon','commons','web','device'],
  file_kind:['video','audio','image','pdf','zip','text','file'],
  file_size_band:['under_1mb','1_10mb','10_50mb','50_100mb','100_256mb','over_256mb'],
  output_format:['original','mp4','m4a','mp3','png','jpeg','webp'],
  quality_band:['small','sd','hd','full_hd','ultra_hd'],
  orientation:['portrait','landscape','square'],
  action_result:['success','cancel','failed','denied','copied','manual','native','superseded','closed','offline'],
  section:['about','privacy','terms','shortcut','share','choices','notice','counter'],
  reason:['empty','invalid','access','network','timeout','size','unsupported','rate_limit','other'],
  direction:['next','previous','jump','in','out'],
  count_band:['zero','one','few','many'],
  speed_band:['under_1s','1_5s','5_15s','15_60s','over_60s'],
  engine:['browser','on_device'],
}
type Fields = Partial<Record<keyof typeof allowed,string>> & {link_total?:number, progress_pct?:number}
type Payload = {event:string,params:Record<string,string|number>}
let frame:HTMLIFrameElement|undefined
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
export function begin(entry_method:string,link?:string) {
  if(!frame)return
  let provider='device'
  if(link){
    try { provider=publicPost(link)?.platform.toLowerCase() || lookupFor(new URL(link))?.kind || 'web' }
    catch { provider='web' }
  }
  context={entry_method,provider,engine:'browser'}
  started=performance.now()
}
export function usingLocalFetcher(){
  if(frame)context.engine='on_device'
}
export function mediaContext(file:File,local=false) {
  if(!frame)return
  const mb=file.size/(1024*1024)
  context.file_kind=kindOf(file)
  context.engine=local?'on_device':'browser'
  context.file_size_band=mb<1?'under_1mb':mb<10?'1_10mb':mb<50?'10_50mb':mb<100?'50_100mb':mb<=256?'100_256mb':'over_256mb'
}
export function formatFields(value:string):Fields {
  if (/^\d+$/.test(value)) return {output_format:'mp4',quality_band:qualityBand(Number(value))}
  return {output_format:value || 'original'}
}
export function failureReason(message:string) {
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
    screen_name:document.getElementById('local')?.hidden?'home':'download',
    display_mode:matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone?'installed':'browser',
    network_state:navigator.onLine?'online':'offline',
  }
  const input = {...context,...fields}
  for(const field of Object.keys(allowed) as (keyof typeof allowed)[]){
    const value=input[field]
    if(value && allowed[field].includes(value))params[field]=value
  }
  if(name==='player_progress' && [25,50,75].includes(fields.progress_pct!))params.progress_pct=fields.progress_pct!
  if(name.startsWith('counter_') && Number.isSafeInteger(fields.link_total) && fields.link_total!>=0)params.link_total=fields.link_total!
  if(started && ['link_ready','open_error','open_cancel'].includes(name))params.speed_band=elapsed(started)
  const packet={event:name,params}
  if(!ready){if(queue.length<64)queue.push(packet);return}
  frame.contentWindow?.postMessage(packet,location.origin)
}

export function pageView(){
  if(!frame)return
  const page=document.getElementById('local')!.hidden?'home':'download'
  if(page===lastPage)return
  lastPage=page
  track('page_view')
}
export function finish(){
  track('preview_close')
  context={}
  started=0
}

function watchUI(){
  const clicks:Record<string,string>={
    share:'share_tap',install:'shortcut_tap',file:'file_tap',done:'another_link',
    runner:'cat_high_five',copyPrefix:'shortcut_copy',
  }
  const footer:Record<string,string>={'#terms':'terms','#privacy':'privacy','#about':'about'}
  document.addEventListener('click',event=>{
    const el=(event.target as Element)?.closest('button,a')
    if(!el)return
    if(Object.hasOwn(clicks,el.id))track(clicks[el.id])
    if(el instanceof HTMLAnchorElement && el.closest('footer') && footer[el.hash])track('footer_open',{section:footer[el.hash]})
  },true)
  const sections:Record<string,string>={shortcut:'shortcut',shareBox:'share',choices:'choices',privacy:'privacy'}
  document.querySelectorAll('dialog').forEach(el=>el.addEventListener('close',()=>track('dialog_close',{section:sections[el.id]||'notice'})))
  document.querySelector('form input')?.addEventListener('focus',()=>track('link_focus'))
  document.querySelector('form input')?.addEventListener('paste',()=>track('link_paste'))
  document.getElementById('manualShortcut')?.addEventListener('toggle',e=>{
    if((e.target as HTMLDetailsElement).open)track('shortcut_setup')
  })
  window.addEventListener('appinstalled',()=>track('app_installed'))
  window.addEventListener('online',()=>track('app_online'))
  window.addEventListener('offline',()=>track('app_offline'))
  window.addEventListener('error',()=>track('app_error'))
}

export function setupAnalytics(){
  if(import.meta.env.MODE==='design-kit' || !id || !/^G-[A-Z0-9]{6,20}$/.test(id))return
  const toggle=document.getElementById('consent')!
  document.getElementById('tracking')!.hidden=false
  const enable=()=>{
    if(frame)return
    frame=document.createElement('iframe')
    frame.id='kittykit-analytics'
    frame.hidden=true
    frame.referrerPolicy='no-referrer'
    frame.title='Optional analytics'
    frame.src='./analytics.html#'+id
    document.body.append(frame)
    toggle.textContent='Turn off analytics'
    pageView()
    const counter=document.getElementById('total')
    if(counter && !counter.hidden)track('counter_view',{link_total:Number(counter.dataset.count)})
  }
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||!frame||e.source!==frame.contentWindow||e.data!=='analytics-ready')return
    ready=true
    queue.splice(0).forEach(packet=>frame?.contentWindow?.postMessage(packet,location.origin))
  })
  toggle.textContent='Allow analytics'
  try{if(localStorage.getItem(key)==='yes')enable()}catch{}
  toggle.onclick=()=>{
    if(frame){
      frame.remove()
      frame=undefined
      ready=false
      queue=[]
      lastPage=''
      context={}
      started=0
      toggle.textContent='Allow analytics'
      try{localStorage.removeItem(key)}catch{}
      for(const name of ['_ga','_ga_'+id.slice(2)]){
        document.cookie=name+'=; Max-Age=0; Path=/'
        document.cookie=name+'=; Max-Age=0; Path=/; Domain='+location.hostname
      }
    }else{
      try{localStorage.setItem(key,'yes')}catch{}
      enable()
      track('consent_granted')
    }
  }
  watchUI()
}
