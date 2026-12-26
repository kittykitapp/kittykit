// A visitor's saved choice and browser privacy signals override the site default.
export function analyticsChoice(key:string,toggle:HTMLElement,change:(on:boolean,explicit:boolean)=>void){
  const signal=(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl || navigator.doNotTrack==='1'
  if(signal){
    change(false,false)
    toggle.replaceWith('Analytics is off for your browser’s privacy setting.')
    return
  }
  const strip=document.createElement('aside')
  strip.id='analyticsChoice'
  strip.setAttribute('aria-label','Cookies')
  strip.innerHTML='<button type="button">Cookies</button><div><button type="button">Turn off</button><button type="button">Keep on</button></div>'
  const [details,off,on]=strip.querySelectorAll('button')
  details.onclick=()=>{
    document.querySelector<HTMLAnchorElement>('footer nav [data-page=privacy]')!.click()
    document.getElementById('tracking')!.scrollIntoView({block:'center'})
    toggle.focus({preventScroll:true})
  }

  function apply(choice:string|null,explicit=false){
    strip.hidden=choice==='yes'||choice==='no'
    change(choice!=='no',explicit)
  }
  function save(enabled:boolean){
    const choice=enabled?'yes':'no'
    try{localStorage.setItem(key,choice)}catch{/* Tab only. */}
    apply(choice,true)
  }
  toggle.onclick=()=>save(toggle.getAttribute('aria-pressed')!=='true')
  off.onclick=()=>save(false)
  on.onclick=()=>save(true)
  window.addEventListener('storage',event=>{
    if(event.key===key || event.key===null)apply(event.newValue)
  })
  let choice:string|null=null
  try{choice=localStorage.getItem(key)}catch{}
  document.querySelector('footer')!.after(strip)
  apply(choice)
}
