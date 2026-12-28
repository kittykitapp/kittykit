import {setScreen} from '../ui/search'
import {adFreeEdition,videoEdition} from '../build'
import {canExportMP3,winningMP3} from '../sources/video-sources'
import {hasAudioTrack} from '../sources/verified'
import {inspect,type Listing} from './inspect'
import {fileType, kindOf,sizeLabel} from './files'
import {clearInfo, refreshInfo, setInfo, sourceInfo} from './info'
import {details, documentPreview} from '../documents/documents'
import {prepareShare,clearShare,sharePastedVideo} from '../sharing/share-file'
import {offerZip,zipCopy} from './file-zip'
import {compressMedia} from '../media/compress-media'
import {Menu} from '../ui/menu'
import {videoPlayer,clock} from '../media/player'
import {encode, imageCopy} from './prepare'
import type {Output} from '../media/media'
import type {Variants} from '../sources/device'
import {record} from '../analytics/activity'
import {earned, elapsed, failureReason, finish, formatFields, mediaContext, pageView, track} from '../analytics/analytics'
import {publicPost,type Post} from '../sources/links'
import {inBrowser,sites} from '../sources/routes'
import {countLink} from '../analytics/counter'
import {recordLocal} from '../analytics/leaderboard'
import {presentPair, clearPair} from '../media/pair'
import {postPreview} from '../sources/post-preview'
import {limit} from '../sources/source'
import {currentPage} from '../ui/pages'
import {diskThreshold,keepFor,discard} from './scratch'
import {handlesLink,showCheckedLink} from '../sources/providers'

const panel = document.getElementById('local')!
const entry = document.getElementById('entry')!
const route = '#/download'
const media = document.getElementById('media')!
const format = new Menu('format')
const download = document.querySelector<HTMLAnchorElement>('#download')!
const downloadLabel = download.querySelector('span')!
let startedTimer = 0
let openedLocally = false
function clearStarted() {
  clearTimeout(startedTimer)
  download.classList.remove('started')
  downloadLabel.textContent = document.getElementById('downloadZip')!.hidden ? 'Download' : 'Original'
}
const status = document.getElementById('converting')!
function trialCredit(text:string){
  const credit = document.createElement('p')
  credit.id='sourceCredit'
  credit.textContent=text
  status.before(credit)
}
const making = document.getElementById('making')!
const picker = document.querySelector<HTMLInputElement>('#picker')!
const urls: string[] = []
let job = new AbortController()
let viewing = new AbortController()
let exportURL = ''

function stopExport() {
  if (!making.hidden) track('export_cancel',{action_result:panel.hidden?'closed':'superseded'})
  clearStarted()
  clearShare()
  making.hidden = true
  clearInfo()
  job.abort()
  job = new AbortController()
  download.removeAttribute('href')
  download.removeAttribute('download')
  download.setAttribute('aria-disabled', 'true')
  status.textContent = ''
  if (exportURL) URL.revokeObjectURL(exportURL)
  exportURL = ''
}
function reset(next?:File) {
  openedLocally=false
  sourceInfo('')
  document.getElementById('sourceCredit')?.remove()
  if(import.meta.env.MODE==='trial')trialCredit('')
  clearOffer()
  const previous=viewing
  viewing = new AbortController()
  if(next)keepFor(next,viewing.signal)
  previous.abort()
  stopExport()
  const player=media.querySelector<HTMLMediaElement>('video,audio')
  if(player){
    player.pause()
    player.removeAttribute('src')
    player.load()
  }
  media.replaceChildren()
  format.clear()
  for (const url of urls.splice(0)) URL.revokeObjectURL(url)
  if(picker)picker.value = ''
}
function local(blob: Blob) {
  const url = URL.createObjectURL(blob)
  urls.push(url)
  return url
}
function ready(href: string, fileName: string, blob: Blob) {
  making.hidden = true
  setInfo(href,fileName,blob)
  download.removeAttribute('aria-disabled')
  download.download = fileName
  download.href = href
  prepareShare(blob,download)
  status.textContent = ''
}
// Only the view name enters history. The private file and source URL stay out of it.
export function showEntry() {
  if (panel.hidden) return
  if (media.querySelector('.shared:not(.unavailable)')) track('open_cancel')
  finish()
  panel.hidden = true
  entry.hidden = false
  if(!openedLocally)entry.querySelector('input')!.value=''
  pageView()
  document.title = 'KittyKit'
  if(videoEdition)setScreen(location.pathname.endsWith('/send')?'send':'home')
  reset()
  entry.querySelector('form')!.focus({preventScroll:true})
  window.scrollTo(0, 0)
}
function syncView() {
  if(videoEdition && currentPage())return
  if (location.hash !== route) showEntry()
  // A refresh or a forward navigation can't recover a released file.
  else if (panel.hidden) history.replaceState(null, '', location.pathname)
}
syncView()
window.addEventListener('popstate', syncView)
window.addEventListener('pageshow', syncView)
document.getElementById('done')!.onclick = () => {
  // Don't bring up a phone keyboard after someone opened a local file.
  const focusPicker=openedLocally
  showEntry()
  const input = entry.querySelector('input')!
  input.value = ''
  const target=focusPicker?document.getElementById('file')!:input
  target.focus({preventScroll:true})
  history.back()
}
download.onclick = () => {
  if (!download.hasAttribute('href')) return
  track('save_tap',formatFields(['compress','extract','page-png','text','split'].includes(format.value)?download.download.split('.').pop() || 'original':format.value))
  if(videoEdition){
    const ext=download.download.split('.').pop()?.toLowerCase()
    earned(record(ext==='mp3'||ext==='mp4'?ext:'other'))
  }
  clearTimeout(startedTimer)
  download.classList.add('started')
  downloadLabel.textContent = 'Started'
  startedTimer = window.setTimeout(clearStarted,2000)
}
window.addEventListener('pagehide', showEntry)

