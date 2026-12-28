import {openInputFile} from '../files/input-file'
import {adFreeEdition,verificationBuild,videoEdition} from '../build'
import {providerFor,track,failureReason,resolvedBy,elapsed} from '../analytics/analytics'
import {setupDashboard} from '../analytics/dashboard'
import {setupDirectory} from './source-list'
import {countLink} from '../analytics/counter'
import {inputFormat} from '../files/input-format'
import {recordDomain} from '../analytics/leaderboard'
import {lookupFor,fromLookup,discover} from './discovery'
import {driveFile,dropboxFile,readDrive,checkedFile} from './drive'
import {fetchPost,reviewedPosts} from './ffx'
import {redditClip} from './reddit-video'
import {canExportMP3,directReddit,raceVideo,sourcesFor,type VideoReport} from './video-sources'
import {linkedInHost,socialPost,type SocialPost} from './social'
import {firstFrame} from '../media/first-frame'
import {sourceInfo} from '../files/info'
import {filename,kindOf,extension} from '../files/files'
import {asFile,diskThreshold} from '../files/scratch'
import {request,read,fileLimit,tooLarge,HttpError,UnreadableLink,type Source,type Report} from './source'
import {verifyFile,fetchVerified,verifyResponse,hasAudioTrack} from './verified'
import {choose} from '../ui/choices'
import {encode} from '../files/prepare'
import {assemble} from '../files/stream'
import {adobeViewer,githubContents,linkedAsset,redditHost,redditMedia,stockPage} from './shared-sites'
import blocked from './blocked-tools.json'
import styles from './providers.css?inline'

const el=(id:string)=>document.getElementById(id)!
const excluded=['instagram.com','instagr.am','youtube.com','youtube-nocookie.com','youtu.be','tiktok.com',
  'vidyoutube.com','youtubeprint.com','drive.google.com','docs.google.com','drive.usercontent.google.com',
  ...blocked]
function publicHost(url:URL){
  const host=url.hostname
  return url.protocol==='https:' && !url.username && !url.password && !url.port &&
    /^[\w.-]+\.[a-z][a-z0-9-]+$/i.test(host) && !/\.(local|localhost|internal|lan|home|arpa|onion|test|invalid)$/.test(host) &&
    !excluded.some(item=>host===item || host.endsWith('.'+item))
}
function directFile(url:URL){
  return publicHost(url) && /\.(?:mp4|webm|mov|mp3|m4a|wav|ogg|flac|aac|gif|bmp|avif|png|jpe?g|webp|pdf|zip)$/i.test(url.pathname)
}

export function setupProviders(){
  const css=document.createElement('style')
  css.textContent=styles
  document.head.append(css)
  if(!adFreeEdition)return
  document.body.classList.add('providerMode')
  if(!videoEdition)el('total').hidden=true
  if(videoEdition)setupDashboard()
  else setupDirectory()
  const input=el('entry').querySelector('input')!
  input.placeholder=videoEdition?'Paste any link':'Paste a post or file link'
  if(videoEdition){
    document.body.classList.add('videoMode')
    input.setAttribute('aria-label','Post or file link')
  }else{
    const disclosure=document.createElement('div')
    disclosure.className='handoff'
    disclosure.innerHTML=`Reddit, LinkedIn and Bluesky photo links go to FFX.
      <label><input type="checkbox" id="saveDirect"> Auto-save direct file links in this tab</label>`
    el('entry').append(disclosure)
  }
  const note=document.querySelector('.privacy-note')
  if(videoEdition)note?.remove()
  else if(note)note.lastChild!.textContent='How links are handled'
  if(!videoEdition)el('privacy').querySelector('p')!.textContent='FFX receives the public social post address to find media. The services and file host can see your IP address. Local files and conversions stay on your device. Drive links stay on this device. Auto-save only applies to direct files and resets on reload.'
}

function canRetryRead(error:unknown){
  return error instanceof UnreadableLink || (error instanceof HttpError && (error.status===404 || error.status>=500))
}

