// The region hint comes from the same static site's Cloudflare edge.
// Only a positive US match enables default-on. No location is retained.
async function usVisit(){
  if(location.protocol!=='https:')return false
  try{
    const r=await fetch('/cdn-cgi/trace',{
      credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1600),
    })
    return r.ok && r.headers.get('content-type')?.startsWith('text/plain') && /^loc=US$/m.test(await r.text())
  }catch{return false}
}

export function analyticsChoice(key:string,toggle:HTMLElement,change:(on:boolean,explicit:boolean)=>void,pending:()=>void){
  const signal=(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl || navigator.doNotTrack==='1'
  let choice:string|null=null
  try{choice=localStorage.getItem(key)}catch{}
  const strip=document.createElement('aside')
  strip.id='analyticsChoice'
  strip.setAttribute('aria-label','Analytics cookies')
  strip.hidden=true
  strip.innerHTML='<span></span><div><button type="button"></button><button type="button"></button></div>'
  const [off,on]=strip.querySelectorAll('button')
  const note=strip.querySelector('span')!
  document.querySelector('footer')!.after(strip)
  function set(enabled:boolean,explicit=false){
    toggle.setAttribute('aria-pressed',String(enabled))
    toggle.textContent=enabled?'Turn off analytics':'Allow analytics'
    change(enabled,explicit)
  }
  function save(enabled:boolean){
    choice=enabled?'yes':'no'
    try{localStorage.setItem(key,choice)}catch{/* Tab only. */}
    strip.hidden=true
    set(enabled,true)
  }
  if(signal){
    set(false)
    toggle.replaceWith('Analytics is off for your browser’s privacy setting.')
    return
  }
  toggle.onclick=()=>save(toggle.getAttribute('aria-pressed')!=='true')
  off.onclick=()=>save(false)
  on.onclick=()=>save(true)
  window.addEventListener('storage',event=>{
    if(event.key!==key && event.key!==null)return
    choice=event.newValue || 'no'
    strip.hidden=true
    set(choice==='yes')
  })
  if(choice==='yes'||choice==='no')return set(choice==='yes')
  toggle.textContent='Allow analytics'
  toggle.setAttribute('aria-pressed','false')
  pending()
  void usVisit().then(auto=>{
    if(choice)return
    note.textContent=auto?'Google Analytics cookies are on to measure visits.':'Allow Google Analytics cookies to measure visits?'
    off.textContent=auto?'Turn off':'No thanks'
    on.textContent=auto?'Keep on':'Allow'
    strip.hidden=false
    set(!!auto)
  })
}