function openPanel() {
  if (videoEdition && currentPage())return
  if (location.hash !== route) history.pushState(null, '', route)
  entry.hidden = true
  panel.hidden = false
  pageView()
  document.title = 'Download · KittyKit'
  if(videoEdition)setScreen('download')
  panel.focus({preventScroll:true})
  window.scrollTo(0, 0)
}

const offer=document.getElementById('offer')!
const edition=new Menu('edition')
const openAsset=document.querySelector<HTMLButtonElement>('#openAsset')!
const saveAsset=document.querySelector<HTMLButtonElement>('#saveAsset')!
const offerStatus=document.getElementById('offerStatus')!

function clearOffer(){
  clearPair()
  offer.hidden=true
  edition.clear()
  offer.classList.remove('source-offer')
  saveAsset.disabled=false
  saveAsset.textContent='Download'
  openAsset.onclick=saveAsset.onclick=null
  offerStatus.textContent=''
  for(const id of ['assetTitle','publisher','assetDetails'])document.getElementById(id)!.textContent=''
}

function handoffOffer(link:string,signal:AbortSignal,record:()=>void){
  const demo=import.meta.env.VITE_HANDOFF_MODE==='demo'
  const host=new URL(import.meta.env.VITE_HANDOFF_FRAME).host
  const action=demo?'Preview Clip':'Connect'
  openPanel()
  offer.classList.add('source-offer')
  document.getElementById('publisher')!.textContent=demo?'KittyKit demo':host
  document.getElementById('assetTitle')!.textContent=demo?'Catch Kitty in motion':'Share this link with '+host+'?'
  document.getElementById('assetDetails')!.textContent=demo?
    'A second KittyKit site will send a short, silent video straight to this tab.':
    'Kitty will check the connection first. Only compatible sites receive your public YouTube link.'
  document.getElementById('edition')!.hidden=openAsset.hidden=true
  saveAsset.hidden=false
  saveAsset.textContent=action
  offer.hidden=false
  saveAsset.onclick=async()=>{
    if(signal.aborted||saveAsset.disabled)return
    saveAsset.disabled=true
    saveAsset.textContent='Connecting…'
    offerStatus.textContent=''
    try{
      const {receive,provider}=await import('../../trial/bridge/client')
      const file=await receive(link,signal,text=>{saveAsset.textContent=text})
      signal.throwIfAborted()
      showFile(file)
      document.getElementById('sourceCredit')!.textContent=demo?'KittyKit demo · Received from a second site':'Received from '+provider
      if(!demo)record()
    }catch(error){
      if(signal.aborted)return
      saveAsset.disabled=false
      saveAsset.textContent='Try Again'
      offerStatus.textContent=error instanceof Error && !(error instanceof DOMException) && !(error instanceof TypeError)
        ?error.message:'I couldn’t open that video. Try again.'
    }
  }
}

