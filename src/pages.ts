import {siteMenu} from './site-menu'
import {mountDashboard} from './dashboard'
import {singleFile} from './build'
import {pageView,track} from './analytics'
import routes,{cobaltOrigin} from './active-routes'
import css from './pages.css?inline'

// The source names come from the router. These are public reference pages,
// never a request URL with a post ID, a token or a storage key.
const policies:Record<string,string>={
  Facebook:'www.facebook.com/privacy/policy/',
  YouTube:'policies.google.com/privacy',Instagram:'privacycenter.instagram.com/policy/',
  TikTok:'www.tiktok.com/legal/page/us/privacy-policy/en',Dailymotion:'legal.dailymotion.com/en/privacy-policy/',
  Twitch:'www.twitch.tv/p/en/legal/privacy-notice/',Pinterest:'policy.pinterest.com/en/privacy-policy',
  Reddit:'www.redditinc.com/policies/privacy-policy',X:'x.com/en/privacy',PeerTube:'peertube.fr/about/instance',
  Bluesky:'bsky.social/about/support/privacy-policy',LinkedIn:'www.linkedin.com/legal/privacy-policy',
  Mastodon:'mastodon.social/privacy-policy','Wikimedia Commons':'foundation.wikimedia.org/wiki/Policy:Privacy_policy',
}
const termsLinks:Record<string,string>={
  Facebook:'www.facebook.com/terms.php',
  YouTube:'www.youtube.com/t/terms',Instagram:'help.instagram.com/581066165581870',
  TikTok:'www.tiktok.com/legal/page/us/terms-of-service/en',Dailymotion:'legal.dailymotion.com/en/terms-of-use/',
  Twitch:'www.twitch.tv/p/en/legal/terms-of-service/',Pinterest:'policy.pinterest.com/en/terms-of-service',
  PeerTube:'framasoft.org/fr/cgu/',Reddit:'www.redditinc.com/policies/user-agreement',X:'x.com/en/tos',Bluesky:'bsky.social/about/support/tos',
  LinkedIn:'www.linkedin.com/legal/user-agreement',Mastodon:'mastodon.social/terms-of-service',
  'Wikimedia Commons':'foundation.wikimedia.org/wiki/Policy:Terms_of_Use',
}
const services:Record<string,string>={
  Cobalt:cobaltOrigin?.hostname || 'github.com/imputnet/cobalt/blob/main/docs/api.md',
  FFX:'github.com/devyasinx/free-video-downloader-api',WebDownloader:'save.brianrianrehan.com/legal',
  BTCH:'github.com/hostinger-bot/btch-downloader',IrengCloud:'apiku.irengcloud.com/',
  'IG Linker':'dowdstagram.com/',ClipDrop:'clipdrop-ten-sage.vercel.app/privacy.html',
  TikWM:'www.tikwm.com/privacy.html','Jawad Tech':'jawad-tech.vercel.app/',
  'Video Downloader API':'huggingface.co/spaces/asdffdgdf/video-downloader-api/blob/main/README.md',
  Void:'ivoid.web.id/openapi.json',FxTwitter:'docs.fxembed.com/guide/faq/',
  VXTwitter:'github.com/dylanpdx/BetterTwitFix/blob/main/api.md','Video Redes':'github.com/corbaz/video-redes',
  'Pair 2 Jeux':'videos.pair2jeux.tube/about/instance',
  PeerTube:policies.PeerTube,MakerTube:'makertube.net/about/instance','InfoSec Video':'video.infosec.exchange/about/instance',
  Bluesky:policies.Bluesky,FxBluesky:'api.fxbsky.app/2/openapi.json',Slingshot:'slingshot.microcosm.blue/openapi',
  'Bluesky PDS':'docs.bsky.app/docs/api/com-atproto-repo-get-record',
  Mastodon:policies.Mastodon,'Mastodon batch':policies.Mastodon,
  Wikimedia:policies['Wikimedia Commons'],'Commons REST':policies['Wikimedia Commons'],
}
const out=(name:string,path:string)=>`<a href="https://${path}" target="_blank" rel="noopener noreferrer">${name}</a>`
const pages={about:'About',privacy:'Privacy',terms:'Terms',analytics:'Analytics'}
type Page=keyof typeof pages
const names=Object.keys(pages) as Page[]
const path=(page:Page)=>singleFile?'#/'+page:'./'+page
const link=(page:Page,label=pages[page],anchor='')=>`<a href="${path(page)+anchor}" data-page="${page}">${label}</a>`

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