async function commonsFile(url:URL,signal:AbortSignal,report:Report){
  const lookup=lookupFor(url)
  if(lookup?.kind!=='commons')throw Error('Paste a Wikimedia Commons file page.')
  report('Checking Wikimedia Commons…')
  const original=async(endpoint:URL,rest:boolean)=>{
    const source=await request(endpoint,signal,'error')
    if(source.type!=='application/json'){
      await source.body.cancel()
      throw Error('Wikimedia didn’t return file details.')
    }
    const text=await (await read(source,signal,256*1024,'The response was too large.')).text()
    if(!rest)return fromLookup(lookup,text)[0]?.url
    const value=JSON.parse(text)?.original?.url
    if(typeof value!=='string')return
    const file=new URL(value)
    if(file.username || file.password || !file.pathname.startsWith('/wikipedia/commons/') ||
      decodeURIComponent(file.pathname.split('/').pop()!)!==lookup.id.slice(5).replaceAll(' ','_'))return
    file.search=''
    return file
  }
  let file:URL|undefined
  try{file=await original(lookup.url,false)}catch(error){
    signal.throwIfAborted()
    if(!canRetryRead(error))throw error
  }
  if(!file && videoEdition){
    const name=lookup.id.slice(5).replaceAll(' ','_')
    if(name && !name.includes('/'))file=await original(new URL('/w/rest.php/v1/file/'+encodeURIComponent(name),url),true)
  }
  if(!file || file.origin!=='https://upload.wikimedia.org')throw Error('No original file was available.')
  return fetchVerified(file,'Wikimedia',signal,report,videoEdition?undefined:'image')
}

export function handlesLink(url:URL){
  return !!driveFile(url) || reviewedPosts.has(socialPost(url)?.platform || '')
}

function showWinner(file:File,label:string,post:SocialPost|undefined,tried:Set<string>){
  if(post)resolvedBy(label,sourcesFor(post.platform).find(s=>s.name===label)?.fallback?'backup':'primary')
  const poster=el('media').querySelector('canvas')
  const view=window.openKittyFile(file)
  sourceInfo(label)
  const player=el('media').querySelector('video')
  if(poster && player && view){
    poster.className='still'
    poster.setAttribute('aria-hidden','true')
    player.after(poster)
    const release=()=>poster.remove()
    player.addEventListener('play',release,{once:true,signal:view})
    player.addEventListener('seeking',()=>{
      if(player.currentTime>.02)release()
    },{signal:view})
    player.closest('.cinema')?.querySelector('input')?.addEventListener('input',release,{once:true,signal:view})
  }
  if(kindOf(file)!=='video' || hasAudioTrack(file))return
  const credit=document.createElement('p')
  credit.id='sourceCredit'
  el('saves').after(credit)
  const separate=canExportMP3(file)
  credit.append(separate?'Separate MP3 available':'Silent video')
  if(!post || !view || tried.size>=sourcesFor(post.platform).length)return
  // The user keeps the current MP4 while explicitly trying one other winner.
  // A format change aborts export jobs, but only closing this preview ends view.
  const retry=document.createElement('button')
  retry.type='button'
  retry.textContent='Try another source for audio'
  const status=document.createElement('span')
  status.setAttribute('role','status')
  credit.append(retry,status)
  retry.onclick=async()=>{
    track('audio_retry')
    retry.disabled=true
    retry.setAttribute('aria-busy','true')
    const retryJob=new AbortController()
    const signal=AbortSignal.any([view,retryJob.signal])
    const report=(text:string)=>{if(!signal.aborted)status.textContent=text}
    try{
      const next=await raceVideo(post,signal,report,tried)
      signal.throwIfAborted()
      if(next.file.type==='video/mp4' && canExportMP3(next.file)){
        showWinner(next.file,next.label,next.post,tried)
        return
      }
      status.textContent='This copy has no audio either.'
    }catch{
      if(!view.aborted)status.textContent='Couldn’t get audio. Your current MP4 is still available.'
    }finally{
      retryJob.abort()
      retry.removeAttribute('aria-busy')
      retry.disabled=false
      if(tried.size>=sourcesFor(post.platform).length)retry.remove()
    }
  }
}