// A native download streams to the browser's download manager. This hidden
// target lets a refused transfer report its error without replacing the app.
function saveOriginal(key:string,signal:AbortSignal){
  const frame=document.createElement('iframe')
  frame.hidden=true
  frame.title='Download'
  frame.referrerPolicy='no-referrer'
  frame.onload=()=>{
    if(!frame.contentDocument?.body?.textContent)return
    if(!signal.aborted){
      offerStatus.textContent=frame.contentDocument.body.textContent.includes('expired')
        ?'That choice expired. Paste the link again.'
        :'The source couldn’t send this file. Try another format.'
    }
    frame.remove()
  }
  frame.src='/api/save/'+key
  document.body.append(frame)
  setTimeout(()=>frame.remove(),120000)
  offerStatus.textContent='Check your browser’s downloads for progress.'
}

function present(listing:Listing,signal:AbortSignal,load:(save:boolean)=>void,record:()=>void){
  media.replaceChildren()
  const {choices,publisher,title,duration,play,external}=listing
  document.getElementById('publisher')!.textContent=publisher
  document.getElementById('assetTitle')!.textContent=title
  const current=()=>choices.find(c=>c.key===edition.value)
  const update=()=>{
    const item=current()
    document.getElementById('assetDetails')!.textContent=[
      listing.author,duration?clock(duration):'',choices.length===1?item?.label:'',
      item?.size?(item.estimated?'≈ ':'')+sizeLabel(item.size):'',
    ].filter(Boolean).join('  ·  ')
    offerStatus.textContent=''
  }
  for(const item of choices)edition.add(item.key,item.label)
  document.getElementById('edition')!.hidden=choices.length<2
  edition.onChange=()=>{update();track('format_select',{output_format:current()?.label.startsWith('M4A')?'m4a':'mp4'})}
  update()
  openAsset.hidden=!!listing.pair
  openAsset.textContent=play||'Preview'
  openAsset.onclick=()=>{
    track('preview_tap')
    if(external){
      window.open(external,'_blank','noopener,noreferrer')
      return
    }
    load(false)
  }
  saveAsset.hidden=!listing.downloadable
  saveAsset.onclick=()=>{
    const item=current()
    if(item && item.key!=='original'){
      track('save_tap',{output_format:item.label.startsWith('M4A')?'m4a':'mp4'})
      saveOriginal(item.key,signal)
    }else if(external){
      const link=document.createElement('a')
      link.download=title
      link.href=external
      link.target='_blank'
      link.rel='noopener noreferrer'
      link.click()
      track('save_tap',{output_format:'original'})
      record()
    }else load(true)
  }
  if(listing.note)offerStatus.textContent=listing.note
  if(listing.source && listing.pair){
    const source=listing.source
    postPreview(media,source,listing.pair,signal,()=>{
      if(!listing.pair || signal.aborted)return
      clearOffer()
      present({...listing,pair:undefined,external:source.url,play:'Open on '+publisher,
        note:'Your browser couldn’t open these tracks. No file was saved.'},signal,load,record)
    })
  }
  if(listing.pair)presentPair(listing.pair,title,signal,edition,file=>{
    showFile(file)
    if(file.size>limit)document.getElementById('format')!.hidden=true
    record()
  })
  offer.hidden=false
  track('metadata_ready')
  if(listing.post && choices.length)record()
}

function sourceOffer(post:Post,find:()=>void){
  const names=inBrowser(post).map(site=>sites[site].label)
  offer.classList.add('source-offer')
  document.getElementById('publisher')!.textContent=post.platform+' · '+post.id
  document.getElementById('assetTitle')!.textContent='Preview this post?'
  document.getElementById('assetDetails')!.textContent='KittyKit will share the public post link with '+(names.length===1?'Cloudflare and ':'')+names.join(' and ')+
    (names.length>1?', one at a time.':'.')+' Only continue if you have permission to save it.'
  document.getElementById('edition')!.hidden=openAsset.hidden=true
  saveAsset.hidden=false
  saveAsset.textContent='Find & Preview'
  saveAsset.onclick=find
  offer.hidden=false
}

