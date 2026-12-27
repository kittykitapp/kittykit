// Both controls reflect the same saved choice. Browser privacy signals win.
export function analyticsChoice(key:string,toggle:HTMLElement,change:(on:boolean,explicit:boolean)=>void){
  const cookies=document.querySelector<HTMLButtonElement>('#cookieSwitch')!
  cookies.hidden=false
  const signal=(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl || navigator.doNotTrack==='1'
  if(signal){
    change(false,false)
    cookies.disabled=true
    cookies.firstChild!.textContent='Cookies off in browser'
    toggle.replaceWith('Analytics is off for your browser’s privacy setting.')
    return
  }
  function apply(choice:string|null,explicit=false){
    const enabled=choice!=='no'
    cookies.setAttribute('aria-checked',String(enabled))
    change(enabled,explicit)
  }
  cookies.onclick=toggle.onclick=()=>{
    const choice=cookies.getAttribute('aria-checked')==='true'?'no':'yes'
    try{localStorage.setItem(key,choice)}catch{/* Keep the choice for this tab. */}
    apply(choice,true)
  }
  window.addEventListener('storage',event=>{
    if(event.key===key || event.key===null)apply(event.newValue)
  })
  let choice:string|null=null
  try{choice=localStorage.getItem(key)}catch{}
  apply(choice)
}
