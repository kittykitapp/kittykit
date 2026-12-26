import {adFreeEdition,videoEdition} from './build'
import {begin,track,failureReason,earned} from './analytics'
import {record} from './activity'
import {openLink} from './preview'
import {extractLink} from './platform'
import {device,setupAppleSharing,setupInstructions} from './dialog'
const $ = selector => document.querySelector(selector)
const dialog = $('dialog')
function show(title, body){
  $('dialog h3').textContent = title
  $('dialog p').textContent = body
  dialog.showModal()
}
$('dialog button').onclick = () => dialog.close()
const picker = $('#picker')

if(!videoEdition)$('#file').onclick = () => {
  picker.click()
}
if(!videoEdition)picker.onchange = () => {
  const file=picker.files[0]
  if(!file) return
  begin('picker')
  track('file_chosen')
  window.openKittyFile(file)
}
const pages = {
  terms:['Terms','Only save content you have permission to use. Keep the original until you’ve checked your copy.'],
  about:['About KittyKit',videoEdition?'Paste or share a public video link. Preview it and download an MP4, or choose MP3 if it has audio.':adFreeEdition?'Paste a supported post or file link. KittyKit checks the file, then shows a preview and download options. Use + to convert a file on this device.':'Paste a link or tap + to open a file. Preview it, choose a format and download your copy. Your browser does the converting, right here on your device.']
}
document.querySelectorAll('a[href^="#"]').forEach(a => a.onclick = event => {
  event.preventDefault()
  if(a.hash==='#privacy'){
    $('#privacy').showModal()
  }
  else show(...pages[a.hash.slice(1)])
})
if(!videoEdition)$('#total').onclick=()=>{
  track('counter_tap',{link_total:Number($('#total').dataset.count)})
  const total=Number($('#total').dataset.count)
  const line=total===0?'An empty bowl. Got a link?':total===1?'One link down. Still room for dessert.':total.toLocaleString()+' links down. Somehow, I’m still hungry.'
  show('Links Eaten',line)
}
const appUrl='https://kittykit.app/'
const shareBox=$('#shareBox')
$('#shareBox button').onclick=()=>shareBox.close()
$('#share').onclick=async()=>{
  if(navigator.share){
    try{
      await navigator.share({title:'KittyKit',url:appUrl})
      track('share_result',{action_result:'native'})
      return
    }catch(error){if(error.name==='AbortError')return track('share_result',{action_result:'cancel'})}
  }
  try{
    await navigator.clipboard.writeText(appUrl)
    track('share_result',{action_result:'copied'})
    show('Link copied','Send '+appUrl+' to a friend.')
  }catch{
    track('share_result',{action_result:'manual'})
    shareBox.showModal()
    $('#shareBox input').select()
  }
}

const page=new URL(location.href)
// Legacy setup links still use the current device. Incoming shares always take priority.
const setupLink=['auto','ios','android','desktop'].includes(page.searchParams.get('setup'))
if(setupLink){
  page.searchParams.delete('setup')
  history.replaceState(null,'',page)
}
setupShortcut()

function setupShortcut(){
  const install=$('#install')
  const setup=$('#shortcut')
  const nativeInstall=$('#nativeInstall')
  const appleMobile=device==='ios'
  const checkShortcut=appleMobile?setupAppleSharing():null
  if(!appleMobile)$('#appleSetup').remove()
  const standalone=matchMedia('(display-mode: standalone)')
  install.hidden=!appleMobile && (standalone.matches || !!navigator.standalone)
  let promptEvent
  if(!appleMobile){
    window.addEventListener('appinstalled',()=>{
      promptEvent=null
      nativeInstall.hidden=true
      install.hidden=true
      setup.close()
    })
    standalone.addEventListener('change',()=>{install.hidden=standalone.matches})
    window.addEventListener('beforeinstallprompt',event=>{
      if(install.hidden)return
      event.preventDefault()
      promptEvent=event
      nativeInstall.hidden=false
    })
  }
  function showSetup(){
    $('#shortcut p').textContent=setupInstructions()
    track('shortcut_instructions')
    setup.showModal()
    void checkShortcut?.()
  }
  async function promptInstall(){
    const event=promptEvent
    if(!event)return
    promptEvent=null
    nativeInstall.hidden=true
    try{
      track('shortcut_prompt')
      await event.prompt()
      const accepted=(await event.userChoice).outcome==='accepted'
      track('shortcut_result',{action_result:accepted?'success':'denied'})
      if(accepted){
        install.hidden=true
        setup.close()
      }
    }catch(error){
      if(error.name!=='AbortError' && !setup.open)showSetup()
    }
  }
  nativeInstall.onclick=promptInstall
  install.onclick=()=>promptEvent?promptInstall():showSetup()
  $('#finishSetup').onclick=()=>setup.close()
  const incoming=page.hash || ['share','url','text','title'].some(key=>page.searchParams.has(key))
  if(setupLink && device!=='desktop' && !install.hidden && !incoming)showSetup()
}