export async function showCheckedLink(url:URL,media:HTMLElement,signal:AbortSignal,confirmed=false,tried=new Set<string>()){
  const drive=driveFile(url)
  const post=socialPost(url)
  const commons=lookupFor(url)?.kind==='commons'
  const direct=!post && !drive && !commons && directFile(url)
  const pane=document.createElement('section')
  pane.className='shared adFreeFile'
  const title=document.createElement('strong')
  const note=document.createElement('span')
  note.setAttribute('role','status')
  const button=(label:string,action:()=>void)=>{
    const b=document.createElement('button')
    b.type='button'
    b.textContent=label
    b.onclick=action
    pane.append(b)
    return b
  }
  const meter=document.createElement('progress')
  meter.hidden=true
  meter.max=100
  meter.setAttribute('aria-label','Preparing file')
  pane.append(title,note,meter)
  media.replaceChildren(pane)
  if(!videoEdition && drive && !verificationBuild){
    title.textContent='Choose the file from Drive'
    note.textContent='KittyKit couldn’t verify direct Drive downloads. Pick the file from Google Drive in your device’s file picker if available.'
    button('Choose a file',()=>el('picker').click())
    return
  }
  if(!videoEdition && (post ? !reviewedPosts.has(post.platform) : !(drive || commons || direct))){
    pane.classList.add('unavailable')
    title.textContent='No verified source'
    note.textContent=/^(drive|docs)\.google\.com$/.test(url.hostname)
      ?'Use a public Google Drive file link. Folders and Google Docs can’t be opened here.'
      :'Use a public photo post from Reddit, LinkedIn or Bluesky, a Wikimedia Commons image, or a direct file link.'
    button('Choose a file',()=>el('picker').click())
    return
  }
  const publisher=post?.platform || (drive?'Google Drive':dropboxFile(url)?'Dropbox':commons?'Wikimedia Commons':url.hostname)
  const info=document.createElement('details')
  info.className='transferInfo'
  info.innerHTML='<summary aria-label="File source">ⓘ</summary><span></span>'
  info.hidden=true
  if(videoEdition){
    pane.append(info)
    info.ontoggle=()=>track(info.open?'details_open':'details_close')
  }
  const attempt=new AbortController()
  const retry=()=>{
    if(signal.aborted)return
    track('source_retry')
    attempt.abort()
    // A manual restart while busy is equivalent to pasting this link afresh.
    const remaining=pane.hasAttribute('aria-busy')?new Set<string>():tried
    void showCheckedLink(url,media,signal,true,remaining)
  }
  if(!adFreeEdition && !confirmed){
    title.textContent=publisher
    note.textContent=post?'FFX will receive the public post link to look for photos. KittyKit checks the file before you can save it.':'KittyKit will check this file directly with Google.'
    button(post?'Check with FFX':'Check file',retry)
    return
  }
  title.textContent=videoEdition?'Finding your file':'Checking '+publisher
  pane.setAttribute('aria-busy','true')
  const save=direct && (document.querySelector<HTMLInputElement>('#saveDirect')?.checked ?? false)
  const idle=new AbortController()
  const current=AbortSignal.any([signal,attempt.signal,idle.signal])
  let deadline=0
  let slowTimer=0
  let restart:HTMLButtonElement|undefined
  const report:VideoReport=(text,options)=>{
    if(current.aborted)return
    // A slow mobile transfer may take much longer than five minutes.
    window.clearTimeout(deadline)
    deadline=window.setTimeout(()=>idle.abort(),videoEdition?300000:150000)
    if(videoEdition){
      if(text.startsWith('Fetching'))title.textContent='Caught it! Preparing your preview'
      else if(text.startsWith('Checking') || text.startsWith('Retrying playback'))title.textContent='One last check'
      else if(/MP4|converter/.test(text))title.textContent='Making your copy'
      else title.textContent='Kitty’s on the hunt'
    }
    const status=pane.querySelector('.earlyFrame')?text.replace('Fetching your file… ','Getting your file · '):text
    if(note.textContent!==status)note.textContent=status
    if(!videoEdition)return
    const label=options?.source || (!post?publisher:'')
    if(label)info.querySelector('span')!.textContent=label
    info.hidden=!label && !pane.querySelector('canvas')
    const percent=text.match(/(\d{1,3})%/)
    meter.hidden=false
    if(percent)meter.value=Number(percent[1])
    else meter.removeAttribute('value')
    window.clearTimeout(slowTimer)
    restart?.remove()
    // Aborting a browser request doesn't stop the provider's queued job.
    if(options?.allowRestart===false)return
    slowTimer=window.setTimeout(()=>{
      if(!current.aborted && pane.isConnected)restart=button('Retry now',retry)
    },12000)
  }
  if(videoEdition)report.preview=firstFrame(pane,current,post?.platform==='YouTube'?post.id:undefined)
  try{
    report('Opening the file…')
    if(videoEdition || (verificationBuild && post && sourcesFor(post.platform).length)){
      const directResolver=drive || dropboxFile(url) || adobeViewer(url)?'storage':'publisher'
      const result=post?await raceVideo(post,current,report,tried):{...await directAttempt(url,current,report,directResolver),post:undefined}
      const {label}=result
      let {file}=result
      // Don't force a large original through a conversion before it can be saved.
      if(post && file.size<diskThreshold && kindOf(file)==='video' && file.type!=='video/mp4'){
        report('Creating MP4…')
        const output=await encode(file,'mp4',current,text=>report(text))
        file=await verifyFile(asFile(output.blob,output.name,'video/mp4'),current,report)
      }
      current.throwIfAborted()
      showWinner(file,label,result.post,tried)
      if(videoEdition){
        if(!result.post)resolvedBy(directResolver,'direct')
        track('link_ready',{file_kind:kindOf(file),input_format:inputFormat(file),audio_mode:kindOf(file)!=='video'?undefined:hasAudioTrack(file)?'embedded':canExportMP3(file)?'separate':'silent'})
        countLink(providerFor(url))
        void recordDomain(url,result.post?label:'Direct',file)
      }
      return file
    }
    const file=drive?await verifyFile(await readDrive(drive,current,report),current,report)
      :post?await fetchPost(post,current,report)
      :commons?await commonsFile(url,current,report)
      :await fetchVerified(url,'KittyKit',current,report)
    current.throwIfAborted()
    window.openKittyFile(file)
    if(save)el('download').click()
  }catch(error){
    if(signal.aborted || attempt.signal.aborted)return
    if(!current.aborted && error instanceof DOMException && error.name==='AbortError'){
      el('done').click()
      return
    }
    info.remove()
    meter.hidden=true
    pane.removeAttribute('aria-busy')
    pane.classList.add('unavailable')
    report.preview?.(null)
    if(videoEdition && !current.aborted && (error instanceof FileHandoff || redditHost(url.hostname))){
      const handoff=error instanceof FileHandoff?error:new FileHandoff(url,'reddit')
      if(post && tried.size>=sourcesFor(post.platform).length)tried.clear()
      showHandoff(pane,title,note,handoff,button,retry)
      return
    }
    title.textContent=videoEdition?'Kitty couldn’t open this link':'Couldn’t verify this file'
    note.textContent=current.aborted || (error instanceof Error && error.name==='TimeoutError')
      ?'The source took too long. Try again later.'
      :error instanceof Error && error.name==='Error'?readable(error.message):videoEdition?'Try a different public link.':'Try a different public link or choose a local file.'
    track('open_error',{reason:current.aborted?'timeout':failureReason(note.textContent)})
    if(post && tried.size>=sourcesFor(post.platform).length)tried.clear()
    button(tried.size?'Try another source':'Retry',retry)
    if(videoEdition)button('Edit link',()=>{
      const input=el('entry').querySelector('input')!
      const original=input.value
      el('done').click()
      input.value=original
      input.select()
    }).className='secondary'
    if(!videoEdition)button('Choose a file',()=>el('picker').click()).className='secondary'
  }finally{
    window.clearTimeout(deadline)
    attempt.abort()
    window.clearTimeout(slowTimer)
    restart?.remove()
  }
}

