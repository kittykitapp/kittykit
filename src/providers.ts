import {adFreeEdition,verificationBuild,videoEdition} from './build'
import verified from './verified-sources.json'
import {lookupFor,fromLookup,discover} from './discovery'
import {driveFile,dropboxFile,readDrive} from './drive'
import {fetchPost,reviewedPosts} from './ffx'
import routes from './video-routes.json'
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

function directory(){
  const box=document.createElement('dialog')
  box.id='siteList'
  box.setAttribute('aria-labelledby','sitesTitle')
  box.innerHTML=`
    <div class="sitesTop"><h3 id="sitesTitle">Checked sources</h3><button aria-label="Close sources">×</button></div>
    <p>${videoEdition?'Backups join after 8 seconds or if the first sources fail. Some use a different way to reach the same publisher.':'Try a sample or paste a public link. KittyKit checks the file before showing Download.'}</p>
    <div class="verifiedSources"></div>
    <p>${videoEdition?'Other sites work when the publisher lets your browser read the video. The limit is 256 MiB.':'Direct file links work up to 256 MiB. Use + for files on your device or in Drive.'} Only save content you have permission to use.</p>`
  for(const source of videoEdition ? routes : verified){
    const video='sources' in source
    const row=document.createElement('div')
    const label=document.createElement('strong')
    const displayNames:Record<string,string>={Mastodon:'Mastodon.social',PeerTube:'PeerTube.fr',Twitch:'Twitch clips',Pinterest:'Pinterest video Pins'}
    label.textContent=displayNames[source.platform] || source.platform
    const sub=document.createElement('small')
    if(video){
      const names=sourcesFor(source.platform).map(s=>s.name+(s.fallback?' (backup)':''))
      sub.textContent=names.length+(names.length===1?' source':' sources')+' · '+names.join(', ')
      if(source.status==='beta')sub.textContent+=' · Beta'
    }else sub.textContent=source.scope+' · '+source.via
    label.append(sub)
    row.append(label)
    box.querySelector('.verifiedSources')!.append(row)
    if(!source.samples.length)continue
    const tryIt=document.createElement('button')
    tryIt.textContent='Try sample'
    tryIt.setAttribute('aria-label','Try '+source.platform+' sample')
    tryIt.onclick=()=>{
      box.close()
      // The normal paste path handles validation, cancellation and privacy.
      el('entry').querySelector('input')!.value=source.samples[0].url
      el('entry').querySelector('form')!.requestSubmit()
    }
    row.append(tryIt)
  }
  if(videoEdition){
    const row=document.createElement('div')
    row.innerHTML='<strong>Dropbox<small>1 source · Shared video files read directly from Dropbox</small></strong>'
    box.querySelector('.verifiedSources')!.append(row)
  }
  document.body.append(box)
  box.querySelector('button')!.onclick=()=>box.close()
  return ()=>{
    for(const button of box.querySelectorAll<HTMLButtonElement>('.verifiedSources button'))button.hidden=el('entry').hidden
    box.showModal()
  }
}

export function setupProviders(){
  const css=document.createElement('style')
  css.textContent=styles
  document.head.append(css)
  if(!adFreeEdition)return
  document.body.classList.add('providerMode')
  el('total').hidden=true
  const browse=el('share')
  browse.textContent='Sources'
  browse.setAttribute('aria-haspopup','dialog')
  browse.onclick=directory()
  const input=el('entry').querySelector('input')!
  input.placeholder=videoEdition?'Paste a video link':'Paste a post or file link'
  const disclosure=document.createElement('div')
  disclosure.className='handoff'
  if(videoEdition){
    document.body.classList.add('videoMode')
    el('file')?.remove()
    el('picker')?.remove()
    input.setAttribute('aria-label','Video link')
    disclosure.textContent='Save as MP4 or MP3. Matching sources receive your public video link.'
  }else{
    disclosure.innerHTML=`Reddit, LinkedIn and Bluesky photo links go to FFX.
      <label><input type="checkbox" id="saveDirect"> Auto-save direct file links in this tab</label>`
  }
  el('entry').append(disclosure)
  document.querySelector('.privacy-note')!.lastChild!.textContent='How links are handled'
  el('privacy').querySelector('p')!.textContent=videoEdition
    ? 'Matching sources receive your public post link or ID. If a source is slow or fails, a backup may receive it too. Redirect Check or Domainee may expand a short link. Storage links stay with their provider. Services can see your IP address. KittyKit fetches one file at a time and can combine or extract tracks on your device. The winning source may also supply a separate audio track.'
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
  credit.textContent='Via '+label
  el('saves').before(credit)
  if(hasAudioTrack(file))return

  const separate=canExportMP3(file)
  credit.append(separate?' · Separate audio for MP3':' · No audio in this copy')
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
  pane.append(title,note)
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
    pane.removeAttribute('aria-busy')
    pane.classList.add('unavailable')
    title.textContent=videoEdition?'Couldn’t open this video':'Couldn’t verify this file'
    note.textContent=current.aborted || (error instanceof Error && error.name==='TimeoutError')
      ?'The source took too long. Try again later.'
      :error instanceof Error && error.name==='Error'?error.message:videoEdition?'Try a different public video link.':'Try a different public link or choose a local file.'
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
    throw Error('Paste a public HTTPS video link. See Sources for supported posts.')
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