function directory(){
  return routes.map(({platform,sources})=>`<details>
    <summary>${platform}</summary>
    <div>${out(platform+' policy',policies[platform])}${termsLinks[platform]?out('Terms',termsLinks[platform]):''}${sources.map(name=>out(name,services[name])).join('')}</div>
    </details>`).join('')
}

function about(){
  return `<div class="story">
    <div class="storyIntro"><span class="kicker">About KittyKit</span>
    <h1>Save the <em>spark.</em></h1>
    <p>Keep the work you’ve made and the things that make you want to create again.</p></div>
    <div class="storyCat panelKitty" aria-hidden="true"></div></div>
    <div class="paper">
    <h2>Why we built KittyKit</h2>
    <p>Sometimes you save a whole video for three seconds of light. Sometimes it’s your own reel, and you’ve just thought of a better ending.</p>
    <p>We built KittyKit so you can get back to that moment as easily as you can share it.</p>
    <h2>From a link to your next project</h2>
    <p>Share a post with KittyKit or paste a link. Kitty checks the available sources for a copy you can preview. Pick a format and save it when you’re ready. You can also open a file with + and convert it right in your browser.</p>
    <section class="setupGuide" aria-labelledby="guideTitle">
      <h2 id="guideTitle">Share a link from your phone</h2>
      <div class="phoneChoice" role="group" aria-label="Choose your phone">
        <button type="button" aria-controls="appleSteps">iPhone or iPad</button>
        <button type="button" aria-controls="androidSteps">Android</button>
      </div>
      <ol id="appleSteps">
        <li><span>On your iPhone or iPad, tap <strong>Set Up</strong> at the top of KittyKit, then <strong>Get Shortcut</strong>.</span></li>
        <li><span>Open the downloaded file and tap <strong>Add Shortcut</strong>.</span></li>
        <li><span>Open a post you want to save. Tap <strong>Share</strong> and choose <strong>Send to KittyKit</strong>.</span></li>
      </ol>
      <ol id="androidSteps">
        <li><span>Open KittyKit in Chrome on your phone and tap <strong>Install on Android</strong>.</span></li>
        <li><span>Tap <strong>Install</strong>, then open KittyKit once.</span></li>
        <li><span>Open a post you want to save. Tap <strong>Share</strong> and choose <strong>KittyKit</strong>.</span></li>
      </ol>
    </section>
    <h2>Keep the creator in the picture</h2>
    <p>Save your own work and anything you have permission to download. When someone else’s work inspires you, keep their name and the original link with it. Before you use it in a project, check the license or ask the creator.</p>
    <div class="makers"><h2 id="makers" tabindex="-1">Meet the makers</h2>
      <div>${out('Ameya Kulkarni','www.linkedin.com/in/ameya-kulkarni-/')}${out('Nirbhay Pherwani','www.linkedin.com/in/nirbhaypherwani/')}</div>
    </div>
    <a class="bright" href="./" data-paste-link>Try KittyKit</a>
    </div>`
}
function privacy(){
  return `<span class="kicker">Privacy</span><h1>Where your <em>link goes.</em></h1>
    <p>When you paste or share a link, KittyKit starts checking it right away. Use a public link you’re comfortable sharing with other services.</p>
    <div class="paper">
    <h2>When you share a file</h2>
    <p>Share opens your device’s picker with the selected file and the caption “Fetched with KittyKit.app”. You choose where it goes. Apps may drop the caption. If you turn on automatic sharing for pasted videos, this browser remembers the switch. KittyKit never picks a recipient.</p>
    <h2>How links are handled</h2>
    <p>For a social post, your browser can send the public address or post ID to several sources at once. If they can’t find the file, a backup may get it too. Your browser may also ask YouTube for a thumbnail using the video ID, or RapidCDN for an Instagram cover. Each service you reach can see your IP address and may see that the request came from kittykit.app. It may log them or keep temporary copies under its own rules. For example, ${out('WebDownloader',services.WebDownloader)} describes operational records and file cleanup. ${out('ClipDrop',services.ClipDrop)} says it may cache results in memory for up to ten minutes. ${out('Domainee','domainee.dev/privacy')} collects request metadata.</p>
    <p>For a direct link, your browser asks the site for the file. It may also contact a media host named on that page. For supported Google redirects, KittyKit reads the destination from the link on your device. It can request public files directly from ${out('GitHub','docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement')}, ${out('GIPHY','support.giphy.com/hc/en-us/articles/360032872931-GIPHY-Privacy-Policy')}, ${out('Imgur','imgur.com/privacy')} or ${out('Adobe','www.adobe.com/privacy/policy.html')}. A ${out('Vecteezy','www.vecteezy.com/privacy')} listing needs the image itself. Google Drive and Dropbox sharing keys go to the storage provider. Keep private links and passwords out of KittyKit.</p>
    <h2>Sources by platform</h2>
    <p>Open a platform to see its policy and the sources KittyKit can try. Some sources publish only a project page or technical documentation. We link those where we couldn’t verify a separate policy.</p>
    <div class="directory">${directory()}
    <details><summary>Short links and file delivery</summary>
    <p>${out('Redirect Check','www.redirectcheck.org/terms')} and ${out('Domainee','domainee.dev/privacy')} can expand short links. ${out('PLC Directory','plc.directory/')} helps locate a Bluesky account’s server. File hosts include the publisher, RapidCDN (d.rapidcdn.app), RapidCloud (d.rapidcloud.online), ${out('CloudFront','aws.amazon.com/privacy/')}, ${out('Dropbox','www.dropbox.com/privacy')} and ${out('Google Drive','policies.google.com/privacy')}. RapidCDN and RapidCloud are delivery addresses without public pages at those addresses.</p></details></div>
    <h2>What stays on your device</h2>
    <p>When you tap + to open a file, KittyKit reads it on your device. It doesn’t upload it to a source. Shared files can wait in the browser’s local inbox until you open them.</p>
    <p>The iPhone shortcut passes shared text and links to your browser in the part of the address after #. KittyKit removes it from the address bar and picks out one link. For links, your browser reads the file to build a preview. It can receive the whole file before you tap Download. Conversions run here, and KittyKit uses temporary browser storage for larger files. Closing the preview clears the working copy. An interrupted session can leave temporary files until the next visit or until you clear site data. Files you save stay wherever you put them.</p>
    ${singleFile?'':`<p>Kitty checks for subtitles inside the file. If you choose Transcribe, your browser downloads a speech model from ${out('Hugging Face','huggingface.co/privacy')} and may cache it for next time. The model host can see your IP address. Your audio and transcript stay on your device.</p>`}
    <p>This browser keeps a local count and progress for milestones like your first preview. On the website, the paw shows the same shared total as Analytics. It doesn’t keep a list of links. Clearing site data removes your local counts, preferences and offline app files.</p>
    <div id="cookiePlace"></div>
    ${singleFile?'':`<h2>Hosting</h2><p>${out('Cloudflare','www.cloudflare.com/privacypolicy/')} serves the website and can receive standard request data, including your IP address. KittyKit doesn’t run a server that stores your downloads.</p>`}
    </div>`
}
function terms(){
  return `<span class="kicker">Terms of use</span><h1>Before you <em>save.</em></h1>
    <p>Use KittyKit for work you own or have permission to download. By using KittyKit, you agree to these terms.</p>
    <div class="paper">
    <h2>Public doesn’t mean free to reuse</h2>
    <p>A link lets you view a post. It doesn’t give you the rights to the footage, music or artwork in it. Check the creator’s licence and the platform’s rules before saving, editing or publishing a copy. Get permission when you need it.</p>
    <h2>Respect the source</h2>
    <p>Don’t use KittyKit to get around a login, paywall, copy protection or download limit. Don’t automate bulk requests, overload a service or use somebody else’s private link. Each platform and source has its own rules. See the ${link('privacy','source list')} and the rules for ${out('WebDownloader',services.WebDownloader)}, ${out('ClipDrop','clipdrop-ten-sage.vercel.app/terms.html')} and ${out('Domainee','domainee.dev/terms')}.</p>
    <h2>Check your copy</h2>
    <p>You use KittyKit and open files at your own risk. A preview can help you spot a wrong file, but it can’t tell you that a download is safe. Check the source and the finished copy before deleting anything. Keep a backup of your original.</p>
    <h2>When something goes wrong</h2>
    <p>We provide KittyKit as it is. Sources can go offline, remove a post or change what they allow. We can’t promise availability, quality or a complete download. To the extent the law allows, we aren’t responsible for lost files or damage caused by using KittyKit or a third-party service. Your mandatory legal rights still apply.</p>
    <p>See ${link('privacy','Privacy')} for what happens when you share a link and how to change your cookie choice.</p></div>`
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

export function setupPages(){
  const style=document.createElement('style')
  style.textContent=css
  document.head.append(style)
  const pinHeader=()=>document.body.classList.toggle('scrolled',window.scrollY>2)
  window.addEventListener('scroll',pinHeader,{passive:true})
  pinHeader()
  const app=document.querySelector<HTMLElement>('.study')!
  const tracking=document.getElementById('tracking')!
  const prefs=tracking.querySelector('p')!
  prefs.innerHTML=`${out('Google Analytics for Firebase','firebase.google.com/support/privacy')} uses cookies and an installation ID to measure visits, referral categories, device and approximate region, link types, sources tried, file size ranges, playback, errors and button taps. A Download tap doesn’t tell us whether you saved the file. We exclude pasted links, filenames and file contents from events. With analytics on, Firebase counts page views and successful link opens by hour and day. For each open it also counts the public domain and the source that delivered the file. A local file adds only to its format count. These totals are public. The counters store no individual history. Firebase also receives standard connection details. Detailed reports stay private. ${out('How Google uses this data','policies.google.com/technologies/partner-sites')}.`
  tracking.insertAdjacentHTML('afterbegin','<h2>Cookies and analytics</h2><p>You can change Analytics cookies in the menu or below. Analytics is on by default. We switch it off if you ask us to or your browser sends Global Privacy Control or Do Not Track. We remember your choice in this browser. Turning it off stops future events and clears the site’s analytics cookies. It won’t delete past events.</p>')
  const parking=document.createElement('div')
  parking.hidden=true
  document.body.append(parking)
  parking.append(tracking)
  document.getElementById('privacy')!.remove()
  for(const a of app.querySelectorAll<HTMLAnchorElement>('footer a[href^="#"]')){
    const p=names.find(n=>a.hash==='#'+n)
    if(!p)continue
    a.onclick=null
    a.dataset.page=p
    a.href=path(p)
  }
  const view=document.createElement('main')
  view.className='study plain storyPage'
  view.hidden=true
  view.innerHTML=`<div class="storyWrap"><div class="storyHead">
    <a class="brand" href="./" aria-label="KittyKit home"></a>
    </div>
    <article tabindex="-1"></article>
    <footer></footer></div>`
  document.body.append(view)
  // Match the exact gradient of each page without measuring on every scroll.
  const sky=new ResizeObserver(entries=>{
    for(const entry of entries){
      const page=entry.target as HTMLElement
      if(page.clientHeight)page.style.setProperty('--sky-height',page.clientHeight+'px')
    }
  })
  sky.observe(view)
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
    last=page
    menu.render(page?storyHead:null,page)
    view.hidden=!page
    app.hidden=!!page
    document.body.dataset.page=page || ''
    if(page){
      footer.innerHTML=page==='privacy'||page==='terms'?copyright():signature()
      app.querySelector<HTMLMediaElement>('video,audio')?.pause()
      document.title=pages[page]+' · KittyKit'
      parking.append(tracking)
      article.replaceChildren()
      if(page==='analytics'){
        dashboard=new AbortController()
        mountDashboard(article,dashboard.signal)
      }
      else article.innerHTML=({about,privacy,terms})[page]()
      if(page==='privacy')article.querySelector('#cookiePlace')!.append(tracking)
      if(page==='about'){
        article.querySelector('.storyCat')!.append(app.querySelector('.fur')!.cloneNode())
        setupGuide(article)
      }
      if(makers)focusMakers()
      else{
        article.focus({preventScroll:true})
        window.scrollTo(0,0)
      }
    }else{
      document.title=document.getElementById('local')!.hidden?'KittyKit':'Download · KittyKit'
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