// Only metadata is requested until the person chooses an action.
export async function openLink(link:string,chase?:()=>void|(()=>void),pasted=false,requested='original'){
  const url=new URL(link)
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) {
    throw Error('Share a public link without login details.')
  }
  // Shares and keyboard submissions both put only the selected URL here.
  // Keep it in memory for editing, never in page history or local storage.
  entry.querySelector('input')!.value=link
  const post=publicPost(link)
  if (adFreeEdition || (!post && handlesLink(url))) {
    reset()
    openPanel()
    const result=await showCheckedLink(url,media,job.signal)
    if(result && requested!=='original' && !format.request(requested)){
      status.textContent='That format isn’t available for this file. Choose an option below.'
    }
    if(pasted && result)sharePastedVideo(result)
    return
  }
  const publisher=post?.platform || url.hostname.replace(/^www\./,'')
  reset()
  const {signal}=job
  const card=document.createElement('div')
  card.className='shared'
  const title=document.createElement('strong')
  const message=document.createElement('span')
  message.setAttribute('role','status')
  const timer=document.createElement('small')
  timer.setAttribute('aria-hidden','true')
  card.append(title,message,timer)
  function pending(label:string,text:string){
    title.textContent=label
    message.textContent=text
    timer.textContent=''
    media.replaceChildren(card)
    const started=performance.now()
    const ticker=window.setInterval(()=>{
      const seconds=Math.floor((performance.now()-started)/1000)
      if(seconds>=3)timer.textContent=clock(seconds)+' elapsed'
    },1000)
    function stop(){
      clearInterval(ticker)
      signal.removeEventListener('abort',stop)
      timer.textContent=''
    }
    signal.addEventListener('abort',stop,{once:true})
    return stop
  }
  function fail(error:unknown){
    if(signal.aborted)return
    if(error instanceof DOMException && error.name==='AbortError')return history.back()
    card.classList.add('unavailable')
    title.textContent='Couldn’t open '+publisher
    message.textContent=error instanceof Error && !(error instanceof TypeError)
      ?error.message:'I couldn’t reach the source. Check the link and try again.'
    track('open_error',{reason:failureReason(message.textContent)})
  }
  let recorded=false
  function record(){
    if(recorded)return
    recorded=true
    countLink()
    track('link_ready')
  }
  async function load(save:boolean){
    if(signal.aborted || offer.hidden)return
    clearOffer()
    const stop=pending(save?'Preparing your download…':'Opening '+publisher+'…','Looking for your file…')
    try{
      const result=await window.openKittyAsset(url.href,signal,text=>{
        if(!signal.aborted)message.textContent=text
      })
      signal.throwIfAborted()
      showFile(result.file,result.preview,result.variants)
      record()
      if(save)download.click()
      else void media.querySelector<HTMLMediaElement>('video,audio')?.play().catch(()=>{})
    }catch(error){fail(error)}
    finally{stop()}
  }
  if(import.meta.env.MODE==='trial' && import.meta.env.VITE_HANDOFF_MODE){
    const demo=import.meta.env.VITE_HANDOFF_MODE==='demo'
    if(demo && url.href===new URL('/watch/kitty',import.meta.env.VITE_HANDOFF_FRAME).href){
      return handoffOffer(url.href,signal,record)
    }
    if(!demo && post?.platform==='YouTube')return handoffOffer(post.url,signal,record)
  }
  if(import.meta.env.MODE==='trial' && import.meta.env.VITE_SOURCE_ROUTER==='enabled' && post && inBrowser(post).length){
    openPanel()
    sourceOffer(post,async()=>{
      if(signal.aborted||offer.hidden)return
      clearOffer()
      const stop=pending('Finding your file…','Checking sources…')
      signal.addEventListener('abort',stop,{once:true})
      const deadline=AbortSignal.timeout(150000)
      try{
        const {routePost}=await import('../sources/source-router')
        const result=await routePost(post,AbortSignal.any([signal,deadline]),text=>{
          if(!signal.aborted)message.textContent=text
        })
        signal.throwIfAborted()
        showFile(result.file)
        document.getElementById('sourceCredit')!.textContent=post.platform+' · Found via '+result.source
        record()
      }catch(error){
        fail(deadline.aborted?Error('This is taking too long. Try again later.'):error)
      }finally{stop()}
    })
    return
  }
  const stop=pending('Checking '+publisher+'…','Looking up file details…')
  openPanel()
  let finishChase:void|(()=>void)
  const delay=window.setTimeout(()=>{finishChase=chase?.()},300)
  const end=()=>{
    clearTimeout(delay)
    finishChase?.()
    stop()
  }
  signal.addEventListener('abort',end,{once:true})
  const timeout=AbortSignal.timeout(30000)
  try{
    const listing=await inspect(link,AbortSignal.any([signal,timeout]))
    signal.throwIfAborted()
    present(listing,signal,load,record)
  }catch(error){fail(timeout.aborted?Error('The source took too long to respond. Try again.'):error)}
  finally{signal.removeEventListener('abort',end);end()}
}

