import {adFreeEdition,verificationBuild,videoEdition} from './build'
import {providerFor,track,failureReason} from './analytics'
import {setupDashboard} from './dashboard'
import {setupDirectory} from './source-list'
import {countLink} from './counter'
import {lookupFor,fromLookup,discover} from './discovery'
import {driveFile,dropboxFile,readDrive} from './drive'
import {fetchPost,reviewedPosts} from './ffx'
import {canExportMP3,raceVideo,sourcesFor,type VideoReport} from './video-sources'
import {linkedInHost,socialPost,type SocialPost} from './social'
import {request,read,type Report} from './source'
import {verifyFile,fetchVerified,verifyResponse,hasAudioTrack} from './verified'
import {choose} from './choices'
import {encode} from './prepare'
import {assemble} from './stream'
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
  input.placeholder=videoEdition?'Paste a video link':'Paste a post or file link'
  if(videoEdition){
    document.body.classList.add('videoMode')
    el('file')?.remove()
    el('picker')?.remove()
    input.setAttribute('aria-label','Video link')
  }else{
    const disclosure=document.createElement('div')
    disclosure.className='handoff'
    disclosure.innerHTML=`Reddit, LinkedIn and Bluesky photo links go to FFX.
      <label><input type="checkbox" id="saveDirect"> Auto-save direct file links in this tab</label>`
    el('entry').append(disclosure)
  }
  document.querySelector('.privacy-note')!.lastChild!.textContent='How links are handled'
  el('privacy').querySelector('p')!.textContent=videoEdition
    ? 'When you paste or share a public video link, your browser checks matching services. They can see your IP address and the link or post ID. Short links may need a redirect service. Storage links go only to their provider. Stats keep 30 days of counts, your total, and stamp progress on this device. They never store links.'
    : 'FFX receives the public social post address to find media. The services and file host can see your IP address. Local files and conversions stay on your device. Drive links stay on this device. Auto-save only applies to direct files and resets on reload.'
}

async function commonsFile(url:URL,signal:AbortSignal,report:Report){
  const lookup=lookupFor(url)
  if(lookup?.kind!=='commons')throw Error('Paste a Wikimedia Commons file page.')
  report('Checking Wikimedia Commons…')
  const source=await request(lookup.url,signal,'error')
  if(source.type!=='application/json'){
    await source.body.cancel()
    throw Error('Wikimedia didn’t return file details.')
  }
  const json=await read(source,signal,256*1024,'The response was too large.')
  const file=fromLookup(lookup,await json.text())[0]?.url
  if(!file || file.origin!=='https://upload.wikimedia.org')throw Error('No original file was available.')
  return fetchVerified(file,'Wikimedia',signal,report,'image')
}

export function handlesLink(url:URL){
  return !!driveFile(url) || reviewedPosts.has(socialPost(url)?.platform || '')
}

