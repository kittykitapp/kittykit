import {siteMenu} from './site-menu'
import {mountDashboard} from '../analytics/dashboard'
import {singleFile} from '../build'
import {pageView,track} from '../analytics/analytics'
import {pageBody,link,path} from './page-content'
import {names,pages,setScreen,type Page} from './search'
import css from './pages.css?inline'

const copyright=()=>`<small class="copyright">© 2026 ${link('about','KittyKit')}. All rights reserved.</small>`
const paw=`<svg viewBox="0 0 32 32" fill="currentColor">
  <ellipse cx="5" cy="13" rx="3.2" ry="4.5" transform="rotate(-23 5 13)"/>
  <ellipse cx="12" cy="7" rx="3.4" ry="4.9" transform="rotate(-9 12 7)"/>
  <ellipse cx="21" cy="7" rx="3.4" ry="4.9" transform="rotate(9 21 7)"/>
  <ellipse cx="27" cy="14" rx="3.2" ry="4.5" transform="rotate(23 27 14)"/>
  <path d="M7 22c3-4 5-8 9-8s6 4 9 8c4 6-1 9-6 7q-3-1-6 0c-5 2-10-1-6-7"/>
</svg>`
function signature(){
  const underline=`<svg class="inkStroke" aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none">
    <path fill="currentColor" d="M1 6Q36 -2 97 3Q102 4 98 6Q42 4 4 10Q-1 10 1 6"/>
  </svg>`
  return `<span class="signature">Built by ${link('about','two humans'+underline,'#makers')}. Managed by a cat.<span class="pawTrail" aria-hidden="true">${paw.repeat(3)}</span></span>`
}

export function currentPage(){
  const route=location.hash.split('#')[1]
  return names.find(p=>route===p || route==='/'+p ||
    (!singleFile && new RegExp('/'+p+'(?:\\.html)?$').test(location.pathname)))
}

function setupGuide(article:HTMLElement){
  const buttons=article.querySelectorAll<HTMLButtonElement>('.phoneChoice button')
  function choose(selected:HTMLButtonElement){
    for(const button of buttons){
      button.setAttribute('aria-pressed',String(button===selected))
      document.getElementById(button.getAttribute('aria-controls')!)!.hidden=button!==selected
    }
  }
  for(const button of buttons)button.onclick=()=>choose(button)
  choose(buttons[/Android/i.test(navigator.userAgent)?1:0])
}

