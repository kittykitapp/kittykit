import routes from '../sources/active-routes'

export const origin='https://kittykit.app'
export const pages={about:'About',privacy:'Privacy',terms:'Terms',analytics:'Analytics',help:'Help',setup:'Phone setup'}
export type Page=keyof typeof pages
export const names=Object.keys(pages) as Page[]
type Screen=Page|'home'|'send'|'download'

const list=new Intl.ListFormat('en')
const platforms=(beta:boolean)=>list.format(routes.filter(row=>(row.status==='beta')===beta).map(row=>row.platform))
export const answers=[
  ['What does KittyKit do?', 'KittyKit is a free web app for saving public posts and working with files. Paste a link or tap + to open a file, check the preview, then choose a format and tap Download. You don’t need an account.'],
  ['Can I open a link straight from the address bar?', 'Put kittykit.app/ before a public HTTPS link and press Enter. For example, kittykit.app/https://example.org/photo.png. Kitty checks the link and shows you what you can save. Only use public links because our host sees the address.'],
  ['How do I save an Instagram Reel or TikTok video?', 'Open a public post you have permission to save. Tap Share, then Copy Link. Paste it into KittyKit and wait for the preview. Choose MP4 if it’s available, then tap Download.'],
  ['Which sites can I share from?', `KittyKit can check public posts from ${platforms(false)}. Support for ${platforms(true)} is in beta. Some posts have no accessible file. For Twitch, use a clip link.`],
  ['How do I share a link straight from my phone?', 'On iPhone, add the Send to KittyKit shortcut. On Android, install KittyKit in Chrome and open it once. Then tap Share on a post and choose Send to KittyKit on iPhone or KittyKit on Android.'],
  ['Can I save just the audio or subtitles?', 'If a video has sound, choose MP3 in the format menu to save the audio. Subtitles & Transcript can read an embedded text track or transcribe speech on your device. Save captions as SRT or VTT, or download a plain text transcript.'],
  ['Which files can I open with the + button?', 'You can preview common video, audio and image files, read PDFs, browse ZIP contents and view text, Markdown, CSV and parts of Office documents. Options depend on the file and browser. For a PDF, you can extract pages, split the file or save a page as a PNG.'],
  ['Is there a file size limit?', 'KittyKit has no fixed size limit for original files. A conversion needs room for the original, temporary files and the result. On a phone with little free space, try saving the original or working with a shorter clip.'],
  ['Do my files or links leave my device?', 'Files opened with + stay on your device for preview and conversion. When you paste a public link, your browser can send it or its post ID to several services to find the file. Those services can see your IP address.'],
  ['Why did a public link fail?', 'A public page can play a video without giving your browser access to the file. Check that the post opens while signed out and copy the link to the post itself. If you have the original, tap + and open it directly. For Adobe Scan, share a copy of the PDF.'],
  ['What does “links eaten” count?', 'It counts successful link opens reported to KittyKit’s global counter. Saving a file is a separate step. Opening a file from your device doesn’t add to that number.'],
] as const

const copy:Record<Screen,[string,string]>={
  home:['KittyKit – Download Videos and Convert Files Online','Paste a public link to preview and download a video, or open a file to convert, compress or transcribe it in your browser. Free, with no account needed.'],
  setup:['Set Up KittyKit on iPhone or Android','Add the Send to KittyKit shortcut on iPhone or install KittyKit on Android. Share links from your favorite apps straight to KittyKit.'],
  about:['About KittyKit – A File Toolkit for Creators','Meet Ameya Kulkarni and Nirbhay Pherwani, the two makers behind KittyKit, and learn why we built a simpler way to save and reuse your own work.'],
  help:['KittyKit Help – Links, Downloads and File Formats','Learn how to save a public Reel, extract audio or subtitles, split a PDF and fix a link that won’t open. See which sites and file types KittyKit supports.'],
  analytics:['KittyKit Analytics – Global Traffic and Leaderboard','See which domains people open with KittyKit, which sources find files and how global link opens and page views change by hour, day and week.'],
  privacy:['KittyKit Privacy Policy – Files, Links and Cookies','See what stays on your device, which services receive public links, what KittyKit counts and how to change your analytics cookie settings.'],
  terms:['KittyKit Terms of Use – Downloading and Reuse','Read the terms for using KittyKit, including permission to save content, platform rules and what to check before reusing a file.'],
  send:['Send to KittyKit','Open a shared link in KittyKit.'],
  download:['Download · KittyKit','Preview a file and choose a format in KittyKit.'],
}

export function address(page:Screen){
  return origin+'/'+(page==='home'||page==='download'?'':page)
}

// All fields come from the public route table. A pasted link, file or incoming
// share must never appear in a title, canonical, preview card or structured data.
export function metadata(page:Screen){
  const [title,description]=copy[page]
  const url=address(page)
  const privateView=page==='send'||page==='download'
  const site={'@type':'WebSite','@id':origin+'/#site',name:'KittyKit',url:origin+'/',inLanguage:'en'}
  const app={'@type':'WebApplication','@id':origin+'/#app',name:'KittyKit',url:origin+'/',
    image:origin+'/art/kittykit-share.jpg',description:copy.home[1],applicationCategory:'UtilitiesApplication',
    operatingSystem:'Android, iOS, iPadOS, macOS, Windows, Linux',browserRequirements:'Requires JavaScript',
    isAccessibleForFree:true,offers:{'@type':'Offer',price:0,priceCurrency:'USD'},
    featureList:['Preview and save public media','Convert and compress local files','Transcribe speech on device','Extract and split PDF pages'],
    creator:[{'@type':'Person',name:'Ameya Kulkarni',url:'https://www.linkedin.com/in/ameya-kulkarni-/'},
      {'@type':'Person',name:'Nirbhay Pherwani',url:'https://www.linkedin.com/in/nirbhaypherwani/'}]}
  const record={'@type':page==='help'?'FAQPage':page==='about'?'AboutPage':'WebPage',
    '@id':url+'#page',url,name:title,description,inLanguage:'en',isPartOf:{'@id':site['@id']},
    mainEntity:page==='help'?answers.map(([name,text])=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text}}))
      :page==='home'||page==='about'?app:undefined}
  return {title,url,description,robots:privateView?'noindex, nofollow':'index, follow, max-image-preview:large',
    schema:privateView?'':JSON.stringify({'@context':'https://schema.org','@graph':[site,record]}).replaceAll('<','\\u003c')}
}

// Update the same tags emitted at build time when navigating without a reload.
export function setScreen(screen:Screen){
  const head=document.head
  const canonical=head.querySelector<HTMLLinkElement>('link[rel=canonical]')
  if(!canonical)return
  const {title,url,description,robots,schema}=metadata(screen)
  document.title=title
  canonical.href=url
  for(const [selectors,value] of [
    ['meta[property="og:url"]',url],
    ['meta[property="og:title"],meta[name="twitter:title"]',title],
    ['meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]',description],
    ['meta[name="robots"]',robots],
  ]){
    for(const tag of head.querySelectorAll<HTMLMetaElement>(selectors))tag.content=value
  }
  const ld=head.querySelector('script[type="application/ld+json"]')
  if(!schema)ld?.remove()
  else{
    const script=ld || document.createElement('script')
    script.setAttribute('type','application/ld+json')
    script.textContent=schema
    if(!ld)head.append(script)
  }
}