const cat = $('.perch')
const stage = $('.stage')
const field = $('form input')
window.addEventListener('pagehide',()=>{field.value=''})
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let pets = 0, timer

function look(x,y,caret){
  if(reduced.matches || stage.classList.contains('running')) return
  const box = cat.getBoundingClientRect()
  const dx = x - box.left - box.width*.48
  const dy = y - box.top - box.height*.71
  const distance = Math.max(48,Math.hypot(dx,dy))
  const reach = caret ?? dx/distance
  for (const paw of cat.querySelectorAll('.paw')){
    const strength=paw.classList.contains('left')?-reach:reach
    paw.style.translate=(reach*5)+'px '+(Math.max(0,strength)*6)+'px'
  }
  cat.style.rotate=(reach*1.4)+'deg'
  $('.pupils').style.transform = `translate(${reach*54}px,${caret==null?dy*24/distance:12}px)`
}
function watch(target){
  const r = target.getBoundingClientRect()
  look(r.left+r.width/2,r.top+r.height/2)
}
for(const event of ['pointermove','pointerdown']){
  $('.study').addEventListener(event,e=>{if(document.activeElement!==field || !field.value)look(e.clientX,e.clientY)},{passive:true})
}
function motion(target,frames,duration){
  if(reduced.matches) return
  return target.animate(frames,{duration,easing:'ease-in-out'})
}
function say(text){
  const bubble = $('.reaction')
  clearTimeout(timer)
  bubble.textContent = text
  motion(bubble,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],180)
  timer = setTimeout(()=>bubble.textContent='',1650)
}
function swipe(side,x,y){
  const paw = $('.paw.'+side)
  const r = cat.getBoundingClientRect()
  const dx = x-r.left-r.width*(side==='left'?.208:.732)
  const dy = y-r.top-r.height*.87
  const end = `translate(${dx}px,${dy}px) scale(1.12)`
  const pos = 'translate(0,0)'
  if(!reduced.matches){
    const arm = document.createElement('span')
    arm.className = 'arm'
    arm.style.left = side==='left'?'20.8%':'73.2%'
    arm.style.rotate = Math.atan2(dy,dx)+'rad'
    arm.style.width = Math.hypot(dx,dy)+'px'
    paw.before(arm)
    const frames = [0,1,1,0].map((amount,i)=>({transform:'scaleX('+amount+')',offset:[0,.36,.5,1][i]}))
    motion(arm,frames,680).onfinish = ()=>arm.remove()
  }
  motion(paw,[{transform:pos},{transform:end,offset:.36},{transform:end,offset:.5},{transform:pos}],680)
  motion($('.tail'),[{rotate:'0deg'},{rotate:'9deg'},{rotate:'0deg'}],500)
}
cat.onclick = event=>{
  if(!$('#entry').hidden && event.detail && event.clientY>=form.getBoundingClientRect().top-22)return
  track('cat_pet')
  if(videoEdition)earned(record('paw'))
  say(['Prrr… ♥','Mrrp!','More please ♡'][pets++%3])
  motion($('.lids'),[{transform:'translateY(-160px)'},{transform:'translateY(0)'},{transform:'translateY(0)'},{transform:'translateY(-160px)'}],670)
}
const measure = document.createElement('canvas').getContext('2d')
function followText(){
  if(document.activeElement!==field) return
  const r=field.getBoundingClientRect()
  const style=getComputedStyle(field)
  measure.font=style.fontSize+' '+style.fontFamily
  const width=measure.measureText(field.value.slice(0,field.selectionStart)).width
  const inset=parseFloat(style.paddingLeft)
  const position=Math.max(inset,Math.min(r.width-inset,width+inset-field.scrollLeft))
  form.style.setProperty('--caret-x',(field.offsetLeft+position)+'px')
  form.classList.toggle('inserting',field.selectionStart===field.selectionEnd)
  look(r.left+position,r.top+r.height/2,position/r.width*2-1)
}
window.addEventListener('resize',followText)
for(const name of ['input','focus','keyup','scroll','selectionchange','select','click']){
  field.addEventListener(name,()=>requestAnimationFrame(followText))
}
field.oninput=event=>{
  field.dataset.entry='manual'
  // Some mobile keyboards expose only the input event.
  if(event.inputType==='insertFromPaste' && !field.readOnly && field.value.trim()){
    submitPaste(field.value)
    return
  }
  clearFeedback()
  const paw=$(field.selectionStart%2?'.left':'.right')
  motion(paw,[{transform:'none'},{transform:'translateY(5px)'},{transform:'none'}],160)
}
function submitPaste(text,method='paste'){
  const raw=text.trim()
  // Leave a bare URL byte-for-byte intact, including signed query punctuation.
  field.value=/^https?:\/\/\S+$/i.test(raw) ? raw : extractLink(raw) || raw
  field.dataset.entry=method
  if(videoEdition && !reduced.matches){
    const r=$('#paste').getBoundingClientRect()
    swipe('left',r.left+r.width/2,r.top+r.height/2)
  }
  form.requestSubmit()
}
if(videoEdition){
  const paste=document.createElement('button')
  paste.id='paste'
  paste.type='button'
  paste.title='Paste from clipboard'
  paste.setAttribute('aria-label',paste.title)
  paste.innerHTML='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="5" rx="2"/><path d="M8 4H6a2 2 0 0 0-2 2v13a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V6a2 2 0 0 0-2-2h-2M9 13h6m-6 4h4"/></svg>'
  field.before(paste)
  paste.onclick=async()=>{
    const before=field.value
    paste.disabled=true
    try{
      const text=await navigator.clipboard?.readText()
      if($('#entry').hidden||field.value!==before)return
      if(text?.trim())submitPaste(text,'clipboard')
      else warn('Copy a video link, then paste it here.')
    }catch{
      if(!$('#entry').hidden && field.value===before)warn('Use Paste in the link box to send Kitty a video.')
    }finally{paste.disabled=false}
  }
}
field.onpaste = event=>{
  const text=event.clipboardData?.getData('text/plain')
  if(!text?.trim() || field.readOnly)return
  event.preventDefault()
  if(videoEdition)return submitPaste(text)
  const icon = $('#file')
  const r = icon.getBoundingClientRect()
  const box = cat.getBoundingClientRect()
  const x=r.left+r.width/2, y=r.top+r.height/2
  look(x,y)
  swipe('left',x,y)
  motion(icon,[{transform:'none',offset:.4},{transform:`translate(${box.left+box.width*.21-x}px,${box.top+box.height*.87-y}px) rotate(-40deg)`,opacity:0,offset:.8},{opacity:0,offset:.81},{opacity:1,transform:'none'}],880)
  submitPaste(text)
}
for(const img of document.querySelectorAll('.study img')) img.draggable=false
let bonus=false
const form=$('form'), feedback=$('#feedback')
form.addEventListener('click',event=>{
  if(!event.target.closest('button,input'))field.focus()
})
$('.tool').addEventListener('click',event=>{
  if($('#entry').hidden || event.target.closest('button:not(.perch),input,form'))return
  const rect=form.getBoundingClientRect()
  if(event.clientY>=rect.top-22 && event.clientY<=rect.bottom+28)field.focus()
},true)
function clearFeedback(){
  field.removeAttribute('aria-invalid')
  feedback.className=''
  feedback.textContent=''
}
function warn(text){
  clearFeedback()
  field.setAttribute('aria-invalid','true')
  track('open_error',{reason:failureReason(text)})
  feedback.className='error'
  const note=document.createElement('span')
  const label=document.createElement('strong')
  label.textContent=field.value.trim()?'That one slipped away':'I’m all ears'
  note.append(label,document.createTextNode(text))
  feedback.replaceChildren(note)
  field.focus()
  motion($('.tail'),[{rotate:'0deg'},{rotate:'-10deg'},{rotate:'0deg'}],420)
}
// Register each pose at paw height, with a separate landing shadow.
function fly(loading=false){
  track('cat_chase')
  bonus=false
  const runner=$('#runner'), shade=$('#shade')
  const tip=document.createElement('span')
  tip.className='highfive-tip'
  tip.setAttribute('role','status')
  stage.append(tip)
  runner.onclick=()=>{
    if(!runner.classList.contains('highfive')||bonus)return
    bonus=true
    track('cat_high_five')
    tip.textContent='High five! +5 ♡'
    for(let i=0;i<7;i++){
      const heart=document.createElement('span')
      heart.className='trail'
      heart.textContent='♥'
      heart.style.cssText='bottom:32%;left:50%;color:#d93e74;font-size:24px'
      stage.append(heart)
      heart.animate([{opacity:1},{opacity:0,transform:'translate('+(i-3)*30+'px,-'+(95+Math.random()*60)+'px)'}],720).onfinish=()=>heart.remove()
    }
  }
  const area=stage.getBoundingClientRect()
  const room=area.bottom-Math.max($('header').getBoundingClientRect().bottom,$('#total').getBoundingClientRect().bottom)-48
  // The download panel has a back button on its left. Keep the entire
  // landing area clear of it, including on phones.
  const left=loading?Math.max(area.left,$('#done').getBoundingClientRect().right+6):area.left
  const space=area.right-left
  const center=(left-area.left)/2
  const size=Math.min(310,innerWidth*.68,Math.max(90,room),loading?space*.8:Infinity)
  const edge=Math.max(0,Math.min(area.width*.42,innerWidth/2-size*.36-8,loading?space/2-size*.4:Infinity))
  const arc=Math.max(0,Math.min(190,room-size*.92+38))
  const feet=[.92,.92,.91,.92,.88,.68,.71,.88,.89,.86,.88,.91]
  runner.style.width=size+'px'
  const stars=[.21,.47,.74].map((u,i)=>{
    const star=document.createElement('span')
    star.className=i===1?'prize heart':'prize'
    star.textContent=['✦','♥','✦'][i]
    star.ariaHidden='true'
    stage.append(star)
    return {star,u,caught:false}
  })
  function pose(frame,x,h,scale=1,opacity=1){
    x+=center
    runner.style.backgroundPosition=(frame%4)*100/3+'% '+Math.floor(frame/4)*50+'%'
    runner.style.transform='translate('+(x-size/2)+'px,'+((1-feet[frame])*size-h)+'px) scale('+scale+')'
    runner.style.opacity=opacity
    shade.style.transform='translateX('+(x-56)+'px) scaleX('+(size/200)*(1-h/(arc+1)*.55)+')'
    shade.style.opacity=opacity*(1-h/(arc+1)*.85)
  }
  function collect(prize,i){
    prize.caught=true
    const star=prize.star
    star.textContent=['+1','+2','×3'][i]
    star.classList.add('caught')
    star.animate([{opacity:1},{opacity:0,translate:'0 -45px'}],520).onfinish=()=>star.remove()
    for(let j=0;j<7;j++){
      const spark=document.createElement('span')
      spark.className='trail'
      spark.textContent='✦'
      spark.style.left=star.style.left
      spark.style.bottom=star.style.bottom
      stage.append(spark)
      const a=j*Math.PI*2/7
      spark.animate([{opacity:1},{opacity:0,transform:'translate('+Math.cos(a)*50+'px,'+Math.sin(a)*50+'px) scale(.3)'}],470).onfinish=()=>spark.remove()
    }
  }
  const crouch=cat.animate([{translate:'0 0'},{translate:'0 16px',opacity:0}],{duration:150,fill:'forwards'})
  let frame,finished=false
  function finish(){
    if(finished)return
    finished=true
    cancelAnimationFrame(frame)
    crouch.cancel()
    for(const {star} of stars)star.remove()
    tip.remove()
    runner.classList.remove('highfive')
    runner.tabIndex=-1
    runner.onclick=null
    stage.classList.remove('running')
  }
  crouch.onfinish=()=>{
    if(finished)return
    stage.classList.add('running')
    crouch.cancel()
    const start=performance.now()
    function step(time){
      const t=time-start
      if((!loading && t>=3800)||reduced.matches)return finish()
      if(loading && t>=2280){
        // Follow the original leap with a little hop and a rest on the rim.
        const elapsed=t-2280
        const u=Math.min(1,(elapsed%1550)/820)
        const height=Math.min(32,size*.17)*4*u*(1-u)
        const landing=Math.sin(Math.PI*Math.min(1,Math.max(0,(u-.85)/.15)))
        pose(u<.1?9:u<.28?10:11,edge*Math.max(0,1-elapsed/500)**2,height,.74-landing*.045)
        frame=requestAnimationFrame(step)
        return
      }
      if(t>=2280&&!runner.classList.contains('highfive')){
        runner.classList.add('highfive')
        runner.tabIndex=0
        tip.textContent='Tap my paw for a high five!'
      }
      const u=Math.min(1,Math.max(0,(t-520)/1470))
      const scale=.74+.24*Math.sin(Math.PI*u)
      const x=edge*(2*u-1)
      const height=arc*4*u*(1-u)
      for(const [i,prize] of stars.entries()){
        if(prize.caught)continue
        const p=prize.u
        const targetX=Math.min(innerWidth/2-28,center+edge*(2*p-1)+size*.30)
        prize.star.style.left='calc(50% + '+targetX+'px)'
        prize.star.style.bottom=(arc*4*p*(1-p)+size*(i===2?.26:.43))+'px'
        prize.star.style.opacity=Math.max(0,Math.min(1,(t-70-i*100)/180))
        if(u>=p)collect(prize,i)
      }
      if(t<520)pose(t<150?0:t<320?1:2,-edge,.5,.74,Math.min(1,t/100))
      else if(t<1990)pose(u<.11?3:u<.34?4:u<.55?5:u<.75?6:u<.91?7:8,x,height,scale)
      else if(t<2280)pose(t<2120?8:9,edge,0,.74)
      else{
        const v=(t-2280)/1520
        const zoom=Math.min(1.32,room/size,innerWidth*.94/size)
        const scale=.74+(zoom-.74)*Math.sin(v*Math.PI*.73)
        const offset=edge*(1-v)**2
        const reach=Math.max(0,innerWidth/2-116)
        tip.style.bottom=(size*scale*.92+5)+'px'
        tip.style.left='calc(50% + '+Math.min(offset,reach)+'px)'
        pose(v<.25?10:11,offset,0,scale,Math.min(1,(1-v)*6))
      }
      frame=requestAnimationFrame(step)
    }
    step(start)
  }
  return finish
}

