import {begin,track,failureReason} from './analytics'
import {countLink} from './counter'
import {appleMobile,setupAppleSharing} from './dialog'
const $ = selector => document.querySelector(selector)
const dialog = $('dialog')
function show(title, body){
  $('dialog h3').textContent = title
  $('dialog p').textContent = body
  dialog.showModal()
}
$('dialog button').onclick = () => dialog.close()
const picker = $('#picker')

$('#file').onclick = () => {
  picker.click()
}
picker.onchange = () => {
  const file=picker.files[0]
  if(!file) return
  begin('picker')
  track('file_chosen')
  window.openKittyFile(file)
}
const pages = {
  terms:['Terms','Only save content you have permission to use. Keep the original until you’ve checked your copy.'],
  about:['About KittyKit','Paste a link or tap + to open a file. Preview it, choose a format and download your copy. Your browser does the converting, right here on your device.']
}
document.querySelectorAll('a[href^="#"]').forEach(a => a.onclick = event => {
  event.preventDefault()
  if(a.hash==='#privacy'){
    $('#privacy').showModal()
  }
  else show(...pages[a.hash.slice(1)])
})
// Count only after a file has been verified, never on form submission.
function verified(){
  countLink()
  track('link_ready')
}

$('#total').onclick=()=>{
  track('counter_tap',{link_total:Number($('#total').dataset.count)})
  const scope=import.meta.env.MODE==='design-kit'?' in this preview':(['localhost','127.0.0.1'].includes(location.hostname)?' on this computer':'')
  show('Links Eaten',$('#total').textContent+scope+'. Each link I open adds one. Picking a file or saving another format doesn’t count.')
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

const install=$('#install')
const standalone=matchMedia('(display-mode: standalone)')
let promptEvent
function installed(){
  promptEvent=null
  install.hidden=true
}
const checkShortcut=appleMobile?setupAppleSharing():null
if(!appleMobile && (standalone.matches || navigator.standalone))installed()
window.addEventListener('appinstalled',installed)
standalone.addEventListener('change',()=>{install.hidden=!appleMobile && standalone.matches})
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  promptEvent=event
})
function instructions(){
  if(location.protocol==='file:')return 'Open the KittyKit web app to add a shortcut. This file is the standalone design preview.'
  const ua=navigator.userAgent
  const platform=navigator.userAgentData?.platform||navigator.platform
  const ios=/iPhone|iPad|iPod/.test(ua)||(/Mac/.test(platform)&&navigator.maxTouchPoints>1)
  if(ios)return 'On iPhone or iPad, open KittyKit in Safari. Tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.'
  if(/Android/.test(ua))return 'On Android, open KittyKit in Chrome. Tap ⋮ → Add to Home screen, then choose Install or Create shortcut and confirm.'
  const os=/Mac/.test(platform)?'Mac':/Win/.test(platform)?'Windows':'Linux'
  if(os==='Mac' && /Safari/.test(ua)&& !/Chrome|Edg/.test(ua))return 'In Safari on Mac, choose File → Add to Dock, then click Add. This requires macOS Sonoma or later.'
  if(/Edg\//.test(ua))return 'In Edge on '+os+', open … → Apps and choose Install this site as an app, then confirm.'
  return 'In Chrome on '+os+', open ⋮ → Cast, save, and share → Create shortcut. Name it KittyKit and select Create.'
}
install.onclick=async()=>{
  if(promptEvent){
    const event=promptEvent
    promptEvent=null
    try{
      track('shortcut_prompt')
      await event.prompt()
      const accepted=(await event.userChoice).outcome==='accepted'
      track('shortcut_result',{action_result:accepted?'success':'denied'})
      if(accepted)installed()
      return
    }catch(error){if(error.name==='AbortError')return}
  }
  $('#shortcut p').textContent=instructions()
  track('shortcut_instructions')
  $('#shortcut').showModal()
}
$('#finishSetup').onclick=()=>$('#shortcut').close()
const page=new URL(location.href)
if(appleMobile && page.searchParams.get('setup')==='ios'){
  page.searchParams.delete('setup')
  history.replaceState(null,'',page)
  install.click()
  checkShortcut?.()
}

const cat = $('.perch')
const stage = $('.stage')
const field = $('input')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let pets = 0, timer

function look(x,y,caret){
  if(reduced.matches || feeding) return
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
  field.dataset.entry=event.inputType==='insertFromPaste'?'paste':'manual'
  if(!feeding) clearFeedback()
  const paw=$(field.selectionStart%2?'.left':'.right')
  motion(paw,[{transform:'none'},{transform:'translateY(5px)'},{transform:'none'}],160)
}
field.onpaste = event=>{
  if(!event.clipboardData?.getData('text/plain').trim()) return
  say('I caught it!')
  const icon = $('#file')
  const r = icon.getBoundingClientRect()
  const box = cat.getBoundingClientRect()
  const x=r.left+r.width/2, y=r.top+r.height/2
  look(x,y)
  swipe('left',x,y)
  motion(icon,[{transform:'none',offset:.4},{transform:`translate(${box.left+box.width*.21-x}px,${box.top+box.height*.87-y}px) rotate(-40deg)`,opacity:0,offset:.8},{opacity:0,offset:.81},{opacity:1,transform:'none'}],880)
}
for(const img of document.querySelectorAll('.study img')) img.draggable=false
let stopAnimation=false, feeding=false, trip=0, bonus=false
const form=$('form'), feedback=$('#feedback')
form.addEventListener('click',event=>{
  if(!event.target.closest('button,input'))field.focus()
})
$('.tool').addEventListener('click',event=>{
  if($('#entry').hidden || event.target.closest('button:not(.perch),input,form'))return
  const rect=form.getBoundingClientRect()
  if(event.clientY>=rect.top-22 && event.clientY<=rect.bottom+28)field.focus()
},true)
const lines=[
  ['Ooh, let me chase that!', 'Three for three. Did you see that?'],
  ['Taking the scenic route…', 'Okay, that was a good stretch.'],
  ['One little zoomie first.', 'Stuck the landing. Mostly.'],
  ['That heart is mine.', 'Got it! Right between the paws.']
]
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
async function fly(signal){
  bonus=false
  const runner=$('#runner'), shade=$('#shade')
  runner.onclick=()=>{
    if(!runner.classList.contains('highfive')||bonus)return
    bonus=true
    feedback.textContent='High five! +5 ♡'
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
  const size=Math.min(310,innerWidth*.68,(area.bottom-54)*.87)
  const edge=Math.max(0,Math.min(area.width*.42,innerWidth/2-size*.36-8))
  const arc=Math.max(0,Math.min(190,area.bottom-size*.92-58))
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
  await crouch.finished
  stage.classList.add('running')
  crouch.cancel()
  await new Promise(resolve=>{
    const start=performance.now()
    function step(time){
      const t=time-start
      if(t>=2280&&!runner.classList.contains('highfive')){
        runner.classList.add('highfive')
        runner.tabIndex=0
        feedback.textContent='Quick, give me a high five!'
      }
      if(t>=3210||reduced.matches||signal.aborted||stopAnimation){resolve();return}
      const u=Math.min(1,Math.max(0,(t-520)/1470))
      const scale=.74+.24*Math.sin(Math.PI*u)
      const x=edge*(2*u-1)
      const height=arc*4*u*(1-u)
      for(const [i,prize] of stars.entries()){
        if(prize.caught)continue
        const p=prize.u
        const targetX=Math.min(innerWidth/2-28,edge*(2*p-1)+size*.30)
        prize.star.style.left='calc(50% + '+targetX+'px)'
        prize.star.style.bottom=(arc*4*p*(1-p)+size*(i===2?.26:.43))+'px'
        prize.star.style.opacity=Math.max(0,Math.min(1,(t-70-i*100)/180))
        if(u>=p)collect(prize,i)
      }
      if(t<520)pose(t<150?0:t<320?1:2,-edge,.5,.74,Math.min(1,t/100))
      else if(t<1990)pose(u<.11?3:u<.34?4:u<.55?5:u<.75?6:u<.91?7:8,x,height,scale)
      else if(t<2280)pose(t<2120?8:9,edge,0,.74)
      else{
        const v=(t-2280)/930
        const zoom=Math.min(1.32,(area.bottom-38)/size,innerWidth*.94/size)
        pose(v<.28?10:11,edge*(1-v)**2,0,.74+(zoom-.74)*Math.sin(v*Math.PI*.73),Math.min(1,(1-v)*6))
      }
      requestAnimationFrame(step)
    }
    step(start)
  })
  for(const {star} of stars)star.remove()
  runner.classList.remove('highfive')
  runner.tabIndex=-1
  stage.classList.remove('running')
  await cat.animate([{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 -6px'},{translate:'0 0'}],220).finished
}
form.onsubmit=async e=>{
  e.preventDefault()
  if(feeding)return
  clearFeedback()
  clearTimeout(timer)
  $('.reaction').textContent=''
  const value=field.value.trim()
  begin(field.dataset.entry==='paste'?'paste':'manual',value||'invalid')
  track('link_submit')
  if(!value)return warn('Psst… paste a link first.')
  if(!/^https?:\/\//i.test(value)){
    return warn(/^[a-z][\w+.-]*:/i.test(value)?'I can only open http or https links.':'Paste the full link, starting with https://')
  }
  let url
  try{url=new URL(value)}catch{return warn('Lost the end of that one. Paste it again?')}
  if(url.username||url.password)return warn('Try a link without a username or password.')
  if(!/^https?:\/\/[^/\s]/i.test(value)||/[\s\\]/.test(value)||(!url.hostname.includes('.') && !url.hostname.includes(':') && url.hostname!=='localhost')){
    return warn('Is that the whole link? Try copying it again.')
  }
  bonus=false
  stopAnimation=false
  feeding=true
  const [out,back]=lines[trip++%lines.length]
  feedback.textContent=out
  form.setAttribute('aria-busy','true')
  field.readOnly=true
  const controls=[...form.querySelectorAll('button'),cat]
  controls.forEach(b=>b.disabled=true)
  const task=new AbortController()
  const cancel=$('#cancelFetch')
  cancel.hidden=false
  cancel.onclick=()=>{track('open_cancel');task.abort()}
  let failure
  try{
    const operation=window.openKittyAsset
    const run=operation(url.href,task.signal,text=>feedback.textContent=text)
    if(!reduced.matches && innerHeight>=420) {
      track('cat_chase')
      const animation=fly(task.signal).catch(()=>stage.classList.remove('running'))
      await Promise.all([animation,run]).catch(async error=>{
        stopAnimation=true
        await animation
        throw error
      })
    }
    const result=await run
    task.signal.throwIfAborted()
    window.openKittyFile(result.file,result.preview,result.variants)
    verified()
    field.value=''
    delete field.dataset.entry
    clearFeedback()
    say(bonus?'High five! Eight points ♡':back)
  }catch(error){
    if(!task.signal.aborted && error.name!=='AbortError') failure=error.message
    else clearFeedback()
  }finally{
    cancel.hidden=true
    cancel.onclick=null
    controls.forEach(b=>b.disabled=false)
    field.readOnly=false
    form.removeAttribute('aria-busy')
    feeding=false
    if(failure)warn(failure)
  }
}

$('#closePrivacy').onclick=()=>$('#privacy').close()
window.kittyWarn=warn