// A viewer may allow displaying an image without giving script
// access to its bytes. This is not a successful fetch or a download.
class FileHandoff extends Error{
  constructor(readonly url:URL,readonly kind:'adobe'|'stock'|'reddit'|'file'|'page'){
    super('No readable attachment')
  }
}
function showHandoff(pane:HTMLElement,title:HTMLElement,note:HTMLElement,{url,kind}:FileHandoff,
  button:(label:string,action:()=>void)=>HTMLButtonElement,retry:()=>void){
  const image=kind==='file' && ['i.pinimg.com','i.redd.it','preview.redd.it','i.imgur.com','media.giphy.com'].includes(url.hostname) && /\.(png|gif|avif|webp|jpe?g)$/i.test(url.pathname)
  const [heading,message]={
    adobe:['Kitty needs the PDF',/Android/i.test(navigator.userAgent)
      ?'In Adobe Scan, tap Share a copy and choose KittyKit, or pick a saved PDF here.'
      :'In Adobe Scan, tap Share a copy and save the PDF. Then choose it here.'],
    stock:['That’s the Vecteezy preview page','Paste the image itself or choose the original file. The page link doesn’t include the download.'],
    reddit:['No media came through','Try the full Reddit post link, or share the photo or video itself.'],
    file:['Kitty can’t read this file yet',image?'Paste the image itself or choose a copy from your device.':'Try a direct download link or choose a saved copy.'],
    page:['That’s a page link','Paste a direct file link or choose the file from your device.'],
  }[kind]
  pane.classList.add('fileHandoff')
  title.textContent=heading
  note.textContent=message
  if(image){
    const img=new Image()
    img.alt='Image from '+url.hostname
    img.referrerPolicy='no-referrer'
    img.onload=()=>{
      if(!pane.isConnected)return
      title.textContent='Image preview'
      note.textContent=matchMedia('(pointer:coarse)').matches
        ?'Touch and hold the image to save it.': 'Right-click the image to save it.'
      pane.prepend(img)
    }
    img.src=url.href
  }
  if(kind==='reddit')button('Retry',retry)
  if(kind==='stock' && navigator.clipboard?.read){
    button('Paste Image',async()=>{
      try{
        const items=await navigator.clipboard.read()
        for(const item of items){
          const type=item.types.find(t=>/^image\/(?:png|jpeg|gif|webp)$/.test(t))
          if(!type)continue
          const blob=await item.getType(type)
          if(pane.isConnected)openInputFile(new File([blob],'Image.'+type.split('/')[1],{type}),'clipboard')
          return
        }
      }catch{ /* A paste or the system file picker still works. */ }
      note.textContent='Copy the image itself, then paste it here or choose a saved copy.'
    })
  }
  const picker=button(kind==='adobe'?'Choose PDF':'Choose File',()=>el('picker').click())
  if(pane.querySelector('button')!==picker)picker.className='secondary'
  track('source_handoff')
}