export function setupPages(placeSetup:(slot:HTMLElement|null)=>void){
  document.getElementById('staticPage')?.remove()
  if(!document.getElementById('initialStyles')){
    const style=document.createElement('style')
    style.textContent=css
    document.head.append(style)
  }
  // The document header is always opaque, including the first frame of a swipe.
  const pinHeader=()=>{
    if(!document.body.dataset.page)document.body.classList.toggle('scrolled',window.scrollY>2)
  }
  window.addEventListener('scroll',pinHeader,{passive:true})
  pinHeader()
  const app=document.querySelector<HTMLElement>('.study')!
  app.hidden=false
  const tracking=document.getElementById('tracking')!
  tracking.querySelector('p')!.remove()
  const parking=document.createElement('div')
  parking.hidden=true
  document.body.append(parking)
  parking.append(tracking)
  document.getElementById('privacy')!.remove()
  for(const a of app.querySelectorAll<HTMLAnchorElement>('footer a')){
    const p=names.find(n=>a.hash==='#'+n || a.dataset.page===n)
    if(!p)continue
    a.onclick=null
    a.dataset.page=p
    a.href=path(p)
  }
  const help=document.createElement('a')
  help.dataset.page='help'
  help.href=path('help')
  help.textContent='Help'
  app.querySelector('footer nav')!.append(help)
  const view=document.createElement('main')
  view.className='study plain storyPage'
  view.hidden=true
  view.innerHTML=`<div class="storyWrap"><div class="storyHead">
    <a class="brand" href="./" aria-label="KittyKit home"></a>
    </div>
    <article tabindex="-1"></article>
    <footer></footer></div>`
  document.body.append(view)
  // Only the main tool uses a variable-height gradient.
  const sky=new ResizeObserver(entries=>{
    for(const entry of entries){
      const page=entry.target as HTMLElement
      if(page.clientHeight)page.style.setProperty('--sky-height',page.clientHeight+'px')
    }
  })
  sky.observe(app)
  view.querySelector('.brand')!.append(...Array.from(app.querySelectorAll('h1 img'),img=>img.cloneNode()))
  const menu=siteMenu(app)
  app.querySelector('footer')!.innerHTML=signature()
  const footer=view.querySelector('footer')!
  const storyHead=view.querySelector<HTMLElement>('.storyHead')!
  const article=view.querySelector('article')!
  let last:Page|undefined
  let atMakers=false
  menu.render(null)
  let trigger:HTMLElement|undefined
  let dashboard:AbortController|undefined
  function render(){
    const page=currentPage()
    const makers=page==='about' && location.hash.endsWith('#makers')
    if(last===page && makers===atMakers){
      if(makers)focusMakers()
      return
    }
    atMakers=makers
    dashboard?.abort()
    placeSetup(null)
    last=page
    menu.render(page?storyHead:null,page)
    view.hidden=!page
    app.hidden=!!page
    document.body.dataset.page=page || ''
    pinHeader()
    if(page){
      footer.innerHTML=page==='privacy'||page==='terms'?copyright():signature()
      app.querySelector<HTMLMediaElement>('video,audio')?.pause()
      document.title=pages[page]+' · KittyKit'
      setScreen(page)
      parking.append(tracking)
      article.replaceChildren()
      if(page==='analytics'){
        dashboard=new AbortController()
        mountDashboard(article,dashboard.signal)
      }
      else article.innerHTML=pageBody(page)
      if(page==='setup')placeSetup(article.querySelector('#setupSlot'))
      if(page==='privacy')article.querySelector('#cookiePlace')!.append(tracking)
      article.querySelector('.storyCat')?.append(app.querySelector('.fur')!.cloneNode())
      if(page==='about')setupGuide(article)
      if(makers)focusMakers()
      else{
        article.focus({preventScroll:true})
        window.scrollTo(0,0)
      }
    }else{
      document.title=document.getElementById('local')!.hidden?'KittyKit':'Download · KittyKit'
      setScreen(document.getElementById('local')!.hidden?'home':'download')
      trigger?.focus({preventScroll:true})
    }
    pageView()
  }
  function focusMakers(){
    const target=article.querySelector<HTMLElement>('#makers')!
    target.focus({preventScroll:true})
    target.scrollIntoView({block:'center'})
  }
  document.addEventListener('click',event=>{
    const a=(event.target as Element).closest<HTMLElement>('[data-page]:is(a,button),a[data-return]')
    if(!a || event.defaultPrevented || event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey)return
    event.preventDefault()
    if(a.hasAttribute('data-return')){
      if(history.state?.kittyPage)history.back()
      else {history.replaceState(null,'',singleFile?location.pathname:'./');render()}
      return
    }
    const href=a.getAttribute('href') || path(a.dataset.page as Page)
    if(!last){
      trigger=a.closest('#siteMenu')?menu.trigger:a
      history.pushState({kittyPage:true},'',href)
    }else history.replaceState(history.state,'',href)
    render()
  })
  document.addEventListener('keydown',event=>{
    if(last==='analytics' && !event.defaultPrevented && event.key==='Escape' && !document.querySelector('dialog[open]'))document.getElementById('closePrivacy')!.click()
  })
  window.addEventListener('popstate',render)
  window.addEventListener('hashchange',render)
  view.addEventListener('toggle',event=>{
    const item=event.target
    if(currentPage()==='privacy' && item instanceof HTMLDetailsElement && item.open)track('directory_open',{section:'privacy'})
  },true)
  render()
  return render
}