export function openLocalFile(file: File) {
  showFile(file,undefined,undefined,true)
  if(videoEdition){
    recordLocal(file)
    sourceInfo('This device')
  }
}

export function showFile(file: File, preview?: Output, variants?: Variants, fromDevice=false) {
  reset(file)
  openedLocally=videoEdition && fromDevice
  mediaContext(file,fromDevice || !!variants)
  const original = local(file)
  const source = preview ? local(preview.blob) : original
  const type = preview?.blob.type ?? fileType(file.name,file.type)
  ready(original, file.name, file)
  const hasFormats = !!preview || ['image','video','audio'].includes(kindOf(file))
  document.getElementById('format')!.hidden = !hasFormats || (import.meta.env.MODE === 'design-kit' && kindOf(file) !== 'image')
  if (hasFormats) {
    showMedia(file, source, type, original, preview, variants)
  } else {
    const {signal} = viewing
    const loading = document.createElement('span')
    loading.textContent = 'Opening preview…'
    media.replaceChildren(loading)
    documentPreview(media,file,signal).catch(()=>{
      if(!signal.aborted)details(media,file)
    }).then(()=>{
      if(signal.aborted)return
      refreshInfo()
      const reading=media.querySelector<HTMLElement>('.reading')
      if(videoEdition && reading && kindOf(file)!=='zip')documentTools(file,original,reading)
      else offerZip(file,signal)
    })
  }
  openPanel()
  track('preview_open')
  return viewing.signal
}

function documentTools(file:File,original:string,reading:HTMLElement){
  const control=document.querySelector<HTMLButtonElement>('#format')!
  control.disabled=control.hidden=false
  const pdf=kindOf(file)==='pdf'
  format.add('original','Original')
  if(pdf)format.add('compress','Compress')
  if(pdf){
    if(Number(reading.dataset.count)>1){
      format.add('extract','Extract Pages')
      format.add('split','Split to ZIP')
    }
    format.add('page-png','Page as PNG')
    format.repeatable.add('extract')
    format.repeatable.add('page-png')
  }else if(typeof window.print==='function')format.add('print','Print / Save PDF')
  if(pdf || reading.querySelector('.prose,.sheet'))format.add('text',pdf?'Export Text':'Preview Text')
  format.add('zip','Create ZIP')
  const restore=()=>{
    format.select('original')
    ready(original,file.name,file)
  }
  reading.addEventListener('readerpage',()=>{
    if(format.value==='page-png'){stopExport();restore()}
  },{signal:viewing.signal})
  format.onChange=async key=>{
    stopExport()
    const {signal}=job
    if(key==='original')return restore()
    const started=performance.now()
    const target=key==='text'?'txt':key==='page-png'?'png':key==='print'?'print':(key==='split'||key==='zip')?'zip':key==='compress'?'compress':'pdf'
    const selected=formatFields(target)
    track('format_select',selected)
    try{
      const tools=await import('../documents/document-export')
      signal.throwIfAborted()
      if(key==='print'){
        restore()
        return tools.printPreview(reading)
      }
      const pages=key==='extract'?await tools.choosePages(reading,signal):undefined
      signal.throwIfAborted()
      if(key==='extract' && !pages)return restore()
      const label=key==='split'?'Splitting pages':key==='extract'?'Extracting pages':key==='compress'?'Compressing':'Preparing '+target.toUpperCase()
      const report=(percent=-1)=>{
        if(!signal.aborted)showProgress(label,percent)
      }
      report()
      const out=await tools.documentExport(file,reading,key,signal,report,pages)
      signal.throwIfAborted()
      selected.output_format=out.name.split('.').pop()
      if(key==='compress' && out.blob.size>=file.size){
        discard(out.blob)
        restore()
        status.textContent='The original is already smaller. It’s ready to save.'
        track('export_ready',{...selected,speed_band:elapsed(started),action_result:'superseded'})
        return
      }
      exportURL=URL.createObjectURL(out.blob)
      ready(exportURL,out.name,out.blob)
      if(key==='zip')status.textContent='ZIP · '+sizeLabel(out.blob.size)
      else if(key==='compress')status.textContent=savings(file,out.blob,selected.output_format!)
      else if(key==='page-png')status.textContent='Page '+reading.dataset.page+' · PNG'
      else if(key==='split')status.textContent=reading.dataset.count+' PDFs · ZIP'
      else if(pages)status.textContent=pages.length+(pages.length===1?' page':' pages')+' · PDF'
      track('export_ready',{...selected,speed_band:elapsed(started)})
    }catch(error){
      if(signal.aborted)return
      restore()
      status.textContent=error instanceof Error && /^(No selectable text|No readable text|Wait for the page|Too much text|This PDF)/.test(error.message)
        ?error.message:'Couldn’t export this document. The original is ready to download.'
      track('export_error',{...selected,speed_band:elapsed(started),reason:failureReason(status.textContent)})
    }
  }
}