// For other websites the publisher is the only recipient of the input.
async function directAttempt(url:URL,signal:AbortSignal,report:Report,resolver:string){
  const route={resolver,route_type:'direct'}
  const started=performance.now()
  track('source_attempt',route)
  try{
    const result=await publisherFile(url,signal,report)
    signal.throwIfAborted()
    track('source_result',{...route,action_result:'success',speed_band:elapsed(started)})
    return result
  }catch(error){
    if(!signal.aborted && !(error instanceof DOMException && error.name==='AbortError')){
      track('source_result',{...route,action_result:'failed',speed_band:elapsed(started),
        reason:failureReason(error instanceof Error?error.message:'')})
    }
    throw error
  }
}

// Parse inert declarations once. Never run a site's scripts or follow embeds.
async function publisherFile(url:URL,signal:AbortSignal,report:Report){
  if(linkedInHost(url.hostname)){
    throw Error('This LinkedIn address doesn’t identify a public post. Open the video on LinkedIn and copy the post link.')
  }
  // Storage URLs can themselves grant access. Never pass them to social
  // resolvers, follow redirects or scan an error/login page for media.
  const dropbox=dropboxFile(url)
  const storage=dropbox || driveFile(url)
  if(storage){
    const label=dropbox?'Dropbox':'Google Drive'
    report('Opening the file from '+label+'…')
    const source=await request(storage,signal,'error').catch(()=>{
      signal.throwIfAborted()
      throw Error(label+' didn’t let this browser read the file. Check sharing permissions or try a direct link.')
    })
    if(['text/html','application/xhtml+xml'].includes(source.type)){
      await source.body.cancel()
      throw Error(label+' returned a web page. Use a public file link.')
    }
    return {file:await directResponse(source,signal,report),label}
  }
  if(['dropbox.com','www.dropbox.com','dl.dropboxusercontent.com'].includes(url.hostname)){
    throw Error('Use a Dropbox link to a single supported file. Keep the sharing key in the link.')
  }
  if(!publicHost(url)){
    throw Error('Paste a public HTTPS link to a post or file.')
  }
  const clip=redditClip(url)
  if(clip)return {file:await directReddit(clip,signal,report),label:'v.redd.it'}
  if(stockPage(url))throw new FileHandoff(url,'stock')
  if(redditHost(url.hostname) && !redditMedia(url))throw new FileHandoff(url,'reddit')
  if(url.hostname==='commons.wikimedia.org' && lookupFor(url)?.kind==='commons'){
    try{return {file:await commonsFile(url,signal,report),label:'Wikimedia Commons'}}
    catch(error){
      signal.throwIfAborted()
      if(error instanceof UnreadableLink)throw new FileHandoff(url,'page')
      throw error
    }
  }
  const mapped=linkedAsset(url)
  const target=mapped??url
  if(!publicHost(target))throw Error('Use a public link to the original file.')
  const contents=mapped && githubContents(mapped)
  if(contents){
    let source:Source
    try{source=await request(target,signal,'error')}
    catch(error){
      signal.throwIfAborted()
      if(!canRetryRead(error))throw error
      report('Asking GitHub for the original…')
      source=await request(contents,signal,'error',undefined,'application/vnd.github.raw+json')
      // The raw API can label a Markdown file with its JSON vendor type.
      if(source.type==='application/vnd.github.raw+json')source.type='application/octet-stream'
      source.url=target
    }
    return {file:await directResponse(source,signal,report),label:'GitHub'}
  }
  const adobe=adobeViewer(url)
  const open=async(asset:URL,explicit:boolean)=>{
    try{return await request(asset,signal,'error')}
    catch(error){
      signal.throwIfAborted()
      if(adobe)throw new FileHandoff(url,'adobe')
      if(error instanceof UnreadableLink && navigator.onLine)
        throw new FileHandoff(asset,explicit?'file':'page')
      throw error
    }
  }
  report('Opening '+target.hostname+'…')
  let source=await open(target,!!mapped || !!extension(target.pathname))
  if(['text/html','application/xhtml+xml','application/ld+json'].includes(source.type)){
    if(mapped){
      await source.body.cancel()
      throw new FileHandoff(url,'page')
    }
    const text=await (await read(source,signal,2*1024*1024,'This page is too large. Try the direct file link.')).text()
    signal.throwIfAborted()
    const files=discover(text,url,source.type==='application/ld+json')
      .filter(item=>publicHost(item.url) && (!adobe || (item.url.origin===url.origin && /\.pdf$/i.test(item.url.pathname))))
    if(!files.length)throw new FileHandoff(url,adobe?'adobe':'page')
    const file=await choose(files,url,signal)
    source=await open(file,true)
  }
  if(adobe && !['application/pdf','application/octet-stream'].includes(source.type)){
    await source.body.cancel()
    throw new FileHandoff(url,'adobe')
  }
  const label=source.url.hostname
  if(/mpegurl$/.test(source.type) || /\.m3u8$/i.test(source.url.pathname)){
    const stream=await assemble(source,signal,report)
    // Even MP4 segments need remuxing and a video track check before export.
    const output=await encode(stream,'mp4',signal,report)
    return {file:await verifyFile(asFile(output.blob,output.name,'video/mp4'),signal,report),label}
  }
  const file=await directResponse(source,signal,report)
  if(adobe && kindOf(file)!=='pdf')throw new FileHandoff(url,'adobe')
  return {file,label}
}

