import {track} from '../analytics/analytics'
import {setupAppShare} from '../sharing/share-app'
import {setupSoundSwitch} from './kitty-sounds'

const icon=(path:string)=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${path}"/></svg>`

// There is only one copy of each control, even when changing pages with Back.
export function siteMenu(app:HTMLElement){
  const actions=app.querySelector<HTMLElement>('.social')!
  const header=app.querySelector('header')!
  const share=document.getElementById('share')!
  const auto=document.getElementById('autoShare')!
  const nav=app.querySelector<HTMLElement>('footer nav')!
  const root=document.createElement('div')
  root.className='menuAnchor'
  root.innerHTML=`<button type="button" id="menuButton" aria-label="Menu" aria-expanded="false" aria-haspopup="dialog" aria-controls="siteMenu">
    ${icon('M2.5 8.25h19M9 15.75h12.5')}</button>
    <dialog id="siteMenu" aria-label="KittyKit menu">
      <div class="drawerHead">
        <span aria-hidden="true"></span>
        <button type="button" id="menuClose" aria-label="Close menu">${icon('M6 6l12 12M6 18 18 6')}</button>
      </div>
      <div class="menuActions">
        <a href="./" id="closePrivacy" data-return>${icon('M20 12H4m7-7-7 7 7 7')}Back</a>
        <a href="./" data-paste-link>${icon('M5 12h14M12 5v14')}Paste a Link</a>
      </div>
      <div class="preferences">
        <button type="button" id="kittySounds" role="switch" aria-checked="true">Kitty sounds<span aria-hidden="true"></span></button>
        <button type="button" id="cookieSwitch" role="switch" aria-checked="false" hidden>Analytics cookies<span aria-hidden="true"></span></button>
      </div>
    </dialog>`
  const trigger=root.querySelector<HTMLButtonElement>('#menuButton')!
  const panel=root.querySelector<HTMLDialogElement>('#siteMenu')!
  panel.querySelector('.drawerHead span')!.append(...Array.from(header.querySelectorAll('h1 img'),img=>img.cloneNode()))
  const preferences=root.querySelector<HTMLElement>('.preferences')!
  setupSoundSwitch(preferences.querySelector<HTMLButtonElement>('#kittySounds')!)
  const storyActions=root.querySelector<HTMLElement>('.menuActions')!
  preferences.prepend(auto)
  nav.setAttribute('aria-label','KittyKit pages')
  nav.prepend(share)
  share.insertAdjacentHTML('afterend',`<a id="starGitHub" href="https://github.com/kittykitapp/kittykit" target="_blank" rel="noopener noreferrer" aria-label="Star on GitHub (opens in a new tab)">
    ${icon('M12 2.7l2.9 5.87 6.48.94-4.69 4.57 1.11 6.45-5.8-3.05-5.8 3.05 1.11-6.45-4.69-4.57 6.48-.94Z')}
    Star on GitHub${icon('M6 18 18 6M7 6h11v11')}
  </a>`)
  preferences.before(nav)
  const symbols:Record<string,string>={
    help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.6-11.7a2.6 2.6 0 1 1 4 2.2Q12 12.3 12 13.4m0 3v.2',
    about:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-9v.3',
    privacy:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 11l2 2 4-4',
    terms:'M6 3h9l4 4v14H5V3zM14 3v5h5M9 12h6M9 16h4',
  }
  for(const key of ['help','about','privacy','terms']){
    const a=nav.querySelector<HTMLAnchorElement>('[data-page='+key+']')!
    a.insertAdjacentHTML('afterbegin',icon(symbols[key]))
    nav.append(a)
  }
  actions.append(root)

  // Use the top layer so even sticky navigation and the player sit underneath.
  function position(){
    const bar=trigger.closest('header,.storyHead')!
    const right=document.documentElement.clientWidth-trigger.getBoundingClientRect().right
    panel.style.setProperty('--menuTop',Math.ceil(bar.getBoundingClientRect().bottom)+10+'px')
    panel.style.setProperty('--menuRight',Math.max(12,right)+'px')
  }
  function close(){
    if(panel.open)panel.close()
    trigger.setAttribute('aria-expanded','false')
  }
  function open(){
    if(panel.open)return
    trigger.focus({preventScroll:true})
    position()
    panel.showModal()
    panel.scrollTop=0
    trigger.setAttribute('aria-expanded','true')
    prepareInvite()
    track('menu_open')
  }
  trigger.onclick=open
  const prepareInvite=setupAppShare(close)
  trigger.onkeydown=e=>{
    if(e.key!=='ArrowDown')return
    e.preventDefault()
    open()
    panel.querySelector<HTMLElement>('.menuActions:not([hidden]) a, #share')?.focus()
  }
  panel.querySelector<HTMLButtonElement>('#menuClose')!.onclick=close
  panel.oncancel=()=>trigger.setAttribute('aria-expanded','false')
  panel.addEventListener('click',e=>{
    const target=e.target as Element
    if(target.closest('a'))return close()
    if(target!==panel)return
    const rect=panel.getBoundingClientRect()
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)close()
  })
  // A ready video can open the native share sheet in the same gesture.
  auto.addEventListener('click',()=>{
    if(auto.getAttribute('aria-checked')!=='true')close()
  },true)
  window.addEventListener('resize',()=>{if(panel.open)position()})
  window.addEventListener('pagehide',close)
  return {
    trigger,
    render(story:HTMLElement|null,page?:string){
      close()
      storyActions.hidden=!story
      const parent=story || header
      if(actions.parentElement!==parent)parent.append(actions)
      for(const a of nav.querySelectorAll('a')){
        if(page && a.dataset.page===page)a.setAttribute('aria-current','page')
        else a.removeAttribute('aria-current')
      }
    }
  }
}