// Shared links and pasted links both use the video panel. Its busy state
// also covers retries, so the animation stops on success, error or Back.
if(videoEdition){
  const panel=$('#local')
  let active=false,delay,stop
  function syncChase(){
    const busy=!panel.hidden && !reduced.matches && innerHeight>=560 &&
      !!panel.querySelector('.adFreeFile[aria-busy=true]')
    if(active===busy)return
    active=busy
    clearTimeout(delay)
    stop?.()
    stop=undefined
    if(busy)delay=setTimeout(()=>{stop=fly(true)},220)
  }
  new MutationObserver(syncChase).observe(panel,{
    childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy','hidden']
  })
  reduced.addEventListener('change',syncChase)
  window.addEventListener('resize',syncChase)
}
form.onsubmit=async e=>{
  e.preventDefault()
  if($('#entry').hidden)return
  clearFeedback()
  clearTimeout(timer)
  $('.reaction').textContent=''
  const value=field.value.trim()
  begin(field.dataset.entry||'manual',value||'invalid')
  track('link_submit')
  if(!value)return warn('Psst… paste a link first.')
  if(videoEdition && !/^https:\/\//i.test(value))return warn('Paste a video link that starts with https://')
  if(!/^https?:\/\//i.test(value)){
    return warn(/^[a-z][\w+.-]*:/i.test(value)?'I can only open http or https links.':'Paste the full link, starting with https://')
  }
  let url
  try{url=new URL(value)}catch{return warn('Lost the end of that one. Paste it again?')}
  if(url.username||url.password)return warn('Try a link without a username or password.')
  if(!/^https?:\/\/[^/\s]/i.test(value)||/[\s\\]/.test(value)||(!url.hostname.includes('.') && !url.hostname.includes(':') && url.hostname!=='localhost')){
    return warn('Is that the whole link? Try copying it again.')
  }
  field.value=''
  delete field.dataset.entry
  return openLink(url.href,()=>{
    if(reduced.matches || innerHeight<560)return
    return fly()
  })
}

$('#closePrivacy').onclick=()=>$('#privacy').close()
window.kittyWarn=warn