function readable(message:string){
  const text=message.replace(/^[^·]{1,45} · /,'')
  if(/HTTP 404/.test(text))return 'We couldn’t find that file. Copy a fresh link and try again.'
  if(/HTTP 429/.test(text))return 'This site is busy. Wait a minute before trying again.'
  if(/HTTP 5\d\d/.test(text))return 'The site isn’t responding right now. Try again in a few minutes.'
  if(/HTTP \d+/.test(text))return 'The site declined this request. Check that the link is public.'
  if(/https?:\/\/|[<>{}]|.{220}/.test(text))return 'Try copying a fresh public link from the original post.'
  return text
}

// Only direct file hosts can return documents. The social path still
// requires a validated video, or a reviewed FFX photo URL and image bytes.
async function directResponse(source:Source,signal:AbortSignal,report:Report){
  const name=filename(source.url,source.type,source.disposition)
  const ext=extension(name)
  const base=name.replace(/\.[^.]+$/,'') || 'KittyKit'
  const textTypes:Record<string,string>={txt:'text/plain',md:'text/markdown',csv:'text/csv',tsv:'text/tab-separated-values',markdown:'text/markdown',json:'application/json'}
  const office:Record<string,string>={
    docx:'wordprocessingml.document',xlsx:'spreadsheetml.sheet',pptx:'presentationml.presentation',
  }
  const binary=!source.type || source.type==='application/octet-stream' || source.type==='binary/octet-stream'
  const text=Object.hasOwn(textTypes,ext) && (binary || source.type==='text/plain' || textTypes[ext]===source.type)
  const doc=Object.hasOwn(office,ext) && (binary || source.type==='application/vnd.openxmlformats-officedocument.'+office[ext])
  // A direct attachment doesn't need a decoder. Keep unfamiliar formats
  // intact for download, but never turn a viewer or an error into a file.
  const attachment=/^attachment(?:;|$)/i.test(source.disposition)
  const declared=kindOf(new File([],name,{type:binary?'':source.type}))
  const previewable=declared!=='file' && declared!=='text'
  if(!text && !doc && previewable){
    if(binary)source.type='application/octet-stream'
    return verifyResponse(source,base,signal,report)
  }
  if(/^(?:text\/html|application\/(?:xhtml\+xml|ld\+json|problem\+json))$/i.test(source.type)
      || (!attachment && (source.type==='application/json' && !/\.json$/i.test(source.url.pathname) ||
        source.type==='text/plain' && !extension(source.url.pathname)))){
    await source.body.cancel()
    throw new FileHandoff(source.url,'page')
  }
  const data=await read(source,signal,fileLimit,tooLarge,report)
  // Some CORS responses expose only the compressed Content-Length.
  // A decoded text file can be larger than its size on the wire.
  if(source.size && data.size<source.size && !text)throw Error('The file is incomplete. Try the link again.')
  const head=await data.slice(0,4096).text()
  signal.throwIfAborted()
  if(doc && head.startsWith('PK\x03\x04')){
    return asFile(data,name,'application/vnd.openxmlformats-officedocument.'+office[ext])
  }
  if(/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[^]*?-->\s*)*<(?:!doctype\s+html|html|script|head|body|Error)\b/i.test(head)
    || (binary && !attachment && /^\s*\{\s*"(?:error|message|detail)"\s*:/.test(head))){
    throw Error('The site sent a page instead of the file. Try a direct download link.')
  }
  if(!text && !doc){
    // Generic downloads can be extensionless. Recognize common formats
    // without forcing every unknown binary through a media verifier.
    if(binary && (!ext || ext==='bin')){
      const detected=await checkedFile(data,'',base).catch(()=>undefined)
      if(detected)return verifyFile(detected,signal,report)
    }
    const type=source.type==='image/svg+xml' || /javascript/i.test(source.type)?'application/octet-stream':source.type
    return asFile(data,name,type||'application/octet-stream')
  }
  if(!text || head.includes('\0') || /^\s*<svg\b/i.test(head)){
    throw Error('The site sent something else. Try a direct link to the file.')
  }
  return asFile(data,name,textTypes[ext])
}
