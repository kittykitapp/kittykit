// Keep Google scripts away from the app DOM and input fields. Only fixed
// event names cross into the separate, opt-in analytics document.
const id=import.meta.env.VITE_GA4_ID as string|undefined
const key='kittykit.analytics.v1'
const events=new Set(['link_submit','link_ready','open_error','preview_open','save_tap','export_ready','export_error','share_tap','shortcut_tap','file_tap'])
let frame:HTMLIFrameElement|undefined
let ready=false
let queue:string[]=[]
export function track(name:string){
  if(!frame||!events.has(name))return
  if(!ready){if(queue.length<32)queue.push(name);return}
  frame.contentWindow?.postMessage({event:name},location.origin)
}
export function setupAnalytics(){
  if(!id||!/^G-[A-Z0-9]{6,20}$/.test(id)||import.meta.env.MODE==='laptop')return
  const toggle=document.getElementById('consent')!
  document.getElementById('tracking')!.hidden=false
  const enable=()=>{
    if(frame)return
    frame=document.createElement('iframe')
    frame.hidden=true
    frame.referrerPolicy='no-referrer'
    frame.title='Optional analytics'
    frame.src='./analytics.html#'+id
    document.body.append(frame)
    toggle.textContent='Turn off analytics'
  }
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||!frame||e.source!==frame.contentWindow||e.data!=='analytics-ready')return
    ready=true
    queue.forEach(track)
    queue=[]
  })
  toggle.textContent='Allow analytics'
  try{if(localStorage.getItem(key)==='yes')enable()}catch{}
  toggle.onclick=()=>{
    if(frame){
      frame.remove()
      frame=undefined
      ready=false
      queue=[]
      try{localStorage.removeItem(key)}catch{}
      for(const name of ['_ga','_ga_'+id.slice(2)]){
        document.cookie=name+'=; Max-Age=0; Path=/'
        document.cookie=name+'=; Max-Age=0; Path=/; Domain='+location.hostname
      }
      toggle.textContent='Allow analytics'
    }else{
      try{localStorage.setItem(key,'yes')}catch{}
      enable()
    }
  }
  for(const [selector,event] of [['#share','share_tap'],['#install','shortcut_tap'],['#file','file_tap']]){
    document.querySelector(selector)?.addEventListener('click',()=>track(event))
  }
}
