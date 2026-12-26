import {track} from './analytics'

const icon=(path:string)=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${path}"/></svg>`

// There is only one copy of each control, even when changing pages with Back.
export function siteMenu(app:HTMLElement,aboutLink:string){
  const actions=app.querySelector<HTMLElement>('.social')!
  const header=app.querySelector('header')!
  const share=document.getElementById('share')!
  const auto=document.getElementById('autoShare')!
  const footer=app.querySelector('footer')!
  const nav=footer.querySelector('nav')!
  const root=document.createElement('div')
  root.className='menuAnchor'
  root.innerHTML=`<button type="button" id="menuButton" aria-label="Menu" aria-expanded="false" aria-controls="siteMenu">
    ${icon('M3 6h18M3 12h18M3 18h18')}</button>
    <div id="siteMenu" hidden>
      <div class="menuActions">
        <a href="./" id="closePrivacy" data-return>${icon('M20 12H4m7-7-7 7 7 7')}Back</a>
        <a href="./" data-paste-link>${icon('M5 12h14M12 5v14')}Paste a Link</a>
      </div>
      <div class="preferences">
        <button type="button" id="cookieSwitch" role="switch" aria-checked="false" hidden>Analytics cookies<span aria-hidden="true"></span></button>
      </div>
    </div>`
  const trigger=root.querySelector<HTMLButtonElement>('#menuButton')!
  const panel=root.querySelector<HTMLElement>('#siteMenu')!
  const preferences=root.querySelector<HTMLElement>('.preferences')!
  const storyActions=root.querySelector<HTMLElement>('.menuActions')!
  preferences.prepend(auto)
  nav.setAttribute('aria-label','KittyKit pages')
  nav.prepend(share)
  preferences.before(nav)
  const symbols:Record<string,string>={
    about:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-9v.3',
    privacy:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 11l2 2 4-4',
    terms:'M6 3h9l4 4v14H5V3zM14 3v5h5M9 12h6M9 16h4',
  }
  for(const key of ['about','privacy','terms']){
    const a=nav.querySelector<HTMLAnchorElement>('[data-page='+key+']')!
    a.insertAdjacentHTML('afterbegin',icon(symbols[key]))
    nav.append(a)
  }
  actions.append(root)
  footer.innerHTML=`<span>Built by ${aboutLink}. Managed by a cat.</span><small>© 2026 KittyKit</small>`


  function close(restore=false){
    if(panel.hidden)return
    panel.hidden=true
    trigger.setAttribute('aria-expanded','false')
    if(restore)trigger.focus({preventScroll:true})
  }
  trigger.onclick=()=>{
    if(!panel.hidden)return close()
    panel.hidden=false
    panel.scrollTop=0
    trigger.setAttribute('aria-expanded','true')
    track('menu_open')
  }
  root.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown' && e.target===trigger){
      e.preventDefault()
      if(panel.hidden)trigger.click()
      panel.querySelector<HTMLElement>('.menuActions:not([hidden]) a, #share')?.focus()
    }
  })
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !panel.hidden){
      e.preventDefault()
      close(true)
    }
  })
  const outside=(e:Event)=>{if(!root.contains(e.target as Node))close()}
  document.addEventListener('pointerdown',outside)
  document.addEventListener('focusin',outside)
  panel.addEventListener('click',e=>{
    const target=e.target as Element
    if(target.closest('a') || target.closest('#autoShare') && auto.getAttribute('aria-checked')==='true')close(true)
  })
  window.addEventListener('pagehide',()=>close())
  return {
    trigger,
    render(story:HTMLElement|null,page?:string){
      close()
      storyActions.hidden=!story
      const parent=story || header
      if(actions.parentElement!==parent)parent.append(actions)
      for(const a of nav.querySelectorAll('a')){
        if(a.dataset.page===page)a.setAttribute('aria-current','page')
        else a.removeAttribute('aria-current')
      }
    }
  }
}