function showProgress(label:string,percent:number){
  making.hidden=false
  making.classList.toggle('measuring',percent<0)
  making.style.setProperty('--progress',Math.max(0,percent)+'%')
  making.querySelector('span')!.textContent=label+(percent<0?'…':'')
  making.querySelector('strong')!.textContent=percent<0?'':percent+'%'
}

function savings(file:File,blob:Blob,type:string){
  const saved=(1-blob.size/file.size)*100
  return type.toUpperCase()+' · '+sizeLabel(file.size)+' → '+sizeLabel(blob.size)+' · '+(saved<1?'<1':Math.min(99.9,Math.round(saved*10)/10))+'% smaller'
}

function showMedia(file: File, source: string, type: string, original: string, preview?: Output, variants?: Variants) {
  const player = document.createElement(type.startsWith('image/') ? 'img' : type.startsWith('audio/') ? 'audio' : 'video')
  const mp4=videoEdition && file.type==='video/mp4'
  const originalKey=mp4?'mp4':'original'
  const control=document.querySelector<HTMLButtonElement>('#format')!
  control.disabled=false
  format.add(originalKey,mp4?'MP4':variants?.current ? 'MP4 · '+variants.current+'p' : 'Original')
  if (player instanceof HTMLImageElement) {
    player.alt = file.name
    for (const kind of ['png','jpeg','webp']) {
      if (file.type !== 'image/' + kind) format.add(kind, kind.toUpperCase())
    }
  } else {
    player.controls = true
    if (!videoEdition && player instanceof HTMLAudioElement) {
      for(const [event,name] of [['play','player_play'],['pause','player_pause'],['ended','player_finish'],['seeked','player_seek']]) {
        player.addEventListener(event,()=>track(name),{signal:viewing.signal})
      }
    }
    if (player instanceof HTMLVideoElement) {
      player.playsInline = true
      if (!variants && !mp4) format.add('mp4', 'MP4')
      for (const q of variants?.choices ?? []) format.add(String(q),'MP4 · '+q+'p')
      player.onloadedmetadata = () => {
        if (!media.contains(player) || (videoEdition && player.src!==source)) return
        const height = preview?.resolution || Math.min(player.videoWidth, player.videoHeight)
        if(videoEdition)return
        for (const res of [1080,720,480,360,240,144]) {
          if (res >= height) continue
          format.add(String(res), 'MP4 · ' + res + 'p')
        }
      }
    }
    if ((!videoEdition || file.type!=='audio/mpeg') && preview?.hasAudio !== false && variants?.hasAudio !== false && (!videoEdition || canExportMP3(file))) format.add('mp3', 'MP3')
    if (preview) {
      format.select(preview.format)
      ready(source, preview.name, preview.blob)
    }
  }
  if(videoEdition){
    format.add('compress','Compress')
    format.add('zip','Create ZIP')
  }
  format.onChange = async key => {
    stopExport()
    const started=performance.now()
    const compressing=key==='compress'
    const selected=formatFields(key)
    track('format_select',selected)
    const {signal} = job
    if (key === originalKey) return ready(original, file.name, file)
    if (preview && key === preview.format) return ready(source, preview.name, preview.blob)
    const report = (_stage: string, percent = -1) => {
      if (signal.aborted) return
      showProgress(compressing?'Compressing':'Creating '+(Number(key) ? key+'p MP4' : key.toUpperCase()),percent)
    }
    report('Preparing')
    try {
      if(videoEdition && key==='mp3' && !hasAudioTrack(file)){
        making.querySelector('span')!.textContent='Getting audio…'
        const mp3=await winningMP3(file,signal,viewing.signal)
        signal.throwIfAborted()
        if(!mp3)throw Error('The source couldn’t provide its separate audio. Your MP4 is still available.')
        exportURL=URL.createObjectURL(mp3)
        ready(exportURL,mp3.name,mp3)
        track('export_ready',{...selected,speed_band:elapsed(started),audio_mode:'separate'})
        earned(record('sound'))
        return
      }
      const out = key==='zip' ? await zipCopy(file,signal,p=>report('Creating ZIP',p))
        : compressing ? await compressMedia(file,player,signal,report)
        : player instanceof HTMLImageElement
        ? await imageCopy(player, file.name, key, signal)
        : variants?.choices.includes(Number(key))
        ? await variants.get(Number(key),signal,report)
        : await encode(file, key === 'mp3' ? 'mp3' : 'mp4', signal, report, Number(key) || undefined)
      signal.throwIfAborted()
      const output=out.name.split('.').pop()!.toLowerCase()
      if(compressing)selected.output_format=output
      if(compressing && out.blob.size>=file.size){
        discard(out.blob)
        format.select(originalKey)
        ready(original,file.name,file)
        status.textContent='The original is already smaller. It’s ready to save.'
        track('export_ready',{...selected,speed_band:elapsed(started),action_result:'superseded'})
        return
      }
      exportURL = URL.createObjectURL(out.blob)
      ready(exportURL, out.name, out.blob)
      if(key==='zip')status.textContent='ZIP · '+sizeLabel(out.blob.size)
      if(compressing){
        status.textContent=savings(file,out.blob,output)
      }
      if (player instanceof HTMLMediaElement && player.error && output!=='zip') {
        // Keep this preview usable when the next format selection releases its download URL.
        player.src = local(keepFor(out.blob,viewing.signal))
      }
      track('export_ready',{...selected,speed_band:elapsed(started)})
      if(videoEdition && key==='mp3')earned(record('sound'))
    } catch (error) {
      if (signal.aborted) return
      format.select(originalKey)
      ready(original, file.name, file)
      status.textContent = error instanceof Error ? error.message : 'Choose another format.'
      track('export_error',{...selected,speed_band:elapsed(started),reason:failureReason(status.textContent)})
    }
  }
  player.onerror = () => {
    if (!media.contains(player)) return
    track('player_error')
    if (player instanceof HTMLImageElement) {
      control.hidden=true
      format.clear()
      details(media,file)
      offerZip(file,viewing.signal)
    } else {
      status.textContent = 'This browser can’t preview the original. Choose another format.'
      if(import.meta.env.MODE==='videos' && player instanceof HTMLVideoElement){
        void import('./compress').then(m=>m.av1ShortEdge(file)).then(edge=>{
          if(!edge || !media.contains(player) || !player.error)return
          status.textContent='This browser can’t play AV1. Choose Compress to try a playable copy.'
        }).catch(()=>{})
      }
    }
  }
  player.addEventListener(player instanceof HTMLImageElement ? 'load' : 'loadedmetadata',refreshInfo)
  const surface = player instanceof HTMLVideoElement || (videoEdition && player instanceof HTMLAudioElement)
    ? videoPlayer(player,panel.parentElement!,viewing.signal,!videoEdition || hasAudioTrack(file),openedLocally?file:undefined)
    : player
  media.replaceChildren(surface)
  if(import.meta.env.MODE==='videos' && player instanceof HTMLMediaElement){
    const {signal}=viewing
    void import('../media/captions').then(({captionButton})=>captionButton(file,player,signal))
      .catch(()=>{if(!signal.aborted)track('captions_error')})
  }
  if(player instanceof HTMLMediaElement && file.size>=diskThreshold)player.preload='metadata'
  player.src = source
}
