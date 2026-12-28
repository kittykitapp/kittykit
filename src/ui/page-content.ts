import {singleFile} from '../build'
import routes,{cobaltOrigin} from '../sources/active-routes'
import {answers,pages,type Page} from './search'
import references from '../sources/references.json'

// Public reference pages only. A lookup URL could contain a post ID or a token.
const policies:Record<string,string>=references.policies
const termsLinks:Record<string,string>=references.termsLinks
const services:Record<string,string>={...references.services,
  Cobalt:cobaltOrigin?.hostname || references.services.Cobalt,
}
const out=(name:string,path:string)=>`<a href="https://${path}" target="_blank" rel="noopener noreferrer">${name}</a>`
export const path=(page:Page)=>singleFile?'#/'+page:'./'+page
export const link=(page:Page,label=pages[page],anchor='')=>`<a href="${path(page)+anchor}" data-page="${page}">${label}</a>`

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
    <p>Sometimes you save a whole video for those three seconds when the light hits just right. Sometimes it’s your own reel, and you’ve just thought of a better ending.</p>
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
        <li><span>On your iPhone or iPad, tap <strong>Set Up</strong> at the top of KittyKit, then <strong>Download Shortcut</strong>.</span></li>
        <li><span>Open the downloaded file and tap <strong>Add Shortcut</strong>.</span></li>
        <li><span>Open a post you want to save. Tap <strong>Share</strong> and choose <strong>Send to KittyKit</strong>.</span></li>
      </ol>
      <ol id="androidSteps">
        <li><span>Open KittyKit in Chrome on your phone and tap <strong>Install on Android</strong>.</span></li>
        <li><span>Tap <strong>Install</strong>, then open KittyKit once.</span></li>
        <li><span>Open a post you want to save. Tap <strong>Share</strong> and choose <strong>KittyKit</strong>.</span></li>
      </ol>
      ${singleFile?'':link('setup','Open phone setup')}
    </section>
    <p>${link('help','See supported sites and file formats')}</p>
    <h2>Keep the creator in the picture</h2>
    <p>Save your own work and anything you have permission to download. When someone else’s work inspires you, keep their name and the original link with it. Before you use it in a project, check the license or ask the creator.</p>
    <div class="makers"><h2 id="makers" tabindex="-1">Meet the makers</h2>
      <p>We’re Ameya and Nirbhay. We built KittyKit to make it easier to save your work. The tricky part was teaching a cat to fetch.</p>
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
    <p>If you put kittykit.app/ before a link in the address bar, Cloudflare receives the address, including its query string. It may appear in hosting logs or browser history. Keep private, signed and password-protected links out of the address bar.</p>
    <p>For a social post, your browser can send the public address or post ID to several sources at once. If they can’t find the file, a backup may get it too. Your browser may also ask YouTube for a thumbnail using the video ID, or RapidCDN for an Instagram cover. Each service you reach can see your IP address and may see that the request came from kittykit.app. It may log them or keep temporary copies under its own rules. For example, ${out('WebDownloader',services.WebDownloader)} describes operational records and file cleanup. ${out('ClipDrop',services.ClipDrop)} says it may cache results in memory for up to ten minutes. ${out('Domainee','domainee.dev/privacy')} collects request metadata.</p>
    <p>For a direct link, your browser asks the site for the file. It may also contact a media host named on that page. For supported Google redirects, KittyKit reads the destination from the link on your device. It can request public files directly from ${out('GitHub','docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement')}, ${out('GIPHY','support.giphy.com/hc/en-us/articles/360032872931-GIPHY-Privacy-Policy')}, ${out('Imgur','imgur.com/privacy')} or ${out('Adobe','www.adobe.com/privacy/policy.html')}. A ${out('Vecteezy','www.vecteezy.com/privacy')} listing needs the image itself. Google Drive and Dropbox sharing keys go to the storage provider. Keep private links and passwords out of KittyKit.</p>
    <h2>Using KittyKit with an AI assistant</h2>
    <p>If you connect to kittykit.app/mcp, your assistant sends the link or subtitle text to our Cloudflare Worker. It builds a link or cleans up the text without fetching the file or saving your input. The local MCP version runs these steps on your computer. To slow bursts of requests, each Worker counts calls by IP address in memory in ten-second windows. KittyKit keeps no IP history. Your assistant may keep its own history. Anyone with the preview link can read the original address, so only use public links.</p>
    <p>With local downloads enabled, KittyKit can send a public post or ID to matching sources and save the result in the folder you chose. After a successful save, Firebase receives counts for the public domain, winning source, entry method, file formats, hour and day. It also receives normal connection details. The counter excludes file names, full links and contents. Add <code>--no-analytics</code> at setup to turn off these counts. This setting is separate from your browser’s cookie choice.</p>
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
    <div id="cookiePlace"${singleFile?' hidden':''}><h2>Cookies and analytics</h2><p>We count how links arrive, which formats open, download taps and successful handoffs to the share sheet. These counts can’t tell us where you sent a file or whether your browser saved it.</p><p>You can change Analytics cookies in the menu or below. Analytics is on by default. We switch it off if you ask us to or your browser sends Global Privacy Control or Do Not Track. We remember your choice in this browser. Turning it off stops future events and clears the site’s analytics cookies. It won’t delete past events.</p><p>${out('Google Analytics for Firebase','firebase.google.com/support/privacy')} uses cookies and an installation ID to measure visits, referral categories, device and approximate region, link types, sources tried, file size ranges, playback, errors and button taps. A Download tap doesn’t tell us whether you saved the file. We exclude pasted links, filenames and file contents from events. With analytics on, KittyKit sends the event to our Cloudflare Worker, which updates the counters in Firebase. We use random codes to reject duplicate requests and limit bursts. A new code replaces the previous one every minute in each tab. We clear old codes as new events arrive. We count page views and successful link opens by hour and day. For each open it also counts the public domain and the source that delivered the file. Opening a local file adds only to its format count. The rankings and traffic totals are public. We don’t keep a list of the links you open. Firebase also receives standard connection details. Detailed reports stay private. ${out('How Google uses this data','policies.google.com/technologies/partner-sites')}.</p></div>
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

function help(){
  return `<div class="story">
    <div class="storyIntro"><span class="kicker">KittyKit Help</span>
    <h1>One quick <em>question.</em></h1></div>
    <div class="storyCat panelKitty" aria-hidden="true"></div></div>
    <div class="paper">
      <div class="directory questions">${answers.map(([question,answer],i)=>
        `<details${i?'':' open'}><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div>
      <div class="helpLinks"><a class="bright" href="./" data-paste-link>Paste a Link</a>
      ${singleFile?'':link('setup','Set Up on Phone')}</div>
    </div>`
}

function setup(){
  return `<div class="storyCat panelKitty" aria-hidden="true"></div>
    <section class="paper phonePanel">
      <h1 id="setupHeading" tabindex="-1">Set Up on Phone</h1>
      <div id="setupSlot">
        <p>Add KittyKit to the Share menu on your iPhone or Android phone.</p>
        <noscript>Enable JavaScript to get the iPhone shortcut or install KittyKit on Android.</noscript>
      </div>
    </section>`
}

export function pageBody(page:Page){
  if(page==='analytics')return `<h1>Analytics</h1><div class="paper"><h2>Global Leaderboard</h2>
    <p>See which domains people open and which sources find their files. Turn on JavaScript for the live leaderboard and hourly, daily and weekly traffic charts.</p></div>`
  return ({about,privacy,terms,help,setup})[page]()
}