function showWinner(file:File,label:string,post:SocialPost|undefined,tried:Set<string>){
  const view=window.openKittyFile(file)
  const credit=document.createElement('p')
  credit.id='sourceCredit'
  const origin=document.createElement('span')
  origin.textContent='Via '+label
  credit.append(origin)
  el('saves').after(credit)
  if(hasAudioTrack(file))return

  const separate=canExportMP3(file)
  credit.append(separate?' · Separate MP3 available':' · Silent video')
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
    const signal=AbortSignal.any([view,AbortSignal.timeout(300000)])
    const report=(text:string)=>{if(!signal.aborted)status.textContent=text}
    try{
      const next=await raceVideo(post,signal,report,tried)
      signal.throwIfAborted()
      if(next.file.type==='video/mp4' && canExportMP3(next.file)){
        showWinner(next.file,next.label,next.post,tried)
        return
      }
      status.textContent=next.label+' also returned a video without audio.'
    }catch{
      if(!view.aborted)status.textContent='Couldn’t get audio. Your current MP4 is still available.'
    }finally{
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
  meter.setAttribute('aria-label','Preparing video')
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
  const attempt=new AbortController()
  const retry=()=>{
    if(signal.aborted || attempt.signal.aborted)return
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
  title.textContent='Checking '+publisher
  pane.setAttribute('aria-busy','true')
  const save=direct && (document.querySelector<HTMLInputElement>('#saveDirect')?.checked ?? false)
  const current=AbortSignal.any([signal,attempt.signal,AbortSignal.timeout(videoEdition?300000:150000)])
  let slowTimer=0
  let restart:HTMLButtonElement|undefined
  const report:VideoReport=(text,options)=>{
    if(current.aborted)return
    note.textContent=text
    if(!videoEdition)return
    const percent=text.match(/(\d{1,3})%/)
    meter.hidden=!percent
    if(percent)meter.value=Number(percent[1])
    window.clearTimeout(slowTimer)
    restart?.remove()
    // Aborting a browser request doesn't stop the provider's queued job.
    if(options?.allowRestart===false)return
    slowTimer=window.setTimeout(()=>{
      if(!current.aborted && pane.isConnected)restart=button('Retry now',retry)
    },12000)
  }
  try{
    report('Opening the file…')
    if(videoEdition || (verificationBuild && post && sourcesFor(post.platform).length)){
      const result=post?await raceVideo(post,current,report,tried):{...await publisherVideo(url,current,report),post:undefined}
      const {label}=result
      let {file}=result
      if(file.type!=='video/mp4'){
        report('Creating MP4…')
        const output=await encode(file,'mp4',current,text=>report(text))
        file=await verifyFile(new File([output.blob],output.name,{type:'video/mp4'}),current,report)
      }
      current.throwIfAborted()
      showWinner(file,label,result.post,tried)
      if(videoEdition){
        const resolver=result.post?label:drive || dropboxFile(url)?'storage':'publisher'
        track('link_ready',{resolver,audio_mode:hasAudioTrack(file)?'embedded':canExportMP3(file)?'separate':'silent'})
        countLink(providerFor(url))
      }
      return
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
    meter.hidden=true
    pane.removeAttribute('aria-busy')
    pane.classList.add('unavailable')
    title.textContent=videoEdition?'That one slipped away':'Couldn’t verify this file'
    note.textContent=current.aborted || (error instanceof Error && error.name==='TimeoutError')
      ?'The source took too long. Try again later.'
      :error instanceof Error && error.name==='Error'?error.message:videoEdition?'Try a different public video link.':'Try a different public link or choose a local file.'
    track('open_error',{reason:current.aborted?'timeout':failureReason(note.textContent)})
    if(post && tried.size>=sourcesFor(post.platform).length)tried.clear()
    button(tried.size?'Try another source':'Retry',retry)
    if(videoEdition && linkedInHost(url.hostname))button('Edit link',()=>{
      el('done').click()
      const input=el('entry').querySelector('input')!
      input.value=url.href
      input.select()
    }).className='secondary'
    if(!videoEdition)button('Choose a file',()=>el('picker').click()).className='secondary'
  }finally{
    window.clearTimeout(slowTimer)
    restart?.remove()
  }
}

// For other websites the publisher is the only recipient of the input.
// Parse inert declarations once. Never run a site's scripts or follow embeds.
async function publisherVideo(url:URL,signal:AbortSignal,report:Report){
  if(linkedInHost(url.hostname)){
    throw Error('This LinkedIn address doesn’t identify a public post. Open the video on LinkedIn and copy the post link.')
  }
  // Storage URLs can themselves grant access. Never pass them to social
  // resolvers, follow redirects or scan an error/login page for media.
  const dropbox=dropboxFile(url)
  const storage=dropbox || driveFile(url)
  if(storage){
    const label=dropbox?'Dropbox':'Google Drive'
    report('Opening the video from '+label+'…')
    const source=await request(storage,signal,'error').catch(()=>{
      signal.throwIfAborted()
      throw Error(label+' didn’t let this browser read the video. Check sharing permissions or use a direct video link.')
    })
    if(source.type.startsWith('text/') || source.type==='application/json'){
      await source.body.cancel()
      throw Error(label+' returned a page instead of a video. Use a public video file link.')
    }
    return {file:await verifyResponse(source,'KittyKit',signal,report,'video'),label}
  }
  if(['dropbox.com','www.dropbox.com','dl.dropboxusercontent.com'].includes(url.hostname)){
    throw Error('Use a Dropbox link to one MP4, M4V, MOV or WebM file. Keep the sharing key in the link.')
  }
  if(!publicHost(url) || /\.(?:mp3|m4a|wav|ogg|flac|aac|gif|svg|bmp|avif|png|jpe?g|webp|pdf|zip)$/i.test(url.pathname)){
    throw Error('Paste a public HTTPS link to a video.')
  }
  report('Looking for a video on '+url.hostname+'…')
  let source=await request(url,signal,'error')
  if(['text/html','application/xhtml+xml','application/ld+json'].includes(source.type)){
    const text=await (await read(source,signal,2*1024*1024,'This page is too large. Try the video URL.')).text()
    signal.throwIfAborted()
    const videos=discover(text,url,source.type==='application/ld+json',true)
      .filter(item=>publicHost(item.url) && !/\.(?:mp3|m4a|wav|ogg|gif|png|jpe?g|webp|pdf|zip)$/i.test(item.url.pathname))
    if(!videos.length)throw Error('This page doesn’t list a video your browser can read. Try a direct video link.')
    const file=await choose(videos,url,signal)
    source=await request(file,signal,'error')
  }
  const label=source.url.hostname
  if(/mpegurl$/.test(source.type) || /\.m3u8$/i.test(source.url.pathname)){
    const stream=await assemble(source,signal,report)
    // Even MP4 segments need remuxing and a video track check before export.
    const output=await encode(stream,'mp4',signal,report)
    return {file:await verifyFile(new File([output.blob],output.name,{type:'video/mp4'}),signal,report),label}
  }
  return {file:await verifyResponse(source,'KittyKit',signal,report,'video'),label}
}
